/** Talks to the contract over Stellar RPC. Works the same in Node and the browser. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import {
  Account,
  Address,
  type FeeBumpTransaction,
  inspectAuthEntry,
  Keypair,
  nativeToScVal,
  Operation,
  rpc,
  type SigningCallback,
  type SorobanDataBuilder,
  scValToNative,
  type Transaction,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import {
  type Bargain,
  type Counts,
  decode,
  encode,
  type Mandate,
  settleInvocation,
  strikeInvocation,
  type Table,
  type Terms,
} from "./contract.ts";
import { isErrorCode, NoAnswer, Refused, TxFailed } from "./errors.ts";
import type { Authority, Seals } from "./limits.ts";
import type { Network } from "./network.ts";
import { checkOffer, type Offer, type OfferFacts, signOffer } from "./offer.ts";
import { type Found, type PastCall, readPast } from "./past.ts";
import type { Side } from "./seal.ts";
import { type Settlement, signSettlement } from "./settlement.ts";

/** Anything that can pay for and sign a transaction: a key, or a browser wallet. */
export interface Signer {
  address: string;
  /** Takes and returns a transaction envelope as base64 XDR. */
  signTransaction(envelope: string, passphrase: string): Promise<string>;
}

/** A signer that can also authorize one call inside someone else's transaction. */
export interface AuthSigner extends Signer {
  signAuth: Keypair | SigningCallback;
}

export function keypairSigner(keypair: Keypair): AuthSigner {
  return {
    address: keypair.publicKey(),
    signAuth: keypair,
    async signTransaction(envelope, passphrase) {
      const tx = TransactionBuilder.fromXDR(envelope, passphrase);
      tx.sign(keypair);
      return tx.toXDR();
    },
  };
}

/** A transaction that went through. */
export interface Receipt {
  hash: string;
  ledger: number;
  /** What it cost, in stroops (ten-millionths of an XLM). */
  fee: bigint;
}

export interface TokenInfo {
  address: string;
  symbol: string;
  decimals: number;
}

export interface Clock {
  ledger: number;
  /** Unix seconds when that ledger closed. */
  now: number;
}

/** Most we will bid to get into a ledger, in stroops. The network charges less when it is quiet. */
const INCLUSION_FEE = "10000";
/** Seconds a transaction stays valid. An owner may have to read it in a wallet first. */
const TIMEOUT = 180;
/** Ledgers take five to six seconds. Dividing by five asks for slightly more than needed. */
const LEDGER_SECS = 5;
/** RPC servers return at most this many entries at once. */
const BATCH = 200;
/** Ids to allow for beyond the next one, in case others land in the same ledger. */
const SPARE_IDS = 8;
/**
 * Allowance for declaring them. An entry someone else just created counts as
 * written by us too, at up to a kilobyte each. What is not used of the fee is
 * refunded.
 */
const SPARE_IDS_BYTES = SPARE_IDS * 1024;
const SPARE_IDS_CPU = 2_000_000;
const SPARE_IDS_FEE = 40_000n;
/** Times to start again after losing a race, or after a transaction got lost. */
const RETRIES = 2;
/** Times to look for a transaction, once a second, before sending it again. */
const LOOKS = 10;
/** Milliseconds to wait before asking a busy server again. Doubles each time, up to the longest. */
const FIRST_WAIT = 400;
const LONGEST_WAIT = 12_800;
/** Simulation needs a source account, but not one that exists. */
const NOBODY = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Ask the RPC server something. Public servers are often busy, so wait a little
 * longer each time and ask again. Everything asked here is safe to repeat.
 */
async function patiently<T>(ask: () => Promise<T>): Promise<T> {
  for (let wait = FIRST_WAIT; ; wait *= 2) {
    try {
      return await ask();
    } catch (error) {
      // The server's own errors arrive as plain objects, not as `Error`s.
      const { code, message = "" } = error as { code?: unknown; message?: string };
      const ourFault = code === -32600 || code === -32601 || code === -32602;
      if (ourFault || wait > LONGEST_WAIT) throw new NoAnswer(`${code ?? ""} ${message}`.trim());
    }
    await sleep(wait * (0.5 + Math.random()));
  }
}

export class Handpenny {
  readonly network: Network;
  readonly rpc: rpc.Server;
  readonly #tokens = new Map<string, Promise<TokenInfo>>();
  /** Last write from each account. Two at once would reuse a sequence number. */
  readonly #turns = new Map<string, Promise<unknown>>();
  /** The newest ledger that has something from us in it. */
  #ours = 0;

  constructor(network: Network) {
    this.network = network;
    this.rpc = new rpc.Server(network.rpcUrl, {
      allowHttp: network.rpcUrl.startsWith("http://"),
    });
  }

  // ---- reading ----

  /** The network's own idea of the time. Deadlines are measured against this. */
  async clock(): Promise<Clock> {
    const { latestLedger, closeTime } = await this.#upToDate(async () => {
      const latest = await this.rpc.getLatestLedger();
      return { ...latest, latestLedger: latest.sequence };
    });
    return { ledger: latestLedger, now: Number(closeTime) };
  }

  async counts(): Promise<Counts> {
    return decode.counts(await this.#view(this.network.contract, "counts", []));
  }

  async mandate(id: number): Promise<Mandate | undefined> {
    return (await this.mandates([id]))[0];
  }

  async bargain(id: number): Promise<Bargain | undefined> {
    return (await this.bargains([id]))[0];
  }

  /** Mandates by id, in the order asked. Ids that do not exist are left out. */
  mandates(ids: number[]): Promise<Mandate[]> {
    return this.#entries("Mandate", ids, decode.mandate);
  }

  /** Bargains by id, in the order asked. Ids that do not exist are left out. */
  bargains(ids: number[]): Promise<Bargain[]> {
    return this.#entries("Bargain", ids, decode.bargain);
  }

  token(address: string): Promise<TokenInfo> {
    const known = this.#tokens.get(address);
    if (known) return known;
    const info = (async () => {
      const [symbol, decimals] = await Promise.all([
        this.#view(address, "symbol", []),
        this.#view(address, "decimals", []),
      ]);
      const name = String(scValToNative(symbol));
      return {
        address,
        symbol: name === "native" ? "XLM" : name,
        decimals: Number(scValToNative(decimals)),
      };
    })();
    this.#tokens.set(address, info);
    info.catch(() => this.#tokens.delete(address));
    return info;
  }

  async balance(token: string, owner: string): Promise<bigint> {
    return scValToNative(await this.#view(token, "balance", [address(owner)])) as bigint;
  }

  /** How much of this token the contract may take from `owner`. */
  async allowance(token: string, owner: string): Promise<bigint> {
    const args = [address(owner), address(this.network.contract)];
    return scValToNative(await this.#view(token, "allowance", args)) as bigint;
  }

  /** SHA-256 of the code this contract runs, worked out from the code itself. */
  async code(): Promise<string> {
    const { contract } = this.network;
    const wasm = await patiently(() => this.rpc.getContractWasmByContractId(contract));
    return bytesToHex(sha256(wasm));
  }

  /** A call that is on the ledger, however old. Undefined if there is no such transaction. */
  async past(hash: string): Promise<PastCall | undefined> {
    const found = (await this.#recent(hash)) ?? (await this.#older(hash));
    return found && readPast(found, this.network);
  }

  /** Testnet only: create an account with 10,000 test XLM from Friendbot. */
  async fund(account: string): Promise<void> {
    await patiently(async () => {
      try {
        const { ledger } = await this.rpc.fundAddress(account, this.network.friendbotUrl);
        this.#wrote(ledger);
      } catch (error) {
        // Friendbot is often a ledger ahead of the RPC server, and it says no to
        // an account it has funded before. All that counts is that it is there.
        const [found] = (await this.rpc.getLedgerEntries(accountKey(account))).entries;
        if (!found) throw error;
        this.#wrote(found.lastModifiedLedgerSeq ?? 0);
      }
    });
  }

  /** Send ordinary Stellar operations, for example to let an account hold USDC. */
  transact(signer: Signer, operations: xdr.Operation[]): Promise<Receipt> {
    return this.#inTurn(signer, async () => {
      const [source, deadline] = await Promise.all([
        this.#account(signer.address),
        this.#deadline(),
      ]);
      const draft = this.#draft(source, deadline);
      for (const operation of operations) draft.addOperation(operation);
      return this.#submit(signer, draft.build());
    });
  }

  // ---- owners, before the handshake ----

  /**
   * Let the contract take up to `amount` from a buyer when a bargain is struck.
   * Nothing moves now. Zero switches it off.
   */
  approve(
    owner: Signer,
    token: string,
    amount: bigint,
    until: Clock & { expiresAt: number },
  ): Promise<Receipt> {
    const ledgers = Math.ceil(Math.max(0, until.expiresAt - until.now) / LEDGER_SECS);
    return this.#send(owner, {
      contract: token,
      method: "approve",
      args: [
        address(owner.address),
        address(this.network.contract),
        nativeToScVal(amount, { type: "i128" }),
        xdr.ScVal.scvU32(until.ledger + ledgers),
      ],
    });
  }

  /** Put an owner's sealed limits on-chain and name the agent that may use them. */
  async open(
    owner: Signer,
    mandate: {
      agent: string;
      side: Side;
      table: Table;
      seals: Seals;
      onlyWith?: string | undefined;
      expiresAt: number;
    },
  ): Promise<Receipt & { id: number }> {
    const args = encode.open({ ...mandate, owner: owner.address });
    return withId(await this.#send(owner, { method: "open", args, creates: "Mandate" }));
  }

  revoke(owner: Signer, id: number) {
    return this.#send(owner, { method: "revoke", args: encode.id(id) });
  }

  // ---- agents ----

  /** Sign an offer. This does not send anything to the network. */
  offer(
    agent: AuthSigner,
    terms: Terms,
    authority: Authority,
    expiresLedger: number,
  ): Promise<Offer> {
    return signOffer({
      contract: this.network.contract,
      passphrase: this.network.passphrase,
      terms,
      authority,
      agent: agent.address,
      sign: agent.signAuth,
      expiresLedger,
    });
  }

  /** Read both mandates from the chain and check an offer against them. */
  async check(offer: Offer): Promise<OfferFacts & { buy: Mandate; sell: Mandate }> {
    const [buy, sell, clock] = await Promise.all([
      this.mandate(offer.terms.buy),
      this.mandate(offer.terms.sell),
      this.clock(),
    ]);
    if (!buy || !sell) throw new Refused(1);
    const { contract, passphrase } = this.network;
    return { ...checkOffer(offer, { contract, passphrase, buy, sell, ...clock }), buy, sell };
  }

  /**
   * Take an offer and strike the bargain. `taker` is the other side's agent. It
   * signs the whole transaction and pays the fee, and the offer inside it
   * carries the maker's signature.
   */
  async strike(
    taker: Signer,
    offer: Offer,
    authority: Authority,
  ): Promise<Receipt & { id: number }> {
    return withId(await this.#send(taker, this.#strikeCall(offer, authority)));
  }

  /**
   * Strike without asking the network first, so that a refusal goes on the
   * ledger, where anyone can look it up. `strike` stops before that. Throws
   * `Refused` with the transaction's hash, and costs the taker the fee.
   *
   * A transaction declares what it is going to touch, and the network only works
   * that out for calls that succeed. This borrows the list from `like`, a strike
   * between the same two mandates that the contract would allow.
   */
  async strikeAnyway(
    taker: Signer,
    offer: Offer,
    authority: Authority,
    like: { offer: Offer; authority: Authority },
  ): Promise<Receipt & { id: number }> {
    const call = this.#strikeCall(offer, authority);
    const model = this.#strikeCall(like.offer, like.authority);
    return withId(await this.#send(taker, { ...call, like: model }));
  }

  /**
   * Ask the contract whether it would strike this, without sending anything.
   * Costs nothing. Throws what `strike` would throw.
   */
  async rehearse(taker: string, offer: Offer, authority: Authority): Promise<void> {
    await this.#simulate(this.#build(new Account(taker, "0"), this.#strikeCall(offer, authority)));
  }

  #strikeCall(offer: Offer, authority: Authority): Call {
    const mine = authority.slipsFor(offer.terms);
    const [buySlips, sellSlips] = offer.by === "buy" ? [offer.slips, mine] : [mine, offer.slips];
    const own = new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: strikeInvocation(this.network.contract, offer.terms),
    });
    const args = encode.strike(offer.terms, buySlips, sellSlips);
    return { method: "strike", args, auth: [offer.auth, own], creates: "Bargain" };
  }

  // ---- owners, after the handshake ----

  /** Seller: the goods arrived. `evidence` is the hash of a delivery document. */
  deliver(seller: Signer, id: number, evidence: Uint8Array) {
    return this.#send(seller, { method: "deliver", args: encode.idAndHash(id, evidence) });
  }

  /** Buyer: pay the held balance to the seller. */
  accept(buyer: Signer, id: number) {
    return this.#send(buyer, { method: "accept", args: encode.id(id) });
  }

  /** Buyer: stop the clock. `reason` is the hash of a written reason. */
  object(buyer: Signer, id: number, reason: Uint8Array) {
    return this.#send(buyer, { method: "object", args: encode.idAndHash(id, reason) });
  }

  /** Anyone: pay the seller once the time to object has passed. */
  claim(anyone: Signer, id: number) {
    return this.#send(anyone, { method: "claim", args: encode.id(id) });
  }

  /** Buyer: take the held balance back after the deadline passed with no delivery. */
  reclaim(buyer: Signer, id: number) {
    return this.#send(buyer, { method: "reclaim", args: encode.id(id) });
  }

  /** Arbiter: split the held balance after an objection. */
  arbitrate(arbiter: Signer, id: number, toSeller: bigint) {
    return this.#send(arbiter, { method: "arbitrate", args: encode.idAndAmount(id, toSeller) });
  }

  /** One owner proposes a split of the held balance. Sends nothing to the network. */
  proposeSplit(
    owner: AuthSigner,
    bargain: number,
    toSeller: bigint,
    expiresLedger: number,
  ): Promise<Settlement> {
    return signSettlement({
      contract: this.network.contract,
      passphrase: this.network.passphrase,
      bargain,
      toSeller,
      owner: owner.address,
      sign: owner.signAuth,
      expiresLedger,
    });
  }

  /** The other owner agrees to a proposed split and closes the bargain. */
  async settle(owner: Signer, proposal: Settlement): Promise<Receipt> {
    const { contract } = this.network;
    const { bargain, toSeller } = proposal;
    const own = new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: settleInvocation(contract, bargain, toSeller),
    });
    const args = encode.idAndAmount(bargain, toSeller);
    return this.#send(owner, { method: "settle", args, auth: [proposal.auth, own] });
  }

  // ---- plumbing ----

  /**
   * Ask about something that we may have just changed. Many servers answer under
   * one address, and some are a ledger behind the others, so wait for one that
   * has seen everything we wrote.
   */
  #upToDate<T extends { latestLedger: number }>(ask: () => Promise<T>): Promise<T> {
    return patiently(async () => {
      const answer = await ask();
      const { latestLedger } = answer;
      if (latestLedger < this.#ours) throw new Error(`${latestLedger} is before ${this.#ours}`);
      return answer;
    });
  }

  #wrote(ledger: number) {
    this.#ours = Math.max(this.#ours, ledger);
  }

  async #account(address: string): Promise<Account> {
    const key = accountKey(address);
    const [found] = (await this.#upToDate(() => this.rpc.getLedgerEntries(key))).entries;
    if (found?.val.type !== "account") {
      const sentence = "This account does not exist yet. It needs some XLM first.";
      throw new TxFailed(sentence, `no account ${address}`);
    }
    return new Account(address, found.val.value.seqNum.toString());
  }

  async #entries<T>(
    kind: StorageKind,
    ids: number[],
    read: (id: number, value: xdr.ScVal) => T,
  ): Promise<T[]> {
    const batches: number[][] = [];
    for (let i = 0; i < ids.length; i += BATCH) batches.push(ids.slice(i, i + BATCH));
    const found = new Map<string, xdr.ScVal>();
    await Promise.all(
      batches.map(async (batch) => {
        const keys = batch.map((id) => this.#storageKey(kind, id));
        const { entries } = await this.#upToDate(() => this.rpc.getLedgerEntries(...keys));
        for (const { key, val } of entries) {
          if (val.type === "contractData") found.set(key.toXdr("base64"), val.value.val);
        }
      }),
    );
    return ids.flatMap((id) => {
      const value = found.get(this.#storageKey(kind, id).toXdr("base64"));
      return value ? [read(id, value)] : [];
    });
  }

  /** An RPC server knows why a transaction failed, but forgets it after about a week. */
  async #recent(hash: string): Promise<Found | undefined> {
    const { GetTransactionStatus } = rpc.Api;
    const found = await this.#upToDate(() => this.rpc.getTransaction(hash));
    if (found.status === GetTransactionStatus.NOT_FOUND) return undefined;
    const { envelopeXdr: envelope, ledger, createdAt } = found;
    const worked = found.status === GetTransactionStatus.SUCCESS;
    const facts = { envelope, ledger, at: Number(createdAt), worked };
    if (worked) return facts;
    const events = found.diagnosticEventsXdr ?? [];
    return { ...facts, error: this.#explain(found.resultXdr.toXdr("base64"), events, hash) };
  }

  /** Horizon remembers every transaction, without the reason. */
  async #older(hash: string): Promise<Found | undefined> {
    const old = await patiently(async () => {
      const answer = await fetch(`${this.network.horizonUrl}/transactions/${hash}`);
      if (answer.status === 404) return undefined;
      if (!answer.ok) throw new Error(`Horizon answered ${answer.status}`);
      return (await answer.json()) as HorizonTransaction;
    });
    if (!old) return undefined;
    const { envelope_xdr: envelope, ledger, created_at, successful: worked } = old;
    return { envelope, ledger, at: Date.parse(created_at) / 1000, worked };
  }

  /** When a transaction made now runs out. By the network's clock: this computer's may be wrong. */
  async #deadline(): Promise<number> {
    return (await this.clock()).now + TIMEOUT;
  }

  /** An empty transaction. Without a deadline it is only good for simulation. */
  #draft(source: Account, deadline = 0): TransactionBuilder {
    return new TransactionBuilder(source, {
      fee: INCLUSION_FEE,
      networkPassphrase: this.network.passphrase,
      timebounds: { minTime: 0, maxTime: deadline },
    });
  }

  #build(source: Account, call: Call, deadline?: number): Transaction {
    const { contract = this.network.contract, method, args, auth = [] } = call;
    const invoke = Operation.invokeContractFunction({ contract, function: method, args, auth });
    return this.#draft(source, deadline).addOperation(invoke).build();
  }

  async #simulate(tx: Transaction): Promise<Simulated> {
    const sim = await this.#upToDate(() => this.rpc.simulateTransaction(tx));
    if (rpc.Api.isSimulationError(sim)) throw this.#explain(sim.error, sim.events);
    if (!sim.result) throw new TxFailed("The network gave no answer.", "no result");
    return { ...sim, result: sim.result };
  }

  async #view(contract: string, method: string, args: xdr.ScVal[]): Promise<xdr.ScVal> {
    const tx = this.#build(new Account(NOBODY, "0"), { contract, method, args });
    return (await this.#simulate(tx)).result.retval;
  }

  /** Call a contract and wait for it. */
  #send(signer: Signer, call: Call): Promise<Sent> {
    return this.#inTurn(signer, () => this.#sendOnce(signer, call));
  }

  /** Writes from one account go one at a time. */
  #inTurn(signer: Signer, write: () => Promise<Sent | Error>): Promise<Sent> {
    const before = this.#turns.get(signer.address) ?? Promise.resolve();
    const turn = before
      .catch(() => undefined)
      .then(async () => {
        for (let tries = 0; ; tries++) {
          const sent = await write();
          if (!(sent instanceof Error)) return sent;
          // Nothing happened and nothing will, so trying again is safe. If the
          // cause is still there, simulation will name it this time.
          if (sent instanceof Refused || tries === RETRIES) throw sent;
        }
      });
    this.#turns.set(signer.address, turn);
    return turn;
  }

  /** Returns an error if the transaction failed or ran out, and throws if it was never taken. */
  async #sendOnce(signer: Signer, call: Call): Promise<Sent | Error> {
    const [source, deadline] = await Promise.all([this.#account(signer.address), this.#deadline()]);
    const draft = this.#build(source, call, deadline);
    const sim = await this.#simulate(call.like ? this.#build(source, call.like) : draft);
    if (call.creates) this.#allowForOthers(call.creates, sim);
    if (call.like) swapNonces(sim.transactionData, call.like, call);
    const sent = await this.#submit(signer, rpc.assembleTransaction(draft, sim).build());
    // Some servers do not say why a transaction failed. This one was meant to, and
    // it changed nothing, so the contract gives the same answer when asked again.
    if (!call.like || !(sent instanceof TxFailed)) return sent;
    const again = await this.#simulate(draft).catch((error: unknown) => error);
    return again instanceof Refused ? new Refused(again.code, sent.hash) : sent;
  }

  /** Sign a finished transaction, send it and wait for the ledger that has it. */
  async #submit(signer: Signer, ready: Transaction): Promise<Sent | Error> {
    const { passphrase } = this.network;
    const signed = await signer.signTransaction(ready.toXDR(), passphrase);
    const tx = TransactionBuilder.fromXDR(signed, passphrase);

    let sent = await patiently(() => this.rpc.sendTransaction(tx));
    for (let wait = 1000; sent.status === "TRY_AGAIN_LATER" && wait <= 8000; wait *= 2) {
      await sleep(wait);
      sent = await patiently(() => this.rpc.sendTransaction(tx));
    }
    if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
      const detail = sent.errorResult?.toXdr("base64") ?? sent.status;
      throw new TxFailed("The network did not take the transaction.", detail, sent.hash);
    }

    const done = await this.#settled(tx, sent.hash, Number(ready.timeBounds?.maxTime));
    if (!done) {
      return new TxFailed("The transaction ran out before it was included.", "", sent.hash);
    }
    this.#wrote(done.ledger);
    if (done.status === rpc.Api.GetTransactionStatus.FAILED) {
      const detail = done.resultXdr.toXdr("base64");
      return this.#explain(detail, done.diagnosticEventsXdr ?? [], sent.hash);
    }
    return {
      hash: sent.hash,
      ledger: done.ledger,
      fee: done.resultXdr.feeCharged,
      value: done.returnValue ? scValToNative(done.returnValue) : undefined,
    };
  }

  /** Wait until a transaction is in a ledger. Returns nothing if it is too late for it to be. */
  async #settled(tx: Transaction | FeeBumpTransaction, hash: string, deadline: number) {
    for (let looks = 1; ; looks++) {
      const found = await patiently(() => this.rpc.getTransaction(hash));
      if (found.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) return found;
      if (Number(found.latestLedgerCloseTime) > deadline) return undefined;
      await sleep(1000);
      // A busy network drops some. Sending one again is safe: it can only count once.
      if (looks % LOOKS === 0) await this.rpc.sendTransaction(tx).catch(() => undefined);
    }
  }

  /**
   * `open` and `strike` store something under the next free id, and a
   * transaction may only touch storage it declared. If someone else takes that
   * id first, this one gets the id after it, so declare a few more.
   */
  #allowForOthers(kind: StorageKind, sim: Simulated) {
    const next = Number(scValToNative(sim.result.retval));
    const spare = Array.from({ length: SPARE_IDS }, (_, i) => this.#storageKey(kind, next + 1 + i));
    const { resourceFee, resources } = sim.transactionData.build();
    const { instructions, diskReadBytes, writeBytes } = resources;
    sim.transactionData
      .appendFootprint([], spare)
      .setResources(instructions + SPARE_IDS_CPU, diskReadBytes, writeBytes + SPARE_IDS_BYTES)
      .setResourceFee(resourceFee + SPARE_IDS_FEE);
  }

  #storageKey(kind: StorageKind, id: number) {
    return xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(this.network.contract).toScAddress(),
        key: encode.storageKey(kind, id),
        durability: xdr.ContractDataDurability.persistent,
      }),
    );
  }

  /**
   * Turn a failure into one sentence. The first error event names the contract
   * that raised it, which matters because token contracts number their errors
   * from 1 as well.
   */
  #explain(detail: string, events: xdr.DiagnosticEvent[], hash?: string): Refused | TxFailed {
    for (const { event } of events) {
      const [kind, error] = event.body.value.topics;
      if (kind?.type !== "scvSymbol" || kind.value.toString() !== "error") continue;
      if (error?.type !== "scvError") continue;
      if (error.value.type === "sceAuth") {
        return new TxFailed("A signature is missing, expired or already used.", detail, hash);
      }
      if (error.value.type !== "sceContract") continue;
      const code = error.value.value;
      const from = event.contractId && Address.contract(event.contractId.toBytes()).toString();
      if (from === this.network.contract && isErrorCode(code)) return new Refused(code, hash);
      if (from !== this.network.contract) {
        const sentence = TOKEN_ERRORS[code] ?? `The token refused, with its error ${code}.`;
        return new TxFailed(sentence, detail, hash);
      }
    }
    return new TxFailed("The network rejected the transaction.", detail, hash);
  }
}

type StorageKind = "Mandate" | "Bargain";

interface Call {
  /** Defaults to the Handpenny contract. */
  contract?: string;
  method: string;
  args: xdr.ScVal[];
  auth?: xdr.SorobanAuthorizationEntry[];
  /** Set if the call stores something under the next free id. */
  creates?: StorageKind;
  /** A call that works and touches the same storage. Set it to send one that does not work. */
  like?: Call;
}

type Sent = Receipt & { value: unknown };

/** The parts we use of Horizon's answer about a transaction. */
interface HorizonTransaction {
  envelope_xdr: string;
  successful: boolean;
  ledger: number;
  created_at: string;
}

type Simulated = rpc.Api.SimulateTransactionSuccessResponse & {
  result: rpc.Api.SimulateHostFunctionResult;
};

/** Errors of the built-in Stellar Asset Contract that an owner can do something about. */
const TOKEN_ERRORS: Record<number, string> = {
  9: "The buyer has not approved enough of this token.",
  10: "There is not enough of this token in the account.",
  11: "The token's issuer has frozen one of these accounts.",
  13: "One of these accounts cannot hold this token yet. It needs a trustline.",
};

const address = (text: string) => new Address(text).toScVal();

const accountKey = (account: string) =>
  xdr.LedgerKey.account(
    new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(account).xdrPublicKey() }),
  );

/** Each signature is good for one use. The network ticks it off under a key of its own. */
function nonceKeys({ auth = [] }: Call): xdr.LedgerKey[] {
  return auth.flatMap((entry) => {
    const { address: signer, nonce } = inspectAuthEntry(entry);
    if (signer === null || nonce === null) return [];
    return xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(signer).toScAddress(),
        key: xdr.ScVal.scvLedgerKeyNonce(new xdr.ScNonceKey({ nonce })),
        durability: xdr.ContractDataDurability.temporary,
      }),
    );
  });
}

/** Two calls that touch the same storage still carry different signatures. */
function swapNonces(declared: SorobanDataBuilder, from: Call, to: Call) {
  const old = new Set(nonceKeys(from).map((key) => key.toXdr("base64")));
  const kept = declared.getReadWrite().filter((key) => !old.has(key.toXdr("base64")));
  declared.setReadWrite([...kept, ...nonceKeys(to)]);
}

function withId({ value, ...receipt }: Sent): Receipt & { id: number } {
  return { ...receipt, id: Number(value) };
}

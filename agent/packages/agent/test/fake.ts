/** A stand-in for the chain that applies the contract's own rules, without a network. */
import {
  Authority,
  type AuthSigner,
  checkOffer,
  firstUnproven,
  hashText,
  keypairSigner,
  type Mandate,
  type Numbers,
  type OwnerSecret,
  Refused,
  type Side,
  sealLimits,
  signOffer,
  TESTNET,
  type Terms,
  type TokenInfo,
} from "@handpenny/sdk";
import { Keypair } from "@stellar/stellar-sdk";
import { Negotiator, type Seat } from "../src/negotiator.ts";
import { inStages } from "../src/owner.ts";
import type { OpenSeat } from "../src/seat.ts";
import { template } from "../src/speaker.ts";
import type { Plan } from "../src/strategy.ts";

export const NOW = 1_800_000_000;
export const BRIEF = "40 stacking chairs, black";
export const xlm: TokenInfo = { address: TESTNET.contract, symbol: "XLM", decimals: 7 };

type Chain = OpenSeat["chain"];

export class FakeChain implements Chain {
  readonly network = TESTNET;
  ledger = 1000;
  struck: Terms[] = [];
  readonly mandates = new Map<number, Mandate>();

  mandate: Chain["mandate"] = async (id) => this.mandates.get(id);

  token = async () => xlm;

  clock: Chain["clock"] = async () => ({ ledger: this.ledger++, now: NOW });

  offer: Chain["offer"] = (agent, terms, authority, expiresLedger) =>
    signOffer({
      contract: TESTNET.contract,
      passphrase: TESTNET.passphrase,
      terms,
      authority,
      agent: agent.address,
      sign: agent.signAuth,
      expiresLedger,
    });

  strike: Chain["strike"] = async (taker, offer, authority) => {
    const buy = this.mandates.get(offer.terms.buy);
    const sell = this.mandates.get(offer.terms.sell);
    if (!buy || !sell) throw new Refused(1);
    const { contract, passphrase } = TESTNET;
    checkOffer(offer, { contract, passphrase, buy, sell, ledger: this.ledger, now: NOW });
    const mine = offer.by === "buy" ? sell : buy;
    if (taker.address !== mine.agent) throw new Error("not the other side's agent");
    const wrong = firstUnproven(
      mine.side,
      mine.seals,
      authority.slipsFor(offer.terms),
      offer.terms,
    );
    if (wrong) throw new Error(`the taker's ${wrong} slip is wrong`);
    this.struck.push(offer.terms);
    buy.state = { kind: "struck", bargain: this.struck.length };
    sell.state = { kind: "struck", bargain: this.struck.length };
    return { id: this.struck.length, hash: "ab".repeat(32), ledger: this.ledger, fee: 1n };
  };
}

export interface Player {
  secret: OwnerSecret;
  agentKey: string;
  signer: AuthSigner;
  mandate: Mandate;
  plan: Plan;
  limits: Numbers;
}

export function player(side: Side, id: number, limits: Numbers, plan: Plan): Player {
  const { secret, seals } = sealLimits(side, limits);
  const keypair = Keypair.random();
  const signer = keypairSigner(keypair);
  const mandate: Mandate = {
    id,
    owner: Keypair.random().publicKey(),
    agent: signer.address,
    side,
    table: {
      brief: hashText(BRIEF),
      token: TESTNET.contract,
      step: 10_000_000n,
      inspectSecs: 86_400,
    },
    seals,
    expiresAt: NOW + 3600,
    state: { kind: "open" },
  };
  return { secret, agentKey: keypair.secret(), signer, mandate, plan, limits };
}

export const buyerPlan: Plan = {
  hope: { price: 1000, deposit: 10, days: 7 },
  care: { price: 3, deposit: 2, days: 1 },
  rounds: 8,
  pace: "steady",
};
export const sellerPlan: Plan = {
  hope: { price: 1700, deposit: 60, days: 30 },
  care: { price: 2, deposit: 3, days: 1 },
  rounds: 8,
  pace: "steady",
};
export const buyerLimits: Numbers = { price: 1537, deposit: 43, days: 29 };
export const sellerLimits: Numbers = { price: 1213, deposit: 17, days: 8 };

/** A buyer and a seller facing each other, with any part of either seat swapped out. */
export function table(
  change: { buy?: Partial<Seat>; sell?: Partial<Seat>; buyerLimits?: Numbers } = {},
) {
  const chain = new FakeChain();
  const buyer = player("buy", 1, change.buyerLimits ?? buyerLimits, buyerPlan);
  const seller = player("sell", 2, sellerLimits, sellerPlan);
  chain.mandates.set(1, buyer.mandate).set(2, seller.mandate);
  const sit = (me: Player, them: Player, swap: Partial<Seat> = {}) => {
    const { first, ask } = inStages(me.secret, me.plan.hope);
    return new Negotiator({
      chain,
      signer: me.signer,
      mine: me.mandate,
      theirs: them.mandate,
      authority: first,
      askOwner: ask,
      plan: me.plan,
      speaker: template,
      token: xlm,
      brief: BRIEF,
      ...swap,
    });
  };
  return {
    chain,
    buyer,
    seller,
    buy: sit(buyer, seller, change.buy),
    sell: sit(seller, buyer, change.sell),
  };
}

/** Everything an owner would allow, at once. */
export const allOf = (who: Player): Authority => Authority.grant(who.secret, who.limits);

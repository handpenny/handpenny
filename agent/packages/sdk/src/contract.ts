/** The contract's types as plain TypeScript, and how they become ledger values. */
import { Address, scValToBigInt, xdr } from "@stellar/stellar-sdk";
import { Spec } from "@stellar/stellar-sdk/contract";
import type { Numbers, Seals, Slips, Triple } from "./limits.ts";
import type { Side } from "./seal.ts";
import { SPEC_ENTRIES } from "./spec.generated.ts";

/** The public facts both owners agree on before their agents haggle. */
export interface Table {
  /** SHA-256 of the written description of the goods. See `hashText`. */
  brief: Uint8Array;
  /** The token the bargain is paid in. */
  token: string;
  /** Token units per price step. */
  step: bigint;
  /** Seconds the buyer has to object after delivery. */
  inspectSecs: number;
  /** Who splits the held balance if the buyer objects. */
  arbiter?: string | undefined;
}

/** What an agent signs: the two mandates and the haggled numbers. */
export interface Terms extends Numbers {
  buy: number;
  sell: number;
}

export type MandateState =
  { kind: "open" } | { kind: "struck"; bargain: number } | { kind: "revoked" };

export interface Mandate {
  id: number;
  owner: string;
  agent: string;
  side: Side;
  table: Table;
  seals: Seals;
  /** If set, only this owner may be on the other side. */
  onlyWith?: string | undefined;
  /** Unix seconds. */
  expiresAt: number;
  state: MandateState;
}

export type BargainState =
  | { kind: "struck" }
  | { kind: "delivered"; at: number }
  | { kind: "objected" }
  | { kind: "paid" }
  | { kind: "refunded" }
  | { kind: "split"; toSeller: bigint };

export interface Bargain {
  id: number;
  terms: Terms;
  buyer: string;
  seller: string;
  token: string;
  arbiter?: string | undefined;
  /** Price of the whole order, in token units. */
  price: bigint;
  /** Already paid to the seller. */
  deposit: bigint;
  /** Held by the contract until the bargain closes. */
  held: bigint;
  /** Unix seconds. */
  struckAt: number;
  /** Unix seconds. */
  dueAt: number;
  inspectSecs: number;
  evidence?: Uint8Array | undefined;
  objection?: Uint8Array | undefined;
  state: BargainState;
}

export interface Counts {
  mandates: number;
  bargains: number;
}

/** True while money is still held for this bargain. */
export function isOpen(bargain: Bargain): boolean {
  return ["struck", "delivered", "objected"].includes(bargain.state.kind);
}

/** Two owners are at the same table only if every field matches. */
export function sameTable(a: Table, b: Table): boolean {
  return encode.table(a).toXdr("base64") === encode.table(b).toXdr("base64");
}

// ---- ledger values ----

const spec = new Spec(SPEC_ENTRIES);

const udt = (name: string) => xdr.ScSpecTypeDef.scSpecTypeUdt(new xdr.ScSpecTypeUdt({ name }));

/**
 * The shapes `Spec` reads and writes. Field names match the Rust types. It reads
 * an empty `Option` as null, and the rest of this SDK uses undefined.
 */
type Maybe<T> = T | null | undefined;
interface RawUnion {
  tag: string;
  values?: readonly unknown[] | undefined;
}
interface RawTable {
  brief: Uint8Array;
  token: string;
  step: bigint;
  inspect_secs: bigint;
  arbiter?: Maybe<string>;
}
interface RawMandate {
  owner: string;
  agent: string;
  side: RawUnion;
  table: RawTable;
  seals: Seals;
  only_with?: Maybe<string>;
  expires_at: bigint;
  state: RawUnion;
}
interface RawBargain {
  terms: Terms;
  buyer: string;
  seller: string;
  token: string;
  arbiter?: Maybe<string>;
  price: bigint;
  deposit: bigint;
  held: bigint;
  struck_at: bigint;
  due_at: bigint;
  inspect_secs: bigint;
  evidence?: Maybe<Uint8Array>;
  objection?: Maybe<Uint8Array>;
  state: RawUnion;
}

const rawSide = (side: Side): RawUnion => ({ tag: side === "buy" ? "Buy" : "Sell" });

const rawTable = (t: Table): RawTable => ({
  brief: t.brief,
  token: t.token,
  step: t.step,
  inspect_secs: BigInt(t.inspectSecs),
  arbiter: t.arbiter,
});

const rawTerms = ({ buy, sell, price, deposit, days }: Terms): Terms => ({
  buy,
  sell,
  price,
  deposit,
  days,
});

const readTable = (t: RawTable): Table => ({
  brief: new Uint8Array(t.brief),
  token: t.token,
  step: t.step,
  inspectSecs: Number(t.inspect_secs),
  arbiter: t.arbiter ?? undefined,
});

const readBytes = (bytes: Maybe<Uint8Array>) => (bytes ? new Uint8Array(bytes) : undefined);

/** Only the three values, as plain byte arrays whatever the library returns. */
const readTriple = ({ price, deposit, days }: Triple): Triple => ({
  price: new Uint8Array(price),
  deposit: new Uint8Array(deposit),
  days: new Uint8Array(days),
});

function readMandateState({ tag, values }: RawUnion): MandateState {
  switch (tag) {
    case "Open":
      return { kind: "open" };
    case "Struck":
      return { kind: "struck", bargain: Number(values?.[0]) };
    case "Revoked":
      return { kind: "revoked" };
    default:
      throw new Error(`unknown mandate state ${tag}`);
  }
}

function readBargainState({ tag, values }: RawUnion): BargainState {
  switch (tag) {
    case "Struck":
      return { kind: "struck" };
    case "Delivered":
      return { kind: "delivered", at: Number(values?.[0]) };
    case "Objected":
      return { kind: "objected" };
    case "Paid":
      return { kind: "paid" };
    case "Refunded":
      return { kind: "refunded" };
    case "Split":
      return { kind: "split", toSeller: values?.[0] as bigint };
    default:
      throw new Error(`unknown bargain state ${tag}`);
  }
}

/** Arguments for each contract function, as ledger values. */
export const encode = {
  terms: (terms: Terms) => spec.nativeToScVal(rawTerms(terms), udt("Terms")),
  table: (table: Table) => spec.nativeToScVal(rawTable(table), udt("Table")),
  open: (m: Omit<Mandate, "id" | "state">) =>
    spec.funcArgsToScVals("open", {
      owner: m.owner,
      agent: m.agent,
      side: rawSide(m.side),
      table: rawTable(m.table),
      seals: m.seals,
      only_with: m.onlyWith,
      expires_at: BigInt(m.expiresAt),
    }),
  strike: (terms: Terms, buySlips: Slips, sellSlips: Slips) =>
    spec.funcArgsToScVals("strike", {
      terms: rawTerms(terms),
      buy_slips: buySlips,
      sell_slips: sellSlips,
    }),
  id: (id: number) => [xdr.ScVal.scvU32(id)],
  idAndHash: (id: number, hash: Uint8Array) => [xdr.ScVal.scvU32(id), xdr.ScVal.scvBytes(hash)],
  idAndAmount: (id: number, toSeller: bigint) =>
    spec.funcArgsToScVals("settle", { id, to_seller: toSeller }),
  /** The storage key of a mandate or bargain. Both have their own ledger entry. */
  storageKey: (kind: "Mandate" | "Bargain", id: number) =>
    xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(kind), xdr.ScVal.scvU32(id)]),
};

export const decode = {
  amount: (value: xdr.ScVal): bigint => scValToBigInt(value),
  terms: (value: xdr.ScVal): Terms => rawTerms(spec.scValToNative<Terms>(value, udt("Terms"))),
  counts: (value: xdr.ScVal): Counts => spec.scValToNative<Counts>(value, udt("Counts")),
  /** What a call to `strike` was given. */
  strike([terms, buySlips, sellSlips]: xdr.ScVal[]) {
    if (!terms || !buySlips || !sellSlips) throw new Error("that is not a strike");
    return {
      terms: decode.terms(terms),
      buySlips: readTriple(spec.scValToNative<Slips>(buySlips, udt("Slips"))),
      sellSlips: readTriple(spec.scValToNative<Slips>(sellSlips, udt("Slips"))),
    };
  },
  mandate(id: number, value: xdr.ScVal): Mandate {
    const raw = spec.scValToNative<RawMandate>(value, udt("Mandate"));
    return {
      id,
      owner: raw.owner,
      agent: raw.agent,
      side: raw.side.tag === "Buy" ? "buy" : "sell",
      table: readTable(raw.table),
      seals: readTriple(raw.seals),
      onlyWith: raw.only_with ?? undefined,
      expiresAt: Number(raw.expires_at),
      state: readMandateState(raw.state),
    };
  },
  bargain(id: number, value: xdr.ScVal): Bargain {
    const raw = spec.scValToNative<RawBargain>(value, udt("Bargain"));
    return {
      id,
      terms: rawTerms(raw.terms),
      buyer: raw.buyer,
      seller: raw.seller,
      token: raw.token,
      arbiter: raw.arbiter ?? undefined,
      price: raw.price,
      deposit: raw.deposit,
      held: raw.held,
      struckAt: Number(raw.struck_at),
      dueAt: Number(raw.due_at),
      inspectSecs: Number(raw.inspect_secs),
      evidence: readBytes(raw.evidence),
      objection: readBytes(raw.objection),
      state: readBargainState(raw.state),
    };
  },
};

/** The exact call an agent authorizes when it makes an offer: `strike(terms)`. */
export function strikeInvocation(contract: string, terms: Terms): xdr.SorobanAuthorizedInvocation {
  return invocation(contract, "strike", [encode.terms(terms)]);
}

/** The exact call an owner authorizes when they propose a split. */
export function settleInvocation(
  contract: string,
  bargain: number,
  toSeller: bigint,
): xdr.SorobanAuthorizedInvocation {
  return invocation(contract, "settle", encode.idAndAmount(bargain, toSeller));
}

function invocation(contract: string, functionName: string, args: xdr.ScVal[]) {
  return new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({
        contractAddress: new Address(contract).toScAddress(),
        functionName,
        args,
      }),
    ),
    subInvocations: [],
  });
}

/** Names of the functions in the deployed contract, for a sanity check in tests. */
export const functionNames = (): string[] => spec.funcs().map((f) => f.name.toString());

/** Names and codes of the contract's errors, as compiled. */
export const errorCases = (): { code: number; name: string }[] =>
  spec.errorCases().map((c) => ({ code: c.value, name: c.name.toString() }));

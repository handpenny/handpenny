/**
 * Checks a demo's receipt against the ledger, as somebody would who was not
 * there. What the receipt says is never taken as true. The owners' secrets prove
 * themselves: hashing them has to give exactly the seals that are on-chain.
 */
import {
  type Bargain,
  explorerLink,
  firstUnproven,
  formatAmount,
  type Handpenny,
  type Mandate,
  type OwnerSecret,
  type PastCall,
  Refused,
  sameBytes,
  sealsOf,
  secretFromJson,
  type TokenInfo,
  WASM_HASH,
} from "@handpenny/sdk";
import type { Claim, OrderReceipt } from "./receipt.ts";
import { inWords } from "./speaker.ts";

export interface Check {
  ok: boolean;
  /** What was found, in a sentence or two. */
  found: string;
  /** Where to see it for yourself. */
  link?: string;
}

/** The parts of the client that can look things up. */
export type Ledger = Pick<
  Handpenny,
  "network" | "code" | "mandates" | "bargain" | "past" | "token"
>;

/** What the ledger says about one order, before anything is compared. */
interface Facts {
  buy: Mandate;
  sell: Mandate;
  bargain: Bargain;
  token: TokenInfo;
}

const SIDE = { buy: "buyer", sell: "seller" } as const;

const WHAT_HAPPENED: Record<Exclude<Claim["call"], "open" | "strike">, string> = {
  deliver: "The seller said the goods had arrived",
  object: "The buyer objected, which stops the payment",
  accept: "The buyer accepted, which paid the seller",
  settle: "Both owners signed how to split what was held",
};

/** Check the contract's code. The rest means little if it runs something else. */
export async function verifyCode(ledger: Ledger): Promise<Check> {
  const code = await ledger.code();
  const same = code === WASM_HASH;
  return {
    ok: same,
    found: `The contract runs ${same ? "the published code" : "other code"}, SHA-256 ${code}`,
    link: explorerLink(ledger.network, "contract", ledger.network.contract),
  };
}

/** Check everything a receipt says about one order. */
export async function verifyOrder(ledger: Ledger, order: OrderReceipt): Promise<Check[]> {
  const [[buy, sell], bargain, calls] = await Promise.all([
    ledger.mandates([order.buyer.mandate, order.seller.mandate]),
    ledger.bargain(order.bargain),
    Promise.all(order.claims.map(({ hash }) => ledger.past(hash))),
  ]);
  if (!buy || !sell || !bargain) {
    return [{ ok: false, found: "The mandates or the bargain are not on the ledger" }];
  }
  const facts = { buy, sell, bargain, token: await ledger.token(buy.table.token) };
  return [
    opened(secretFromJson(order.buyer.secret), buy, facts),
    opened(secretFromJson(order.seller.secret), sell, facts),
    ...order.claims.map((claim, i) => ({
      ...happened(claim, calls[i], facts, ledger.network.contract),
      link: explorerLink(ledger.network, "tx", claim.hash),
    })),
    ended(order, facts),
  ];
}

/** Do the secrets in the receipt give the seals on-chain? */
function opened(secret: OwnerSecret, mandate: Mandate, { token }: Facts): Check {
  const seals = sealsOf(secret);
  const ok =
    secret.side === mandate.side &&
    sameBytes(seals.price, mandate.seals.price) &&
    sameBytes(seals.deposit, mandate.seals.deposit) &&
    sameBytes(seals.days, mandate.seals.days);
  const { price, deposit, delivery } = inWords(secret.limits, mandate.table.step, token);
  const limits = `${price}, ${deposit} up front, ${delivery}`;
  const who = `Mandate ${mandate.id}: the ${SIDE[mandate.side]}'s seals`;
  return { ok, found: `${who} ${ok ? "open to" : "do not open to"} ${limits}` };
}

/** Did this transaction do what the receipt says it did? */
function happened(
  claim: Claim,
  past: PastCall | undefined,
  facts: Facts,
  contract: string,
): Omit<Check, "link"> {
  if (!past) return { ok: false, found: "There is no such transaction" };
  const time = new Date(past.at * 1000).toISOString().slice(11, 19);
  const say = (ok: boolean, found: string) => ({ ok, found: `${time}  ${found}` });
  if (past.contract !== contract || past.method !== claim.call) {
    return say(false, `This was a call to ${past.method}, not to ${claim.call}`);
  }
  const { buy, sell, bargain } = facts;
  if (claim.call === "strike") return struck(claim, past, facts, say);
  if (claim.call === "open") {
    const mandate = [buy, sell].find(({ owner }) => owner === past.args[0]);
    if (!mandate) return say(false, "Somebody else opened a mandate");
    return say(past.worked, `The ${SIDE[mandate.side]} put three seals on-chain`);
  }
  const ours = past.worked && past.args[0] === bargain.id;
  return say(ours, ours ? WHAT_HAPPENED[claim.call] : "This is about another bargain, or failed");
}

/** A strike that worked has to fit both seals. One that was refused has to break the one it names. */
function struck(
  claim: Claim,
  { worked, error, strike }: PastCall,
  { buy, sell, token }: Facts,
  say: (ok: boolean, found: string) => Omit<Check, "link">,
): Omit<Check, "link"> {
  if (!strike || strike.terms.buy !== buy.id || strike.terms.sell !== sell.id) {
    return say(false, "This was a strike between other mandates");
  }
  const { terms, slips, signedBy } = strike;
  const { price, deposit, delivery } = inWords(terms, buy.table.step, token);
  if (!signedBy.includes(buy.agent) || !signedBy.includes(sell.agent)) {
    return say(false, `${price} was not signed by both agents`);
  }
  // The same test the contract makes, in the same order.
  const broken =
    unproven(buy, firstUnproven("buy", buy.seals, slips.buy, terms)) ??
    unproven(sell, firstUnproven("sell", sell.seals, slips.sell, terms));

  if (claim.refused === undefined) {
    const numbers = `${price}, ${deposit} up front, ${delivery}`;
    return say(worked && !broken, `Struck at ${numbers}. Every slip fits its seal`);
  }
  // Servers forget the contract's own words after about a week.
  const answer = error instanceof Refused ? error.reason : broken;
  const ok = !worked && broken === claim.refused && answer === claim.refused;
  const why = answer ? `Refused, ${answer}: the slip does not prove it` : "It was not refused";
  return say(ok, `${price}, signed with both agents' keys. ${why}`);
}

const FIELD_NAMES = { price: "Price", deposit: "Deposit", days: "Days" } as const;

/** The contract's name for a slip that does not fit, such as "BuyerPrice". */
function unproven({ side }: Mandate, field: keyof typeof FIELD_NAMES | undefined) {
  return field && (`${side === "buy" ? "Buyer" : "Seller"}${FIELD_NAMES[field]}` as const);
}

/** Where the money is now. */
function ended({ ending }: OrderReceipt, { bargain, token }: Facts): Check {
  const money = (units: bigint) => `${formatAmount(units, token.decimals)} ${token.symbol}`;
  const { id, state, price, deposit, held } = bargain;
  const ok = state.kind === ending && held === 0n;
  const later = price - deposit;
  const name = `Bargain ${id}`;
  if (state.kind === "paid") {
    const parts = `${money(deposit)} at the handshake and ${money(later)} later`;
    return { ok, found: `${name} is paid: ${parts}. The contract holds nothing for it` };
  }
  if (state.kind === "split") {
    const parts = `${money(state.toSeller)} to the seller, ${money(later - state.toSeller)} back to the buyer`;
    return { ok, found: `${name} is split: ${parts}. The contract holds nothing for it` };
  }
  return { ok, found: `${name} is ${state.kind}` };
}

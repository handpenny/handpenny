/**
 * What a thief could do with everything the buyer's agent has.
 *
 * They have its key, so their signature is good. They have its slips, so
 * anything inside today's authority is proven. For anything past it they have
 * nothing better than a guess. The accomplice on the other side can be anyone.
 */
import {
  Authority,
  type AuthSigner,
  type Handpenny,
  type Numbers,
  type Offer,
  type OwnerSecret,
  Refused,
  type Side,
  type Slips,
  sealLimits,
} from "@handpenny/sdk";
import { inside, type Verdict } from "./state.ts";

export interface Stolen {
  agent: AuthSigner;
  /** The buyer's secret stays here. It is only used to make the slips the agent already had. */
  secret: OwnerSecret;
  edge: Numbers;
  buy: number;
  sell: number;
}

/** Slips for these numbers from someone who does not know the seeds. */
const guess = (side: Side, numbers: Numbers) =>
  Authority.grant(sealLimits(side, numbers).secret, numbers);

/** The real slip for each number the agent's authority covers, and a guess for the others. */
export function bestSlips({ secret, edge }: Stolen, numbers: Numbers, guesses: Slips): Slips {
  const known = {
    price: Math.min(edge.price, numbers.price),
    deposit: Math.min(edge.deposit, numbers.deposit),
    days: Math.min(edge.days, numbers.days),
  };
  const real = Authority.grant(secret, edge).slipsFor(known);
  const best = (field: keyof Numbers) =>
    known[field] === numbers[field] ? real[field] : guesses[field];
  return { price: best("price"), deposit: best("deposit"), days: best("days") };
}

/** Sign the numbers with the stolen key, and ask the contract if it would strike them. */
export async function hack(
  handpenny: Handpenny,
  stolen: Stolen,
  accomplice: string,
  numbers: Numbers,
): Promise<Verdict> {
  // No need to ask. The owner allowed this much, so a thief gets it too. And the
  // contract's answer could give away where the seller's limit is.
  if (inside(numbers, stolen.edge)) return { allowed: true };

  const { ledger } = await handpenny.clock();
  const terms = { buy: stolen.buy, sell: stolen.sell, ...numbers };
  const signed = await handpenny.offer(stolen.agent, terms, guess("buy", numbers), ledger + 20);
  const offer: Offer = { ...signed, slips: bestSlips(stolen, numbers, signed.slips) };
  try {
    await handpenny.rehearse(accomplice, offer, guess("sell", numbers));
    return { allowed: true };
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    const within = inside(numbers, stolen.secret.limits);
    return { allowed: false, message: error.message, code: error.code, name: error.reason, within };
  }
}

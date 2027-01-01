/**
 * What a thief could do with everything the buyer's agent has.
 *
 * They have its key, so their signature is good. They have its slips, so
 * anything inside today's authority is proven. For anything past it they have
 * nothing better than a guess. The seller is in on it, and takes whatever they
 * sign, so the attempt ends up on the ledger.
 */
import type { Owner } from "@handpenny/agent";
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
  /** The thief does not get this. It makes the slips the agent already had. */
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

/** Sign the numbers with the stolen key, and have the seller's agent strike them. */
export async function hack(
  handpenny: Handpenny,
  stolen: Stolen,
  seller: Pick<Owner, "agent" | "secret">,
  numbers: Numbers,
): Promise<Verdict> {
  // No need to ask. The owner allowed this much, so a thief gets it too. And the
  // contract's answer could give away where the seller's limit is.
  if (inside(numbers, stolen.edge)) return { allowed: true };

  const { ledger } = await handpenny.clock();
  const sign = (wanted: Numbers, authority: Authority) => {
    const terms = { buy: stolen.buy, sell: stolen.sell, ...wanted };
    return handpenny.offer(stolen.agent, terms, authority, ledger + 20);
  };
  const signed = await sign(numbers, guess("buy", numbers));
  const offer: Offer = { ...signed, slips: bestSlips(stolen, numbers, signed.slips) };
  // The contract looks at the buyer's seals first, so these never matter.
  const taking = guess("sell", numbers);
  const { agent, secret } = seller;
  const meeting = secret.limits;
  try {
    if (inside(meeting, stolen.secret.limits)) {
      // A transaction has to list what it will touch, and a refusal comes too
      // early to find out. A bargain both owners would strike has the same list.
      const like = {
        offer: await sign(meeting, Authority.grant(stolen.secret, meeting)),
        authority: Authority.grant(secret, meeting),
      };
      await handpenny.strikeAnyway(agent, offer, taking, like);
    } else {
      await handpenny.rehearse(agent.address, offer, taking);
    }
    return { allowed: true };
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    const { message, code, reason: name, hash } = error;
    const within = inside(numbers, stolen.secret.limits);
    return { allowed: false, message, code, name, within, ...(hash && { hash }) };
  }
}

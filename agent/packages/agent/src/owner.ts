/**
 * The owner's side of an agent. It holds the sealed limits and runs wherever the
 * owner does, not where the agent does. The agent gets slips for a modest
 * authority first and has to ask for more.
 */
import { Authority, type Numbers, type OwnerSecret } from "@handpenny/sdk";

/** What an agent tells its owner when it is stuck. */
export interface Request {
  /** What the other side wants now. */
  theirs: Numbers;
  /** How far the agent may go today. */
  edge: Numbers;
  /** Offers the agent has left. */
  left: number;
}

/** Returns more authority, or nothing if the owner says no. */
export type AskOwner = (request: Request) => Promise<Authority | undefined>;

/** Part of the way from `hope` to `limit`, rounded towards the hope. */
function along(hope: Numbers, limit: Numbers, share: number): Numbers {
  const at = (f: keyof Numbers) => hope[f] + Math.trunc((limit[f] - hope[f]) * share);
  return { price: at("price"), deposit: at("deposit"), days: at("days") };
}

/**
 * An owner who releases their limit in stages, one each time the agent asks.
 * `first` goes to the agent at the start.
 */
export function inStages(
  secret: OwnerSecret,
  hope: Numbers,
  shares: readonly number[] = [0.5, 0.8, 1],
): { first: Authority; ask: AskOwner } {
  const stages = shares.map((share) => Authority.grant(secret, along(hope, secret.limits, share)));
  const [first, ...later] = stages;
  if (!first) throw new Error("an owner has to allow something");
  return { first, ask: async () => later.shift() };
}

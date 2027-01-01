/**
 * A seat file: what an owner gives an agent so it can haggle for them. The web
 * app writes one. It holds the agent's key and today's authority, never the
 * owner's limits.
 */
import {
  type Authority,
  decodeAuthority,
  encodeAuthority,
  type Handpenny,
  hashText,
  keypairSigner,
  type Mandate,
  sameBytes,
  sameTable,
} from "@handpenny/sdk";
import { Keypair } from "@stellar/stellar-sdk";
import { z } from "zod";
import type { Chain, Seat } from "./negotiator.ts";
import type { Plan } from "./strategy.ts";

const care = z.number().min(0);

const seatSchema = z.object({
  /** Which mandate this seat is for. */
  mandate: z.number().int().positive(),
  /** The agent's secret key. Can be left out and given as HANDPENNY_AGENT_KEY. */
  agentKey: z.string().startsWith("S").optional(),
  /** An authority code from the owner. */
  authority: z.string().min(1),
  plan: z.object({
    hope: z.object({
      price: z.number().int().min(1).max(10_000),
      deposit: z.number().int().min(0).max(100),
      days: z.number().int().min(0).max(365),
    }),
    care: z.object({ price: care, deposit: care, days: care }),
    rounds: z.number().int().min(2).max(50),
    pace: z.enum(["firm", "steady", "eager"]),
  }),
  /** The written description of the goods, exactly as it was hashed. */
  brief: z.string().optional(),
});

export type SeatFile = z.infer<typeof seatSchema>;

/** Write the file that `takeSeat` reads. */
export function seatFile(seat: {
  mandate: Mandate;
  agentKey: string;
  authority: Authority;
  plan: Plan;
  brief: string;
}): SeatFile {
  return { ...seat, mandate: seat.mandate.id, authority: encodeAuthority(seat.authority) };
}

/** Everything an agent needs, except who it is facing and how it talks. */
export type OpenSeat = Omit<Seat, "chain" | "theirs" | "speaker" | "askOwner"> & {
  chain: Chain & Pick<Handpenny, "mandate">;
};

/** Check a seat file against the chain. Says plainly what is wrong with it. */
export async function takeSeat(
  file: unknown,
  chain: OpenSeat["chain"] & Pick<Handpenny, "token">,
  key?: string,
): Promise<OpenSeat> {
  const parsed = seatSchema.safeParse(file);
  if (!parsed.success) throw new Error(`this is not a seat file\n${z.prettifyError(parsed.error)}`);
  const { mandate, agentKey = key, authority: code, plan, brief } = parsed.data;
  if (!agentKey)
    throw new Error("the seat file has no agentKey, and HANDPENNY_AGENT_KEY is not set");
  const signer = keypairSigner(Keypair.fromSecret(agentKey));

  const mine = await chain.mandate(mandate);
  if (!mine) throw new Error(`there is no mandate ${mandate} on ${chain.network.name}`);
  if (mine.agent !== signer.address) throw new Error(`mandate ${mandate} names another agent`);
  if (mine.state.kind !== "open") throw new Error(`mandate ${mandate} is ${mine.state.kind}`);
  if (brief !== undefined && !sameBytes(hashText(brief), mine.table.brief)) {
    throw new Error("the brief in the seat file is not the one on-chain");
  }
  const authority = decodeAuthority(code, mine.seals);
  if (authority.side !== mine.side) throw new Error("the authority is for the other side");
  const token = await chain.token(mine.table.token);
  return { chain, signer, mine, authority, plan, token, ...(brief === undefined ? {} : { brief }) };
}

/** Read the other side's mandate, and check that the two can bargain at all. */
export async function findPartner(
  { chain, mine }: Pick<OpenSeat, "chain" | "mine">,
  id: number,
): Promise<Mandate> {
  const theirs = await chain.mandate(id);
  if (!theirs) throw new Error(`there is no mandate ${id}`);
  if (theirs.side === mine.side) throw new Error(`mandate ${id} is on the same side as ours`);
  if (theirs.state.kind !== "open") throw new Error(`mandate ${id} is ${theirs.state.kind}`);
  if (!sameTable(mine.table, theirs.table)) {
    throw new Error(`mandate ${id} is for other goods, another token or other rules`);
  }
  const weMay = mine.onlyWith === undefined || mine.onlyWith === theirs.owner;
  const theyMay = theirs.onlyWith === undefined || theirs.onlyWith === mine.owner;
  if (!weMay || !theyMay) throw new Error(`mandate ${id} and ours are not meant for each other`);
  return theirs;
}

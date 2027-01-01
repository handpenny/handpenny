/** `handpenny serve`, `handpenny haggle` and `handpenny mcp`: one agent, with the other side elsewhere. */
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import {
  decodeAuthority,
  decodeOffer,
  explorerLink,
  type Handpenny,
  type Numbers,
} from "@handpenny/sdk";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { mcpServer } from "../mcp.ts";
import { type Inside, Negotiator, type Turn } from "../negotiator.ts";
import type { AskOwner } from "../owner.ts";
import { findPartner, type OpenSeat, takeSeat } from "../seat.ts";
import { haggleServer } from "../server.ts";
import { inWords, type Speaker } from "../speaker.ts";
import { greet, haggleAt } from "../wire.ts";
import { dim, line, strong } from "./print.ts";

async function sit(handpenny: Handpenny, path: string): Promise<OpenSeat> {
  const file: unknown = JSON.parse(await readFile(path, "utf8"));
  return takeSeat(file, handpenny, process.env.HANDPENNY_AGENT_KEY);
}

const words = ({ mine, token }: OpenSeat, numbers: Numbers) => {
  const { price, deposit, delivery } = inWords(numbers, mine.table.step, token);
  return `${price}, ${deposit} up front, ${delivery}`;
};

/** Print one turn, and what our own agent was thinking if it is ours. */
function show(seat: OpenSeat, who: string, turn: Turn, inside?: Inside): void {
  line(`${strong(who.padEnd(6))}  ${turn.text}`);
  if (turn.offer) line(dim(`        signed offer: ${words(seat, decodeOffer(turn.offer).terms)}`));
  if (inside?.replaced) line(dim(`        (the guard replaced its words: ${inside.replaced})`));
  if (!turn.struck) return;
  line();
  line(strong(`Bargain ${turn.struck.bargain} struck.`));
  line(`  ${explorerLink(seat.chain.network, "tx", turn.struck.hash)}`);
}

export async function serve(
  handpenny: Handpenny,
  path: string,
  port: number,
  speaker: Speaker,
): Promise<void> {
  const seat = await sit(handpenny, path);
  const server = haggleServer({
    seat,
    speaker,
    onStep(partner, { turn, inside }) {
      try {
        show(seat, inside ? "Us" : `#${partner}`, turn, inside);
      } catch {
        // They sent an offer that cannot be read. The agent has told them so.
      }
    },
    onError: (error) => line(dim(`(something broke: ${(error as Error).message})`)),
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(port, resolve);
  });
  line(strong(`The agent for mandate ${seat.mine.id} is at http://localhost:${port}`));
  line(dim(`It ${seat.mine.side}s, and speaks with ${speaker.name}. Press Ctrl+C to stop.`));
  line();
}

/** Let the person at the keyboard answer for the owner. */
const askAtKeyboard =
  (seat: OpenSeat): AskOwner =>
  async ({ theirs, edge, left }) => {
    line();
    line(strong("Your agent needs more room."));
    line(`  They want:    ${words(seat, theirs)}`);
    line(`  It may go to: ${words(seat, edge)}`);
    line(`  Offers left:  ${left}`);
    const keyboard = createInterface({ input: process.stdin, output: process.stdout });
    try {
      for (;;) {
        const code = (await keyboard.question("  Authority code, or Enter to say no: ")).trim();
        if (code === "") return undefined;
        try {
          return decodeAuthority(code, seat.mine.seals);
        } catch (error) {
          line(`  ${(error as Error).message}`);
        }
      }
    } finally {
      keyboard.close();
      line();
    }
  };

export async function haggle(
  handpenny: Handpenny,
  path: string,
  url: string,
  speaker: Speaker,
): Promise<void> {
  const [seat, hello] = await Promise.all([sit(handpenny, path), greet(url)]);
  if (hello.contract !== seat.chain.network.contract) {
    throw new Error(`${url} uses another contract or network`);
  }
  const theirs = await findPartner(seat, hello.mandate);
  const negotiator = new Negotiator({
    ...seat,
    theirs,
    speaker,
    ...(process.stdin.isTTY ? { askOwner: askAtKeyboard(seat) } : {}),
  });
  line(dim(`Mandate ${seat.mine.id} and mandate ${theirs.id} sit down. ${hello.brief ?? ""}`));
  line();
  for await (const said of haggleAt(url, negotiator, seat.mine.id)) {
    if (said.by === "us") show(seat, "Us", said.step.turn, said.step.inside);
    else show(seat, "Them", said.turn);
  }
}

/** Nothing may be printed here: standard output carries the protocol. */
export async function mcp(handpenny: Handpenny, path: string): Promise<void> {
  await mcpServer(await sit(handpenny, path)).connect(new StdioServerTransport());
}

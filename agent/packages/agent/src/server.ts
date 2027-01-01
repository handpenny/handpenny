/**
 * An agent that stands at a URL and haggles with whoever comes.
 *
 *   GET  /           which mandate it speaks for, and the goods in words
 *   POST /turn       { mandate, turn } in, { turn } out
 *   POST /authority  { code }, more room from the owner
 *
 * There are no passwords. A talk starts with an offer signed by the other
 * mandate's agent, and an authority code only works if it fits the seal
 * on-chain, which nobody but the owner can arrange.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { decodeAuthority, type Mandate } from "@handpenny/sdk";
import { z } from "zod";
import { type Inside, Negotiator, offerIn, type Turn } from "./negotiator.ts";
import { findPartner, type OpenSeat } from "./seat.ts";
import type { Speaker } from "./speaker.ts";
import { turnSchema } from "./wire.ts";

/** Largest request body to read. */
const MAX_BODY = 16 * 1024;
/** Talks to keep in memory. The oldest goes first. */
const MAX_TALKS = 200;

const turnBody = z.object({ mandate: z.number().int().positive(), turn: turnSchema });
const authorityBody = z.object({ code: z.string().max(500) });

/** Something the caller got wrong, with the HTTP status that says so. */
class Problem extends Error {
  readonly status: number;
  constructor(status: number, error: unknown) {
    super(error instanceof Error ? error.message : String(error));
    this.status = status;
  }
}

export interface ServerOptions {
  seat: OpenSeat;
  speaker: Speaker;
  /** Hears everything said, and what the agent was thinking. For the owner's eyes only. */
  onStep?: (partner: number, step: { turn: Turn; inside?: Inside }) => void;
  /** Hears about anything that broke on this side. */
  onError?: (error: unknown) => void;
}

interface Talk {
  theirs: Mandate;
  negotiator: Negotiator;
}

export function haggleServer({ seat, speaker, onStep, onError }: ServerOptions): Server {
  const { chain, mine } = seat;
  const talks = new Map<number, Talk>();
  let { authority } = seat;

  /** One thing at a time with each partner. */
  const queues = new Map<number, Promise<unknown>>();
  function inOrder<T>(partner: number, work: () => Promise<T>): Promise<T> {
    const job = (queues.get(partner) ?? Promise.resolve()).then(work);
    const settled = job
      .catch(() => undefined)
      .then(() => {
        if (queues.get(partner) === settled) queues.delete(partner);
      });
    queues.set(partner, settled);
    return job;
  }

  async function answer(partner: number, turn: Turn): Promise<Turn> {
    // Anyone could say this, so it changes nothing. The chain knows what was struck.
    if (turn.struck || turn.walked) {
      onStep?.(partner, { turn });
      return { text: "Thank you." };
    }
    const now = await chain.mandate(mine.id);
    if (now?.state.kind !== "open") throw new Problem(410, "this is no longer on the table");

    const known = talks.get(partner);
    if (known?.negotiator.over) throw new Problem(410, "we have finished talking");
    const theirs =
      known?.theirs ??
      (await findPartner(seat, partner).catch((error: unknown) => {
        throw new Problem(409, error);
      }));
    // Anyone can say they are mandate 7. Only its agent can sign for it.
    try {
      offerIn(turn, { chain, mine, theirs }, await chain.clock());
    } catch (error) {
      throw new Problem(400, error);
    }
    const talk = known ?? {
      theirs,
      negotiator: new Negotiator({ ...seat, authority, theirs, speaker }),
    };
    if (!known) {
      talks.set(partner, talk);
      const [oldest] = talks.keys();
      if (talks.size > MAX_TALKS && oldest !== undefined) talks.delete(oldest);
    }
    onStep?.(partner, { turn });
    const step = await talk.negotiator.next(turn);
    onStep?.(partner, step);
    return step.turn;
  }

  async function route(request: IncomingMessage): Promise<object> {
    const { pathname } = new URL(request.url ?? "/", "http://agent");
    const where = `${request.method} ${pathname}`;
    switch (where) {
      case "GET /": {
        const { name, contract } = chain.network;
        return {
          handpenny: 1,
          network: name,
          contract,
          mandate: mine.id,
          side: mine.side,
          brief: seat.brief,
        };
      }
      case "POST /turn": {
        const { mandate, turn } = await read(request, turnBody);
        return { turn: await inOrder(mandate, () => answer(mandate, turn)) };
      }
      case "POST /authority": {
        const { code } = await read(request, authorityBody);
        try {
          authority = authority.raise(decodeAuthority(code, mine.seals));
        } catch (error) {
          throw new Problem(400, error);
        }
        for (const { negotiator } of talks.values()) negotiator.raise(authority);
        return { ok: true };
      }
      default:
        throw new Problem(404, `there is nothing at ${where}`);
    }
  }

  return createServer((request, response) => {
    // The other side may be a web page, so let any site call this.
    response.setHeader("access-control-allow-origin", "*");
    response.setHeader("access-control-allow-headers", "content-type");
    if (request.method === "OPTIONS") {
      response.writeHead(204).end();
      return;
    }
    route(request).then(
      (reply) => send(response, 200, reply),
      (error: unknown) => {
        if (error instanceof Problem) return send(response, error.status, { error: error.message });
        onError?.(error);
        send(response, 500, { error: "something went wrong on this side" });
      },
    );
  });
}

function send(response: ServerResponse, status: number, value: object): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(value));
}

async function read<T>(request: IncomingMessage, schema: z.ZodType<T>): Promise<T> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Problem(413, "that message is too long");
    chunks.push(chunk);
  }
  let json: unknown;
  try {
    json = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Problem(400, "that is not JSON");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new Problem(400, z.prettifyError(parsed.error));
  return parsed.data;
}

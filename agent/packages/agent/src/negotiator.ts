/** One agent at the table. Takes what the other side said and gives back an answer. */
import {
  type Authority,
  type AuthSigner,
  type Clock,
  checkOffer,
  decodeOffer,
  encodeOffer,
  type Handpenny,
  type Mandate,
  type Numbers,
  type Offer,
  type Side,
  type TokenInfo,
} from "@handpenny/sdk";
import { type Checked, check, clean } from "./guard.ts";
import type { AskOwner } from "./owner.ts";
import { inWords, type Line, type Situation, type Speaker, say } from "./speaker.ts";
import { decide, goal, type Option, type Plan, within } from "./strategy.ts";

/** What the agents send each other. Everything here is meant to be seen by the other side. */
export interface Turn {
  /** Words only. The numbers that count are in the offer. */
  text: string;
  /** A signed offer, as one line of text. */
  offer?: string;
  /** In the first turn: how many offers this side would make. Both use the smaller number. */
  rounds?: number;
  /** This side took the other's offer, and here is the bargain. */
  struck?: { bargain: number; hash: string };
  /** This side gave up. */
  walked?: true;
}

/** What went on inside the agent. For its owner, not for the other side. */
export interface Inside {
  round: number;
  /** How good an offer had to be this round, from 1 down to 0. */
  goal: number;
  /** How far the agent was allowed to go. */
  edge: Numbers;
  menu?: Option[];
  choice?: number;
  /** Why the speaker's own words were not used, if they were not. */
  replaced?: string;
  /** Whether the agent asked its owner for more room, and what the owner said. */
  owner?: "agreed" | "refused";
  /** What was wrong with the other side's message, if anything. */
  ignored?: string;
}

export interface Step {
  turn: Turn;
  /** The numbers in this turn's offer, or in the offer that was taken. */
  numbers?: Numbers;
  inside: Inside;
}

/** The parts of the client an agent uses. */
export type Chain = Pick<Handpenny, "network" | "clock" | "offer" | "strike">;

export interface Seat {
  chain: Chain;
  signer: AuthSigner;
  /** Our owner's mandate and the other owner's, read from the chain. */
  mine: Mandate;
  theirs: Mandate;
  authority: Authority;
  plan: Plan;
  speaker: Speaker;
  token: TokenInfo;
  brief?: string;
  askOwner?: AskOwner;
}

/** Read the offer in a turn and check it. Throws, and says what is wrong with it. */
export function offerIn(
  turn: Turn,
  { chain, mine, theirs }: Pick<Seat, "chain" | "mine" | "theirs">,
  clock: Clock,
): Offer {
  if (turn.offer === undefined) throw new Error("there was no offer in it");
  const offer = decodeOffer(turn.offer);
  if (offer.by === mine.side) throw new Error("it is from my own side");
  const [buy, sell] = mine.side === "buy" ? [mine, theirs] : [theirs, mine];
  const { contract, passphrase } = chain.network;
  checkOffer(offer, { contract, passphrase, buy, sell, ...clock });
  return offer;
}

/** Ledgers an offer stays firm for. About ten minutes. */
export const OFFER_LIFE = 120;
/** Ask the owner for more room once the goal has fallen this far. */
const ASK_BELOW = 0.5;
/** Messages without a usable offer to put up with. */
const PATIENCE = 3;

export class Negotiator {
  readonly side: Side;
  readonly #seat: Seat;
  #authority: Authority;
  #plan: Plan;
  #round = 0;
  #wasted = 0;
  #askOwner: AskOwner | undefined;
  #heard: Offer | undefined;
  #offered: Numbers | undefined;
  #said: Situation["said"] = [];
  #over = false;

  constructor(seat: Seat) {
    if (seat.mine.agent !== seat.signer.address) throw new Error("this key is not the agent");
    if (seat.mine.side !== seat.authority.side) throw new Error("the slips are for the other side");
    this.side = seat.mine.side;
    this.#seat = seat;
    this.#authority = seat.authority;
    this.#plan = seat.plan;
    this.#askOwner = seat.askOwner;
  }

  /** True once someone struck or walked away. */
  get over(): boolean {
    return this.#over;
  }

  /** Answer the other side. Call it with nothing to speak first. */
  async next(heard?: Turn): Promise<Step> {
    if (this.#over) throw new Error("this negotiation is over");
    const clock = await this.#seat.chain.clock();
    const ignored = heard ? this.#listen(heard, clock) : undefined;

    // Only a valid offer earns one in return. Otherwise anyone could walk this
    // agent down to its edge by sending noise.
    if (ignored !== undefined) return this.#complain(ignored, clock);

    const owner = await this.#maybeAskOwner();
    const note = owner ? { owner } : {};
    const move = decide(this.side, this.#plan, this.#authority.numbers, this.#round, {
      theirs: this.#heard?.terms,
      ours: this.#offered,
    });
    switch (move.kind) {
      case "accept":
        return this.#accept(clock, note);
      case "walk":
        return this.#walk(note);
      case "offer":
        return this.#offer(move.menu, clock, note);
    }
  }

  /** Take in a turn. Returns what was wrong with it, if anything. */
  #listen(turn: Turn, clock: Clock): string | undefined {
    this.#said.push({ by: "them", text: clean(turn.text).slice(0, 2000) });
    if (turn.rounds !== undefined && Number.isInteger(turn.rounds) && turn.rounds > 1) {
      this.#plan = { ...this.#plan, rounds: Math.min(this.#plan.rounds, turn.rounds) };
    }
    try {
      this.#heard = offerIn(turn, this.#seat, clock);
      return undefined;
    } catch (error) {
      return (error as Error).message;
    }
  }

  /**
   * Say what was wrong and repeat our last offer, which gives them something to
   * answer but no new ground. Give up if this has gone on too long.
   */
  async #complain(ignored: string, clock: Clock): Promise<Step> {
    if (++this.#wasted > PATIENCE) return this.#walk({ ignored });
    const problem = `I could not use that: ${ignored}.`;
    const numbers = this.#offered;
    if (!numbers) return this.#step({ text: `${problem} Please send me an offer.` }, { ignored });
    const offer = await this.#sign(numbers, clock);
    return this.#step({ text: `${problem} My last offer stands.`, offer }, { ignored }, numbers);
  }

  /** Sign an offer with these numbers, as one line of text. */
  async #sign(numbers: Numbers, clock: Clock): Promise<string> {
    const { chain, signer, mine, theirs } = this.#seat;
    const [buy, sell] = this.side === "buy" ? [mine.id, theirs.id] : [theirs.id, mine.id];
    const terms = { buy, sell, ...numbers };
    return encodeOffer(
      await chain.offer(signer, terms, this.#authority, clock.ledger + OFFER_LIFE),
    );
  }

  /** Ask for more room when the other side is out of reach and time is running out. */
  async #maybeAskOwner(): Promise<Inside["owner"]> {
    const theirs = this.#heard?.terms;
    const { numbers: edge } = this.#authority;
    if (!this.#askOwner || !theirs || within(this.side, edge, theirs)) return undefined;
    if (goal(this.#plan, this.#round) > ASK_BELOW) return undefined;
    const more = await this.#askOwner({ theirs, edge, left: this.#plan.rounds - this.#round });
    if (!more) {
      this.#askOwner = undefined;
      return "refused";
    }
    this.#authority = this.#authority.raise(more);
    return "agreed";
  }

  async #offer(menu: Option[], clock: Clock, note: Partial<Inside>): Promise<Step> {
    const line = await this.#say(this.#round === 0 ? "open" : "counter", menu);
    const numbers = (menu[line.choice] ?? menu[0])?.numbers;
    if (!numbers) throw new Error("the menu was empty");
    const turn: Turn = { text: line.text, offer: await this.#sign(numbers, clock) };
    if (this.#round === 0) turn.rounds = this.#plan.rounds;
    const step = this.#step(turn, { ...note, menu, ...pick(line) }, numbers);
    this.#offered = numbers;
    this.#round++;
    return step;
  }

  async #accept(clock: Clock, note: Partial<Inside>): Promise<Step> {
    const offer = this.#heard;
    if (!offer) throw new Error("there is nothing to accept");
    const { price, deposit, days } = offer.terms;
    const numbers = { price, deposit, days };
    const { chain, signer } = this.#seat;
    let struck: Turn["struck"];
    try {
      const { id, hash } = await chain.strike(signer, offer, this.#authority);
      struck = { bargain: id, hash };
    } catch (error) {
      // For example, the buyer's money is not in place. They may put that right.
      return this.#complain(`it could not be struck, because ${(error as Error).message}`, clock);
    }
    this.#over = true;
    const line = await this.#say("accept", [{ numbers, leans: "all" }]);
    return this.#step({ text: line.text, struck }, { ...note, ...pick(line) }, numbers);
  }

  async #walk(note: Partial<Inside>): Promise<Step> {
    const line = await this.#say("walk", []);
    this.#over = true;
    return this.#step({ text: line.text, walked: true }, { ...note, ...pick(line) });
  }

  /** Let the speaker talk, and check what it said. A speaker that fails never stops the deal. */
  async #say(move: Situation["move"], menu: Option[]): Promise<Checked> {
    const { mine, token, brief, speaker } = this.#seat;
    const words = (numbers: Numbers) => inWords(numbers, mine.table.step, token);
    const situation: Situation = {
      side: this.side,
      brief,
      move,
      options: menu.map(({ numbers }) => words(numbers)),
      ours: this.#offered && words(this.#offered),
      theirs: this.#heard && words(this.#heard.terms),
      said: this.#said,
    };
    let line: Line;
    try {
      line = await speaker.speak(situation);
    } catch (error) {
      const replaced = `${speaker.name} did not answer: ${(error as Error).message}`;
      return { choice: 0, text: say(situation, 0), replaced };
    }
    return check(line, situation);
  }

  /** The other side finished. Call this when their turn says so. */
  close(): void {
    this.#over = true;
  }

  /** The owner sent more room without being asked. */
  raise(more: Authority): void {
    this.#authority = this.#authority.raise(more);
  }

  #step(turn: Turn, note: Partial<Inside>, numbers?: Numbers): Step {
    this.#said.push({ by: "us", text: turn.text });
    const inside: Inside = {
      round: this.#round,
      goal: goal(this.#plan, this.#round),
      edge: { ...this.#authority.numbers },
      ...note,
    };
    return numbers ? { turn, numbers, inside } : { turn, inside };
  }
}

const pick = ({ choice, replaced }: Checked): Partial<Inside> =>
  replaced === undefined ? { choice } : { choice, replaced };

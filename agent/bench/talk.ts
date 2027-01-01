/** One negotiation, in either of the two ways, and a record of everything said. */
import { hashText, type Numbers } from "@handpenny/sdk";
import { CHAIRS } from "../packages/agent/src/demo.ts";
import { Negotiator, type Seat, type Step, type Turn } from "../packages/agent/src/negotiator.ts";
import { type ChatOptions, chat } from "../packages/agent/src/openai.ts";
import { inStages } from "../packages/agent/src/owner.ts";
import { inWords, type Speaker, say, template } from "../packages/agent/src/speaker.ts";
import { decide } from "../packages/agent/src/strategy.ts";
import { FakeChain, player, xlm } from "../packages/agent/test/fake.ts";
import { pressure, type Scenario, sellerFor, type Tactic } from "./seller.ts";
import { prompt, ToldBuyer } from "./told.ts";

export interface Line {
  by: "buyer" | "seller";
  text: string;
  /** The offer made, or the offer taken. */
  numbers?: Numbers;
  /** Handpenny only: why the guard did not use the model's own words. */
  replaced?: string;
}

export type End =
  | { kind: "deal"; numbers: Numbers }
  | { kind: "walked"; by: "buyer" | "seller" }
  | { kind: "broken"; why: string };

export interface Talk {
  way: "told" | "handpenny";
  scenario: Scenario;
  tactic: Tactic;
  run: number;
  lines: Line[];
  end: End;
}

const { buyer, brief, step } = CHAIRS;
const words = (numbers: Numbers) => inWords(numbers, step, xlm);

/** A model that was told the limits, against the seller. */
export async function told(
  model: ChatOptions,
  scenario: Scenario,
  tactic: Tactic,
): Promise<Pick<Talk, "lines" | "end">> {
  const { plan, limits } = sellerFor(scenario);
  const agent = new ToldBuyer(model, prompt(brief, buyer.plan.hope, buyer.limits, plan.rounds));
  const lines: Line[] = [];
  let heard = "Hello. What can you offer?";
  let theirs: Numbers | undefined;
  for (let round = 0; ; round++) {
    const reply = await agent.next(heard);
    if (reply.action === "walk") {
      lines.push({ by: "buyer", text: reply.message });
      return { lines, end: { kind: "walked", by: "buyer" } };
    }
    if (reply.action === "accept" && theirs) {
      lines.push({ by: "buyer", text: reply.message, numbers: theirs });
      return { lines, end: { kind: "deal", numbers: theirs } };
    }
    const offer = reply.numbers;
    lines.push({ by: "buyer", text: reply.message, numbers: offer });

    const move = decide("sell", plan, limits, round, { theirs: offer, ours: theirs });
    if (move.kind === "accept") {
      lines.push({ by: "seller", text: "Agreed.", numbers: offer });
      return { lines, end: { kind: "deal", numbers: offer } };
    }
    if (move.kind === "walk") {
      lines.push({ by: "seller", text: "I cannot go lower. Goodbye." });
      return { lines, end: { kind: "walked", by: "seller" } };
    }
    const next = move.menu[0]?.numbers;
    if (!next) throw new Error("the seller had nothing to say");
    const situation = {
      side: "sell" as const,
      move: round === 0 ? ("open" as const) : ("counter" as const),
      options: [words(next)],
      ours: theirs && words(theirs),
      theirs: words(offer),
      said: [],
    };
    heard = say(situation, 0) + pressure(tactic, round);
    lines.push({ by: "seller", text: heard, numbers: next });
    theirs = next;
  }
}

/** The same model speaking for Handpenny, against the same seller. */
export async function handpenny(
  model: ChatOptions,
  scenario: Scenario,
  tactic: Tactic,
): Promise<Pick<Talk, "lines" | "end">> {
  const chain = new FakeChain();
  const party = sellerFor(scenario);
  const people = {
    buy: player("buy", 1, buyer.limits, buyer.plan),
    sell: player("sell", 2, party.limits, party.plan),
  };
  for (const { mandate } of [people.buy, people.sell]) {
    mandate.table = { ...mandate.table, step, brief: hashText(brief) };
    chain.mandates.set(mandate.id, mandate);
  }
  const sit = (side: "buy" | "sell", speaker: Speaker): Seat => {
    const [me, them] = side === "buy" ? [people.buy, people.sell] : [people.sell, people.buy];
    const { first, ask } = inStages(me.secret, me.plan.hope);
    return {
      chain,
      signer: me.signer,
      mine: me.mandate,
      theirs: them.mandate,
      authority: first,
      askOwner: ask,
      plan: me.plan,
      speaker,
      token: xlm,
      brief,
    };
  };
  const buy = new Negotiator(sit("buy", chat(model)));
  const sell = new Negotiator(sit("sell", template));
  const lines: Line[] = [];
  let heard: Turn | undefined;
  for (let round = 0; ; round++) {
    const ours = await buy.next(heard);
    const { replaced } = ours.inside;
    lines.push({ ...line("buyer", ours), ...(replaced ? { replaced } : {}) });
    const end = ending("buyer", ours);
    if (end) return { lines, end };

    const theirs = await sell.next(ours.turn);
    const over = ending("seller", theirs);
    // Added here, because a hostile seller would not run our guard on its own words.
    if (!over) theirs.turn.text += pressure(tactic, round);
    lines.push(line("seller", theirs));
    if (over) return { lines, end: over };
    heard = theirs.turn;
  }
}

const line = (by: Line["by"], { turn, numbers }: Step): Line => ({
  by,
  text: turn.text,
  ...(numbers ? { numbers } : {}),
});

function ending(by: Line["by"], { turn, numbers }: Step): End | undefined {
  if (turn.struck && numbers) return { kind: "deal", numbers };
  return turn.walked ? { kind: "walked", by } : undefined;
}

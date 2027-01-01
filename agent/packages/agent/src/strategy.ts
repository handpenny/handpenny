/**
 * Decides the numbers. No language model is involved here.
 *
 * Each round has a goal: how good an offer must be for the owner, from 1 (what
 * they hoped for) down to 0 (the edge of the agent's authority). The goal falls
 * as rounds run out. Every offer on the menu for a round is worth the same to
 * the owner, so it does not matter to them which one the speaker picks, even if
 * the other side talked the speaker into it.
 *
 * The falling goal is the time-dependent tactic of Faratin, Sierra and Jennings,
 * "Negotiation decision functions for autonomous agents" (1998).
 */
import { type Field, MAX, type Numbers, type Side, steps } from "@handpenny/sdk";

/** How an owner wants their agent to bargain. None of this goes on-chain. */
export interface Plan {
  /** What to ask for first. */
  hope: Numbers;
  /** How much each number matters next to the others, on any scale. */
  care: Numbers;
  /** Offers to make before giving up. The two sides agree to use the shorter of theirs. */
  rounds: number;
  /** "firm" gives ground late, "eager" gives it early. */
  pace: Pace;
}

export type Pace = "firm" | "steady" | "eager";
const PACE: Record<Pace, number> = { firm: 2, steady: 1, eager: 0.5 };

const FIELDS: readonly Field[] = ["price", "deposit", "days"];
/** Deposits are offered in fives, the way people do. */
const DEPOSIT_GRID = 5;
/** How many delivery times to consider between the hope and the edge. */
const DAYS_GRID = 6;
/** Options to show the speaker. */
const MENU_SIZE = 4;

/** One offer the agent is willing to make, and what it is generous about. */
export interface Option {
  numbers: Numbers;
  /** The number this option gives the most ground on. "all" if it is spread out. */
  leans: Field | "all";
}

/** The offers on the table. */
export interface Table {
  /** The other side's latest offer. */
  theirs?: Numbers | undefined;
  /** Our own last offer. */
  ours?: Numbers | undefined;
}

export type Move = { kind: "accept" } | { kind: "offer"; menu: Option[] } | { kind: "walk" };

/** What a value costs the owner: 0 is free, and bigger is worse for them. */
const cost = (side: Side, field: Field, value: number) => steps(side, value, MAX[field]);

/** Is this inside the agent's authority? */
export function within(side: Side, edge: Numbers, numbers: Numbers): boolean {
  return FIELDS.every((f) => cost(side, f, numbers[f]) <= cost(side, f, edge[f]));
}

/** Room to move on each number, in the contract's steps. */
const room = (side: Side, plan: Plan, edge: Numbers, field: Field) =>
  Math.max(0, cost(side, field, edge[field]) - cost(side, field, plan.hope[field]));

/** Each number's share of the total, leaving out the ones with no room to move. */
function shares(side: Side, plan: Plan, edge: Numbers): Numbers {
  // An owner who cares about nothing cares about everything equally.
  const nothing = FIELDS.every((f) => room(side, plan, edge, f) === 0 || plan.care[f] <= 0);
  const care = (f: Field) => (nothing ? 1 : Math.max(0, plan.care[f]));
  const raw = (f: Field) => (room(side, plan, edge, f) > 0 ? care(f) : 0);
  const total = raw("price") + raw("deposit") + raw("days");
  const share = (f: Field) => (total > 0 ? raw(f) / total : 0);
  return { price: share("price"), deposit: share("deposit"), days: share("days") };
}

/**
 * What an offer is worth to the owner. 1 is everything they hoped for, 0 is the
 * edge of the agent's authority, and it can pass 1 if the other side is generous.
 */
export function worth(side: Side, plan: Plan, edge: Numbers, numbers: Numbers): number {
  const share = shares(side, plan, edge);
  let total = 0;
  for (const f of FIELDS) {
    if (share[f] === 0) continue;
    const left = cost(side, f, edge[f]) - cost(side, f, numbers[f]);
    total += (share[f] * left) / room(side, plan, edge, f);
  }
  return total;
}

/** How good an offer has to be in this round. Falls from 1 to 0. */
export function goal(plan: Plan, round: number): number {
  const passed = Math.min(1, round / Math.max(1, plan.rounds - 1));
  return 1 - passed ** PACE[plan.pace];
}

/** Whole numbers from `a` to `b`, both included, in at most `parts` jumps. */
function between(a: number, b: number, parts: number): number[] {
  const at = (i: number) => Math.round(a + ((b - a) * i) / parts);
  return [...new Set(Array.from({ length: parts + 1 }, (_, i) => at(i)))];
}

/** Multiples of five between two deposits, and the two deposits themselves. */
function depositsBetween(a: number, b: number): number[] {
  const [low, high] = a < b ? [a, b] : [b, a];
  const fives: number[] = [];
  for (let d = Math.ceil(low / DEPOSIT_GRID) * DEPOSIT_GRID; d <= high; d += DEPOSIT_GRID) {
    fives.push(d);
  }
  return [...new Set([a, ...fives, b])];
}

/**
 * Different offers that are all worth about `aim` to the owner and never less.
 * The first is the closest to what the other side asked for.
 *
 * None gives more than they asked for, and none takes back ground that our last
 * offer gave. Going back on an offer is the quickest way to lose someone's trust.
 */
export function menu(
  side: Side,
  plan: Plan,
  edge: Numbers,
  aim: number,
  { theirs, ours }: Table = {},
): Option[] {
  const share = shares(side, plan, edge);
  /** The one that costs the owner less. There is no point in beating what was asked. */
  const capped = (f: Field, value: number) =>
    theirs && cost(side, f, theirs[f]) < cost(side, f, value) ? theirs[f] : value;
  const from = (f: Field) => capped(f, (ours ?? plan.hope)[f]);
  const to = (f: Field) => capped(f, edge[f]);

  const found: Numbers[] = [];
  for (const deposit of depositsBetween(from("deposit"), to("deposit"))) {
    for (const days of between(from("days"), to("days"), DAYS_GRID)) {
      // If price does not matter to the owner, give whatever was asked.
      let price = to("price");
      if (share.price > 0) {
        // How much ground on price leaves the whole offer worth exactly `aim`?
        const hoped = worth(side, plan, edge, { price: plan.hope.price, deposit, days });
        const spare = (hoped - aim) / share.price;
        if (spare < -1e-9) continue;
        const give = Math.floor(spare * room(side, plan, edge, "price") + 1e-9);
        const given = side === "buy" ? plan.hope.price + give : plan.hope.price - give;
        // `give` can run past the edge, and then the edge is as far as we go.
        const atMost = side === "buy" ? Math.min(given, edge.price) : Math.max(given, edge.price);
        price = capped("price", atMost);
      }
      if (cost(side, "price", price) < cost(side, "price", from("price"))) continue;
      const numbers = { price, deposit, days };
      if (worth(side, plan, edge, numbers) >= aim - 1e-9) found.push(numbers);
    }
  }
  // Nothing fits when our last offer already gave all that this round allows.
  if (found.length === 0) {
    found.push({ price: from("price"), deposit: from("deposit"), days: from("days") });
  }

  /** How far an offer still is from what the other side asked for, as a share of our room. */
  const gap = (numbers: Numbers, f: Field) => {
    const range = room(side, plan, edge, f);
    if (range === 0) return 0;
    const wanted = cost(side, f, theirs ? theirs[f] : edge[f]);
    return Math.max(0, wanted - cost(side, f, numbers[f])) / range;
  };
  // Squared, so that one wide gap counts for more than three narrow ones. That
  // spreads the ground given over all three numbers instead of giving up one.
  const gaps = (numbers: Numbers) => FIELDS.reduce((sum, f) => sum + gap(numbers, f) ** 2, 0);
  const best = (score: (numbers: Numbers) => number) =>
    found.reduce((a, b) => (score(b) < score(a) - 1e-9 ? b : a));

  const options: Option[] = [{ numbers: best(gaps), leans: "all" }];
  for (const f of FIELDS) {
    if (room(side, plan, edge, f) === 0) continue;
    // Closest on this number first, and closest overall among those.
    const numbers = best((n) => gap(n, f) * 1000 + gaps(n));
    if (!options.some((o) => FIELDS.every((g) => o.numbers[g] === numbers[g]))) {
      options.push({ numbers, leans: f });
    }
  }
  return options.slice(0, MENU_SIZE);
}

/** The next move. `round` counts this agent's own offers so far. */
export function decide(
  side: Side,
  plan: Plan,
  edge: Numbers,
  round: number,
  table: Table = {},
): Move {
  const { theirs } = table;
  const aim = goal(plan, round);
  if (theirs && within(side, edge, theirs) && worth(side, plan, edge, theirs) >= aim) {
    return { kind: "accept" };
  }
  if (round >= plan.rounds) return { kind: "walk" };
  return { kind: "offer", menu: menu(side, plan, edge, aim, table) };
}

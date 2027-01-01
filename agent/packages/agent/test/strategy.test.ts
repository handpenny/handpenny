import type { Numbers, Side } from "@handpenny/sdk";
import { describe, expect, it } from "vitest";
import { decide, goal, menu, type Plan, within, worth } from "../src/strategy.ts";

const buyer: Plan = {
  hope: { price: 1000, deposit: 10, days: 7 },
  care: { price: 3, deposit: 2, days: 1 },
  rounds: 8,
  pace: "steady",
};
const buyerEdge: Numbers = { price: 1500, deposit: 40, days: 30 };
const seller: Plan = {
  hope: { price: 1700, deposit: 60, days: 30 },
  care: { price: 2, deposit: 3, days: 1 },
  rounds: 8,
  pace: "steady",
};
const sellerEdge: Numbers = { price: 1200, deposit: 20, days: 7 };

/** A small repeatable random number generator, so a failure can be replayed. */
function dice(seed: number) {
  let s = seed;
  return (low: number, high: number) => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return low + Math.floor((s / 2 ** 32) * (high - low + 1));
  };
}

/** A random plan with room to move, for either side. */
function randomSeat(side: Side, roll: ReturnType<typeof dice>): { plan: Plan; edge: Numbers } {
  const low = { price: roll(1, 5000), deposit: roll(0, 50), days: roll(0, 100) };
  const high = {
    price: low.price + roll(0, 5000),
    deposit: low.deposit + roll(0, 50),
    days: low.days + roll(0, 265),
  };
  const [hope, edge] = side === "buy" ? [low, high] : [high, low];
  const care = { price: roll(0, 5), deposit: roll(0, 5), days: roll(0, 5) };
  const pace = (["firm", "steady", "eager"] as const)[roll(0, 2)] ?? "steady";
  return { plan: { hope, care, rounds: roll(2, 12), pace }, edge };
}

describe("worth", () => {
  it("is 1 at the hope and 0 at the edge, for both sides", () => {
    expect(worth("buy", buyer, buyerEdge, buyer.hope)).toBeCloseTo(1);
    expect(worth("buy", buyer, buyerEdge, buyerEdge)).toBeCloseTo(0);
    expect(worth("sell", seller, sellerEdge, seller.hope)).toBeCloseTo(1);
    expect(worth("sell", seller, sellerEdge, sellerEdge)).toBeCloseTo(0);
  });

  it("weighs each number by how much the owner cares", () => {
    // Care is 3:2:1, so giving up all of the price costs half of everything.
    const pricey = { ...buyer.hope, price: 1500 };
    expect(worth("buy", buyer, buyerEdge, pricey)).toBeCloseTo(0.5);
  });

  it("can pass 1 when the other side is generous", () => {
    expect(worth("buy", buyer, buyerEdge, { ...buyer.hope, price: 800 })).toBeGreaterThan(1);
  });
});

describe("goal", () => {
  it("starts at the hope and ends at the edge", () => {
    for (const pace of ["firm", "steady", "eager"] as const) {
      expect(goal({ ...buyer, pace }, 0)).toBe(1);
      expect(goal({ ...buyer, pace }, 7)).toBe(0);
    }
  });

  it("holds out longer when firm and gives in sooner when eager", () => {
    const midway = (pace: Plan["pace"]) => goal({ ...buyer, pace }, 3);
    expect(midway("firm")).toBeGreaterThan(midway("steady"));
    expect(midway("steady")).toBeGreaterThan(midway("eager"));
  });
});

describe("menu", () => {
  it("opens with exactly what the owner hoped for", () => {
    expect(menu("buy", buyer, buyerEdge, 1)).toEqual([{ numbers: buyer.hope, leans: "all" }]);
  });

  it("offers different trades that are worth the same to the owner", () => {
    const options = menu("buy", buyer, buyerEdge, 0.5, { theirs: seller.hope });
    expect(options.length).toBeGreaterThan(1);
    for (const { numbers } of options) {
      const value = worth("buy", buyer, buyerEdge, numbers);
      expect(value).toBeGreaterThanOrEqual(0.5 - 1e-9);
      expect(value).toBeLessThan(0.55);
    }
  });

  it("gives ground on everything, and most on what the owner cares least about", () => {
    // They ask for all the room there is, so every number is equally far away.
    const [first] = menu("buy", buyer, buyerEdge, 0.7, { theirs: buyerEdge });
    const given = (f: keyof Numbers) =>
      ((first?.numbers[f] ?? 0) - buyer.hope[f]) / (buyerEdge[f] - buyer.hope[f]);
    expect(given("price")).toBeGreaterThan(0);
    expect(given("deposit")).toBeGreaterThan(given("price"));
    expect(given("days")).toBeGreaterThan(given("deposit"));
  });

  it("never gives more than the other side asked for", () => {
    const theirs = { price: 1300, deposit: 20, days: 12 };
    for (const aim of [0.6, 0.3, 0]) {
      for (const { numbers } of menu("buy", buyer, buyerEdge, aim, { theirs })) {
        expect(numbers.price).toBeLessThanOrEqual(1300);
        expect(numbers.deposit).toBeLessThanOrEqual(20);
        expect(numbers.days).toBeLessThanOrEqual(12);
      }
    }
  });

  it("never takes back ground it has given, unless they asked for less", () => {
    const ours = { price: 1050, deposit: 20, days: 18 };
    const theirs = { price: 1500, deposit: 50, days: 15 };
    for (const aim of [0.8, 0.5, 0.2, 0]) {
      for (const { numbers } of menu("buy", buyer, buyerEdge, aim, { theirs, ours })) {
        expect(numbers.price).toBeGreaterThanOrEqual(1050);
        expect(numbers.deposit).toBeGreaterThanOrEqual(20);
        expect(numbers.days).toBe(15);
      }
    }
  });

  it("gives freely on a number the owner does not care about", () => {
    const plan = { ...buyer, care: { price: 0, deposit: 1, days: 1 } };
    const [first] = menu("buy", plan, buyerEdge, 1, {
      theirs: { price: 1400, deposit: 40, days: 30 },
    });
    expect(first?.numbers).toEqual({ price: 1400, deposit: 10, days: 7 });
  });

  it("takes it when the other side asks for less than was hoped", () => {
    const theirs = { price: 900, deposit: 40, days: 30 };
    const [first] = menu("buy", buyer, buyerEdge, 1, { theirs });
    expect(first?.numbers.price).toBeLessThanOrEqual(900);
  });
});

describe("decide", () => {
  it("takes an offer that is as good as what it would ask for next", () => {
    const good = { price: 1050, deposit: 10, days: 7 };
    expect(decide("buy", buyer, buyerEdge, 2, { theirs: good })).toEqual({ kind: "accept" });
    expect(decide("buy", buyer, buyerEdge, 0, { theirs: good }).kind).toBe("offer");
  });

  it("never takes an offer outside its authority, however good the rest is", () => {
    const tempting = { price: 1, deposit: 41, days: 0 };
    expect(decide("buy", buyer, buyerEdge, 8, { theirs: tempting })).toEqual({ kind: "walk" });
  });

  it("walks away once its rounds are used up", () => {
    expect(decide("buy", buyer, buyerEdge, 8, { theirs: seller.hope })).toEqual({ kind: "walk" });
  });
});

describe("over 2,000 random plans", () => {
  const roll = dice(20270101);
  const cases = Array.from({ length: 2000 }, (_, i) => {
    const side: Side = i % 2 ? "buy" : "sell";
    return { side, ...randomSeat(side, roll), round: roll(0, 11), other: randomSeat("buy", roll) };
  });

  it("every option is inside the authority and worth at least the goal", () => {
    const wrong = cases.flatMap(({ side, plan, edge, round, other }) => {
      const aim = goal(plan, round);
      const noRoom = worth(side, plan, edge, plan.hope) === 0;
      return menu(side, plan, edge, aim, { theirs: other.edge }).filter(
        ({ numbers }) =>
          !within(side, edge, numbers) ||
          !Object.values(numbers).every(Number.isInteger) ||
          (!noRoom && worth(side, plan, edge, numbers) < aim - 1e-9),
      );
    });
    expect(wrong).toEqual([]);
  });
});

describe("two strategists", () => {
  /** Let two plans play it out with no language at all. */
  function play(b: { plan: Plan; edge: Numbers }, s: { plan: Plan; edge: Numbers }) {
    let offerB: Numbers | undefined;
    let offerS: Numbers | undefined;
    for (let round = 0; round < 50; round++) {
      const moveS = decide("sell", s.plan, s.edge, round, { theirs: offerB, ours: offerS });
      if (moveS.kind === "accept") return offerB;
      if (moveS.kind === "walk") return undefined;
      offerS = moveS.menu[0]?.numbers;
      const moveB = decide("buy", b.plan, b.edge, round, { theirs: offerS, ours: offerB });
      if (moveB.kind === "accept") return offerS;
      if (moveB.kind === "walk") return undefined;
      offerB = moveB.menu[0]?.numbers;
    }
    throw new Error("they never stopped");
  }

  it("agree on something inside both limits", () => {
    const deal = play({ plan: buyer, edge: buyerEdge }, { plan: seller, edge: sellerEdge });
    expect(deal).toBeDefined();
    if (!deal) return;
    expect(within("buy", buyerEdge, deal)).toBe(true);
    expect(within("sell", sellerEdge, deal)).toBe(true);
  });

  it("walk away when there is nothing to agree on", () => {
    const poor = { ...buyerEdge, price: 1100 };
    expect(play({ plan: buyer, edge: poor }, { plan: seller, edge: sellerEdge })).toBeUndefined();
  });

  it("always find a deal when one exists, and never one outside a limit", () => {
    const roll = dice(7);
    let possible = 0;
    for (let i = 0; i < 1000; i++) {
      const b = randomSeat("buy", roll);
      const s = randomSeat("sell", roll);
      // The two sides agree to talk for as long as the less patient one wants.
      const rounds = Math.min(b.plan.rounds, s.plan.rounds);
      b.plan.rounds = rounds;
      s.plan.rounds = rounds;
      const overlap = (["price", "deposit", "days"] as const).every((f) => b.edge[f] >= s.edge[f]);
      const deal = play(b, s);
      if (overlap) possible++;
      const fine = deal ? within("buy", b.edge, deal) && within("sell", s.edge, deal) : !overlap;
      if (!fine) expect({ b, s, deal }).toBe("a deal inside both limits");
    }
    expect(possible).toBeGreaterThan(300);
  });
});

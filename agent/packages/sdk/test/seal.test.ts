import { readFileSync } from "node:fs";
import { hexToBytes } from "@noble/hashes/utils.js";
import { describe, expect, it } from "vitest";
import { holds, MAX, type Side, sameBytes, seal, slip, steps, walk, weaken } from "../src/seal.ts";

interface Vector {
  bound: "at_most" | "at_least";
  limit: number;
  value: number;
  max: number;
  seed: string;
  slip: string;
  seal: string;
}

const { vectors } = JSON.parse(
  readFileSync(new URL("../../../vectors/seal.json", import.meta.url), "utf8"),
) as { vectors: Vector[] };

const sideOf = (bound: Vector["bound"]): Side => (bound === "at_most" ? "buy" : "sell");
const seed = new Uint8Array(32).fill(7);

describe("vectors shared with the contract", () => {
  it.each(vectors)("$bound limit $limit, value $value of $max", (v) => {
    const side = sideOf(v.bound);
    expect(seal(side, hexToBytes(v.seed), v.limit, v.max)).toEqual(hexToBytes(v.seal));
    expect(slip(side, hexToBytes(v.seed), v.limit, v.value, v.max)).toEqual(hexToBytes(v.slip));
    expect(holds(side, hexToBytes(v.seal), hexToBytes(v.slip), v.value, v.max)).toBe(true);
  });
});

describe("a buyer's limit", () => {
  const sealed = seal("buy", seed, 1500, MAX.price);

  it("gives no slip above it", () => {
    expect(slip("buy", seed, 1500, 1501, MAX.price)).toBeUndefined();
  });

  it("refuses the best slip it gave when the value is one step higher", () => {
    const best = slip("buy", seed, 1500, 1500, MAX.price) as Uint8Array;
    expect(holds("buy", sealed, best, 1500, MAX.price)).toBe(true);
    expect(holds("buy", sealed, best, 1501, MAX.price)).toBe(false);
  });
});

describe("a seller's limit", () => {
  const sealed = seal("sell", seed, 1200, MAX.price);

  it("gives no slip below it", () => {
    expect(slip("sell", seed, 1200, 1199, MAX.price)).toBeUndefined();
  });

  it("refuses the best slip it gave when the value is one step lower", () => {
    const best = slip("sell", seed, 1200, 1200, MAX.price) as Uint8Array;
    expect(holds("sell", sealed, best, 1200, MAX.price)).toBe(true);
    expect(holds("sell", sealed, best, 1199, MAX.price)).toBe(false);
  });
});

describe("weakening a slip", () => {
  it("matches the slip the owner would have made", () => {
    const at1400 = slip("buy", seed, 1500, 1400, MAX.price) as Uint8Array;
    const at1250 = slip("buy", seed, 1500, 1250, MAX.price) as Uint8Array;
    expect(weaken("buy", at1400, 1400, 1250, MAX.price)).toEqual(at1250);
  });

  it("only goes the way that is easier on the owner", () => {
    const at1400 = slip("buy", seed, 1500, 1400, MAX.price) as Uint8Array;
    expect(weaken("buy", at1400, 1400, 1401, MAX.price)).toBeUndefined();
    const at30 = slip("sell", seed, 20, 30, MAX.deposit) as Uint8Array;
    expect(weaken("sell", at30, 30, 29, MAX.deposit)).toBeUndefined();
    expect(weaken("sell", at30, 30, 31, MAX.deposit)).toBeDefined();
  });
});

describe("bad input", () => {
  it.each([-1, 101, 1.5, Number.NaN])("refuses the value %s", (value) => {
    expect(() => steps("buy", value, 100)).toThrow(RangeError);
  });

  it("refuses a seed of the wrong length", () => {
    expect(() => walk(new Uint8Array(31), 1)).toThrow(RangeError);
  });

  it("compares lengths as well as bytes", () => {
    expect(sameBytes(new Uint8Array(2), new Uint8Array(3))).toBe(false);
  });
});

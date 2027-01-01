import { describe, expect, test } from "vitest";
import { priceSteps, terms } from "../src/lib/chain.ts";
import { readTyped, typed } from "../src/pages/parts.tsx";

const xlm = { address: "", symbol: "XLM", decimals: 7 };
const step = 1_000_000n; // 0.1 XLM

describe("a price someone typed", () => {
  test("becomes price steps, and back", () => {
    expect(priceSteps("138.5", step, xlm)).toBe(1385);
    expect(priceSteps("1,000", step, xlm)).toBe(10_000);
    const numbers = { price: 9999, deposit: 25, days: 14 };
    expect(readTyped(typed(numbers, step, xlm), step, xlm)).toEqual(numbers);
    expect(terms(numbers, step, xlm)).toBe("999.9 XLM, 25% up front, 14 days");
  });

  test("is refused when it does not fit, and says why", () => {
    expect(() => priceSteps("138.55", step, xlm)).toThrow("steps of 0.1 XLM");
    expect(() => priceSteps("0", step, xlm)).toThrow("more than zero");
    expect(() => priceSteps("1000.1", step, xlm)).toThrow("the highest price here is 1,000 XLM");
    for (const text of ["", "abc", "-5", "1e3"]) {
      expect(() => priceSteps(text, step, xlm), text).toThrow();
    }
  });
});

test("the percent and the days have to be whole numbers in their range", () => {
  const good = { price: "100", deposit: "10", days: "7" };
  for (const wrong of [{ deposit: "101" }, { deposit: "" }, { deposit: "2.5" }]) {
    expect(() => readTyped({ ...good, ...wrong }, step, xlm)).toThrow("percent up front");
  }
  for (const wrong of [{ days: "366" }, { days: "-1" }, { days: " " }]) {
    expect(() => readTyped({ ...good, ...wrong }, step, xlm)).toThrow("number of days");
  }
});

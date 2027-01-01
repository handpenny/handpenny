import { describe, expect, it } from "vitest";
import { formatAmount, parseAmount, split } from "../src/money.ts";

describe("parseAmount", () => {
  it.each([
    ["1420.50", 7, 14_205_000_000n],
    ["0.0000001", 7, 1n],
    [" 12 ", 2, 1200n],
    ["7", 0, 7n],
  ])("reads %j with %i decimals", (text, decimals, units) => {
    expect(parseAmount(text, decimals)).toBe(units);
  });

  it.each(["", "abc", "-5", "1,000", "1e3", ".5", "5.", "0x10"])("refuses %j", (text) => {
    expect(() => parseAmount(text, 7)).toThrow("is not an amount");
  });

  it("refuses more decimals than the token has", () => {
    expect(() => parseAmount("1.23456789", 7)).toThrow("at most 7 decimal places");
  });
});

describe("formatAmount", () => {
  it.each([
    [14_205_000_000n, 7, 0, "1,420.5"],
    [14_205_000_000n, 7, 2, "1,420.50"],
    [1n, 7, 2, "0.0000001"],
    [0n, 7, 2, "0.00"],
    [-12_345_678n, 2, 2, "-123,456.78"],
    [1_000_000n, 0, 2, "1,000,000"],
  ])("writes %s with %i decimals", (units, decimals, min, text) => {
    expect(formatAmount(units, decimals, min)).toBe(text);
  });
});

describe("split", () => {
  it("rounds the deposit down, like the contract", () => {
    expect(split(7n, 101, 33)).toEqual({ total: 707n, deposit: 233n, held: 474n });
  });

  it("holds nothing when the deposit is the whole price", () => {
    expect(split(10n, 50, 100)).toEqual({ total: 500n, deposit: 500n, held: 0n });
  });
});

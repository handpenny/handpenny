import { describe, expect, it } from "vitest";
import {
  Authority,
  type AuthorityJson,
  decodeAuthority,
  encodeAuthority,
  firstUnproven,
  type Numbers,
  PastLimit,
  sealLimits,
  sealsOf,
  secretFromJson,
  secretToJson,
} from "../src/limits.ts";

const buyer = sealLimits("buy", { price: 1500, deposit: 40, days: 30 });
const seller = sealLimits("sell", { price: 1200, deposit: 20, days: 7 });
const modest: Numbers = { price: 1300, deposit: 20, days: 21 };

describe("granting authority", () => {
  it("covers everything easier on the buyer and nothing harder", () => {
    const authority = Authority.grant(buyer.secret, modest);
    expect(authority.covers(modest)).toBe(true);
    expect(authority.covers({ price: 900, deposit: 0, days: 1 })).toBe(true);
    expect(authority.covers({ ...modest, price: 1301 })).toBe(false);
    expect(authority.covers({ ...modest, deposit: 21 })).toBe(false);
    expect(authority.covers({ ...modest, days: 22 })).toBe(false);
  });

  it("runs the other way for a seller", () => {
    const authority = Authority.grant(seller.secret, { price: 1400, deposit: 50, days: 14 });
    expect(authority.covers({ price: 1400, deposit: 50, days: 14 })).toBe(true);
    expect(authority.covers({ price: 1600, deposit: 100, days: 30 })).toBe(true);
    expect(authority.covers({ price: 1399, deposit: 50, days: 14 })).toBe(false);
  });

  it("refuses to go past the sealed limit and names the number", () => {
    const tooFar = () => Authority.grant(buyer.secret, { ...modest, price: 1501 });
    expect(tooFar).toThrow(PastLimit);
    expect(tooFar).toThrow("price is past what the buyer allows");
  });
});

describe("slips from an authority", () => {
  const authority = Authority.grant(buyer.secret, modest);

  it("prove the numbers against the public seals", () => {
    const numbers = { price: 1180, deposit: 15, days: 10 };
    expect(firstUnproven("buy", buyer.seals, authority.slipsFor(numbers), numbers)).toBeUndefined();
  });

  it("do not prove anything further", () => {
    const slips = authority.slipsFor(modest);
    expect(firstUnproven("buy", buyer.seals, slips, { ...modest, price: 1301 })).toBe("price");
    expect(firstUnproven("buy", buyer.seals, slips, { ...modest, days: 22 })).toBe("days");
  });

  it("cannot be made past the authority, even though the limit is higher", () => {
    expect(() => authority.slipsFor({ ...modest, price: 1400 })).toThrow(PastLimit);
  });
});

describe("raising authority", () => {
  it("keeps whichever slip goes further for each number", () => {
    const first = Authority.grant(buyer.secret, { price: 1300, deposit: 30, days: 10 });
    const second = Authority.grant(buyer.secret, { price: 1450, deposit: 10, days: 25 });
    const raised = first.raise(second);
    expect(raised.numbers).toEqual({ price: 1450, deposit: 30, days: 25 });
    const slips = raised.slipsFor(raised.numbers);
    expect(firstUnproven("buy", buyer.seals, slips, raised.numbers)).toBeUndefined();
  });

  it("refuses slips for the other side", () => {
    const buy = Authority.grant(buyer.secret, modest);
    const sell = Authority.grant(seller.secret, { price: 1400, deposit: 50, days: 14 });
    expect(() => buy.raise(sell)).toThrow("other side");
  });
});

describe("sending authority to an agent", () => {
  const json = JSON.parse(JSON.stringify(Authority.grant(buyer.secret, modest))) as AuthorityJson;

  it("survives JSON and checks against the seals", () => {
    expect(Authority.receive(json, buyer.seals).covers(modest)).toBe(true);
  });

  it("holds neither the limits nor the seeds", () => {
    const secret = secretToJson(buyer.secret);
    for (const field of ["price", "deposit", "days"] as const) {
      expect(json.numbers[field]).not.toBe(secret.limits[field]);
      expect(json.slips[field]).not.toBe(secret.seeds[field]);
    }
    expect(Object.keys(json).sort()).toEqual(["numbers", "side", "slips"]);
  });

  it("is refused if the numbers were edited on the way", () => {
    const edited = { ...json, numbers: { ...json.numbers, price: 1499 } };
    expect(() => Authority.receive(edited, buyer.seals)).toThrow("price slip");
  });
});

describe("an authority as a code to paste", () => {
  const code = encodeAuthority(Authority.grant(buyer.secret, modest));

  it("is short, and reads back the same", () => {
    expect(code.length).toBeLessThan(140);
    const back = decodeAuthority(`${code}\n`, buyer.seals);
    expect(back.side).toBe("buy");
    expect(back.numbers).toEqual(modest);
    expect(back.toJSON()).toEqual(Authority.grant(buyer.secret, modest).toJSON());
  });

  it("only works for the mandate it was made for", () => {
    const other = sealLimits("buy", { price: 1500, deposit: 40, days: 30 });
    expect(() => decodeAuthority(code, other.seals)).toThrow("does not match the seal");
  });

  it.each(["", "hello", "%%%", code.slice(0, -4), `${code}AAAA`])("refuses %j", (text) => {
    expect(() => decodeAuthority(text, buyer.seals)).toThrow("not an authority code");
  });
});

describe("an owner's secret", () => {
  it("survives JSON and gives the same seals", () => {
    const back = secretFromJson(JSON.parse(JSON.stringify(secretToJson(buyer.secret))));
    expect(sealsOf(back)).toEqual(buyer.seals);
  });

  it("uses a fresh seed for every number and every mandate", () => {
    const again = sealLimits("buy", { price: 1500, deposit: 40, days: 30 });
    const seeds = [...Object.values(buyer.secret.seeds), ...Object.values(again.secret.seeds)];
    expect(new Set(seeds.map(String)).size).toBe(6);
  });
});

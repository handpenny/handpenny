import { Keypair, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { decode, encode, errorCases, functionNames, sameTable } from "../src/contract.ts";
import { errorTable } from "../src/errors.ts";
import { hashText } from "../src/text.ts";
import { buyer, table } from "./table.ts";

/** Ledger entries as testnet had them on 1 January 2027. */
const MANDATE_20 =
  "AAAAEQAAAAEAAAAIAAAADwAAAAVhZ2VudAAAAAAAABIAAAAAAAAAAL9E0sU/Paf15i1Q5ME1XyfnbSkV7X3a79d+PyA7ChmFAAAADwAAAApleHBpcmVzX2F0AAAAAAAFAAAAAGs3HawAAAAPAAAACW9ubHlfd2l0aAAAAAAAAAEAAAAPAAAABW93bmVyAAAAAAAAEgAAAAAAAAAAY+xjKIPtk/h4fF+be5DccqiWmMxWG4Pgi8RzF4TSXGAAAAAPAAAABXNlYWxzAAAAAAAAEQAAAAEAAAADAAAADwAAAARkYXlzAAAADQAAACAjSfhRDRu4y0D176T3JS+d9a6LBCbkvuPawOH3kID6CAAAAA8AAAAHZGVwb3NpdAAAAAANAAAAICqvhN3HNYHTvbwxPhHjcQZjg6G2lh7pchrQlgGeERA7AAAADwAAAAVwcmljZQAAAAAAAA0AAAAgkRvymRViAdFjVk/sdFcd8fPNNYjzS6ztGMFviAd0JvMAAAAPAAAABHNpZGUAAAAQAAAAAQAAAAEAAAAPAAAABFNlbGwAAAAPAAAABXN0YXRlAAAAAAAAEAAAAAEAAAABAAAADwAAAARPcGVuAAAADwAAAAV0YWJsZQAAAAAAABEAAAABAAAABQAAAA8AAAAHYXJiaXRlcgAAAAABAAAADwAAAAVicmllZgAAAAAAAA0AAAAgHunqDvwtzuLgZbvt5YuqBc7LebW6oe0jPLcs0Jx0L3IAAAAPAAAADGluc3BlY3Rfc2VjcwAAAAUAAAAAAAAAPAAAAA8AAAAEc3RlcAAAAAoAAAAAAAAAAAAAAAAAD0JAAAAADwAAAAV0b2tlbgAAAAAAABIAAAAB15KLcsJwPM/q9+uf9O9NUEpVqLl5/JtFDqLIQrTRzmE=";
const BARGAIN_6 =
  "AAAAEQAAAAEAAAAOAAAADwAAAAdhcmJpdGVyAAAAAAEAAAAPAAAABWJ1eWVyAAAAAAAAEgAAAAAAAAAApbelAnEM7po8CpnDWFebKY6kkESpjGYDjvWGzMidOTwAAAAPAAAAB2RlcG9zaXQAAAAACgAAAAAAAAAAAAAAAB1ZbYAAAAAPAAAABmR1ZV9hdAAAAAAABQAAAABrUr8wAAAADwAAAAhldmlkZW5jZQAAAA0AAAAgGjJhYMM86VkNjJu5SRJ5VeNkyBulDqFGPfCWHT0rQNIAAAAPAAAABGhlbGQAAAAKAAAAAAAAAAAAAAAAAAAAAAAAAA8AAAAMaW5zcGVjdF9zZWNzAAAABQAAAAAAAAA8AAAADwAAAAlvYmplY3Rpb24AAAAAAAABAAAADwAAAAVwcmljZQAAAAAAAAoAAAAAAAAAAAAAAABJX5HAAAAADwAAAAZzZWxsZXIAAAAAABIAAAAAAAAAAM6RuP5XT8di10B2Dro/SZzBmKEaBllxnCI+ME8oyVXDAAAADwAAAAVzdGF0ZQAAAAAAABAAAAABAAAAAQAAAA8AAAAEUGFpZAAAAA8AAAAJc3RydWNrX2F0AAAAAAAABQAAAABrNw+wAAAADwAAAAV0ZXJtcwAAAAAAABEAAAABAAAABQAAAA8AAAADYnV5AAAAAAMAAAAWAAAADwAAAARkYXlzAAAAAwAAABUAAAAPAAAAB2RlcG9zaXQAAAAAAwAAACgAAAAPAAAABXByaWNlAAAAAAAAAwAABM8AAAAPAAAABHNlbGwAAAADAAAAFQAAAA8AAAAFdG9rZW4AAAAAAAASAAAAAdeSi3LCcDzP6vfrn/TvTVBKVai5efybRQ6iyEK00c5h";

describe("the error table", () => {
  it("matches the errors compiled into the contract, code for code", () => {
    const ours = errorTable().map(({ code, name }) => ({ code, name }));
    const theirs = errorCases().sort((a, b) => a.code - b.code);
    expect(ours).toEqual(theirs);
  });

  it("explains every error in a full sentence", () => {
    for (const { sentence } of errorTable()) expect(sentence).toMatch(/^[A-Z].*\.$/);
  });
});

describe("the contract interface", () => {
  it("has the functions this SDK calls", () => {
    expect(functionNames().sort()).toEqual([
      "accept",
      "arbitrate",
      "bargain",
      "claim",
      "counts",
      "deliver",
      "mandate",
      "object",
      "open",
      "reclaim",
      "revoke",
      "settle",
      "strike",
    ]);
  });
});

describe("encoding", () => {
  it("reads back the terms it wrote", () => {
    const terms = { buy: 3, sell: 4, price: 1300, deposit: 20, days: 21 };
    expect(decode.terms(encode.terms(terms))).toEqual(terms);
  });

  it("leaves extra fields out of what an agent signs", () => {
    const terms = { buy: 3, sell: 4, price: 1300, deposit: 20, days: 21 };
    const extra = { ...terms, note: "hello" };
    expect(encode.terms(extra).toXdr("base64")).toBe(encode.terms(terms).toXdr("base64"));
  });

  it("puts a mandate's fields in the order `open` takes them", () => {
    const kinds = encode.open(buyer.mandate).map((arg) => arg.type);
    expect(kinds).toEqual([
      "scvAddress",
      "scvAddress",
      "scvVec",
      "scvMap",
      "scvMap",
      "scvVoid",
      "scvU64",
    ]);
  });

  it("keys storage the way the contract does", () => {
    const key = encode.storageKey("Mandate", 7);
    expect(key.toXdr("base64")).toBe(
      xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Mandate"), xdr.ScVal.scvU32(7)]).toXdr("base64"),
    );
  });
});

describe("decoding", () => {
  const read = (base64: string) => xdr.ScVal.fromXdr(base64, "base64");

  it("reads a real mandate", () => {
    const mandate = decode.mandate(20, read(MANDATE_20));
    expect(mandate).toMatchObject({
      id: 20,
      owner: "GBR6YYZIQPWZH6DYPRPZW64Q3RZKRFUYZRLBXA7ARPCHGF4E2JOGAJLL",
      agent: "GC7UJUWFH462P5PGFVIOJQJVL4T6O3JJCXWX3WXP257D6IB3BIMYLSRE",
      side: "sell",
      table: { step: 1_000_000n, inspectSecs: 60 },
      expiresAt: 1798774188,
      state: { kind: "open" },
    });
    // Left empty on-chain. Not null, or every check against undefined would go wrong.
    expect(mandate.onlyWith).toBeUndefined();
    expect(mandate.table.arbiter).toBeUndefined();
  });

  it("reads a real bargain", () => {
    const bargain = decode.bargain(6, read(BARGAIN_6));
    expect(bargain).toMatchObject({
      terms: { buy: 22, sell: 21, price: 1231, deposit: 40, days: 21 },
      price: 1_231_000_000n,
      deposit: 492_400_000n,
      held: 0n,
      dueAt: 1800585008,
      state: { kind: "paid" },
    });
    expect(bargain.evidence).toHaveLength(32);
    expect(bargain.arbiter).toBeUndefined();
    expect(bargain.objection).toBeUndefined();
  });
});

describe("sameTable", () => {
  it("compares every field", () => {
    expect(sameTable(table, { ...table, brief: new Uint8Array(table.brief) })).toBe(true);
    const changes = [
      { brief: hashText("other goods") },
      { token: "CDPEZJVZRKU2SGKL453BIHTTKALULHL6DYE4LV4DRZDR6QWJMOE7KL2X" },
      { step: table.step + 1n },
      { inspectSecs: 60 },
      { arbiter: Keypair.random().publicKey() },
    ];
    for (const change of changes) expect(sameTable(table, { ...table, ...change })).toBe(false);
  });
});

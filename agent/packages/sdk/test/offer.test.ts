import { Address, Keypair, Networks, xdr } from "@stellar/stellar-sdk";
import { beforeAll, describe, expect, it } from "vitest";
import type { Terms } from "../src/contract.ts";
import { PastLimit } from "../src/limits.ts";
import {
  checkOffer,
  decodeOffer,
  encodeOffer,
  type Offer,
  readOffer,
  signOffer,
} from "../src/offer.ts";
import { hashText } from "../src/text.ts";
import { buyer, CONTRACT, context, LEDGER, PASSPHRASE, type Seat, seller } from "./table.ts";

const terms: Terms = { buy: 1, sell: 2, price: 1350, deposit: 30, days: 14 };
const where = { contract: CONTRACT, passphrase: PASSPHRASE };

const make = (from: Seat, over: Partial<Parameters<typeof signOffer>[0]> = {}) =>
  signOffer({
    ...where,
    terms,
    authority: from.full,
    agent: from.agent.publicKey(),
    sign: from.agent,
    expiresLedger: LEDGER + 100,
    ...over,
  });

let offer: Offer;
beforeAll(async () => {
  offer = await make(seller);
});

describe("an honest offer", () => {
  it("names its agent and its last ledger", () => {
    const facts = checkOffer(offer, context);
    expect(facts.agent).toBe(seller.agent.publicKey());
    expect(facts.expiresLedger).toBe(LEDGER + 100);
  });

  it("can come from the buyer too", async () => {
    expect(checkOffer(await make(buyer), context).agent).toBe(buyer.agent.publicKey());
  });

  it("survives being sent as text", () => {
    const text = encodeOffer(offer);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(text.length).toBeLessThan(800);
    const back = decodeOffer(` ${text}\n`);
    expect(back.terms).toEqual(terms);
    expect(back.by).toBe("sell");
    expect(back.contract).toBe(CONTRACT);
    expect(checkOffer(back, context).agent).toBe(seller.agent.publicKey());
  });
});

describe("signing", () => {
  it("refuses terms past the agent's authority", async () => {
    await expect(make(buyer, { terms: { ...terms, price: 1501 } })).rejects.toThrow(PastLimit);
    await expect(make(seller, { terms: { ...terms, days: 6 } })).rejects.toThrow(PastLimit);
  });
});

describe("a dishonest offer", () => {
  it("cannot change the price after signing", () => {
    const edited = { ...offer, terms: { ...terms, price: 1400 } };
    expect(() => readOffer(edited, where)).toThrow("for something else");
  });

  it("cannot be signed by another key", async () => {
    const stranger = Keypair.random();
    const forged = await make(seller, { agent: stranger.publicKey(), sign: stranger });
    expect(() => checkOffer(forged, context)).toThrow("someone else's agent");
  });

  it("cannot put another agent's name on its own signature", async () => {
    const stranger = Keypair.random();
    const { auth } = await make(seller, { agent: stranger.publicKey(), sign: stranger });
    if (auth.credentials.type !== "sorobanCredentialsAddressV2") throw new Error("unexpected");
    const { nonce, signature, signatureExpirationLedger } = auth.credentials.value;
    const stolen = new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(
        new xdr.SorobanAddressCredentials({
          address: new Address(seller.agent.publicKey()).toScAddress(),
          nonce,
          signature,
          signatureExpirationLedger,
        }),
      ),
      rootInvocation: auth.rootInvocation,
    });
    expect(() => readOffer({ ...offer, auth: stolen }, where)).toThrow("signature does not match");
  });

  it("cannot be replayed from another network", async () => {
    const elsewhere = await make(seller, { passphrase: Networks.PUBLIC });
    expect(() => readOffer(elsewhere, where)).toThrow("signature does not match");
  });

  it("cannot be moved to another contract", async () => {
    const other = {
      ...where,
      contract: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    };
    expect(() => readOffer(offer, other)).toThrow("different contract");
  });

  it("cannot use slips that prove less than it says", () => {
    const slips = seller.full.slipsFor({ ...terms, price: 1360 });
    expect(() => checkOffer({ ...offer, slips }, context)).toThrow("price slip");
  });
});

describe("an offer that is out of date", () => {
  it("has a last ledger", () => {
    expect(() => checkOffer(offer, { ...context, ledger: LEDGER + 100 })).toThrow("has expired");
  });

  it("dies with either mandate", () => {
    const sell = { ...context.sell, state: { kind: "revoked" } as const };
    expect(() => checkOffer(offer, { ...context, sell })).toThrow("mandate 2 is closed");
    const buy = { ...context.buy, expiresAt: context.now };
    expect(() => checkOffer(offer, { ...context, buy })).toThrow("mandate 1 has expired");
  });
});

describe("an offer between the wrong mandates", () => {
  it("needs the same table on both sides", () => {
    const table = { ...context.buy.table, brief: hashText("41 chairs") };
    expect(() => checkOffer(offer, { ...context, buy: { ...context.buy, table } })).toThrow(
      "tables differ",
    );
  });

  it("respects an owner who only deals with one person", () => {
    const only = (onlyWith: string) => ({ ...context, buy: { ...context.buy, onlyWith } });
    expect(() => checkOffer(offer, only(Keypair.random().publicKey()))).toThrow("someone else");
    expect(() => checkOffer(offer, only(context.sell.owner))).not.toThrow();
  });

  it("must name these two mandates", () => {
    expect(() => checkOffer(offer, { ...context, buy: { ...context.buy, id: 9 } })).toThrow(
      "other mandates",
    );
  });
});

describe("unreadable text", () => {
  it.each([
    ["nothing", ""],
    ["a word", "hello"],
    ["bad characters", "%%%"],
  ])("%s", (_, text) => {
    expect(() => decodeOffer(text)).toThrow("could not be read");
  });

  it("an offer cut short by a chat app", () => {
    expect(() => decodeOffer(encodeOffer(offer).slice(0, 500))).toThrow("could not be read");
  });

  it("an offer with something stuck on the end", () => {
    expect(() => decodeOffer(`${encodeOffer(offer)}AAAA`)).toThrow("could not be read");
  });
});

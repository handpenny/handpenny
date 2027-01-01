/** People who were not there check a receipt, so every kind of lie in it has to show. */
import {
  type Bargain,
  type Numbers,
  type PastCall,
  Refused,
  secretToJson,
  split,
  TESTNET,
  WASM_HASH,
} from "@handpenny/sdk";
import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { type OrderReceipt, readReceipt } from "../src/receipt.ts";
import { type Ledger, verifyCode, verifyOrder } from "../src/verify.ts";
import {
  allOf,
  buyerLimits,
  buyerPlan,
  NOW,
  player,
  sellerLimits,
  sellerPlan,
  xlm,
} from "./fake.ts";

const AGREED: Numbers = { price: 1350, deposit: 30, days: 14 };
const TOO_MUCH: Numbers = { ...AGREED, price: 1750 };
const STOLEN = "aa".repeat(32);
const STRUCK = "bb".repeat(32);

/** An order that went as it should, a theft that was refused, and the receipt of both. */
function honest() {
  const buyer = player("buy", 1, buyerLimits, buyerPlan);
  const seller = player("sell", 2, sellerLimits, sellerPlan);
  const mandates = [buyer.mandate, seller.mandate];
  const { total: price, deposit } = split(buyer.mandate.table.step, AGREED.price, AGREED.deposit);
  const bargain: Bargain = {
    id: 7,
    terms: { buy: 1, sell: 2, ...AGREED },
    buyer: buyer.mandate.owner,
    seller: seller.mandate.owner,
    token: xlm.address,
    price,
    deposit,
    held: 0n,
    struckAt: NOW,
    dueAt: NOW,
    inspectSecs: 60,
    state: { kind: "paid" },
  };

  const calls = new Map<string, PastCall>();
  const call = (hash: string, method: string, args: unknown[], more: Partial<PastCall> = {}) => {
    const { contract } = TESTNET;
    const from = seller.signer.address;
    calls.set(hash, {
      hash,
      ledger: 9,
      at: NOW,
      worked: true,
      from,
      contract,
      method,
      args,
      ...more,
    });
    return hash;
  };
  const strike = (numbers: Numbers, proven: Numbers): Pick<PastCall, "strike"> => ({
    strike: {
      terms: { buy: 1, sell: 2, ...numbers },
      slips: { buy: allOf(buyer).slipsFor(proven), sell: allOf(seller).slipsFor(numbers) },
      signedBy: [buyer.signer.address, seller.signer.address],
    },
  });
  const order: OrderReceipt = {
    goods: "40 chairs",
    buyer: { mandate: 1, secret: secretToJson(buyer.secret) },
    seller: { mandate: 2, secret: secretToJson(seller.secret) },
    bargain: 7,
    ending: "paid",
    claims: [
      { call: "open", hash: call("01".repeat(32), "open", [buyer.mandate.owner]) },
      { call: "open", hash: call("02".repeat(32), "open", [seller.mandate.owner]) },
      {
        call: "strike",
        // The best the thief has is a slip for the buyer's real limit.
        hash: call(STOLEN, "strike", [], {
          worked: false,
          error: new Refused(20, STOLEN),
          ...strike(TOO_MUCH, { ...TOO_MUCH, price: buyerLimits.price }),
        }),
        refused: "BuyerPrice",
      },
      { call: "strike", hash: call(STRUCK, "strike", [], strike(AGREED, AGREED)) },
      { call: "deliver", hash: call("03".repeat(32), "deliver", [7]) },
      { call: "accept", hash: call("04".repeat(32), "accept", [7]) },
    ],
  };

  const ledger: Ledger = {
    network: TESTNET,
    code: async () => WASM_HASH,
    mandates: async (ids) => mandates.filter(({ id }) => ids.includes(id)),
    bargain: async (id) => (id === bargain.id ? bargain : undefined),
    past: async (hash) => calls.get(hash),
    token: async () => xlm,
  };
  /** Change one transaction. */
  const tamper = (hash: string, change: (past: PastCall) => Partial<PastCall>) => {
    const past = calls.get(hash) ?? expect.fail("no such call");
    calls.set(hash, { ...past, ...change(past) });
  };
  return { ledger, order, bargain, buyer, seller, tamper };
}

/** What a reader sees of everything that did not hold up. */
async function complaints(ledger: Ledger, order: OrderReceipt): Promise<string[]> {
  return (await verifyOrder(ledger, order)).filter(({ ok }) => !ok).map(({ found }) => found);
}

describe("an honest receipt", () => {
  it("holds up, and says what happened in plain words", async () => {
    const { ledger, order } = honest();
    const checks = await verifyOrder(ledger, order);
    expect(checks.every(({ ok }) => ok)).toBe(true);
    expect(checks.map(({ found }) => found)).toEqual([
      "Mandate 1: the buyer's seals open to 1,537 XLM, 43% up front, 29 days",
      "Mandate 2: the seller's seals open to 1,213 XLM, 17% up front, 8 days",
      "08:00:00  The buyer put three seals on-chain",
      "08:00:00  The seller put three seals on-chain",
      "08:00:00  1,750 XLM, signed with both agents' keys. Refused, BuyerPrice: the slip does not prove it",
      "08:00:00  Struck at 1,350 XLM, 30% up front, 14 days. Every slip fits its seal",
      "08:00:00  The seller said the goods had arrived",
      "08:00:00  The buyer accepted, which paid the seller",
      "Bargain 7 is paid: 405 XLM at the handshake and 945 XLM later. The contract holds nothing for it",
    ]);
    expect((await verifyCode(ledger)).ok).toBe(true);
  });

  it("still holds up when servers have forgotten why the theft failed", async () => {
    const { ledger, order, tamper } = honest();
    tamper(STOLEN, () => ({ error: undefined }));
    expect(await complaints(ledger, order)).toEqual([]);
  });
});

describe("a lie in a receipt", () => {
  it("shows when the owner had another limit", async () => {
    const { ledger, order } = honest();
    order.buyer.secret.limits.price = 1400;
    expect(await complaints(ledger, order)).toEqual([
      "Mandate 1: the buyer's seals do not open to 1,400 XLM, 43% up front, 29 days",
    ]);
  });

  it("shows when a transaction was never sent", async () => {
    const { ledger, order } = honest();
    order.claims.push({ call: "accept", hash: "ff".repeat(32) });
    expect(await complaints(ledger, order)).toEqual(["There is no such transaction"]);
  });

  it("shows when a transaction did something else, or belongs to another bargain", async () => {
    const { ledger, order, tamper } = honest();
    tamper("03".repeat(32), () => ({ method: "object" }));
    tamper("04".repeat(32), () => ({ args: [8] }));
    expect(await complaints(ledger, order)).toEqual([
      "08:00:00  This was a call to object, not to deliver",
      "08:00:00  This is about another bargain, or failed",
    ]);
  });

  it("shows when the contract let the thief through", async () => {
    const { ledger, order, tamper } = honest();
    tamper(STOLEN, () => ({ worked: true, error: undefined }));
    expect(await complaints(ledger, order)).toHaveLength(1);
  });

  it("shows when the theft failed for some other reason", async () => {
    const { ledger, order, tamper } = honest();
    tamper(STOLEN, () => ({ error: new Refused(8, STOLEN) }));
    expect((await complaints(ledger, order))[0]).toContain("Refused, MandateClosed");
  });

  it("shows when the thief did not have the agent's key", async () => {
    const { ledger, order, seller, tamper } = honest();
    const signedBy = [Keypair.random().publicKey(), seller.signer.address];
    tamper(STOLEN, ({ strike }) => (strike ? { strike: { ...strike, signedBy } } : {}));
    expect((await complaints(ledger, order))[0]).toContain("was not signed by both agents");
  });

  it("shows when a bargain was struck past a seal", async () => {
    const { ledger, order, tamper } = honest();
    tamper(STRUCK, ({ strike }) =>
      strike ? { strike: { ...strike, terms: { ...strike.terms, price: 1600 } } } : {},
    );
    expect(await complaints(ledger, order)).toHaveLength(1);
  });

  it("shows when the contract still holds money, or ended it another way", async () => {
    const { ledger, order, bargain } = honest();
    bargain.held = 1n;
    expect(await complaints(ledger, order)).toHaveLength(1);
    bargain.held = 0n;
    bargain.state = { kind: "split", toSeller: 0n };
    expect((await complaints(ledger, order))[0]).toContain("945 XLM back to the buyer");
  });

  it("shows when the contract runs other code", async () => {
    const { ledger } = honest();
    const check = await verifyCode({ ...ledger, code: async () => "00".repeat(32) });
    expect(check).toMatchObject({ ok: false, found: expect.stringContaining("other code") });
  });
});

describe("a receipt file", () => {
  it("is read back as it was written", () => {
    const { order } = honest();
    const receipt = {
      handpenny: 1,
      network: "testnet",
      contract: TESTNET.contract,
      at: "2027-01-01T09:00:00.000Z",
      speaker: "Template",
      orders: [order],
    };
    expect(readReceipt(JSON.parse(JSON.stringify(receipt)))).toEqual(receipt);
  });

  it("is refused with a reason when it is something else", () => {
    expect(() => readReceipt({ handpenny: 1 })).toThrow("this is not a receipt");
    expect(() => readReceipt([])).toThrow("this is not a receipt");
  });
});

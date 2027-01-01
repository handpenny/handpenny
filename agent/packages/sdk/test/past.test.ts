/** Reads two transactions that are on testnet: one that struck, and one from a thief. */

import { hexToBytes } from "@noble/hashes/utils.js";
import { Account, Asset, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Handpenny } from "../src/client.ts";
import { firstUnproven, type Seals } from "../src/limits.ts";
import { TESTNET } from "../src/network.ts";
import { readPast } from "../src/past.ts";
import recorded from "./past.json" with { type: "json" };

const { struck, stolen, mandates } = recorded;
const sealsOf = ({ seals }: typeof mandates.buy): Seals => ({
  price: hexToBytes(seals.price),
  deposit: hexToBytes(seals.deposit),
  days: hexToBytes(seals.days),
});

afterEach(() => void vi.unstubAllGlobals());

/** A client whose RPC server has forgotten everything, and a Horizon that answers this. */
function forgetful(status: number, answer: object) {
  const handpenny = new Handpenny(TESTNET);
  vi.spyOn(handpenny.rpc, "getTransaction").mockResolvedValue({ status: "NOT_FOUND" } as never);
  const ask = vi.fn(async (_url: string) => Response.json(answer, { status }));
  vi.stubGlobal("fetch", ask);
  return { handpenny, ask };
}

describe("a strike on the ledger", () => {
  it("shows what both agents signed, and slips that fit both seals", async () => {
    const { handpenny, ask } = forgetful(200, struck);
    const past = await handpenny.past(struck.hash);
    expect(ask).toHaveBeenCalledWith(`${TESTNET.horizonUrl}/transactions/${struck.hash}`);
    expect(past).toMatchObject({
      hash: struck.hash,
      ledger: struck.ledger,
      at: Date.UTC(2027, 0, 1, 8, 6, 33) / 1000,
      worked: true,
      contract: TESTNET.contract,
      method: "strike",
      strike: { terms: { buy: 292, sell: 291, price: 1350, deposit: 30, days: 14 } },
    });
    const { terms, slips, signedBy } = past?.strike ?? expect.fail("no strike");
    expect(new Set(signedBy)).toEqual(new Set([mandates.buy.agent, mandates.sell.agent]));
    expect(firstUnproven("buy", sealsOf(mandates.buy), slips.buy, terms)).toBeUndefined();
    expect(firstUnproven("sell", sealsOf(mandates.sell), slips.sell, terms)).toBeUndefined();
  });

  it("shows a thief's real signature on a price that the slip does not prove", async () => {
    const { handpenny } = forgetful(200, stolen);
    const past = await handpenny.past(stolen.hash);
    expect(past?.worked).toBe(false);
    const { terms, slips, signedBy } = past?.strike ?? expect.fail("no strike");
    expect(terms.price).toBe(1750);
    expect(signedBy).toContain(mandates.buy.agent);
    expect(firstUnproven("buy", sealsOf(mandates.buy), slips.buy, terms)).toBe("price");
  });

  it("is undefined when nobody has heard of it", async () => {
    const { handpenny } = forgetful(404, { title: "Resource Missing" });
    expect(await handpenny.past("ff".repeat(32))).toBeUndefined();
  });
});

describe("taking a transaction apart", () => {
  const found = { ledger: 1, at: 1, worked: true };

  it("works out the hash from what was signed", () => {
    const envelope = struck.envelope_xdr;
    expect(readPast({ ...found, envelope }, TESTNET).hash).toBe(struck.hash);
    expect(readPast({ ...found, envelope: stolen.envelope_xdr }, TESTNET).hash).toBe(stolen.hash);
  });

  it("leaves out a signature that is not good", () => {
    const elsewhere = { ...TESTNET, passphrase: "Another Network" };
    const { strike, from } = readPast({ ...found, envelope: stolen.envelope_xdr }, elsewhere);
    expect(strike?.signedBy).toEqual([from]);
  });

  it("does not look inside the strike of another contract", () => {
    const other = {
      ...TESTNET,
      contract: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    };
    const past = readPast({ ...found, envelope: struck.envelope_xdr }, other);
    expect(past).toMatchObject({ contract: TESTNET.contract, method: "strike" });
    expect(past.strike).toBeUndefined();
  });

  it("refuses one that does not call a contract", () => {
    const payment = new TransactionBuilder(new Account(mandates.buy.agent, "1"), {
      fee: "100",
      networkPassphrase: TESTNET.passphrase,
    })
      .addOperation(
        Operation.payment({
          destination: Keypair.random().publicKey(),
          asset: Asset.native(),
          amount: "1",
        }),
      )
      .setTimeout(60)
      .build();
    expect(() => readPast({ ...found, envelope: payment.toXDR() }, TESTNET)).toThrow(
      "does not call a contract",
    );
  });
});

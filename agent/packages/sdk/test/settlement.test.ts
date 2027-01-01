import { Keypair, Networks } from "@stellar/stellar-sdk";
import { beforeAll, describe, expect, it } from "vitest";
import { encodeOffer } from "../src/offer.ts";
import {
  decodeSettlement,
  encodeSettlement,
  readSettlement,
  type Settlement,
  signSettlement,
} from "../src/settlement.ts";
import { CONTRACT, LEDGER, PASSPHRASE, seller } from "./table.ts";

const where = { contract: CONTRACT, passphrase: PASSPHRASE };
const owner = Keypair.random();
let proposal: Settlement;

beforeAll(async () => {
  proposal = await signSettlement({
    ...where,
    bargain: 7,
    toSeller: 600_000_000n,
    owner: owner.publicKey(),
    sign: owner,
    expiresLedger: LEDGER + 1000,
  });
});

describe("a proposed split", () => {
  it("survives being sent as text, and says who proposed it", () => {
    const back = decodeSettlement(encodeSettlement(proposal));
    expect(back.bargain).toBe(7);
    expect(back.toSeller).toBe(600_000_000n);
    expect(readSettlement(back, where)).toEqual({
      by: owner.publicKey(),
      expiresLedger: LEDGER + 1000,
    });
  });

  it("cannot have its amount changed", () => {
    expect(() => readSettlement({ ...proposal, toSeller: 1n }, where)).toThrow("something else");
  });

  it("cannot be moved to another bargain, contract or network", () => {
    expect(() => readSettlement({ ...proposal, bargain: 8 }, where)).toThrow("something else");
    const elsewhere = { ...where, passphrase: Networks.PUBLIC };
    expect(() => readSettlement(proposal, elsewhere)).toThrow("does not match");
    const contract = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
    expect(() => readSettlement(proposal, { ...where, contract })).toThrow("different contract");
  });

  it("is not confused with an offer", () => {
    const offer = encodeOffer({
      contract: CONTRACT,
      by: "sell",
      terms: { buy: 1, sell: 2, price: 1300, deposit: 30, days: 14 },
      slips: seller.full.slipsFor({ price: 1300, deposit: 30, days: 14 }),
      auth: proposal.auth,
    });
    expect(() => decodeSettlement(offer)).toThrow("could not be read");
  });
});

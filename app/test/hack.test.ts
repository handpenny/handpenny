import {
  type Authority,
  firstUnproven,
  type Handpenny,
  keypairSigner,
  type Numbers,
  type Offer,
  Refused,
  type Slips,
  sealLimits,
  type Terms,
} from "@handpenny/sdk";
import { Keypair } from "@stellar/stellar-sdk";
import { expect, test, vi } from "vitest";
import { bestSlips, hack, type Stolen } from "../src/demo/hack.ts";

const limits = { price: 1500, deposit: 40, days: 30 };
const edge = { price: 1250, deposit: 25, days: 18 };
const { secret, seals } = sealLimits("buy", limits);
const stolen: Stolen = { agent: keypairSigner(Keypair.random()), secret, edge, buy: 1, sell: 2 };
const wrong = { price: 1, deposit: 2, days: 3 };
const guesses = Object.fromEntries(
  Object.entries(wrong).map(([field, byte]) => [field, new Uint8Array(32).fill(byte)]),
) as Slips;

test("a thief can prove exactly what the agent could prove", () => {
  const proven = (numbers: Numbers) =>
    firstUnproven("buy", seals, bestSlips(stolen, numbers, guesses), numbers);
  expect(proven(edge)).toBeUndefined();
  expect(proven({ price: 900, deposit: 0, days: 1 })).toBeUndefined();
  // One past the authority is not proven, even where the owner would have agreed.
  expect(proven({ ...edge, price: edge.price + 1 })).toBe("price");
  expect(proven({ ...edge, deposit: edge.deposit + 1 })).toBe("deposit");
  expect(proven({ ...edge, days: edge.days + 1 })).toBe("days");
});

/** A contract that checks the slips the way the real one does. */
function chain() {
  const rehearse = vi.fn(async (_taker: string, offer: Offer, _authority: Authority) => {
    const field = firstUnproven("buy", seals, offer.slips, offer.terms);
    if (field) throw new Refused(field === "price" ? 20 : field === "deposit" ? 21 : 22);
  });
  const handpenny = {
    clock: async () => ({ ledger: 100, now: 0 }),
    offer: async (_signer: unknown, terms: Terms, authority: Authority) => ({
      by: "buy",
      terms,
      slips: authority.slipsFor(terms),
      entry: "",
    }),
    rehearse,
  };
  return { handpenny: handpenny as unknown as Handpenny, rehearse };
}

test("inside the authority nobody is asked, so the answer cannot give the seller away", async () => {
  const { handpenny, rehearse } = chain();
  expect(await hack(handpenny, stolen, "G…", edge)).toEqual({ allowed: true });
  expect(rehearse).not.toHaveBeenCalled();
});

test("past the authority the contract refuses, inside the owner's limit or not", async () => {
  const { handpenny } = chain();
  expect(await hack(handpenny, stolen, "G…", { ...edge, price: 1300 })).toMatchObject({
    allowed: false,
    name: "BuyerPrice",
    within: true,
  });
  expect(await hack(handpenny, stolen, "G…", { ...edge, price: 1800 })).toMatchObject({
    allowed: false,
    name: "BuyerPrice",
    within: false,
  });
});

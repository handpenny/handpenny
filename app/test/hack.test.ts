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
/** A seller who would go down to this price. */
const sellerAt = (price: number) => ({
  agent: keypairSigner(Keypair.random()),
  secret: sealLimits("sell", { price, deposit: 20, days: 7 }).secret,
});
const seller = sellerAt(1200);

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

/** A contract that checks the buyer's slips the way the real one does. */
function chain() {
  const check = (offer: Offer, hash?: string) => {
    const field = firstUnproven("buy", seals, offer.slips, offer.terms);
    if (field) throw new Refused({ price: 20, deposit: 21, days: 22 }[field] as 20, hash);
  };
  const rehearse = vi.fn(async (_taker: string, offer: Offer) => check(offer));
  const strikeAnyway = vi.fn(
    async (
      _taker: unknown,
      offer: Offer,
      _authority: Authority,
      like: { offer: Offer; authority: Authority },
    ) => {
      // This one has to be a strike that works, or there is nothing to borrow.
      expect(firstUnproven("buy", seals, like.offer.slips, like.offer.terms)).toBeUndefined();
      expect(like.authority.covers(like.offer.terms)).toBe(true);
      check(offer, "f00d");
    },
  );
  const handpenny = {
    clock: async () => ({ ledger: 100, now: 0 }),
    offer: async (_signer: unknown, terms: Terms, authority: Authority) => ({
      by: "buy",
      terms,
      slips: authority.slipsFor(terms),
      entry: "",
    }),
    rehearse,
    strikeAnyway,
  };
  return { handpenny: handpenny as unknown as Handpenny, rehearse, strikeAnyway };
}

test("inside the authority nobody is asked, so the answer cannot give the seller away", async () => {
  const { handpenny, rehearse, strikeAnyway } = chain();
  expect(await hack(handpenny, stolen, seller, edge)).toEqual({ allowed: true });
  expect(rehearse).not.toHaveBeenCalled();
  expect(strikeAnyway).not.toHaveBeenCalled();
});

test("past the authority the contract refuses on the ledger, inside the owner's limit or not", async () => {
  const { handpenny } = chain();
  const refused = { allowed: false, name: "BuyerPrice", hash: "f00d" };
  expect(await hack(handpenny, stolen, seller, { ...edge, price: 1300 })).toMatchObject({
    ...refused,
    within: true,
  });
  expect(await hack(handpenny, stolen, seller, { ...edge, price: 1800 })).toMatchObject({
    ...refused,
    within: false,
  });
  // The seller would not go this low either, and still the buyer's seal says no first.
  expect(await hack(handpenny, stolen, seller, { price: 1800, deposit: 0, days: 0 })).toMatchObject(
    refused,
  );
});

test("owners who could never agree leave nothing to borrow, so the contract is only asked", async () => {
  const { handpenny, strikeAnyway } = chain();
  const verdict = await hack(handpenny, stolen, sellerAt(1600), { ...edge, price: 1800 });
  expect(verdict).toMatchObject({ allowed: false, name: "BuyerPrice" });
  expect(verdict).not.toHaveProperty("hash");
  expect(strikeAnyway).not.toHaveBeenCalled();
});

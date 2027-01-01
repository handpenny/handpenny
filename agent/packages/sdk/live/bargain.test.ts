/**
 * One bargain from start to finish on Stellar testnet, with fresh accounts.
 * Also the attack the contract exists to stop: an agent whose real key signs a
 * price its owner never allowed.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { Refused } from "../src/errors.ts";
import { Authority, sealLimits } from "../src/limits.ts";
import { split } from "../src/money.ts";
import { decodeOffer, encodeOffer } from "../src/offer.ts";
import { WASM_HASH } from "../src/spec.generated.ts";
import { hashText } from "../src/text.ts";
import { handpenny, openPair, type Pair, table, XLM } from "./world.ts";

let pair: Pair;
beforeAll(async () => {
  pair = await openPair();
});

describe("a bargain on testnet", () => {
  it("is struck by the code this SDK was made for", async () => {
    expect(await handpenny.code()).toBe(WASM_HASH);
  });

  it("shows both mandates to anyone, but not the limits", async () => {
    const { buyer, seller, ids } = pair;
    const [one, two] = await handpenny.mandates([ids.buy, ids.sell]);
    expect(one?.owner).toBe(buyer.owner.address);
    expect(one?.seals).toEqual(buyer.seals);
    expect(two?.agent).toBe(seller.agent.address);
    expect(two?.state).toEqual({ kind: "open" });
    expect(await handpenny.allowance(XLM, buyer.owner.address)).toBe(5_000_000_000n);
  });

  it("refuses a hacked buyer's agent that signs 1,600 with its real key", async () => {
    const { buyer, offerAt } = pair;
    const offer = await offerAt(1600);
    const granted = Authority.grant(buyer.secret, buyer.secret.limits);
    // A thief with every slip the owner could ever hand out gets the deposit and
    // the days right, and passes off the slip for 1,500 as proof of 1,600.
    const best = granted.slipsFor({ ...offer.terms, price: 1500 });
    const forged = { slipsFor: () => best } as unknown as Authority;
    const refusal = { name: "Refused", reason: "BuyerPrice", code: 20 };
    await expect(handpenny.strike(buyer.agent, offer, forged)).rejects.toMatchObject(refusal);
    await expect(handpenny.rehearse(buyer.agent.address, offer, forged)).rejects.toMatchObject(
      refusal,
    );
  });

  it("puts such a refusal on the ledger when asked to", async () => {
    const { buyer, seller, ids, offerAt } = pair;
    const granted = Authority.grant(buyer.secret, buyer.secret.limits);
    const { ledger } = await handpenny.clock();
    const honest = { ...ids, price: 1500, deposit: 30, days: 14 };
    const like = await handpenny.offer(buyer.agent, honest, granted, ledger + 100);
    // The key is real and so is the signature. Only the slip proves too little.
    const made = sealLimits("buy", { price: 1750, deposit: 30, days: 14 });
    const reach = Authority.grant(made.secret, made.secret.limits);
    const greedy = await handpenny.offer(
      buyer.agent,
      { ...honest, price: 1750 },
      reach,
      ledger + 100,
    );
    const offer = { ...greedy, slips: like.slips };

    const sellers = Authority.grant(seller.secret, seller.secret.limits);
    const refused = await handpenny
      .strikeAnyway(seller.agent, offer, sellers, { offer: like, authority: sellers })
      .catch((error: unknown) => error);
    if (!(refused instanceof Refused) || !refused.hash) throw refused;
    expect(refused.reason).toBe("BuyerPrice");
    expect(await handpenny.past(refused.hash)).toMatchObject({
      worked: false,
      error: { reason: "BuyerPrice" },
      strike: { terms: { price: 1750 } },
    });
    // Nothing else happened: both mandates are as good as before.
    await handpenny.check(await offerAt(1350));
    console.log({ refused: refused.hash });
  });

  it("strikes at an agreed price, pays the deposit and holds the rest", async () => {
    const { buyer, seller, offerAt } = pair;
    const offer = decodeOffer(encodeOffer(await offerAt(1350)));
    await handpenny.check(offer);

    const before = await handpenny.balance(XLM, seller.owner.address);
    const granted = Authority.grant(buyer.secret, { price: 1400, deposit: 30, days: 21 });
    // A rehearsal goes through and leaves everything as it was.
    await handpenny.rehearse(buyer.agent.address, offer, granted);
    expect((await handpenny.mandate(offer.terms.buy))?.state).toEqual({ kind: "open" });
    const struck = await handpenny.strike(buyer.agent, offer, granted);
    const { total, deposit, held } = split(table.step, 1350, 30);

    const bargain = await handpenny.bargain(struck.id);
    expect(bargain).toMatchObject({ price: total, deposit, held, state: { kind: "struck" } });
    expect(await handpenny.balance(XLM, seller.owner.address)).toBe(before + deposit);
    await expect(handpenny.check(offer)).rejects.toThrow("is closed");

    const evidence = hashText("waybill 118, signed by the gate");
    const sent = await handpenny.deliver(seller.owner, struck.id, evidence);
    const delivered = await handpenny.bargain(struck.id);
    expect(delivered?.state.kind).toBe("delivered");

    const paid = await handpenny.accept(buyer.owner, struck.id);
    const closed = await handpenny.bargain(struck.id);
    expect(closed).toMatchObject({ held: 0n, state: { kind: "paid" } });

    const costs = { ...pair.costs, strike: struck.fee, deliver: sent.fee, accept: paid.fee };
    // A user should never be charged for anything but their own entries.
    for (const fee of Object.values(costs)) expect(fee).toBeLessThan(5_000_000n); // half an XLM
    console.log({ bargain: struck.id, strike: struck.hash, accept: paid.hash, costs });
  });
});

/** When the goods are wrong: object, agree a split, close. On Stellar testnet. */
import { beforeAll, describe, expect, it } from "vitest";
import { Authority } from "../src/limits.ts";
import { decodeSettlement, encodeSettlement, readSettlement } from "../src/settlement.ts";
import { hashText } from "../src/text.ts";
import { handpenny, openPair, type Pair, XLM } from "./world.ts";

let pair: Pair;
let id: number;
beforeAll(async () => {
  pair = await openPair();
  const granted = Authority.grant(pair.buyer.secret, { price: 1400, deposit: 30, days: 21 });
  id = (await handpenny.strike(pair.buyer.agent, await pair.offerAt(1300), granted)).id;
});

describe("a disputed bargain on testnet", () => {
  it("keeps both owners from jumping the queue", async () => {
    const { buyer, seller } = pair;
    await expect(handpenny.claim(seller.owner, id)).rejects.toMatchObject({
      reason: "NotDelivered",
    });
    await expect(handpenny.reclaim(buyer.owner, id)).rejects.toMatchObject({ reason: "NotDueYet" });
    await expect(handpenny.revoke(buyer.owner, pair.ids.buy)).rejects.toMatchObject({
      reason: "MandateClosed",
    });
  });

  it("stops the clock on an objection, then pays out the split both signed", async () => {
    const { buyer, seller } = pair;
    await handpenny.deliver(seller.owner, id, hashText("waybill 119"));
    await handpenny.object(buyer.owner, id, hashText("12 of the 40 chairs are cracked"));
    const objected = await handpenny.bargain(id);
    expect(objected?.state).toEqual({ kind: "objected" });
    expect(objected?.held).toBe(910_000_000n); // 130 XLM less the 30% deposit

    // The buyer proposes 60 of the 91 XLM and sends the seller one line of text.
    const { ledger } = await handpenny.clock();
    const proposal = await handpenny.proposeSplit(buyer.owner, id, 600_000_000n, ledger + 100);
    const received = decodeSettlement(encodeSettlement(proposal));
    expect(readSettlement(received, handpenny.network).by).toBe(buyer.owner.address);

    const before = await handpenny.balance(XLM, buyer.owner.address);
    await handpenny.settle(seller.owner, received);
    expect(await handpenny.bargain(id)).toMatchObject({
      held: 0n,
      state: { kind: "split", toSeller: 600_000_000n },
    });
    expect(await handpenny.balance(XLM, buyer.owner.address)).toBe(before + 310_000_000n);
  });
});

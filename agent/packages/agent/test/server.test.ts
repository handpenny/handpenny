import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Authority, encodeAuthority, type Numbers } from "@handpenny/sdk";
import { afterEach, describe, expect, it } from "vitest";
import type { Turn } from "../src/negotiator.ts";
import { findPartner, type SeatFile, seatFile, takeSeat } from "../src/seat.ts";
import { haggleServer } from "../src/server.ts";
import { template } from "../src/speaker.ts";
import { greet, haggleAt, say, sendAuthority } from "../src/wire.ts";
import { allOf, BRIEF, buyerLimits, type FakeChain, type Player, table } from "./fake.ts";

const open: Server[] = [];
afterEach(() => {
  for (const server of open.splice(0)) server.close();
});

const fileFor = (who: Player, numbers?: Numbers): SeatFile =>
  seatFile({
    mandate: who.mandate,
    agentKey: who.agentKey,
    authority: numbers ? Authority.grant(who.secret, numbers) : allOf(who),
    plan: who.plan,
    brief: BRIEF,
  });

/** Put the seller's agent at a URL. */
async function stand(chain: FakeChain, seller: Player, numbers?: Numbers) {
  const seat = await takeSeat(fileFor(seller, numbers), chain);
  const heard: { partner: number; turn: Turn }[] = [];
  const server = haggleServer({
    seat,
    speaker: template,
    onStep: (partner, { turn }) => heard.push({ partner, turn }),
  });
  open.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, heard };
}

const post = (url: string, body: string) => fetch(url, { method: "POST", body });

describe("an agent at a URL", () => {
  it("says who it speaks for, and nothing about how far it may go", async () => {
    const { chain, seller } = table();
    const { url } = await stand(chain, seller);
    expect(await greet(url)).toMatchObject({ mandate: 2, side: "sell", brief: BRIEF });
    const raw = await (await fetch(url)).text();
    expect(raw).not.toMatch(/1213|authority|limit|slip/);
  });

  it("haggles until a bargain is struck", async () => {
    const { chain, buy, seller } = table();
    const { url, heard } = await stand(chain, seller);
    for await (const _ of haggleAt(url, buy, 1)) void _;
    expect(chain.struck).toHaveLength(1);
    expect(buy.over).toBe(true);
    expect(heard.length).toBeGreaterThan(4);
    // The goods are gone, so the next one to ask is told so.
    await expect(say(url, 1, { text: "More chairs?" })).rejects.toThrow("no longer on the table");
  });

  it("uses more room as soon as its owner sends it", async () => {
    const { chain, buy, seller } = table();
    // With this much the seller cannot go below 1,600, which the buyer will never pay.
    const { url } = await stand(chain, seller, { price: 1600, deposit: 50, days: 25 });
    let sent = false;
    for await (const said of haggleAt(url, buy, 1)) {
      if (said.by === "them" && !sent) {
        sent = true;
        await sendAuthority(url, encodeAuthority(allOf(seller)));
      }
    }
    expect(chain.struck).toHaveLength(1);
  });
});

describe("someone who is not the other agent", () => {
  it("cannot start a talk, or end one", async () => {
    const { chain, buy, seller } = table();
    const { url } = await stand(chain, seller);
    const first = await buy.next();
    let heard = await say(url, 1, first.turn);
    for (const turn of [
      { text: "junk" },
      { text: "junk", offer: "AAAA" },
      { text: "junk", offer: heard.offer ?? "" },
    ]) {
      for (let i = 0; i < 3; i++) await expect(say(url, 1, turn)).rejects.toThrow(url);
    }
    await say(url, 1, { text: "Bye", walked: true });
    await say(url, 1, { text: "Signed!", struck: { bargain: 9, hash: "00" } });

    // The real agent carries on as if nothing had happened.
    while (!buy.over) {
      const step = await buy.next(heard);
      heard = await say(url, 1, step.turn);
      if (heard.struck) buy.close();
    }
    expect(chain.struck).toHaveLength(1);
  });

  it("cannot raise the agent's authority", async () => {
    const { chain, buyer, seller } = table();
    const { url } = await stand(chain, seller);
    await expect(sendAuthority(url, encodeAuthority(allOf(buyer)))).rejects.toThrow("seal");
    await expect(sendAuthority(url, "nonsense")).rejects.toThrow("not an authority code");
  });
});

describe("requests that make no sense", () => {
  it.each([
    ["not JSON", "/turn", "{", 400],
    ["the wrong shape", "/turn", JSON.stringify({ mandate: -1, turn: { text: "hi" } }), 400],
    ["far too much", "/turn", JSON.stringify({ x: "x".repeat(20_000) }), 413],
    ["nowhere", "/limits", "{}", 404],
    ["a mandate that is not there", "/turn", '{"mandate":77,"turn":{"text":"hi"}}', 409],
    ["our own side", "/turn", '{"mandate":2,"turn":{"text":"hi"}}', 409],
  ])("%s", async (_, path, body, status) => {
    const { chain, seller } = table();
    const { url } = await stand(chain, seller);
    const response = await post(url + path, body);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: expect.any(String) });
  });
});

describe("a seat file", () => {
  it("never holds the owner's limits or seeds", () => {
    const { buyer } = table();
    const text = JSON.stringify(fileFor(buyer, { price: 1300, deposit: 20, days: 14 }));
    expect(text).not.toContain(String(buyerLimits.price));
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(
      ["agentKey", "authority", "brief", "mandate", "plan"].sort(),
    );
  });

  it("can leave the key out and take it from elsewhere", async () => {
    const { chain, buyer } = table();
    const { agentKey, ...file } = fileFor(buyer);
    await expect(takeSeat(file, chain)).rejects.toThrow("HANDPENNY_AGENT_KEY");
    expect((await takeSeat(file, chain, agentKey)).signer.address).toBe(buyer.signer.address);
  });

  it("is refused with a reason when something does not match the chain", async () => {
    const { chain, buyer, seller } = table();
    const file = fileFor(buyer);
    const wrong = (change: object) => takeSeat({ ...file, ...change }, chain);
    await expect(wrong({ mandate: 9 })).rejects.toThrow("there is no mandate 9");
    await expect(wrong({ agentKey: seller.agentKey })).rejects.toThrow("names another agent");
    await expect(wrong({ brief: "41 chairs" })).rejects.toThrow("not the one on-chain");
    await expect(wrong({ authority: fileFor(seller).authority })).rejects.toThrow("seal");
    await expect(wrong({ plan: { ...file.plan, pace: "wild" } })).rejects.toThrow("pace");
    buyer.mandate.state = { kind: "revoked" };
    await expect(wrong({})).rejects.toThrow("mandate 1 is revoked");
  });
});

describe("finding a partner", () => {
  it("wants the same goods, and both owners willing", async () => {
    const { chain, buyer, seller } = table();
    const ours = { chain, mine: buyer.mandate };
    expect(await findPartner(ours, 2)).toBe(seller.mandate);
    seller.mandate.onlyWith = seller.mandate.owner;
    await expect(findPartner(ours, 2)).rejects.toThrow("not meant for each other");
    seller.mandate.table = { ...seller.mandate.table, inspectSecs: 60 };
    await expect(findPartner(ours, 2)).rejects.toThrow("other goods");
  });
});

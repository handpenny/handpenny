import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Authority, encodeAuthority, encodeOffer } from "@handpenny/sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { mcpServer } from "../src/mcp.ts";
import { seatFile, takeSeat } from "../src/seat.ts";
import { haggleServer } from "../src/server.ts";
import { template } from "../src/speaker.ts";
import { allOf, BRIEF, buyerLimits, type FakeChain, type Player, table } from "./fake.ts";

const closing: (() => unknown)[] = [];
afterEach(async () => {
  for (const close of closing.splice(0)) await close();
});

/** An assistant with a seat. `call` returns what the tool said, or throws its error. */
async function assistant(chain: FakeChain, who: Player, authority = allOf(who)) {
  const file = seatFile({ ...who, authority, brief: BRIEF });
  const server = mcpServer(await takeSeat(file, chain));
  const client = new Client({ name: "test", version: "1.0.0" });
  const [here, there] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(there), client.connect(here)]);
  closing.push(() => client.close());
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const text = (result.content as { text: string }[]).map((c) => c.text).join("\n");
    if (result.isError) throw new Error(text);
    return JSON.parse(text) as Record<string, unknown>;
  };
  return { client, call };
}

describe("an assistant at the table", () => {
  it("is told the goal and the rules, and not its authority", async () => {
    const { chain, buyer } = table();
    const { client, call } = await assistant(chain, buyer);
    const seen = JSON.stringify([
      await call("look_at_table"),
      client.getInstructions(),
      await client.listTools(),
    ]);
    expect(seen).toContain("1,000 XLM");
    expect(seen).not.toContain(String(buyerLimits.price));
    expect(seen).not.toContain("1,537");
  });

  it("can haggle with another assistant until one of them signs", async () => {
    const { chain, buyer, seller } = table();
    const buy = await assistant(chain, buyer);
    const sell = await assistant(chain, seller);
    const bid = await buy.call("make_offer", { mandate: 2, price: "1,100", deposit: 20, days: 14 });
    expect(await sell.call("read_offer", { offer: bid.offer })).toEqual({
      price: "1,100 XLM",
      deposit: "20%",
      delivery: "14 days",
      you_may_take_it: false,
    });
    await expect(sell.call("take_offer", { offer: bid.offer })).rejects.toThrow("does not allow");

    const ask = await sell.call("make_offer", { mandate: 1, price: "1300", deposit: 30, days: 14 });
    await buy.call("read_offer", { offer: ask.offer });
    const struck = await buy.call("take_offer", { offer: ask.offer });
    expect(struck).toMatchObject({ bargain: 1, price: "1,300 XLM" });
    expect(chain.struck).toEqual([{ buy: 1, sell: 2, price: 1300, deposit: 30, days: 14 }]);
  });

  it("cannot sign past its authority until the owner sends more", async () => {
    const { chain, buyer } = table();
    const some = Authority.grant(buyer.secret, { price: 1200, deposit: 20, days: 14 });
    const { call } = await assistant(chain, buyer, some);
    const offer = { mandate: 2, price: "1400", deposit: 20, days: 14 };
    await expect(call("make_offer", offer)).rejects.toThrow("does not allow you to go that far");
    await expect(call("add_authority", { code: "please" })).rejects.toThrow("not an authority");
    await call("add_authority", { code: encodeAuthority(allOf(buyer)) });
    expect(await call("make_offer", offer)).toMatchObject({ price: "1,400 XLM" });
  });

  it("is told what is wrong with a price", async () => {
    const { chain, buyer } = table();
    const { call } = await assistant(chain, buyer);
    const price = (text: string) =>
      call("make_offer", { mandate: 2, price: text, deposit: 20, days: 14 });
    await expect(price("1100.5")).rejects.toThrow("a multiple of 1 XLM");
    await expect(price("1,10")).rejects.toThrow("not an amount");
    await expect(price("0")).rejects.toThrow("above zero");
    await expect(price("10001")).rejects.toThrow("at most 10,000 XLM");
  });

  it("gets suggestions that fit what was said", async () => {
    const { chain, buyer, seller } = table();
    const { call } = await assistant(chain, buyer);
    expect(await call("suggest_offers")).toMatchObject({
      offers: [{ price: "1,000 XLM", deposit: "10%", delivery: "7 days" }],
    });
    const gift = await chain.offer(
      seller.signer,
      { buy: 1, sell: 2, price: 1213, deposit: 17, days: 8 },
      allOf(seller),
      1100,
    );
    for (let i = 0; i < 6; i++) {
      await call("make_offer", { mandate: 2, price: "1000", deposit: 10, days: 7 });
    }
    await call("read_offer", { offer: encodeOffer(gift) });
    expect(await call("suggest_offers")).toEqual({ advice: "Take their last offer." });
  });

  it("can talk to an agent that stands at a URL", async () => {
    const { chain, buyer, seller } = table();
    const seat = await takeSeat(
      seatFile({ ...seller, authority: allOf(seller), brief: BRIEF }),
      chain,
    );
    const http: Server = haggleServer({ seat, speaker: template });
    await new Promise<void>((done) => http.listen(0, "127.0.0.1", done));
    closing.push(() => http.close());
    const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;

    const { call } = await assistant(chain, buyer);
    expect(await call("talk_to_agent", { url })).toMatchObject({ mandate: 2, side: "sell" });
    const mine = { mandate: 2, price: "1200", deposit: 20, days: 14 };
    const { offer } = await call("make_offer", mine);
    const heard = await call("talk_to_agent", { url, words: "Good morning.", offer });
    expect(heard).toMatchObject({ they_walked_away: false });
    const theirs = heard.their_offer as { offer: string; price: string };
    expect(theirs.price).toBe("1,700 XLM");
    expect(theirs).toMatchObject({ you_may_take_it: false });
  });
});

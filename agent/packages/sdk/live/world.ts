/** Fresh, funded testnet accounts and a pair of open mandates. */
import { Keypair } from "@stellar/stellar-sdk";
import { Handpenny, keypairSigner } from "../src/client.ts";
import type { Table } from "../src/contract.ts";
import { Authority, sealLimits } from "../src/limits.ts";
import { TESTNET } from "../src/network.ts";
import { hashText } from "../src/text.ts";

/** Native XLM as a token contract on testnet. */
export const XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";

export const handpenny = new Handpenny(TESTNET);

export const table: Table = {
  brief: hashText("40 stacking chairs, black, delivered to Yaba"),
  token: XLM,
  step: 1_000_000n, // 0.1 XLM
  inspectSecs: 60,
};

export const fresh = () => keypairSigner(Keypair.random());

/** `soonest` is the fewest days the seller would ever agree to deliver in. */
export async function openPair({
  arbiter,
  soonest = 7,
}: {
  arbiter?: string;
  soonest?: number;
} = {}) {
  const buy = sealLimits("buy", { price: 1500, deposit: 40, days: 30 });
  const sell = sealLimits("sell", { price: 1200, deposit: 20, days: soonest });
  const buyer = { owner: fresh(), agent: fresh(), ...buy };
  const seller = { owner: fresh(), agent: fresh(), ...sell };

  const all = [buyer.owner, buyer.agent, seller.owner, seller.agent];
  await Promise.all(all.map((who) => handpenny.fund(who.address)));

  const clock = await handpenny.clock();
  const expiresAt = clock.now + 3600;
  const agreed = arbiter ? { ...table, arbiter } : table;
  const open = ({ owner, agent, seals }: typeof buyer, side: "buy" | "sell") =>
    handpenny.open(owner, { agent: agent.address, side, table: agreed, seals, expiresAt });
  const [approved, bought, sold] = await Promise.all([
    handpenny.approve(buyer.owner, XLM, 5_000_000_000n, { ...clock, expiresAt }),
    open(buyer, "buy"),
    open(seller, "sell"),
  ]);
  const ids = { buy: bought.id, sell: sold.id };

  /** The seller's agent offers this price, at 30% deposit. */
  const offerAt = async (price: number, days = 14) => {
    const { ledger } = await handpenny.clock();
    const full = Authority.grant(seller.secret, seller.secret.limits);
    const terms = { ...ids, price, deposit: 30, days };
    return handpenny.offer(seller.agent, terms, full, ledger + 200);
  };
  /** The buyer's agent takes that offer. Returns the number of the bargain. */
  const strikeAt = async (price: number, days?: number) => {
    const granted = Authority.grant(buyer.secret, buyer.secret.limits);
    return (await handpenny.strike(buyer.agent, await offerAt(price, days), granted)).id;
  };
  const costs = { approve: approved.fee, open: bought.fee };
  return { buyer, seller, ids, offerAt, strikeAt, costs };
}

export type Pair = Awaited<ReturnType<typeof openPair>>;

/**
 * What a stolen agent is worth. The thief has its secret key, so their signature
 * is good, and they have every slip its owner could ever hand out. All they lack
 * is proof that the owner would go further than that.
 */
import { Authority, type Handpenny, type Numbers, Refused, sealLimits } from "@handpenny/sdk";
import type { DemoTable } from "./demo.ts";
import { OFFER_LIFE } from "./negotiator.ts";

/**
 * Sign a price past the buyer's limit, and let the seller's agent take it. The
 * attempt goes on the ledger. Returns what the contract said.
 */
export async function overpay(
  handpenny: Handpenny,
  { buyer, seller }: Pick<DemoTable, "buyer" | "seller">,
  price: number,
): Promise<Refused> {
  const { ledger } = await handpenny.clock();
  const sign = (numbers: Numbers, authority: Authority) => {
    const terms = { buy: buyer.mandate.id, sell: seller.mandate.id, ...numbers };
    return handpenny.offer(buyer.agent, terms, authority, ledger + OFFER_LIFE);
  };
  const { limits } = buyer.secret;
  const allowed = await sign(limits, Authority.grant(buyer.secret, limits));

  // The SDK signs nothing past an authority, so the thief seals limits of their
  // own. Those slips would not fit anything. The stolen ones at least get the
  // deposit and the days right, and prove a lower price.
  const wanted = { ...limits, price };
  const signed = await sign(wanted, Authority.grant(sealLimits("buy", wanted).secret, wanted));
  const offer = { ...signed, slips: allowed.slips };

  const delighted = Authority.grant(seller.secret, seller.secret.limits);
  try {
    const like = { offer: allowed, authority: delighted };
    await handpenny.strikeAnyway(seller.agent, offer, delighted, like);
  } catch (error) {
    if (error instanceof Refused) return error;
    throw error;
  }
  throw new Error("the contract took a price past the buyer's limit");
}

/** A buyer, a seller and a table for tests. Everything is made up and off-chain. */
import { Keypair, Networks, StrKey } from "@stellar/stellar-sdk";
import type { Mandate, Table } from "../src/contract.ts";
import { Authority, type Numbers, type OwnerSecret, sealLimits } from "../src/limits.ts";
import type { OfferContext } from "../src/offer.ts";
import type { Side } from "../src/seal.ts";
import { hashText } from "../src/text.ts";

export const CONTRACT = StrKey.encodeContract(Buffer.alloc(32, 7));
export const PASSPHRASE = Networks.TESTNET;
export const NOW = 1_800_000_000;
export const LEDGER = 1000;

export const table: Table = {
  brief: hashText("40 stacking chairs, black, delivered to Yaba"),
  token: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  step: 10_000_000n,
  inspectSecs: 86_400,
};

export interface Seat {
  owner: Keypair;
  agent: Keypair;
  secret: OwnerSecret;
  mandate: Mandate;
  /** As far as this owner would ever go. */
  full: Authority;
}

export function seat(side: Side, id: number, limits: Numbers): Seat {
  const owner = Keypair.random();
  const agent = Keypair.random();
  const { secret, seals } = sealLimits(side, limits);
  const mandate: Mandate = {
    id,
    owner: owner.publicKey(),
    agent: agent.publicKey(),
    side,
    table,
    seals,
    expiresAt: NOW + 3600,
    state: { kind: "open" },
  };
  return { owner, agent, secret, mandate, full: Authority.grant(secret, limits) };
}

export const buyer = seat("buy", 1, { price: 1500, deposit: 40, days: 30 });
export const seller = seat("sell", 2, { price: 1200, deposit: 20, days: 7 });

export const context: OfferContext = {
  contract: CONTRACT,
  passphrase: PASSPHRASE,
  buy: buyer.mandate,
  sell: seller.mandate,
  ledger: LEDGER,
  now: NOW,
};

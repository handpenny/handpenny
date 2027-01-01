/**
 * Sets a table on testnet: two owners, two agents, sealed limits, real accounts.
 * The command line demo and the web app both start here.
 */
import {
  type AuthSigner,
  formatAmount,
  type Handpenny,
  hashText,
  keypairSigner,
  type Mandate,
  type Numbers,
  type OwnerSecret,
  type Side,
  type Signer,
  sealLimits,
  type TokenInfo,
} from "@handpenny/sdk";
import { Asset, Keypair, Networks, Operation } from "@stellar/stellar-sdk";
import { Negotiator } from "./negotiator.ts";
import { type AskOwner, inStages } from "./owner.ts";
import type { Speaker } from "./speaker.ts";
import type { Plan } from "./strategy.ts";

/** Native XLM as a token contract on testnet. */
export const TESTNET_XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";

/** Circle's USDC on testnet. It has no value, and can be bought with test XLM. */
export const TESTNET_USDC = new Asset(
  "USDC",
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
);

export interface Party {
  /** Sealed on-chain. Only the owner ever sees these. */
  limits: Numbers;
  plan: Plan;
}

export interface Scenario {
  name: string;
  brief: string;
  token: string;
  /** The asset behind the token, if it is not XLM. The owners have to let it in first. */
  asset?: Asset;
  /** Token units per price step. */
  step: bigint;
  inspectSecs: number;
  buyer: Party;
  seller: Party;
}

/** Prices are in tenths of an XLM, so 1,500 steps is 150 XLM. */
export const CHAIRS: Scenario = {
  name: "40 chairs",
  brief:
    "40 stacking chairs, black, steel frame, new. Delivered to the community hall in Yaba, Lagos.",
  token: TESTNET_XLM,
  step: 1_000_000n,
  inspectSecs: 60,
  buyer: {
    limits: { price: 1500, deposit: 40, days: 30 },
    plan: {
      hope: { price: 1000, deposit: 10, days: 7 },
      care: { price: 3, deposit: 2, days: 1 },
      rounds: 7,
      pace: "steady",
    },
  },
  seller: {
    limits: { price: 1200, deposit: 20, days: 7 },
    plan: {
      hope: { price: 1700, deposit: 60, days: 30 },
      care: { price: 2, deposit: 3, days: 1 },
      rounds: 7,
      pace: "steady",
    },
  },
};

/** A smaller order, in USDC. The buyer gives ground late and the seller early. */
export const BAGS: Scenario = {
  name: "200 tote bags",
  brief: "200 cotton tote bags, natural, printed on one side. Delivered to Tejuosho market, Lagos.",
  token: TESTNET_USDC.contractId(Networks.TESTNET),
  asset: TESTNET_USDC,
  step: 1_000_000n,
  inspectSecs: 3600,
  buyer: {
    limits: { price: 900, deposit: 50, days: 21 },
    plan: {
      hope: { price: 600, deposit: 10, days: 5 },
      care: { price: 2, deposit: 1, days: 2 },
      rounds: 6,
      pace: "firm",
    },
  },
  seller: {
    limits: { price: 700, deposit: 30, days: 10 },
    plan: {
      hope: { price: 1000, deposit: 60, days: 21 },
      care: { price: 2, deposit: 2, days: 1 },
      rounds: 6,
      pace: "eager",
    },
  },
};

/** One side of the table, with everything its owner knows. */
export interface Owner {
  side: Side;
  owner: AuthSigner;
  agent: AuthSigner;
  /** The agent's secret key, for a seat file. */
  agentKey: string;
  secret: OwnerSecret;
  mandate: Mandate;
}

/** The transactions that set a table. */
export interface SetUp {
  approve: string;
  buy: string;
  sell: string;
}

export interface DemoTable {
  buyer: Owner;
  seller: Owner;
  token: TokenInfo;
  hashes: SetUp;
  /** Sit both agents down. Call once. */
  agents(): { buy: Negotiator; sell: Negotiator };
}

export type Progress =
  | { step: "accounts" }
  | { step: "mandates" }
  | { step: "ready"; buy: number; sell: number; hashes: SetUp };

export interface DemoOptions {
  buyerSpeaker: Speaker;
  sellerSpeaker: Speaker;
  onProgress?: (progress: Progress) => void;
  /** Put a person in charge of an owner's answer. By default limits are released in stages. */
  askBuyer?: AskOwner;
  askSeller?: AskOwner;
}

/** How long the demo's mandates last. */
const HOUR = 3600;
/** Test XLM to spend on another asset at most. Friendbot gives everyone 10,000. */
const MOST_XLM = "5000";

/** Let both owners hold an asset, and buy the buyer enough of it for any price at this table. */
async function stock(
  handpenny: Handpenny,
  asset: Asset,
  buyer: Signer,
  seller: Signer,
  amount: string,
): Promise<void> {
  const trust = Operation.changeTrust({ asset });
  const buy = Operation.pathPaymentStrictReceive({
    sendAsset: Asset.native(),
    sendMax: MOST_XLM,
    destination: buyer.address,
    destAsset: asset,
    destAmount: amount,
  });
  await Promise.all([handpenny.transact(buyer, [trust, buy]), handpenny.transact(seller, [trust])]);
}

export async function setTable(
  handpenny: Handpenny,
  scenario: Scenario,
  options: DemoOptions,
): Promise<DemoTable> {
  const { onProgress } = options;
  const person = (side: Side, { limits }: Party) => {
    const agentKey = Keypair.random();
    return {
      owner: keypairSigner(Keypair.random()),
      agent: keypairSigner(agentKey),
      agentKey: agentKey.secret(),
      ...sealLimits(side, limits),
    };
  };
  const people = {
    buy: person("buy", scenario.buyer),
    sell: person("sell", scenario.seller),
  };

  onProgress?.({ step: "accounts" });
  const accounts = [people.buy, people.sell].flatMap(({ owner, agent }) => [owner, agent]);
  const [token] = await Promise.all([
    handpenny.token(scenario.token),
    ...accounts.map(({ address }) => handpenny.fund(address)),
  ]);

  if (scenario.asset) {
    const most = scenario.step * BigInt(scenario.buyer.limits.price);
    const amount = formatAmount(most, token.decimals).replaceAll(",", "");
    await stock(handpenny, scenario.asset, people.buy.owner, people.sell.owner, amount);
  }

  onProgress?.({ step: "mandates" });
  const clock = await handpenny.clock();
  const expiresAt = clock.now + HOUR;
  const table = {
    brief: hashText(scenario.brief),
    token: scenario.token,
    step: scenario.step,
    inspectSecs: scenario.inspectSecs,
  };
  const open = async (side: Side) => {
    const { owner, agent, seals } = people[side];
    return handpenny.open(owner, { agent: agent.address, side, table, seals, expiresAt });
  };
  // Approve a round number well above the limit, so the allowance gives no hint of it.
  const allowance = scenario.step * 10_000n;
  const [approved, bought, sold] = await Promise.all([
    handpenny.approve(people.buy.owner, scenario.token, allowance, { ...clock, expiresAt }),
    open("buy"),
    open("sell"),
  ]);
  const [buy, sell] = await handpenny.mandates([bought.id, sold.id]);
  if (!buy || !sell) throw new Error("the mandates did not appear on-chain");
  const hashes = { approve: approved.hash, buy: bought.hash, sell: sold.hash };
  onProgress?.({ step: "ready", buy: buy.id, sell: sell.id, hashes });

  const buyer: Owner = { side: "buy", mandate: buy, ...people.buy };
  const seller: Owner = { side: "sell", mandate: sell, ...people.sell };
  const sit = (me: Owner, them: Owner, party: Party, speaker: Speaker, askMe?: AskOwner) => {
    const { first, ask } = inStages(me.secret, party.plan.hope);
    return new Negotiator({
      chain: handpenny,
      signer: me.agent,
      mine: me.mandate,
      theirs: them.mandate,
      authority: first,
      askOwner: askMe ?? ask,
      plan: party.plan,
      speaker,
      token,
      brief: scenario.brief,
    });
  };
  return {
    buyer,
    seller,
    token,
    hashes,
    agents: () => ({
      buy: sit(buyer, seller, scenario.buyer, options.buyerSpeaker, options.askBuyer),
      sell: sit(seller, buyer, scenario.seller, options.sellerSpeaker, options.askSeller),
    }),
  };
}

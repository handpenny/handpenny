/**
 * `handpenny demo`: two agents haggle over 40 chairs on testnet and strike a
 * real bargain, after a thief has tried to overspend with the buyer's agent. A
 * second order goes wrong, and its owners settle it. Every transaction goes into
 * a receipt that `handpenny verify` can check.
 */
import { writeFile } from "node:fs/promises";
import {
  explorerLink,
  formatAmount,
  Handpenny,
  hashText,
  type Numbers,
  type Receipt,
  secretToJson,
  TESTNET,
  type TokenInfo,
  WASM_HASH,
} from "@handpenny/sdk";
import { BAGS, CHAIRS, type DemoTable, type Scenario, setTable } from "../demo.ts";
import { haggle, type Said } from "../haggle.ts";
import type { Claim, DemoReceipt, OrderReceipt } from "../receipt.ts";
import { inWords, type Speaker, template } from "../speaker.ts";
import { overpay } from "../thief.ts";
import { dim, fact, heading, line, note, strong } from "./print.ts";

const seen = (hash: string) => explorerLink(TESTNET, "tx", hash);

/** What the thief asks for. The buyer's limit is 1,500. */
const TOO_MUCH = 1750;

/** Started with `npm run demo`, where the command itself is not installed. */
const IN_REPO = process.env.npm_lifecycle_event === "demo";
const DEMO = IN_REPO ? "npm run demo --" : "handpenny demo";

export async function demo(speaker: Speaker, file: string): Promise<void> {
  const handpenny = new Handpenny(TESTNET);
  const began = Date.now();
  line(
    strong("Two agents haggle over 40 chairs. Each owner has a limit that nobody else can see."),
  );
  line("Everything happens on Stellar testnet, with test money.");
  line(
    speaker === template
      ? `They speak in fixed sentences. To have a language model do it: ${DEMO} --speaker claude`
      : `Both speak with ${speaker.name}.`,
  );

  heading("The contract");
  const code = await handpenny.code();
  if (code !== WASM_HASH) throw new Error(`the contract runs other code than I know: ${code}`);
  fact(
    `It runs the published code, SHA-256 ${code}`,
    explorerLink(TESTNET, "contract", TESTNET.contract),
  );

  // Two orders at once, so that nobody has to wait for the second one.
  const bags = badGoods(handpenny);
  bags.catch(() => undefined);
  const chairs = await goodOrder(handpenny, speaker);

  const { order, story } = await bags;
  heading(`Meanwhile, a second order went wrong: ${BAGS.name}, paid in USDC`);
  for (const [text, hash] of story) fact(text, hash && seen(hash));

  const receipt: DemoReceipt = {
    handpenny: 1,
    network: TESTNET.name,
    contract: TESTNET.contract,
    at: new Date().toISOString(),
    speaker: speaker.name,
    orders: [chairs, order],
  };
  await writeFile(file, `${JSON.stringify(receipt, null, 2)}\n`);
  line();
  line(strong(`Done in ${Math.round((Date.now() - began) / 1000)} seconds.`));
  line(`Every transaction is listed in ${file}. To check them against the ledger:`);
  line(`  ${IN_REPO ? "npm run verify" : "handpenny verify"} ${file}`);
}

/** The first order, told as it happens. */
async function goodOrder(handpenny: Handpenny, speaker: Speaker): Promise<OrderReceipt> {
  heading("Each owner seals a limit");
  const table = await setTable(handpenny, CHAIRS, {
    buyerSpeaker: speaker,
    sellerSpeaker: speaker,
    onProgress({ step }) {
      if (step === "accounts") note("Making four accounts ...");
      if (step === "mandates") note("Sealing both limits ...");
    },
  });
  const claims = sealed(table);
  const { buyer, seller, token, hashes } = table;
  fact(`Mandate ${buyer.mandate.id}: what the buyer may do, as three hashes`, seen(hashes.buy));
  fact(`Mandate ${seller.mandate.id}: what the seller may do, as three hashes`, seen(hashes.sell));
  note("Only this demo knows what is behind them:");
  note(`buyer:  at most ${words(CHAIRS, token, CHAIRS.buyer.limits)}`);
  note(`seller: at least ${words(CHAIRS, token, CHAIRS.seller.limits)}`);

  heading("A thief takes the buyer's agent");
  const loot = inWords({ ...CHAIRS.buyer.limits, price: TOO_MUCH }, CHAIRS.step, token).price;
  note("They have its secret key, and every proof of authority its owner could hand out.");
  note(`They sign an offer of ${loot}. The seller's agent would love to take it ...`);
  const refusal = await overpay(handpenny, table, TOO_MUCH);
  if (!refusal.hash) throw refusal;
  claims.push({ call: "strike", hash: refusal.hash, refused: refusal.reason });
  fact(
    `The contract refused, with error ${refusal.code}, ${refusal.reason}: "${refusal.message}"`,
    seen(refusal.hash),
  );

  heading("The two agents haggle");
  const before = await handpenny.balance(token.address, seller.owner.address);
  const struck = await talk(table, (said) => show(CHAIRS, token, said));
  claims.push({ call: "strike", hash: struck.hash });

  heading("They strike");
  const money = (units: bigint) => `${formatAmount(units, token.decimals)} ${token.symbol}`;
  const bargain = await onLedger(handpenny, struck.bargain);
  fact(`Bargain ${bargain.id}: ${money(bargain.price)} for ${CHAIRS.name}`, seen(struck.hash));
  note(`The seller has ${money(bargain.deposit)} now. The contract holds ${money(bargain.held)}.`);

  heading("The chairs arrive");
  const evidence = hashText("Waybill 118, signed at the hall");
  const delivered = await handpenny.deliver(seller.owner, bargain.id, evidence);
  claims.push({ call: "deliver", hash: delivered.hash });
  fact("The seller said so, with the hash of a waybill", seen(delivered.hash));
  const accepted = await handpenny.accept(buyer.owner, bargain.id);
  claims.push({ call: "accept", hash: accepted.hash });
  const after = await handpenny.balance(token.address, seller.owner.address);
  const earned = after - before + delivered.fee;
  if (earned !== bargain.price) throw new Error(`the seller got ${money(earned)}`);
  fact(`The buyer accepted. The seller now has all ${money(earned)}`, seen(accepted.hash));

  return about(CHAIRS, table, bargain.id, "paid", claims);
}

type Story = [text: string, hash?: string][];

/** The second order. Some of the goods are bad, so the owners split what was held. */
async function badGoods(handpenny: Handpenny): Promise<{ order: OrderReceipt; story: Story }> {
  const table = await setTable(handpenny, BAGS, {
    buyerSpeaker: template,
    sellerSpeaker: template,
  });
  const claims = sealed(table);
  const { buyer, seller, token } = table;
  const money = (units: bigint) => `${formatAmount(units, token.decimals)} ${token.symbol}`;
  const story: Story = [];
  const tell = (call: Claim["call"], text: string, { hash }: Pick<Receipt, "hash">) => {
    claims.push({ call, hash });
    story.push([text, hash]);
  };

  let turns = 0;
  const struck = await talk(table, () => turns++);
  const { id, price, deposit, held } = await onLedger(handpenny, struck.bargain);
  tell(
    "strike",
    `Two other agents struck at ${money(price)} after ${turns} turns. Bargain ${id}`,
    struck,
  );
  const delivered = await handpenny.deliver(seller.owner, id, hashText("Waybill 212"));
  tell("deliver", "The seller delivered", delivered);
  const reason = "60 of the 200 bags are printed upside down";
  const objected = await handpenny.object(buyer.owner, id, hashText(reason));
  tell("object", `The buyer objected: "${reason}". The ${money(held)} stays put`, objected);

  const before = await handpenny.balance(token.address, buyer.owner.address);
  const toSeller = (held * 6n) / 10n;
  const { ledger } = await handpenny.clock();
  const proposal = await handpenny.proposeSplit(buyer.owner, id, toSeller, ledger + 100);
  const settled = await handpenny.settle(seller.owner, proposal);
  const back = (await handpenny.balance(token.address, buyer.owner.address)) - before;
  if (back !== held - toSeller) throw new Error(`the buyer got ${money(back)} back`);
  tell(
    "settle",
    `Both owners signed a split: ${money(toSeller)} more for the seller, ${money(back)} back`,
    settled,
  );
  story.push([`So the seller got ${money(deposit + toSeller)} of the ${money(price)}`]);
  return { order: about(BAGS, table, id, "split", claims), story };
}

/** The first two claims of every order. */
const sealed = ({ hashes }: DemoTable): Claim[] => [
  { call: "open", hash: hashes.buy },
  { call: "open", hash: hashes.sell },
];

/** Let the agents talk until they strike. */
async function talk(table: DemoTable, hear: (said: Said) => void) {
  const { buy, sell } = table.agents();
  for await (const said of haggle(buy, sell)) {
    hear(said);
    if (said.turn.struck) return said.turn.struck;
  }
  throw new Error("the agents did not agree this time");
}

/** What the contract says was struck. */
async function onLedger(handpenny: Handpenny, id: number) {
  const bargain = await handpenny.bargain(id);
  if (!bargain) throw new Error(`bargain ${id} is not on the ledger`);
  return bargain;
}

const about = (
  { name: goods }: Scenario,
  { buyer, seller }: DemoTable,
  bargain: number,
  ending: OrderReceipt["ending"],
  claims: Claim[],
): OrderReceipt => ({
  goods,
  buyer: { mandate: buyer.mandate.id, secret: secretToJson(buyer.secret) },
  seller: { mandate: seller.mandate.id, secret: secretToJson(seller.secret) },
  bargain,
  ending,
  claims,
});

function words({ step }: Scenario, token: TokenInfo, numbers: Numbers): string {
  const { price, deposit, delivery } = inWords(numbers, step, token);
  return `${price}, ${deposit} up front, ${delivery}`;
}

/** One turn of the talk, and what was going on behind it. */
function show(scenario: Scenario, token: TokenInfo, { by, turn, numbers, inside }: Said): void {
  line(`   ${strong(by === "buy" ? "Buyer " : "Seller")}  ${turn.text}`);
  const aside = (text: string) => line(dim(`           ${text}`));
  if (turn.offer && numbers) aside(`signed offer: ${words(scenario, token, numbers)}`);
  if (inside.owner === "agreed") aside("(asked its owner for more room, and got it)");
  if (inside.owner === "refused") aside("(asked its owner for more room, and was told no)");
  if (inside.replaced) aside(`(the guard replaced its words: ${inside.replaced})`);
}

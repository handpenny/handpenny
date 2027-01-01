import { CHAIRS, haggle, setTable, template } from "@handpenny/agent";
import { Handpenny, TESTNET } from "@handpenny/sdk";

// A speaker is shown a few offers that are all worth the same to the owner. It
// picks one and says it. This one picks the last and wastes no words.
const brisk = {
  name: "Brisk",
  async speak({ move, options }) {
    const choice = Math.max(0, options.length - 1);
    const it = options[choice];
    if (move === "walk" || !it) return { choice: 0, text: "No deal, then. Goodbye." };
    const offer = `${it.price}, ${it.deposit} down, ${it.delivery}`;
    return { choice, text: move === "accept" ? `Done. ${offer}.` : `${offer}. Yes or no?` };
  },
};

// Two owners, two agents and sealed limits, all new, on testnet.
const table = await setTable(new Handpenny(TESTNET), CHAIRS, {
  buyerSpeaker: brisk,
  sellerSpeaker: template,
});
const { buy, sell } = table.agents();
for await (const { by, turn } of haggle(buy, sell)) {
  console.log(`${by}: ${turn.text}`);
  if (turn.struck) console.log(`Bargain ${turn.struck.bargain} struck.`);
}

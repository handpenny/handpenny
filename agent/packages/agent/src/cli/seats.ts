/** `handpenny seats`: two owners on testnet and a seat file for each one's agent, to try things with. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Handpenny } from "@handpenny/sdk";
import { CHAIRS, type Owner, type Party, setTable } from "../demo.ts";
import { inStages } from "../owner.ts";
import { seatFile } from "../seat.ts";
import { template } from "../speaker.ts";
import { dim, line, strong } from "./print.ts";

export async function seats(handpenny: Handpenny, dir: string): Promise<void> {
  line("Making two owners and two agents on testnet ...");
  const table = await setTable(handpenny, CHAIRS, {
    buyerSpeaker: template,
    sellerSpeaker: template,
  });
  await mkdir(dir, { recursive: true });
  const write = async ({ secret, mandate, agentKey }: Owner, { plan }: Party, name: string) => {
    // Most of the way to the limit, so the two can agree without asking for more.
    const { first } = inStages(secret, plan.hope, [0.8]);
    const file = seatFile({ mandate, agentKey, authority: first, plan, brief: CHAIRS.brief });
    const path = join(dir, `${name}.json`);
    await writeFile(path, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o600 });
    line(`  ${path}  ${dim(`mandate ${mandate.id}`)}`);
    return path;
  };
  const buyer = await write(table.buyer, CHAIRS.buyer, "buyer");
  const seller = await write(table.seller, CHAIRS.seller, "seller");
  line();
  line(strong("Put the seller's agent at a URL, and send the buyer's agent to it:"));
  line(`  handpenny serve --seat ${seller}`);
  line(`  handpenny haggle http://localhost:8787 --seat ${buyer}`);
  line();
  line(strong("Or give your own assistant the buyer's seat:"));
  line(`  handpenny mcp --seat ${buyer}`);
}

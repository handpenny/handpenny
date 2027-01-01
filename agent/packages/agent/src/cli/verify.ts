/** `handpenny verify`: checks the receipt of a demo against the ledger. */
import { readFile } from "node:fs/promises";
import type { Handpenny } from "@handpenny/sdk";
import { readReceipt } from "../receipt.ts";
import { type Check, verifyCode, verifyOrder } from "../verify.ts";
import { dim, line, strong } from "./print.ts";

export async function verify(handpenny: Handpenny, file: string): Promise<void> {
  const receipt = readReceipt(JSON.parse(await readFile(file, "utf8")));
  const { name, contract, rpcUrl, horizonUrl } = handpenny.network;
  if (receipt.network !== name || receipt.contract !== contract) {
    throw new Error("this receipt is for another contract");
  }
  line(
    strong(
      `The demo of ${receipt.at.slice(0, 16).replace("T", ", ")} UTC, checked against the ledger`,
    ),
  );
  line(dim(`Asking ${rpcUrl} and, for old transactions, ${horizonUrl}`));

  let bad = 0;
  let all = 0;
  const show = ({ ok, found, link }: Check) => {
    all++;
    if (!ok) bad++;
    line(`${ok ? "  ok" : strong("  NO")}  ${found}`);
    if (link) line(dim(`      ${link}`));
  };
  line();
  show(await verifyCode(handpenny));
  // One after the other, so that the answers come out in the order of the receipt.
  const answers = receipt.orders.map((order) => verifyOrder(handpenny, order));
  for (const [i, { goods }] of receipt.orders.entries()) {
    line();
    line(strong(goods));
    for (const check of (await answers[i]) ?? []) show(check);
  }
  line();
  line(strong(bad === 0 ? `All ${all} checks passed.` : `${bad} of ${all} checks failed.`));
  if (bad > 0) process.exitCode = 1;
}

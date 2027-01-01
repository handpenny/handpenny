import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import type { Page } from "@playwright/test";
import { accessible, dealByHand, expect, sitDown, test } from "./people.ts";

test("two owners strike a bargain by hand, and the buyer pays on delivery", async ({ someone }) => {
  const [buyer, seller] = [await someone(), await someone()];
  await dealByHand(buyer, seller);
  await accessible(buyer);

  await seller.goto(buyer.url());
  await seller.getByLabel("Delivery note").fill("Waybill 118, signed at the hall");
  await seller.getByRole("button", { name: "It is delivered" }).click();
  await expect(seller.getByText("Said to be delivered")).toBeVisible();

  await buyer.getByRole("button", { name: "Pay the 97.5 XLM" }).click();
  await expect(buyer.getByText("paid in full")).toBeVisible();
  await expect(buyer.getByText("97.5 XLM on delivery")).toBeVisible();
});

test("the buyer objects, and the two split the balance with a signed link", async ({ someone }) => {
  const [buyer, seller] = [await someone(), await someone()];
  await dealByHand(buyer, seller);
  await seller.goto(buyer.url());
  await seller.getByRole("button", { name: "It is delivered" }).click();
  await expect(seller.getByText("Said to be delivered")).toBeVisible();

  await buyer.reload();
  await buyer.getByLabel("What is wrong").fill("Twelve of the chairs are bent");
  await buyer.getByRole("button", { name: "Object" }).click();
  await expect(buyer.getByText("objected to")).toBeVisible();

  await buyer.getByLabel("To the seller").fill("60");
  await buyer.getByRole("button", { name: "Propose this split" }).click();
  const link = buyer.locator(".snippet code");
  await expect(link).toBeVisible();

  await seller.goto((await link.textContent()) ?? "");
  await expect(seller.getByText("37.5 XLM back to the buyer")).toBeVisible();
  await accessible(seller);
  await seller.getByRole("button", { name: "Agree, as the seller" }).click();
  await expect(seller.getByText("split", { exact: true })).toBeVisible();
  await expect(seller.getByText("37.5 XLM back to the buyer")).toBeVisible();
});

test("two agents haggle with seat files from the site", async ({ someone }, info) => {
  const [buyer, seller] = [await someone(), await someone()];
  // All the way to the limits, because nobody is at the keyboard to answer an agent.
  await sitDown(buyer, seller, "1");
  const seat = async (page: Page, name: string) => {
    const file = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download the seat file" }).click();
    await (await file).saveAs(info.outputPath(name));
    return info.outputPath(name);
  };
  const running = agent(["serve", "--port", "8791", "--seat", await seat(seller, "seller.json")]);
  try {
    await running.says("is at http://localhost:8791");
    const sent = agent([
      "haggle",
      "http://localhost:8791",
      "--seat",
      await seat(buyer, "buyer.json"),
    ]);
    const bargain = /Bargain (\d+) struck/.exec(await sent.says("struck"))?.[1];
    await buyer.goto(`#/bargain/${bargain}`);
    await expect(buyer.getByText("held by the contract")).toBeVisible();
  } finally {
    running.stop();
  }
});

/** The `handpenny` command from the agent package that this site tells people to use. */
function agent(args: string[]) {
  const bin = "node_modules/@handpenny/agent/dist/cli/main.js";
  const child: ChildProcess = spawn(process.execPath, [bin, ...args], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let heard = "";
  const gone = once(child, "exit");
  const waiting = new Set<() => void>();
  for (const stream of [child.stdout, child.stderr]) {
    if (!stream) continue;
    createInterface(stream).on("line", (line) => {
      heard += `${line}\n`;
      for (const look of waiting) look();
    });
  }
  return {
    /** Wait for these words, and give back the line they are in. */
    says: (words: string) =>
      new Promise<string>((found, failed) => {
        const look = () => {
          const line = heard.split("\n").find((each) => each.includes(words));
          if (line) found(line);
        };
        waiting.add(look);
        void gone.then(() => failed(new Error(`it stopped without saying "${words}":\n${heard}`)));
        look();
      }),
    stop: () => child.kill(),
  };
}

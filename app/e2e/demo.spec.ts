import { accessible, expect, test } from "./people.ts";

test("the table on the home page", async ({ someone }) => {
  const visitor = await someone();
  await visitor.goto("");
  await accessible(visitor);
  await visitor.getByRole("button", { name: "Seal my limits" }).click();
  await visitor.getByText("signed:").nth(1).waitFor({ timeout: 90_000 });

  await test.step("a thief with the agent's key gets nothing past its authority", async () => {
    await visitor.getByRole("button", { name: "What if my agent is hacked?" }).click();
    await visitor.getByRole("button", { name: "Sign it and send it to the contract" }).click();
    await expect(visitor.getByText("Refused.")).toBeVisible({ timeout: 90_000 });
    await expect(visitor.getByText("BuyerPrice")).toBeVisible();
    const proof = visitor.getByRole("link", { name: "Your attempt is on the ledger" });
    await expect(proof).toHaveAttribute("href", /\/tx\/[0-9a-f]{64}$/);
    await accessible(visitor);
    await visitor.getByRole("button", { name: "Back to the haggling" }).click();
  });

  await test.step("the agent asks for more room until the bargain is struck", async () => {
    const question = visitor.getByRole("heading", { name: "needs more room" });
    const more = visitor.getByRole("button", { name: /^Up to/ }).first();
    const struck = visitor.getByRole("heading", { name: /^Bargain \d+/ });
    for (;;) {
      await expect(more.or(struck)).toBeVisible({ timeout: 90_000 });
      if (await struck.isVisible()) break;
      await more.click();
      await expect(question).toBeHidden();
    }
    await accessible(visitor);
  });

  await visitor.getByRole("button", { name: "Pay the rest" }).click();
  await expect(visitor.getByText("followed when you accepted the chairs")).toBeVisible();
});

test("the hash walk follows a mouse, from bead to bead", async ({ someone }) => {
  const visitor = await someone();
  await visitor.goto("");
  const walk = visitor.getByLabel("Your agent offers");
  await walk.scrollIntoViewIfNeeded();
  const box = await walk.boundingBox();
  if (!box) throw new Error("the walk is not there");
  /** The middle of a bead. There are 18 of them, and the first is 10 XLM. */
  const bead = (place: number) => box.x + (box.width / 18) * (place - 0.5);
  const y = box.y + box.height / 2;

  await expect(visitor.getByText("hashes it 12 times")).toBeVisible();
  await visitor.mouse.move(bead(12), y);
  await visitor.mouse.down();
  await visitor.mouse.move(bead(14), y, { steps: 8 });
  await expect(visitor.getByText("hashes it 14 times")).toBeVisible();
  await visitor.mouse.move(bead(17), y, { steps: 8 });
  await visitor.mouse.up();
  await expect(visitor.getByText("There is nothing to show for 170 XLM.")).toBeVisible();
  await visitor.mouse.click(bead(1), y);
  await expect(visitor.getByText("hashes it once")).toBeVisible();
});

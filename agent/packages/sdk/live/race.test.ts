/** Many people at once. Ids are handed out in order, so they compete for the next one. */
import { Keypair } from "@stellar/stellar-sdk";
import { expect, it } from "vitest";
import { keypairSigner } from "../src/client.ts";
import { sealLimits } from "../src/limits.ts";
import { handpenny, table } from "./world.ts";

it("lets six owners open a mandate in the same few seconds", async () => {
  const owners = Array.from({ length: 6 }, () => keypairSigner(Keypair.random()));
  await Promise.all(owners.map((owner) => handpenny.fund(owner.address)));
  const { now } = await handpenny.clock();
  const { seals } = sealLimits("sell", { price: 1200, deposit: 20, days: 7 });
  const opened = await Promise.all(
    owners.map((owner) =>
      handpenny.open(owner, {
        agent: Keypair.random().publicKey(),
        side: "sell",
        table,
        seals,
        expiresAt: now + 600,
      }),
    ),
  );
  expect(new Set(opened.map(({ id }) => id)).size).toBe(6);
  console.log(opened.map(({ id, ledger, fee }) => `#${id} in ledger ${ledger} for ${fee}`));
});

import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

/** The examples run on testnet every day, so the READMEs have to show the same code. */
test.each([
  ["sdk", "by-hand.mjs"],
  ["agent", "own-speaker.mjs"],
])("the %s README shows the example that is tested", (name, file) => {
  const read = (path: string) =>
    readFileSync(new URL(`../../${name}/${path}`, import.meta.url), "utf8").replaceAll(
      "\r\n",
      "\n",
    );
  const shown = /```js\n([\s\S]*?)```/.exec(read("README.md"))?.[1];
  expect(shown).toBe(read(`examples/${file}`));
});

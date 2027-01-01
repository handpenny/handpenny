import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
const about = (name: string) =>
  JSON.parse(read(`packages/${name}/package.json`)) as {
    version: string;
    dependencies: Record<string, string>;
  };
const { version } = about("agent");

it("the agent uses the SDK of its own release", () => {
  expect(about("sdk").version).toBe(version);
  expect(about("agent").dependencies["@handpenny/sdk"]).toBe(version);
});

// Somebody who copies a command should not get an old release.
it.each([
  "README.md",
  "SECURITY.md",
  "packages/agent/README.md",
  "packages/sdk/README.md",
  "packages/agent/src/mcp.ts",
])("%s names this release", (path) => {
  const named = [...read(path).matchAll(/(?:\/v|agent-|sdk-|version: ")(\d+\.\d+\.\d+)/g)];
  expect(new Set(named.map(([, number]) => number))).toEqual(new Set([version]));
});

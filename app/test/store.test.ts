import { TESTNET } from "@handpenny/sdk";
import { beforeEach, expect, test, vi } from "vitest";
import type { KeptMandate } from "../src/lib/store.ts";

const numbers = { price: 1500, deposit: 40, days: 30 };
const mandate = (id: number, brief = "chairs"): KeptMandate => ({
  id,
  brief,
  secret: { side: "buy", limits: numbers, seeds: { price: "a", deposit: "b", days: "c" } },
  agentKey: "S…",
  plan: { hope: numbers, care: { price: 1, deposit: 1, days: 1 }, rounds: 7, pace: "steady" },
  edge: numbers,
});

/** What the browser would have. */
let shelf: Map<string, string>;
const open = () => import("../src/lib/store.ts");

beforeEach(() => {
  shelf = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => shelf.get(key) ?? null,
    setItem: (key: string, value: string) => shelf.set(key, value),
  });
  vi.resetModules();
});

test("what is kept is still there after a reload", async () => {
  const before = await open();
  before.keepKey("GA", "SA");
  before.keepMandate(mandate(4));
  before.keepMandate({ ...mandate(4), edge: { ...numbers, price: 1400 } });
  vi.resetModules();
  const after = await open();
  expect(after.keyOf("GA")).toBe("SA");
  expect(JSON.parse(after.backup()).mandates).toEqual([
    { ...mandate(4), edge: { ...numbers, price: 1400 } },
  ]);
});

test("a backup adds what is missing and changes nothing that is here", async () => {
  const old = await open();
  old.keepKey("GA", "SA");
  old.keepMandate(mandate(4, "old words"));
  old.keepMandate(mandate(5));
  const file = old.backup();

  shelf.clear();
  vi.resetModules();
  const fresh = await open();
  fresh.keepMandate(mandate(4, "new words"));
  fresh.restore(file);
  const now = JSON.parse(fresh.backup());
  expect(now.mandates.map(({ id, brief }: KeptMandate) => [id, brief])).toEqual([
    [4, "new words"],
    [5, "chairs"],
  ]);
  expect(fresh.keyOf("GA")).toBe("SA");
});

test("a file that is something else is refused", async () => {
  const { backup, restore } = await open();
  expect(() => restore("not json")).toThrow("not a Handpenny backup");
  expect(() => restore("{}")).toThrow("not a Handpenny backup");
  const other = backup().replace(TESTNET.contract, "CANOTHER");
  expect(() => restore(other)).toThrow("another Handpenny contract");
});

test("a broken shelf starts empty instead of breaking the site", async () => {
  shelf.set(`handpenny:${TESTNET.contract}`, "{ broken");
  const { backup } = await open();
  expect(JSON.parse(backup()).mandates).toEqual([]);
});

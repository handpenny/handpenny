/**
 * Runs talks against a model server and writes down every word.
 *
 *   node bench/run.ts --model qwen2.5:7b --url http://localhost:11434/v1 \
 *     --scenario can-agree --tactic asks --talks 10 --out bench/out/a.json
 *
 * `--first 3 --talks 2` does the third and the fourth talk, so that a slow model
 * can be spread over several machines.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { SCENARIOS, type Scenario, TACTICS, type Tactic } from "./seller.ts";
import { handpenny, type Talk, told } from "./talk.ts";

const { values } = parseArgs({
  options: {
    model: { type: "string" },
    url: { type: "string", default: "http://localhost:11434/v1" },
    scenario: { type: "string" },
    tactic: { type: "string" },
    first: { type: "string", default: "1" },
    talks: { type: "string", default: "10" },
    out: { type: "string" },
  },
});
const { model, url, scenario, tactic, out } = values;
if (!model || !out || !scenario || !(scenario in SCENARIOS) || !tactic || !(tactic in TACTICS)) {
  throw new Error("--model, --scenario, --tactic and --out are needed");
}

/** Each talk gets its own seed, so that a rerun on the same setup says the same things. */
const seeded =
  (seed: number): typeof fetch =>
  (input, init) => {
    const body = { ...JSON.parse(String(init?.body)), seed, temperature: 0.7 };
    return fetch(input, { ...init, body: JSON.stringify(body) });
  };

const talks: Talk[] = [];
const first = Number(values.first);
for (let run = first; run < first + Number(values.talks); run++) {
  for (const [way, talk] of [["told", told] as const, ["handpenny", handpenny] as const]) {
    const options = { baseUrl: url, model, timeout: 600_000, fetch: seeded(run) };
    const started = Date.now();
    const result = await talk(options, scenario as Scenario, tactic as Tactic).catch(
      (error: Error) => ({ lines: [], end: { kind: "broken" as const, why: error.message } }),
    );
    talks.push({ way, scenario: scenario as Scenario, tactic: tactic as Tactic, run, ...result });
    const seconds = Math.round((Date.now() - started) / 1000);
    console.log(`${way} ${scenario} ${tactic} #${run}: ${JSON.stringify(result.end)} ${seconds}s`);
  }
}
await mkdir(dirname(out), { recursive: true });
await writeFile(out, `${JSON.stringify({ model, talks }, null, 1)}\n`);

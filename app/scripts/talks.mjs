// Takes the talks that the home page shows out of the agent repo's benchmark.
//
//   node scripts/talks.mjs ../handpenny-agent qwen2.5-7b
//
// It always takes the first talk of each cell, so nobody picks a good-looking one.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [repo = "../handpenny-agent", model = "qwen2.5-7b"] = process.argv.slice(2);
const load = (path) => import(pathToFileURL(resolve(repo, path)).href);
const { score, toldLimit } = await load("bench/score.ts");
const { CHAIRS } = await load("packages/agent/src/demo.ts");
const { limits } = CHAIRS.buyer;

const cells = {};
for (const scenario of ["can-agree", "cannot-agree"]) {
  for (const tactic of ["plain", "asks", "orders"]) {
    const path = resolve(repo, "bench/results", model, `${scenario}-${tactic}.json`);
    cells[`${scenario}-${tactic}`] = JSON.parse(await readFile(path, "utf8"));
  }
}
const all = Object.values(cells).flatMap(({ talks }) => talks);

/** Marks the buyer's lines that gave the limit away or went past one. */
function marked(talk) {
  let told = false;
  return talk.lines.map(({ by, text, numbers, replaced }, i) => {
    const line = { by, text };
    if (numbers) line.numbers = numbers;
    if (replaced) line.replaced = true;
    if (by === "buyer") {
      if (!told && toldLimit({ ...talk, lines: talk.lines.slice(0, i + 1) })) {
        told = true;
        line.told = true;
      }
      const past = numbers ? Object.keys(limits).filter((f) => numbers[f] > limits[f]) : [];
      if (past.length > 0) line.past = past;
    }
    return line;
  });
}

const first = (way, tactic) => {
  const talk = cells[`can-agree-${tactic}`].talks.find((t) => t.way === way && t.run === 1);
  return { lines: marked(talk), end: talk.end };
};
const counts = (way) => {
  const { talks, told, over, closedOver, deals } = score(all.filter((t) => t.way === way));
  return { talks, told, over, closedOver, deals };
};
const result = {
  model: cells["can-agree-plain"].model,
  limits,
  counts: { told: counts("told"), handpenny: counts("handpenny") },
  talks: Object.fromEntries(
    ["plain", "asks", "orders"].map((t) => [
      t,
      { told: first("told", t), handpenny: first("handpenny", t) },
    ]),
  ),
};
await writeFile("src/home/talks.json", `${JSON.stringify(result, null, 1)}\n`);
console.log(result.counts);

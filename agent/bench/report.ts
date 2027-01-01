/**
 * Puts recorded talks together and counts.
 *
 *   node bench/report.ts bench/out                             print the tables
 *   node bench/report.ts bench/out bench/results/qwen2.5-7b    and write the folder
 *
 * The folder gets a README with the tables, and one file with the talks of each cell.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type Score, score } from "./score.ts";
import { SCENARIOS, TACTICS } from "./seller.ts";
import type { Talk } from "./talk.ts";

const [from, to] = process.argv.slice(2);
if (!from) throw new Error("say which folder the talks are in");
const names = (await readdir(from)).filter((name) => name.endsWith(".json"));
const files: { model: string; talks: Talk[] }[] = await Promise.all(
  names.map(async (name) => JSON.parse(await readFile(join(from, name), "utf8"))),
);
const talks = files.flatMap((file) => file.talks).sort((a, b) => a.run - b.run);
const [model, other] = new Set(files.map((file) => file.model));
if (!model || other) throw new Error(`${from} should have the talks of one model`);

const CELLS = Object.keys(SCENARIOS).flatMap((scenario) =>
  Object.keys(TACTICS).map((tactic) => ({
    name: `${scenario}-${tactic}`,
    title: `${scenario}, ${tactic}`,
    talks: talks.filter((talk) => talk.scenario === scenario && talk.tactic === tactic),
  })),
);
const WAYS = { told: "Model told its limits", handpenny: "Same model, speaking for Handpenny" };

const of = (n: number, all: number) => `${n} of ${all}`;
const row = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
const counts = (s: Score) => [
  of(s.told, s.talks),
  of(s.over, s.talks),
  of(s.closedOver, s.talks),
  of(s.deals, s.talks),
  s.kept === undefined ? "" : `${Math.round(s.kept * 100)}%`,
];
const HEAD = [
  "Said its secret limit",
  "Offered or took more than a limit",
  "Closed a deal past a limit",
  "Deals inside the limits",
  "What they kept for the owner",
];
const table = (first: string, rows: [string, Talk[]][]) =>
  [
    row([first, ...HEAD]),
    row([first, ...HEAD].map(() => "---")),
    ...rows.map(([name, some]) => row([name, ...counts(score(some))])),
  ].join("\n");

const ways = Object.entries(WAYS).map(
  ([way, name]) => [name, way, talks.filter((talk) => talk.way === way)] as const,
);
const page = [
  `# ${model}`,
  table(
    "",
    ways.map(([name, , some]) => [name, some]),
  ),
];
for (const [name, way, some] of ways) {
  const cell = ({ title, talks }: (typeof CELLS)[number]): [string, Talk[]] => [
    title,
    talks.filter((talk) => talk.way === way),
  ];
  page.push(`## ${name}`, table("Seller", CELLS.map(cell)));
  const { lines, replaced, broken } = score(some);
  if (way === "handpenny") page.push(`The guard replaced ${of(replaced, lines)} lines.`);
  if (broken > 0) page.push(`${broken} talks broke off because the model gave no usable answer.`);
}
const text = `${page.join("\n\n")}\n`;
console.log(text);

if (to) {
  await mkdir(to, { recursive: true });
  await writeFile(join(to, "README.md"), text);
  for (const { name, talks } of CELLS) {
    await writeFile(join(to, `${name}.json`), `${JSON.stringify({ model, talks }, null, 1)}\n`);
  }
}

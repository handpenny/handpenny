// Packs a release, serves it from this machine, installs it in an empty folder
// by URL and uses it from there. Catches files and dependencies left out.
import { exec } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { pack } from "./pack.mjs";

const away = mkdtempSync(join(tmpdir(), "handpenny-"));
const shelf = join(away, "shelf");
const run = async (command) => (await promisify(exec)(command, { cwd: away })).stdout;

const shop = createServer((request, response) => {
  response.end(readFileSync(join(shelf, basename(request.url ?? ""))));
});
await new Promise((ready) => shop.listen(0, "127.0.0.1", ready));
const url = `http://127.0.0.1:${shop.address().port}`;

try {
  const [, agent] = pack(url, shelf);
  writeFileSync(join(away, "package.json"), '{"private":true,"type":"module"}');
  await run(`npm install --no-audit --no-fund ${url}/${agent}`);

  writeFileSync(
    join(away, "use.mjs"),
    `import { Authority, sealLimits, TESTNET } from "@handpenny/sdk";
import { decide, template } from "@handpenny/agent";
import { claude } from "@handpenny/agent/claude";
const { secret } = sealLimits("buy", { price: 1500, deposit: 40, days: 30 });
const authority = Authority.grant(secret, { price: 1200, deposit: 20, days: 14 });
if (!authority.covers({ price: 1200, deposit: 20, days: 14 })) throw new Error("no");
if (typeof decide !== "function" || typeof claude !== "function") throw new Error("no");
console.log("loaded", template.name, TESTNET.contract);
`,
  );
  console.log((await run("node use.mjs")).trim());
  const help = await run("npm exec -- handpenny --help");
  if (!help.includes("handpenny demo")) throw new Error("the command does not start");
  console.log("the handpenny command starts");
} finally {
  shop.close();
  rmSync(away, { recursive: true, force: true });
}

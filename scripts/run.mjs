// Runs the handpenny command from a fresh clone. Installs and builds the agent first.
//
//   node scripts/run.mjs <command> [options]
import { execSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 12)) {
  console.error(`This needs Node.js 22.12 or later. You have ${process.versions.node}.`);
  process.exit(1);
}

const agent = fileURLToPath(new URL("../agent/", import.meta.url));
const npm = (command) => execSync(`npm ${command}`, { cwd: agent, stdio: "inherit" });
if (!existsSync(`${agent}node_modules/.package-lock.json`)) {
  console.log("Installing what the agent needs. This happens once ...");
  npm("ci --no-audit --no-fund --loglevel=error");
}
npm("run build --silent");

const args = process.argv.slice(2);
// Without a demo of your own, check the one that is in this repository.
if (args.length === 1 && args[0] === "verify" && !existsSync("handpenny-receipt.json")) {
  args.push("evidence/receipt.json");
}
const { status } = spawnSync(process.execPath, [`${agent}packages/agent/dist/cli/main.js`, ...args], {
  stdio: "inherit",
});
process.exitCode = status ?? 1;

#!/usr/bin/env node
import { parseArgs } from "node:util";
import type { Handpenny } from "@handpenny/sdk";
import { chat } from "../openai.ts";
import { type Speaker, template } from "../speaker.ts";
import { sendAuthority } from "../wire.ts";
import { line } from "./print.ts";

const HELP = `handpenny: an agent that haggles inside limits its owner sealed on Stellar

  handpenny demo                     two agents haggle and strike a real bargain on testnet,
                                   and a thief is turned away. Takes about a minute
  handpenny verify [receipt]         check a demo against the ledger
  handpenny seats [dir]              make two testnet owners and write a seat file for each agent
  handpenny serve --seat <file>      put an agent at a URL (--port, default 8787)
  handpenny haggle <url> --seat <file>
                                   send an agent to haggle with the one at a URL
  handpenny mcp --seat <file>        give your own assistant the seat, over MCP
  handpenny raise <url> <code>       send an agent more authority from its owner

Who does the talking, for demo, serve and haggle:
  --speaker template               plain sentences, no model (default)
  --speaker claude                 Claude. Needs ANTHROPIC_API_KEY or \`ant auth login\`
  --speaker <model> --url <url>    any OpenAI-style server, for example
                                   --speaker qwen2.5:7b --url http://localhost:11434/v1

A demo writes its transactions to handpenny-receipt.json, or to --receipt <file>.
A seat file without an agentKey takes the key from HANDPENNY_AGENT_KEY.
All but raise ask the RPC server of the Stellar Development Foundation, or another
one for testnet with --rpc <url>.`;

/** A testnet server that is not run by the Stellar Development Foundation. */
const OTHER_RPC = "https://soroban-rpc.testnet.stellar.gateway.fm";

async function pickSpeaker(name: string, url: string | undefined): Promise<Speaker> {
  if (name === "template") return template;
  if (name === "claude") return (await import("../claude.ts")).claude();
  if (!url) throw new Error(`--speaker ${name} also needs --url`);
  return chat({ baseUrl: url, model: name, apiKey: process.env.HANDPENNY_MODEL_KEY });
}

async function connect(rpcUrl: string | undefined): Promise<Handpenny> {
  const { Handpenny, TESTNET } = await import("@handpenny/sdk");
  return new Handpenny(rpcUrl ? { ...TESTNET, rpcUrl } : TESTNET);
}

/** Something the command cannot do without. */
function need(value: string | undefined, what: string): string {
  if (value === undefined) throw new Error(`this command needs ${what}. Try --help`);
  return value;
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      seat: { type: "string" },
      port: { type: "string", default: "8787" },
      speaker: { type: "string", default: "template" },
      url: { type: "string" },
      rpc: { type: "string" },
      receipt: { type: "string", default: "handpenny-receipt.json" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [command, first, second] = positionals;
  if (values.help || command === undefined) return line(HELP);
  const seat = () => need(values.seat, "--seat <file>");
  const speaker = () => pickSpeaker(values.speaker, values.url);
  const chain = () => connect(values.rpc);
  switch (command) {
    case "demo":
      return (await import("./demo.ts")).demo(await chain(), await speaker(), values.receipt);
    case "verify":
      return (await import("./verify.ts")).verify(await chain(), first ?? values.receipt);
    case "seats":
      return (await import("./seats.ts")).seats(await chain(), first ?? ".handpenny");
    case "serve": {
      const { serve } = await import("./haggle.ts");
      return serve(await chain(), seat(), Number(values.port), await speaker());
    }
    case "haggle": {
      const { haggle } = await import("./haggle.ts");
      return haggle(await chain(), seat(), need(first, "a URL"), await speaker());
    }
    case "mcp":
      return (await import("./haggle.ts")).mcp(await chain(), seat());
    case "raise":
      await sendAuthority(need(first, "a URL"), need(second, "an authority code"));
      return line("It can go further now.");
    default:
      throw new Error(`there is no command called ${command}. Try --help`);
  }
}

main().catch((error: unknown) => {
  const { name, message } = error instanceof Error ? error : { name: "", message: String(error) };
  process.stderr.write(`${message}\n`);
  // By its name, so that a typing mistake does not load the whole Stellar SDK.
  if (name === "NoAnswer") {
    process.stderr.write(`Try again in a minute, or ask somebody else: --rpc ${OTHER_RPC}\n`);
  }
  process.exitCode = 1;
});

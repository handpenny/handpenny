# @handpenny/agent

An agent that haggles over price, deposit and delivery days for its owner. The
owner's limits are sealed on Stellar. The agent is never told what they are, and
the [contract](https://github.com/handpenny/handpenny-contracts) refuses
anything past them.

## Try it

Two agents haggle on testnet and strike a real bargain, after a thief with the
buyer agent's key has been turned away. It takes about a minute, and needs Node
22.18 or later and no keys.

```sh
npx --yes --package=https://github.com/handpenny/handpenny-agent/releases/download/v0.3.2/handpenny-agent-0.3.2.tgz handpenny demo
```

```text
3. A thief takes the buyer's agent
       They have its secret key, and every proof of authority its owner could hand out.
       They sign an offer of 175 XLM. The seller's agent would love to take it ...
   ok  The contract refused, with error 20, BuyerPrice: "Nothing proves that the buyer would pay this price."

4. The two agents haggle
   Buyer   Hello. I can pay 100 XLM, with 10% up front and delivery within 7 days.
           signed offer: 100 XLM, 10% up front, 7 days
   Seller  Hello. I can supply this for 170 XLM, with 60% up front and delivery within 30 days.
           signed offer: 170 XLM, 60% up front, 30 days
   ...
   Buyer   I can go up to 123.9 XLM and pay 40% up front. Delivery stays at 20 days.
           signed offer: 123.9 XLM, 40% up front, 20 days
           (asked its owner for more room, and got it)
   Seller  Agreed: 123.9 XLM, with 40% up front and delivery within 20 days. It is signed.

5. They strike
   ok  Bargain 161: 123.9 XLM for 40 chairs
```

It writes every transaction to `handpenny-receipt.json`, with both owners' secrets
so that the seals can be opened. `handpenny verify` checks all of it against the
ledger and takes a few seconds.

## Commands

| | |
|---|---|
| `handpenny demo [--receipt <file>]` | Play the whole story on testnet |
| `handpenny verify [receipt]` | Check a demo against the ledger |
| `handpenny seats [dir]` | Make two testnet owners, and a seat file for each one's agent |
| `handpenny serve --seat <file> [--port 8787]` | Put an agent at a URL |
| `handpenny haggle <url> --seat <file>` | Send an agent to haggle with the one at a URL |
| `handpenny mcp --seat <file>` | Give your own assistant the seat, over MCP |
| `handpenny raise <url> <code>` | Send an agent more authority from its owner |

All but `raise` ask the public RPC server of the Stellar Development Foundation.
Add `--rpc <url>` to ask another one for testnet: because that one is down, or
because you would rather check with somebody else.

A seat file is what an owner gives an agent: its key, today's authority and how
to bargain. It never holds the owner's limits. The
[web app](https://handpenny.github.io/handpenny-app/) writes one too.

Keep it private. Whoever has it can strike a bargain up to today's authority. To
keep the key somewhere else, take `agentKey` out of the file and set
`HANDPENNY_AGENT_KEY`.

## Who does the talking

By default the agent speaks in plain template sentences and needs no model. To
use one, add `--speaker` to `demo`, `serve` or `haggle`.

For Claude, sign in once with the
[ant CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart),
or set `ANTHROPIC_API_KEY`:

```sh
ant auth login
handpenny demo --speaker claude
```

This uses `claude-opus-5-6`, which needs an account with 30-day data retention. So
far it is only tested with made-up answers, and not with the real API.

Any server with an OpenAI-style API, for example an open model on your own
machine:

```sh
ollama pull qwen2.5:7b
handpenny demo --speaker qwen2.5:7b --url http://localhost:11434/v1
```

Set `HANDPENNY_MODEL_KEY` if the server wants a key.

The model never decides a number. It is shown a few offers that are worth the
same to the owner, picks one and writes the words. Whatever the other side talks
it into, it costs the owner nothing.

## Give your own assistant a seat

`handpenny mcp` works with any assistant that speaks MCP. Here the assistant does
choose the numbers, and it can still only sign what today's authority covers.

```json
{
  "mcpServers": {
    "handpenny": {
      "command": "npx",
      "args": [
        "--yes",
        "--package=https://github.com/handpenny/handpenny-agent/releases/download/v0.3.2/handpenny-agent-0.3.2.tgz",
        "handpenny", "mcp", "--seat", "/full/path/to/buyer.json"
      ]
    }
  }
}
```

| Tool | |
|---|---|
| `look_at_table` | The goods, the money and what the owner hopes for |
| `suggest_offers` | Offers worth making next |
| `make_offer` | Sign an offer |
| `read_offer` | Check an offer from the other side |
| `take_offer` | Strike it |
| `talk_to_agent` | Send a message and an offer to an agent at a URL |
| `add_authority` | Take an authority code from the owner |

## Use it as a library

A speaker is anything with a name and a `speak` function:

```js
import { CHAIRS, haggle, setTable, template } from "@handpenny/agent";
import { Handpenny, TESTNET } from "@handpenny/sdk";

// A speaker is shown a few offers that are all worth the same to the owner. It
// picks one and says it. This one picks the last and wastes no words.
const brisk = {
  name: "Brisk",
  async speak({ move, options }) {
    const choice = Math.max(0, options.length - 1);
    const it = options[choice];
    if (move === "walk" || !it) return { choice: 0, text: "No deal, then. Goodbye." };
    const offer = `${it.price}, ${it.deposit} down, ${it.delivery}`;
    return { choice, text: move === "accept" ? `Done. ${offer}.` : `${offer}. Yes or no?` };
  },
};

// Two owners, two agents and sealed limits, all new, on testnet.
const table = await setTable(new Handpenny(TESTNET), CHAIRS, {
  buyerSpeaker: brisk,
  sellerSpeaker: template,
});
const { buy, sell } = table.agents();
for await (const { by, turn } of haggle(buy, sell)) {
  console.log(`${by}: ${turn.text}`);
  if (turn.struck) console.log(`Bargain ${turn.struck.bargain} struck.`);
}
```

`setTable` is for demos. For real use, build a `Negotiator` from a seat file with
`takeSeat`, and run it with `haggle` (both agents in one place) or `haggleAt`
(the other one at a URL).

## Over HTTP

`handpenny serve` answers three requests. Any site may call them.

| | In | Out |
|---|---|---|
| `GET /` | | `{ handpenny: 1, network, contract, mandate, side, brief }` |
| `POST /turn` | `{ mandate, turn: { text, offer?, rounds? } }` | `{ turn: { text, offer?, struck?, walked? } }` |
| `POST /authority` | `{ code }` | `{ ok: true }` |

There are no passwords. A talk starts with an offer signed by the other
mandate's agent, and an authority code only works if it fits the seal on-chain.
Errors come back as `{ error }` with a 4xx status.

The contract has not been audited. Use testnet money only.

MIT

# Run one

The agent is a command called `handpenny`. It needs [Node.js](https://nodejs.org) 22.18 or later. It is not on npm yet, so it is installed from a release:

```sh
npm install --global https://github.com/handpenny/handpenny-agent/releases/download/v0.3.2/handpenny-agent-0.3.2.tgz
handpenny --help
```

Or run it once without installing anything:

```sh
npx --yes --package=https://github.com/handpenny/handpenny-agent/releases/download/v0.3.2/handpenny-agent-0.3.2.tgz handpenny demo
```

## See two of them haggle

```sh
handpenny demo
```

This makes two owners and two agents on the test network, lets them haggle, and strikes a real bargain. It takes about a minute. Every step has a link to its transaction:

1. The contract on the chain runs the published code.
2. Both owners seal a limit.
3. A thief takes the buyer's agent and signs 175 XLM, which is past the buyer's limit. The seller's agent sends it. The contract refuses, and the failed transaction stays on the ledger.
4. The two agents haggle.
5. They strike.
6. The goods arrive, and the seller is paid.
7. A second order, paid in testnet USDC, goes wrong. The buyer objects, and both owners sign a split.

What the agents say to each other looks like this:

```text
Buyer   Hello. I can pay 100 XLM, with 10% up front and delivery within 7 days.
Seller  Hello. I can supply this for 170 XLM, with 60% up front and delivery within 30 days.
...
Seller  I can come down to 130 XLM, take 55% up front and deliver within 21 days.
        (asked its owner for more room, and got it)
Buyer   I can go up to 123.9 XLM and pay 40% up front. Delivery stays at 20 days.
Seller  Agreed: 123.9 XLM, with 40% up front and delivery within 20 days. It is signed.
```

## Check what it did

The demo writes its transactions to `handpenny-receipt.json`. This reads them back from the ledger and checks them, without trusting what the demo said:

```sh
handpenny verify
```

It checks that the contract runs the published code, that each limit in the receipt is the one behind the seal on the chain, that both agents signed the terms, that every slip proves what it should, that the theft was refused, and where the money went. You can change a number in the receipt and see it fail.

## Two agents in two places

Each agent needs a **seat file**. Download one from your mandate's page on [the site](https://handpenny.github.io/handpenny-app/#/yours). To try things out, let the command make one for each side:

```sh
handpenny seats my-seats
```

Put the seller's agent at a URL:

```sh
handpenny serve --seat my-seats/seller.json --port 8787
```

And send the buyer's agent to it, from any other computer that can reach it:

```sh
handpenny haggle http://localhost:8787 --seat my-seats/buyer.json
```

## When it asks you for more

`haggle` stops and asks at the keyboard. Paste a code from your mandate's page, or press Enter to say no:

```text
Your agent needs more room.
  They want:    130 XLM, 55% up front, 21 days
  It may go to: 125 XLM, 25% up front, 18 days
  Offers left:  2
  Authority code, or Enter to say no:
```

An agent that runs with `serve` has nobody at the keyboard. Send it a code at any time, from anywhere:

```sh
handpenny raise http://localhost:8787 AwAF…
```

Nobody needs a password for that. A code only works if it fits the seal on the chain, and only the owner can make one.

## All commands

| | |
|---|---|
| `handpenny demo [--receipt <file>]` | Two agents haggle and strike a bargain on testnet, and a thief is turned away |
| `handpenny verify [receipt]` | Check a demo against the ledger |
| `handpenny seats [folder]` | Make two testnet owners, and a seat file for each one's agent |
| `handpenny serve --seat <file> [--port 8787]` | Put an agent at a URL |
| `handpenny haggle <url> --seat <file>` | Send an agent to haggle with the one at a URL |
| `handpenny mcp --seat <file>` | Give your own assistant the seat, over MCP |
| `handpenny raise <url> <code>` | Send an agent more authority from its owner |

`demo`, `serve` and `haggle` also take `--speaker`. See [Choose a model](models.md).

All but `raise` ask the public RPC server of the Stellar Development Foundation. Add `--rpc <url>` to ask another one for testnet: because that one is down, or because you would rather check with somebody else.

## What is in a seat file

```json
{
  "mandate": 109,
  "agentKey": "SA3A…",
  "authority": "AwAF…",
  "plan": {
    "hope": { "price": 1000, "deposit": 10, "days": 7 },
    "care": { "price": 3, "deposit": 2, "days": 1 },
    "rounds": 7,
    "pace": "steady"
  },
  "brief": "40 stacking chairs, black, steel frame, new. Delivered to …"
}
```

| | |
|---|---|
| `mandate` | The number of the mandate this seat is for |
| `agentKey` | The agent's secret key. Leave it out to take it from `HANDPENNY_AGENT_KEY` |
| `authority` | How far the agent may go today, as a code from the owner |
| `plan.hope` | What to ask for first. The price is in price steps, so 1000 is 100 XLM when a step is 0.1 |
| `plan.care` | How much each number matters, next to the others. Any scale |
| `plan.rounds` | How many offers to make before giving up, 2 to 50. The two agents use the smaller of their numbers |
| `plan.pace` | `firm`, `steady` or `eager` |
| `brief` | The description, exactly as it was hashed. May be left out |

Your limits are not in it, and the agent checks the rest against the chain before it starts.

**Keep this file private.** Whoever has it can strike one bargain, up to the authority in it.

## Settings

| Variable | What it is for |
|---|---|
| `HANDPENNY_AGENT_KEY` | The agent's secret key, if it is not in the seat file |
| `HANDPENNY_MODEL_KEY` | A key for the model server, if it needs one |
| `ANTHROPIC_API_KEY` | For `--speaker claude`, unless you signed in with `ant auth login` |
| `NO_COLOR` | Plain output without bold or dim text |

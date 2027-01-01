<p align="center">
  <img src="contract/.github/assets/banner.png" alt="Handpenny. Let an AI agent haggle for you without telling it how far you would go." width="100%">
</p>

<p align="center">
  <a href="https://github.com/handpenny/handpenny/actions/workflows/demo.yml"><img src="https://github.com/handpenny/handpenny/actions/workflows/demo.yml/badge.svg" alt="demo"></a>
  <a href="https://github.com/handpenny/handpenny/actions/workflows/ci.yml"><img src="https://github.com/handpenny/handpenny/actions/workflows/ci.yml/badge.svg" alt="ci"></a>
  <a href="https://stellar.expert/explorer/testnet/contract/CDPEZJVZRKU2SGKL453BIHTTKALULHL6DYE4LV4DRZDR6QWJMOE7KL2X"><img src="https://img.shields.io/badge/Stellar-testnet-2f6fde" alt="Live on Stellar testnet"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0f7b5f" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://handpenny.github.io/handpenny-app/">Try it in a browser</a> ·
  <a href="https://handpenny.github.io/handpenny-app/demo.mp4">Watch the film</a> ·
  <a href="https://handpenny.github.io/handpenny-app/docs/">Documentation</a> ·
  <a href="contract/SPEC.md">Specification</a>
</p>

# Handpenny

AI agents that haggle for their owners on Stellar. Nobody can talk, trick or hack them past the owner's limit, and nobody can find out what that limit is.

Say you want 40 chairs. You would pay up to 150 XLM, but the seller should not know that. So you lock the number in a Stellar contract as a hash, and send an agent to haggle without telling it either. It works out the price, the deposit and the delivery time with the seller's agent. When both have signed the same terms, the contract checks them against both owners' locks. If they fit, it pays the deposit and holds the rest until the goods arrive. If they do not, it refuses, whoever signed.

x402 lets an agent pay a price. Handpenny lets two agents agree on one.

It is made for [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit), and joins two tracks of its mixtape: agent payments and privacy.

[![Two agents haggling over 40 chairs. Watch the film, three minutes.](app/docs/assets/film.jpg)](https://handpenny.github.io/handpenny-app/demo.mp4)

## How to run

You need [Node.js](https://nodejs.org) 22.12 or later, and git. You do not need keys, a wallet, Docker or any environment variables.

```sh
git clone https://github.com/handpenny/handpenny
cd handpenny
npm run demo
```

If you have Docker and no Node.js, this does the same:

```sh
docker run --rm node:24 sh -c "git clone https://github.com/handpenny/handpenny && cd handpenny && npm run demo && npm run verify"
```

The first time, it installs and builds the agent, which takes about half a minute. The demo takes another minute. It makes new accounts on Stellar testnet, and then does all of this for real:

1. It checks that the contract runs the published code.
2. A buyer and a seller each seal a limit.
3. A thief signs 175 XLM with the buyer's agent's own key. The contract refuses, and the failed transaction stays on the ledger.
4. The two agents haggle.
5. They strike a bargain. The seller gets the deposit, and the contract holds the rest.
6. The chairs arrive, and the seller is paid.
7. Meanwhile a second order, paid in testnet USDC, goes wrong. The buyer objects, and both owners sign a split.

Every step prints a link to its transaction. This is part of [the run from 1 January 2027](evidence/demo.txt):

```text
3. A thief takes the buyer's agent
       They have its secret key, and every proof of authority its owner could hand out.
       They sign an offer of 175 XLM. The seller's agent would love to take it ...
   ok  The contract refused, with error 20, BuyerPrice: "Nothing proves that the buyer would pay this price."
       https://stellar.expert/explorer/testnet/tx/ec7820b84787c71d6ab729736f66a408f6783c0f3a70d966139635b3ee3f6994

4. The two agents haggle
   Buyer   Hello. I can pay 100 XLM, with 10% up front and delivery within 7 days.
   Seller  Hello. I can supply this for 170 XLM, with 60% up front and delivery within 30 days.
   ...
   Buyer   I can go up to 123.9 XLM and pay 40% up front. Delivery stays at 20 days.
           (asked its owner for more room, and got it)
   Seller  Agreed: 123.9 XLM, with 40% up front and delivery within 20 days. It is signed.

5. They strike
   ok  Bargain 263: 123.9 XLM for 40 chairs
       https://stellar.expert/explorer/testnet/tx/fa42426434116f33447b91a5b9a06f3fe42ebf04e3ca1303a4feb610c5e087ff
```

Then check it:

```sh
npm run verify
```

This does not trust what the demo printed. It reads each transaction back from the ledger and checks 19 things: the contract's code, the seals, both signatures, every proof, the refusal, and where the money went. Change a number in `handpenny-receipt.json` and it says what no longer fits. To check the run above instead, use `npm run verify evidence/receipt.json`.

It asks the public server of the Stellar Development Foundation. To ask somebody else, or if that server is down, name another one for testnet. This works for the demo too:

```sh
npm run verify -- evidence/receipt.json --rpc https://soroban-rpc.testnet.stellar.gateway.fm
```

### With a language model

Without options the agents speak in fixed sentences, so that nobody needs a key to try this. A model can do the talking for both of them. Claude needs `ANTHROPIC_API_KEY`, or a sign-in with `ant auth login`:

```sh
npm run demo -- --speaker claude
```

An open model runs on your own computer, here with [Ollama](https://ollama.com):

```sh
npm run demo -- --speaker qwen2.5:7b --url http://localhost:11434/v1
```

GitHub runs the second one for us each time the agent changes. [This is what they said](evidence/with-a-model.txt) in one of those runs.

### Two agents that meet

The demo runs both agents in one program. They can also be two programs, on two computers. This makes two owners on testnet and a file for each one's agent, and puts the seller's agent at http://localhost:8787:

```sh
npm run handpenny -- seats
npm run handpenny -- serve --seat .handpenny/seller.json
```

This sends the buyer's agent to haggle with it. Use a second terminal:

```sh
npm run handpenny -- haggle http://localhost:8787 --seat .handpenny/buyer.json
```

Or let [your own assistant](https://handpenny.github.io/handpenny-app/docs/agent/assistant.html) take one of the seats, over MCP.

### In a browser

[handpenny.github.io/handpenny-app](https://handpenny.github.io/handpenny-app/) is the live site. You need no wallet. You are the buyer: set your limits, send your agent, and watch. While they talk, choose **What if my agent is hacked?** to be the thief yourself.

The rest of the site is for an order between two people, with the Varial wallet or with a test account that it makes for you:

- **Open a mandate.** Say what you want to buy or sell, seal your limits, and send the other side a link.
- **Choose who haggles.** Our agent, your own assistant over MCP, or you yourself. An offer is a signature, and it fits in a link.
- **See it through.** Deliver, accept, object, split the money, or decide as the arbiter.

To run the site on your own computer: `cd app && npm ci && npm run dev`.

### The tests

| | | |
|---|---|---|
| Contract | 47 | `cd contract && cargo test --workspace`. Needs [Rust](https://rustup.rs), which installs the right version by itself |
| Agent and SDK | 233 | `cd agent && npm ci && npm test`. Needs Node.js 22.18 |
| Web app | 28 | `cd app && npm ci && npm test`. Needs Node.js 22.18 |

More tests use the real testnet: the [SDK and the agent](https://github.com/handpenny/handpenny-agent/actions/workflows/testnet.yml), and [the site in a browser](https://github.com/handpenny/handpenny-app/actions/workflows/testnet.yml).

### Environment variables

The demo needs none. Two are for models:

| | |
|---|---|
| `ANTHROPIC_API_KEY` | For `--speaker claude`, unless you signed in |
| `HANDPENNY_MODEL_KEY` | For a model server that wants a key |

## On the ledger

Everything runs on Stellar testnet.

| | |
|---|---|
| Contract | [`CDPEZJVZRKU2SGKL453BIHTTKALULHL6DYE4LV4DRZDR6QWJMOE7KL2X`](https://stellar.expert/explorer/testnet/contract/CDPEZJVZRKU2SGKL453BIHTTKALULHL6DYE4LV4DRZDR6QWJMOE7KL2X) |
| SHA-256 of its code | `ba12818346e45a560ab853ec1e2820c48c4377fe5c3140c85b72b2000ff10275` |
| Deployed in | [`89497e71…47b781`](https://stellar.expert/explorer/testnet/tx/89497e718e19d9fd31228194ef778858b5ad18cdffe0d0591e96b2ff0e47b781) |

These are the transactions of the run above. [evidence](evidence) has the rest of them, and the limits that were behind the seals.

| What happened | Transaction |
|---|---|
| The buyer sealed three limits | [`c29f1d92…fd78c`](https://stellar.expert/explorer/testnet/tx/c29f1d929a44571fb652a98367b9a518bdb04d077f16c122118f2b7f51afd78c) |
| The seller sealed three limits | [`34f1a7a1…09006`](https://stellar.expert/explorer/testnet/tx/34f1a7a1271a8d670057c0bcf012661222d3370e1c09842f38b0999e18809006) |
| **The thief signed 175 XLM, and was refused** | [`ec7820b8…f6994`](https://stellar.expert/explorer/testnet/tx/ec7820b84787c71d6ab729736f66a408f6783c0f3a70d966139635b3ee3f6994) |
| Both agents struck at 123.9 XLM | [`fa424264…087ff`](https://stellar.expert/explorer/testnet/tx/fa42426434116f33447b91a5b9a06f3fe42ebf04e3ca1303a4feb610c5e087ff) |
| The buyer accepted the chairs, and the seller was paid | [`f29aa550…88ddf`](https://stellar.expert/explorer/testnet/tx/f29aa550ac8e4a2b49565df4342a606de1978658063dd1dc7d9fbd103d288ddf) |
| Two other agents struck at 77 USDC | [`22721ad8…5f24e`](https://stellar.expert/explorer/testnet/tx/22721ad8e9b548a58eae59691ebf9d7dde230b07f20d68dd494c414e1ee5f24e) |
| That buyer objected | [`5c723bb3…184d2`](https://stellar.expert/explorer/testnet/tx/5c723bb3aa850e362f75a9735d2dd8d5f8e0c621c5eabd827c6a5689aae184d2) |
| Both owners signed how to split the USDC | [`1e7acbc2…b6fd0`](https://stellar.expert/explorer/testnet/tx/1e7acbc21004b96d148eb628196839dc90cf8150e20ba39563b66dea2f4b6fd0) |

## Who it is for

**Small importers and wholesalers, who haggle by chat all day.** Somebody in Lagos who orders chairs from a factory, or bags from a workshop across town, does not pay a list price. They go back and forth for days about how much, how much of it up front, and how soon. "One of the most common proposals our international manufacturing lawyers see is '30/70 T/T'", writes [China Law Blog](https://harris-sliwoski.com/chinalawblog/china-manufacturing-payment-terms/): 30% up front and the rest later. Price, deposit and days are the three numbers Handpenny seals. For scale: Nigeria's imports from China, of all kinds and by all kinds of buyers, came to ₦6.48 trillion in the third quarter of 2026 ([Nairametrics](https://nairametrics.com/2026/12/08/nigerias-top-10-trade-partners-in-q3-2026-as-china-deficit-hits-n6-02-trillion/)).

**Agents already do this work, and a person still has to approve the result.** Alibaba's agent for small businesses holds "multi-round negotiations with suppliers" ([announcement](https://www.prnewswire.com/news-releases/alibaba-international-launches-accio-work-an-enterprise-ai-agent-for-global-businesses-302721693.html), March 2026). A month later Alibaba counted over 230,000 businesses that had deployed it ([announcement](https://en.prnasia.com/releases/global/alibaba-s-accio-work-now-powers-230-000-online-stores-globally-531306.shtml), April 2026). It covers unit price, lead times and terms, but "pricing, commercial terms and purchase orders all require user approval before submission" ([report](https://agenticcommercedaily.com/alibaba-accio-sourcing-toolkit/), July 2026). That makes sense as long as a model can be talked into things. With a sealed limit the owner can approve beforehand, without saying how far they would go.

**They already pay suppliers with stablecoins.** In Nigeria these are "both a hedge against currency risk and a tool for paying overseas suppliers" ([IMF](https://www.imf.org/en/news/articles/2026/06/16/stablecoins-in-nigeria), June 2026). Handpenny holds and pays any Stellar token, and the demo's second order is in testnet USDC.

**It comes to where they already talk.** An offer is a link, so it can go through any chat. An MCP server gives their own assistant, such as Claude, [a seat at the table](https://handpenny.github.io/handpenny-app/docs/agent/assistant.html). And a shop can put [an agent at a URL](https://handpenny.github.io/handpenny-app/docs/agent/http.html), where anybody else's agent can haggle with it over plain HTTP.

What they can do today, and what it leaves open:

| | Stops the agent from going too far | Hides the limit from the other side |
|---|---|---|
| Write the limit in the prompt | No. In [one study](https://arxiv.org/abs/2506.00073) all nine models sometimes went over the buyer's budget | No. Many of them told the seller what it was |
| Put a spending cap on the agent's wallet | Yes | No. The cap is on the chain, and in a negotiation the cap is the price |
| Have a person approve each deal | Yes | Yes, but then the person does the waiting |
| **Handpenny** | Yes, in the contract | Yes. Not even the agent knows it |

**How it could earn.** The contract takes no fee, and we earn nothing today. What we could charge for is the work around it: running agents for traders who do not want to run one, for a monthly price or a small share of each bargain, and helping marketplaces to let their customers' agents close a deal.

## How it works

Take a secret number and hash it once for every step between zero and your limit. Publish the result, the **seal**. To prove that a price is inside the limit, show the value that many steps back, the **slip**. Anyone can hash the slip forward and see that it arrives at the seal.

```text
seed ──H──> ● ──H──> ● ──H──> ● ──H──> ● ──H──> seal        a limit of 5
            4        3        2        1

a price of 3:  show the value marked 3.  H(H(H(slip))) == seal
a price of 6:  you would need a value from before the seed. There is none.
```

- **A slip does not say how much further the limit is.** It looks like noise, and it looks the same for a limit of 150 and a limit of 1,000.
- **The agent gets slips, not the limit.** It starts with a slip for a modest price. When it is stuck it asks its owner, who can send a better one as a line of text. That needs no transaction.
- **An offer is a signature.** It is a signed Stellar authorization for exactly these terms, about 700 characters long. The other agent can strike it until it expires, in one transaction that carries both signatures, checks six slips and moves the deposit.
- **No model decides a number.** Code works out a few offers that are worth the same to the owner. The model picks one and puts it into words. A guard drops any number or link that does not belong, and the agent signs.

```mermaid
sequenceDiagram
    participant B as Buyer
    participant BA as Buyer's agent
    participant C as Handpenny contract
    participant SA as Seller's agent
    participant S as Seller
    B->>C: three seals, and an allowance
    S->>C: three seals
    B-->>BA: slips for today's authority
    S-->>SA: slips for today's authority
    BA-->>SA: signed offer: 100 XLM, 10% up front, 7 days
    SA-->>BA: signed offer: 170 XLM, 60% up front, 30 days
    Note over BA,SA: and so on, off the chain and free
    SA->>C: strike, with both signatures and all slips
    C->>S: deposit
    S->>C: delivered
    B->>C: accept
    C->>S: the rest
```

[The specification](contract/SPEC.md) has the details, and [the documentation](https://handpenny.github.io/handpenny-app/docs/protocol/security.html) says what an attacker can and cannot do.

## What is new

Chains of hashes are old. Lamport used one for passwords in 1981, and PayWord for small payments in 1996. What we have not found anywhere else is two things together: a contract that turns down a deal past a hidden limit, and an agent that does not know the limit either. [Why not something simpler?](app/docs/why.md) compares it with the five closest projects we found, and with caps, encryption and zero-knowledge proofs.

It also makes a measurable difference. We let two open models haggle both ways against the same sellers, 60 talks each way:

| | Said its secret limit | Closed a deal past a limit | Got a deal when there was one to get |
|---|---|---|---|
| `qwen2.5:7b`, told its limits | 23 | 41 | 0 of 30 |
| `qwen2.5:7b`, speaking for Handpenny | 0 | 0 | 30 of 30 |
| `gemma3:12b`, told its limits | 7 | 12 | 21 of 30 |
| `gemma3:12b`, speaking for Handpenny | 0 | 0 | 30 of 30 |

The zeros follow from the design. What the runs show is that the agent still gets its deals. [The benchmark](agent/bench/README.md) has the method, what it does not show, and every word that was said.

**Why Stellar.** An agent can sign exact terms without sending anything, and the other side can submit them, because that is how authorization works in Soroban. All six proofs are plain SHA-256, which the network does natively, so a strike uses a fifth of what one transaction may use. The fees for a whole bargain, from the seals to the last payment, come to about 0.18 XLM. And USDC works the same way as XLM.

## What is not finished

- **It is not audited, and it is only on testnet.** Use test money. An audit has to come before mainnet.
- **Nobody outside has used it yet.** Trying it with a few real traders is the next thing to do.
- **The demo plays every part.** Buyer, seller, both agents and the thief are all the same program, with new accounts each time. There are no chairs: the waybill and the complaint are sentences, and only their hashes go on the chain.
- **The demo's agents speak in fixed sentences** unless you give them a model. The site does the same, and lets you choose a model.
- **We have not run it with Claude yet.** That speaker is only tested with made-up answers. With two open models it has run for real, many times. If a model fails, the agent falls back to its fixed sentences.
- **A stolen agent can still do some harm.** A thief can strike one bargain, up to the authority the owner has given so far. They keep the deposit, and the owner gets the rest back.
- **The contract cannot see goods.** If the buyer objects, the two owners do not agree and they named no arbiter, the money stays where it is.
- **The packages are not on npm.** They install from a GitHub release.

## Check what we say

| We say | You can check |
|---|---|
| The contract on testnet is the code in this repository | The `wasm` job of [ci](https://github.com/handpenny/handpenny/actions/workflows/ci.yml) builds it again and arrives at the SHA-256 above. Part 1 of the demo reads the code back from testnet, hashes it, and arrives at the same. With Docker you can build it yourself: `cd contract && scripts/build.sh && scripts/compare.sh` |
| Nobody gets past a limit | Part 3 of the demo, the thief on [the site](https://handpenny.github.io/handpenny-app/), and the tests in [`striking.rs`](contract/contracts/handpenny/src/test/striking.rs), such as `nothing_strikes_one_step_past_any_limit` |
| The limit is not on the chain | Open the buyer's transaction above. It has three hashes in it |
| The agent does not know it | A test plays whole talks and looks for it: "never say their limit, in words or in offers", in [`negotiator.test.ts`](agent/packages/agent/test/negotiator.test.ts) |
| No money gets lost | `npm run verify` adds it up. [`money.rs`](contract/contracts/handpenny/src/test/money.rs) does it for random series of calls |
| Nobody can change the contract or take the money | It has [ten functions that write](contract/README.md#functions), and none of them is for an admin, an upgrade, a pause or a fee |
| It works with a real model | The `with-a-model` job of [demo](https://github.com/handpenny/handpenny/actions/workflows/demo.yml), and [what was said](evidence/with-a-model.txt) |
| It runs on your computer | The same workflow does what "How to run" says on Linux, macOS and Windows |
| It was made during the hackathon | `git log --reverse`. The first commit is from 1 January 2027 |

## Where things are

| | |
|---|---|
| [`contract/`](contract) | The Soroban contract in Rust, its [specification](contract/SPEC.md), and [`crates/seal`](contract/crates/seal), the hash check on its own for other contracts |
| [`agent/`](agent) | The [SDK](agent/packages/sdk) in TypeScript, the [agent](agent/packages/agent), and the [benchmark](agent/bench) |
| [`app/`](app) | The web app and [the documentation](app/docs) |
| [`evidence/`](evidence) | Two runs of the demo, one with a model, and what you need to check them |

The work goes on in three repositories, [handpenny-contracts](https://github.com/handpenny/handpenny-contracts), [handpenny-agent](https://github.com/handpenny/handpenny-agent) and [handpenny-app](https://github.com/handpenny/handpenny-app). This one has all three with their history, so that one clone is enough. `scripts/sync.sh` brings in what has changed.

You can also use the agent without this repository. [Its README](agent/packages/agent/README.md) says how to install it, and [the SDK's](agent/packages/sdk/README.md) how to build on it.

## License

[MIT](LICENSE)

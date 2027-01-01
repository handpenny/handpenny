<p align="center">
  <img src=".github/assets/banner.png" alt="Handpenny. Let an AI agent haggle for you without telling it how far you would go." width="100%">
</p>

<p align="center">
  <a href="https://github.com/handpenny/handpenny-contracts/actions/workflows/ci.yml"><img src="https://github.com/handpenny/handpenny-contracts/actions/workflows/ci.yml/badge.svg" alt="ci"></a>
  <a href="https://github.com/handpenny/handpenny-contracts/releases"><img src="https://img.shields.io/github/v/release/handpenny/handpenny-contracts?color=1d2757" alt="release"></a>
  <a href="https://stellar.expert/explorer/testnet/contract/CDPEZJVZRKU2SGKL453BIHTTKALULHL6DYE4LV4DRZDR6QWJMOE7KL2X"><img src="https://img.shields.io/badge/Stellar-testnet-2f6fde" alt="Live on Stellar testnet"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0f7b5f" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://handpenny.github.io/handpenny-app/">Try it</a> ·
  <a href="https://handpenny.github.io/handpenny-app/docs/">Documentation</a> ·
  <a href="SPEC.md">Specification</a> ·
  <a href="https://github.com/handpenny/handpenny-contracts/issues">Open issues</a>
</p>

# Handpenny contracts

A Soroban contract that lets AI agents haggle over a purchase without being able to give too much away.

An agent that knows your highest price can be talked into paying it. In [one study](https://arxiv.org/abs/2506.00073) of agents haggling with each other, all nine models sometimes went over the buyer's budget, in 0.36% to 11.76% of negotiations. Many told the seller what the budget was, although their instructions said not to unless necessary. Writing "never go above 1,500" in a prompt does not fix this, because a prompt is a request.

Here the owner locks the limit into the contract as a hash and tells nobody what it is, not even their own agent. The two agents haggle over price, deposit and delivery time. When both have signed the same terms, the contract checks that the terms sit inside both locks. If they do, it pays the deposit to the seller and holds the rest until the goods arrive. If not, nothing happens, whoever signed.

The name is for the deposit. In Sweden, the money a buyer puts down when a deal is signed is still called *handpenning*, a hand penny.

## How a limit is locked

Take a secret number and hash it once for every step between zero and your limit. Publish the result, called the *seal*. To show that a price is inside the limit, reveal the value that many steps back along the chain, called a *slip*. Hashing the slip forward gives the seal.

With a limit of 5 steps:

```text
seed ──H──> ● ──H──> ● ──H──> ● ──H──> ● ──H──> seal
            4        3        2        1

to prove a price of 3, reveal the value marked 3.  H(H(H(slip))) == seal
to prove a price of 6, you would need a value from before the seed. There is none.
```

A slip looks like noise. It says the limit is at least this far along and gives no hint of how much further it goes. An owner can hand an agent the slip for a modest price first and a better one later, which needs no transaction. [SPEC.md](SPEC.md) has the details, and section 13 says why this is a hash chain and not a zk-SNARK.

## How a bargain goes

```mermaid
sequenceDiagram
    participant B as Buyer
    participant BA as Buyer's agent
    participant C as Handpenny contract
    participant SA as Seller's agent
    participant S as Seller
    B->>C: open(seals), and approve a token allowance
    S->>C: open(seals)
    B-->>BA: slips for today's authority
    S-->>SA: slips for today's authority
    BA-->>SA: signed offer: 100 XLM, 10% up front, 7 days
    SA-->>BA: signed offer: 170 XLM, 60% up front, 30 days
    Note over BA,SA: and so on, off-chain and free
    SA->>C: strike(terms, both sets of slips)
    C->>S: deposit
    Note over C: holds the balance
    S->>C: deliver(hash of the waybill)
    B->>C: accept
    C->>S: balance
```

If the goods are wrong the buyer objects, and the two agree on a split or an arbiter they named beforehand decides. If nothing arrives by the deadline, the buyer takes the balance back. If the buyer goes quiet after delivery, anyone can release the payment once the time to object is over.

## Functions

| | Who signs | What it does | Fee on testnet |
|---|---|---|---|
| `open` | owner | Put sealed limits on-chain and name an agent | 0.020 XLM |
| `revoke` | owner | Close a mandate and every offer made under it | 0.001 XLM |
| `strike` | both agents | Check six slips, pay the deposit, hold the balance | 0.126 XLM |
| `deliver` | seller | Say the goods arrived, and start the time to object | 0.009 XLM |
| `accept` | buyer | Pay the balance | 0.001 XLM |
| `object` | buyer | Stop the clock | 0.003 XLM |
| `claim` | nobody | Pay the balance once the time to object is over | 0.001 XLM |
| `reclaim` | buyer | Take the balance back after a missed deadline | 0.001 XLM |
| `settle` | both owners | Split the balance as agreed | 0.004 XLM |
| `arbitrate` | arbiter | Split the balance after an objection | 0.004 XLM |
| `mandate`, `bargain`, `counts` | nobody | Read | Free |

The fees for `open`, `strike`, `deliver` and `accept` are from [one bargain](https://stellar.expert/explorer/testnet/tx/e2fa667faf1279ae643cb945c5b84c728d43d1040702075dab3f2546dee1f0be) on 1 January 2027. The others are medians from our tests on testnet that day. All of them include storage rent. A strike uses 81 million instructions, a fifth of what one transaction may use.

There is no admin, no upgrade function, no pause and no fee to us.

## On testnet

| | |
|---|---|
| Contract | [`CDPEZJVZRKU2SGKL453BIHTTKALULHL6DYE4LV4DRZDR6QWJMOE7KL2X`](https://stellar.expert/explorer/testnet/contract/CDPEZJVZRKU2SGKL453BIHTTKALULHL6DYE4LV4DRZDR6QWJMOE7KL2X) |
| Wasm hash | `ba12818346e45a560ab853ec1e2820c48c4377fe5c3140c85b72b2000ff10275` |
| Deployment | [`89497e71…47b781`](https://stellar.expert/explorer/testnet/tx/89497e718e19d9fd31228194ef778858b5ad18cdffe0d0591e96b2ff0e47b781) |

The wasm was built on GitHub in a pinned container image. Every CI run rebuilds it and says whether the bytes match what is deployed, and each release carries a signed record of how it was made. [SECURITY.md](SECURITY.md) shows how to check both.

Stellar resets testnet a few times a year, which deletes every contract on it. `scripts/deploy.sh` then brings this one back at the same address.

**Not audited. Testnet money only.**

## Work on it

You need [Rust](https://rustup.rs). The right version installs itself the first time.

```sh
git clone https://github.com/handpenny/handpenny-contracts
cd handpenny-contracts
cargo test --workspace
```

To deploy your own copy, with [stellar-cli](https://developers.stellar.org/docs/tools/cli) 30 or newer:

```sh
scripts/deploy.sh testnet my-name
```

| | |
|---|---|
| [`contracts/handpenny`](contracts/handpenny) | The contract and its tests |
| [`crates/seal`](crates/seal) | The hash-chain check on its own, for any Soroban contract |
| [`vectors/seal.json`](vectors/seal.json) | Examples to test a client in another language against |
| [`SPEC.md`](SPEC.md) | What the contract must do |
| [`AGENTS.md`](AGENTS.md) | A brief for coding agents |

## The three repositories

| | |
|---|---|
| **handpenny-contracts** | The Soroban contract. You are here |
| [handpenny-agent](https://github.com/handpenny/handpenny-agent) | The TypeScript SDK, and an agent that haggles |
| [handpenny-app](https://github.com/handpenny/handpenny-app) | The web app and the documentation |

[handpenny](https://github.com/handpenny/handpenny) has all three in one clone, and one command that shows them working together.

## Contributing

Issues are open to anyone and say what to change and how to tell it is done. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems [privately](https://github.com/handpenny/handpenny-contracts/security/advisories/new).

| Maintainer | Role | Contact |
|---|---|---|
| [@adelekevictor12](https://github.com/adelekevictor12) | Contract, agent and app | [Discussions](https://github.com/handpenny/handpenny-contracts/discussions), or an issue |

<a href="https://github.com/handpenny/handpenny-contracts/graphs/contributors"><img src="https://contrib.rocks/image?repo=handpenny/handpenny-contracts" alt="Contributors"></a>

MIT

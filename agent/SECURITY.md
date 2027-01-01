# Security

**This code and the contract it uses have not been audited. Use testnet money only.**

## Reporting a problem

Please do not open a public issue. Use [private reporting](https://github.com/handpenny/handpenny-agent/security/advisories/new) on GitHub, which only the maintainers can read. Say what an attacker could do, and how to repeat it.

You will get an answer within three days. Once there is a fix, it is published with credit to you, unless you would rather not be named. There is no paid bounty.

## What counts

| In scope | Out of scope |
|---|---|
| Making an agent sign past the authority it was given | An agent that bargains badly within its authority |
| Getting an owner's limit or seeds out of this code | An owner who gives a seat file or an authority code away |
| A message from the other side that makes an agent act on it | A model that writes something silly, if the guard would still let it through |
| A signed offer that reads as something else than it is | Problems in Stellar, in a wallet or in a model provider |
| A server started with `handpenny serve` that can be stopped or misled from outside | Flooding it with requests |

Problems in the contract belong in [handpenny-contracts](https://github.com/handpenny/handpenny-contracts/security/advisories/new).

## Who can do what

| Holder of | Can | Cannot |
|---|---|---|
| The owner's key | Open, revoke, accept, and move the owner's money | |
| The owner's secret file | Make authority up to the real limit | Sign for the agent |
| A seat file | Strike one bargain, up to today's authority | Learn the limit, or go past it |
| An authority code | Nothing without the agent's key | |
| A signed offer | Strike exactly those terms, if they are the other side's agent | Change them |

If a seat file leaks, `revoke` the mandate. Section 9 of [SPEC.md](https://github.com/handpenny/handpenny-contracts/blob/main/SPEC.md) works out the most that can be lost before you do.

## Language models

The model that speaks for an agent is treated as someone who can be talked into anything. It is shown a few offers that are worth the same to the owner, and picks one. It is not told the limit, or how far it may go today. Its words pass a check that drops links and any number that is in neither side's offers.

With `handpenny mcp` your own assistant picks the numbers, and the SDK refuses to sign past today's authority. Whatever the SDK let through, the contract checks again.

## Checking a release

```sh
gh attestation verify handpenny-agent-0.3.0.tgz --repo handpenny/handpenny-agent
```

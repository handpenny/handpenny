# Security

**This contract has not been audited. Use it with test money only.**

## Reporting a problem

Please do not open a public issue. Use [private reporting](https://github.com/handpenny/handpenny-contracts/security/advisories/new) on GitHub, which only the maintainers can read. Say what an attacker could do, and how to repeat it. A failing test is ideal.

You will get an answer within three days. Once there is a fix, it is published with credit to you, unless you would rather not be named. There is no paid bounty.

## What counts

| In scope | Out of scope |
|---|---|
| Striking a bargain outside an owner's sealed limit | The risks listed in sections 9 and 10 of [SPEC.md](SPEC.md) |
| Learning a sealed limit from what is on-chain | An owner who gives their secret or a slip away |
| Moving held money outside the rules in section 5 | Problems in Stellar, in `soroban-sdk` or in a token contract |
| Blocking someone else's mandate or bargain | Goods that do not match their description |
| Making a user pay rent that is not theirs | Anything that needs more than 2^100 hashes |

Problems in the agents or the web app belong in their own repositories.

## What the contract promises

- No bargain outside either owner's sealed limits.
- No admin, upgrade, pause or fee. Nobody can move held money outside the published rules.
- The contract's balance of each token equals the money held for open bargains.

Each of these has tests. `contracts/handpenny/src/test/striking.rs` tries every limit one step too far, and `test/money.rs` checks that money is conserved over random sequences of calls.

## Checking what is deployed

The wasm is built on GitHub in a pinned container image. Releases carry a signed record of the commit and workflow that made them:

```sh
gh attestation verify handpenny.wasm --repo handpenny/handpenny-contracts
```

`scripts/build.sh` rebuilds the same bytes on your own machine, and `scripts/compare.sh` compares them with the address in `deployments/`.

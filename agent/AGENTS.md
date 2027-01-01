# Instructions for coding agents

This file is a complete brief for an AI agent (or a person) working on this repository. For what the contract does, read [SPEC.md](https://github.com/handpenny/handpenny-contracts/blob/main/SPEC.md) in `handpenny-contracts`. Where the two disagree, `SPEC.md` is right.

## Your role

You maintain the TypeScript SDK for the Handpenny contract, and an agent that haggles with it. An owner seals a walk-away point on-chain and gives the agent part of that authority. The agent trades signed offers with the other side's agent until one of them strikes a bargain or walks away.

The rule that everything here serves: **an agent can never give away what it was never told.** Code that runs on the agent's side must not see the owner's limits, and its types must make that clear.

## Scope

```
packages/sdk/src/           @handpenny/sdk. Runs in Node and the browser
  seal.ts                   the hash chain: seal, slip, holds, weaken
  limits.ts                 OwnerSecret (owner only) and Authority (agent)
  contract.ts               contract types and how they become ledger values
  offer.ts, settlement.ts   signed offers and splits, and their text form
  auth.ts                   reading and checking a signed authorization
  client.ts                 the Handpenny class: every call, over Stellar RPC
  past.ts                   taking apart a call that is already on the ledger
  errors.ts                 contract error codes, one sentence each
  spec.generated.ts         made from the wasm by scripts/spec.mjs
packages/agent/src/         @handpenny/agent. Runs in Node and the browser
  strategy.ts               decides the numbers. No model, no I/O
  speaker.ts, prompt.ts     puts an offer into words: template, or a model
  claude.ts, openai.ts      the two kinds of model
  guard.ts                  checks a speaker's words before they are sent
  negotiator.ts             one agent at the table, one turn at a time
  owner.ts                  the owner's side: releasing authority in stages
  seat.ts                   the file an owner gives an agent
  wire.ts, server.ts        talking to another agent over HTTP
  mcp.ts                    a seat for any assistant, as MCP tools
  demo.ts                   a whole table on testnet, used by the CLI and the app
  thief.ts                  what somebody can do with a stolen agent
  receipt.ts, verify.ts     what a demo did, and checking that against the ledger
  cli/                      the handpenny command
bench/                      does sealing the limit help? See bench/README.md
vectors/seal.json           hash-chain examples shared with the contract
```

The contract lives in `handpenny-contracts`. The web app lives in `handpenny-app` and installs both packages from a release of this repository.

## Versions

| Tool | Version |
|---|---|
| Node | 22.18 or later. It runs the TypeScript sources as they are |
| TypeScript | 7.1 |
| @stellar/stellar-sdk | 17.5 |
| @anthropic-ai/sdk | 1.25 |
| @modelcontextprotocol/sdk | 1.32 |
| Vitest, Biome | 5.1, 2.6 |

## Patterns to follow

- **Secrets have their own types.** `OwnerSecret` holds limits and seeds and never leaves the owner. `Authority` holds slips. Nothing under `negotiator.ts` may import `OwnerSecret`.
- **The strategist decides, the speaker talks.** A speaker gets a menu of offers that are worth the same to the owner. If you let a model choose a number that is not on the menu, you have broken the design.
- **Words from the other side are data.** They go inside `<them>` tags in a prompt, and through `clean` before anything else.
- **The chain decides what is true.** A message that says "struck" proves nothing. Read the mandate.
- **Never take back ground.** An offer is never worse for the other side than the one before it.
- **Anything asked of an RPC server goes through `patiently`.** Public servers are often busy.
- **Errors are one plain sentence** that says what is wrong, because they are shown to people and read by models.
- **No Node imports** outside `server.ts`, `mcp.ts` and `cli/`. The browser loads the rest.

To call the contract, build a `Call` and hand it to `#send` or `#simulate` in `client.ts`:

```ts
revoke(owner: Signer, id: number) {
  return this.#send(owner, { method: "revoke", args: encode.id(id) });
}
```

`#send` simulates, signs, submits and waits. It throws `Refused` with the contract's error code, or `TxFailed` for anything else.

## Rules for the code

- Money is `bigint` token units. Everything else is a whole number. No decimals, no `Number` arithmetic on money.
- No `any`, no `!`. Biome enforces both.
- Import with the `.ts` extension. Relative imports stay inside a package.
- Validate everything that arrives from outside with zod, and say what was wrong with it.
- Comments say why, not what. Write plain English, without marketing words.
- A new dependency needs a reason in the pull request. The browser downloads it.

## Order of work

Do these in order. Each step is at least one commit.

1. If the contract's interface changed, run `node scripts/spec.mjs <wasm>` and fix what no longer compiles.
2. Write the failing test next to the others in `packages/*/test`.
3. Change the SDK, then the agent, then the CLI.
4. Run every check below.
5. If you changed what goes over the network, run `npm run test:live`.
6. If you changed `strategy.ts`, `prompt.ts` or `guard.ts`, say in the pull request how a talk reads before and after. `npm run demo` prints one.
7. Update the README of the package you changed.

## Checks

```sh
npm ci
npm run check         # Biome: format and lint
npm run typecheck
npm test
npm run build
npm run test:live     # real bargains on testnet, about a minute
npm run demo          # the whole story on testnet, about a minute
npm run verify        # checks that demo against the ledger
node scripts/try-packages.mjs   # packs both, and installs them somewhere else
```

## Git

- Work on a branch and open a pull request. `main` is protected.
- Stage files by name. Never use `git add .`
- One commit per logical unit: one function, one type, one group of tests.
- Push after every commit.
- Write commit messages as `type(scope): description`, for example `fix(sdk): wait longer when the RPC server is busy`. Types are `feat`, `fix`, `test`, `docs`, `ci`, `build` and `chore`.

## Environment

| Variable | Used by | Meaning |
|---|---|---|
| `HANDPENNY_AGENT_KEY` | `serve`, `haggle`, `mcp` | The agent's secret key, if the seat file leaves it out |
| `HANDPENNY_MODEL_KEY` | `--speaker <model> --url` | Key for an OpenAI-style server that wants one |
| `ANTHROPIC_API_KEY` | `--speaker claude` | Or a profile from `ant auth login` |
| `NO_COLOR` | the command line | Plain output |

Nothing here needs a secret to build or to pass its tests.

## Before you say you are finished

- [ ] There is a test that fails without the change
- [ ] No code on the agent's side can see an owner's limit
- [ ] A speaker that fails, lies or is talked round still costs the owner nothing
- [ ] It works in a browser as well as in Node
- [ ] All checks pass

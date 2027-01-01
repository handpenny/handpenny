# Contributing

Thank you for helping. This repository has the TypeScript SDK for the Handpenny contract and an agent that haggles with it.

## Find something to do

Look at the [open issues](https://github.com/handpenny/handpenny-agent/issues). Each one says what to change, how to tell that it is done, and how hard it is. Comment on the one you want, and wait to be assigned before you start. In a Stellar Wave, apply through [Drips Wave](https://www.drips.network/wave) instead.

If you have an idea that is not listed, open an issue first. A change that lets a model decide a number, or that shows an owner's limit to an agent, will be declined. Those two rules are what the project is for.

## Set up

You need [Node](https://nodejs.org) 22.18 or later.

```sh
git clone https://github.com/handpenny/handpenny-agent
cd handpenny-agent
npm ci
npm run demo
```

The last command makes four testnet accounts and strikes a real bargain. It takes about half a minute and needs no keys.

## Make a change

1. Create a branch.
2. Write a test that fails, then make it pass. Tests are in `packages/*/test`, and read the sources directly, so they need no build.
3. Run the checks:

   ```sh
   npm run check
   npm run typecheck
   npm test
   ```

4. If you changed anything that talks to the network, also run `npm run test:live`.
5. Commit in small steps, with messages like `fix(sdk): wait longer when the RPC server is busy`.
6. Open a pull request, and say how you tested it. Write `Closes #12` if it finishes an issue, and `Depends on` with a link if it needs a change in another repository.

One approval and a green `test` check are needed before merging. Expect a first answer within two days.

## Where things go

| You want to | Look in |
|---|---|
| Change what the agent offers | `packages/agent/src/strategy.ts` |
| Add a model or another way to talk | `packages/agent/src/speaker.ts`, and `claude.ts` as an example |
| Add a command | `packages/agent/src/cli` |
| Add a contract call | `packages/sdk/src/client.ts` |
| Measure whether any of it helps | `bench` |

[AGENTS.md](AGENTS.md) has the whole map and the patterns to follow.

## Using AI tools

You are welcome to. [AGENTS.md](AGENTS.md) is written for them. You are responsible for what you submit, so read it and be ready to explain it.

## Be kind

Ask when something is unclear. Disagree about code, not about people.

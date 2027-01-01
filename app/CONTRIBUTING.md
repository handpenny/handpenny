# Contributing

Thank you for helping. This repository has the web app and the documentation. It is the part of Handpenny that people see first, so plain words matter here as much as code.

## Find something to do

Look at the [open issues](https://github.com/handpenny/handpenny-app/issues). Each one says what to change, how to tell that it is done, and how hard it is. Comment on the one you want, and wait to be assigned before you start. In a Stellar Wave, apply through [Drips Wave](https://www.drips.network/wave) instead.

If you have an idea that is not listed, open an issue first. Anything that sends an owner's limits or keys away from the browser will be declined, and so will a server that the site cannot work without.

## Set up

You need [Node](https://nodejs.org) 22.18 or later.

```sh
git clone https://github.com/handpenny/handpenny-app
cd handpenny-app
npm ci
npm run dev
```

Open the address it prints and press **Seal my limits and send my agent**. If the two agents strike a bargain, your set-up is fine. It uses the contract on testnet, makes its own accounts and needs no keys.

## Make a change

1. Create a branch.
2. Write a test that fails, then make it pass. Logic goes in `test`, and things that a person does go in `e2e`.
3. Look at it on a narrow screen, in dark mode, and with the keyboard alone.
4. Run the checks:

   ```sh
   npm run check
   npm test
   npm run build
   npm run docs:build
   ```

5. If you changed what a person can do, also run `npm run test:e2e`. It takes about five minutes, and needs `npx playwright install chromium` once.
6. Commit in small steps, with messages like `fix(bargain): show the time to object in local time`.
7. Open a pull request, with a picture if it changes how something looks. Write `Closes #12` if it finishes an issue, and `Depends on` with a link if it needs a change in another repository.

One approval and a green `test` check are needed before merging. Expect a first answer within two days.

## Where things go

| You want to | Look in |
|---|---|
| Change the home page | `src/home`, and `src/demo` for what happens behind it |
| Change a page for owners | `src/pages` |
| Change how something looks | `src/styles.css`. There is one file, and no framework |
| Change the documentation | `docs`. The menu is `docs/SUMMARY.md` |
| Change the demo video | `film/film.ts` |

## Words

Write the way you would explain it to a friend who sells chairs. Say "the seller is paid", not "funds are released to the counterparty". The [list of words](docs/words.md) has the ones we use, so that the same thing is always called the same.

## Using AI tools

You are welcome to. [AGENTS.md](AGENTS.md) is written for them. You are responsible for what you submit, so read it and be ready to explain it.

## Be kind

Ask when something is unclear. Disagree about code, not about people.

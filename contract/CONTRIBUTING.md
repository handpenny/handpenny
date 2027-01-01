# Contributing

Thank you for helping. This contract holds other people's money and cannot be patched once it is deployed, so changes here are small and careful.

## Find something to do

Look at the [open issues](https://github.com/handpenny/handpenny-contracts/issues). Each one says what to change, how to tell that it is done, and how hard it is. Comment on the one you want, and wait to be assigned before you start. In a Stellar Wave, apply through [Drips Wave](https://www.drips.network/wave) instead.

If you have an idea that is not listed, open an issue first. Anything that adds an admin, a fee, a pause or an upgrade function will be declined, because users are promised that none exists.

## Set up

You need [Rust](https://rustup.rs). The right version installs itself from `rust-toolchain.toml` the first time you build.

```sh
git clone https://github.com/handpenny/handpenny-contracts
cd handpenny-contracts
cargo test --workspace
```

The first build takes a few minutes. To deploy your own copy to testnet you also need [stellar-cli](https://developers.stellar.org/docs/tools/cli) 30 or newer:

```sh
scripts/deploy.sh testnet my-name
```

That creates an identity called `my-name`, funds it with test money and writes the address to `deployments/testnet.json`. Leave that file out of your pull request.

## Make a change

1. Read [SPEC.md](SPEC.md). If your change alters what the contract does, change that file first.
2. Create a branch.
3. Write a test that fails, then make it pass.
4. Run the checks:

   ```sh
   cargo fmt --all --check
   cargo clippy --workspace --all-targets --locked -- -D warnings
   cargo test --workspace --locked -- --include-ignored
   ```

5. Commit in small steps, with messages like `fix(store): keep a bargain alive until its deadline`.
6. Open a pull request, and say how you tested it. Write `Closes #12` if it finishes an issue, and `Depends on` with a link if it needs a change in another repository.

One approval and two green checks, `test` and `wasm`, are needed before merging. Expect a first answer within two days.

## What makes a good test here

- It tries the value one step past the limit, not one far beyond it.
- It checks where the money went, not only that the call succeeded.
- Its name says what is true, for example `a_closed_bargain_never_moves_again`.

## Using AI tools

You are welcome to. [AGENTS.md](AGENTS.md) is written for them. You are responsible for what you submit, so read it and be ready to explain it.

## Be kind

Ask when something is unclear. Disagree about code, not about people.

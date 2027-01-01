#!/usr/bin/env bash
# Build the contract inside a pinned container image, so that anyone gets the
# same bytes. Writes dist/handpenny.wasm. Needs Docker.
#
# The wasm records the image, the options and the repository it came from, as
# SEP-58 and SEP-55 describe.
set -euo pipefail
cd "$(dirname "$0")/.."

# stellar-cli 30.1.0 with Rust 1.100.1, for linux/amd64.
image="docker.io/stellar/stellar-cli:30.1.0@sha256:e52b73bd1ddd4509663ce0ce9f962801361076af62e6a474dab2f271f49c6ca5"
# Forks get the same bytes as we do, unless they name a repository of their own.
# This is what ours was called when the contract on testnet was built, and GitHub
# forwards it. It is part of the bytes, so change it only with the contract.
repo="${SOURCE_REPO:-adelekevictor12/handpenny-contracts}"
toolchain="$(sed -n 's/^channel = "\(.*\)"/\1/p' rust-toolchain.toml)"

# The image has a user of its own, which has to be able to write the result.
mkdir -p dist
chmod 777 dist
docker run --rm -v "$PWD:/source" -e CARGO_TARGET_DIR=/tmp/target \
  -e RUSTUP_TOOLCHAIN="$toolchain-x86_64-unknown-linux-gnu" "$image" \
  contract build --locked --package=handpenny --out-dir=dist \
  --meta source_repo="github:$repo" \
  --meta bldimg="$image" \
  --meta bldopt=--locked \
  --meta bldopt=--package=handpenny
sha256sum dist/handpenny.wasm

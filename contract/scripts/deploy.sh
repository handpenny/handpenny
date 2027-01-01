#!/usr/bin/env bash
# Deploy the contract, record where it went and pay its rent.
#
#   scripts/deploy.sh [network] [identity] [wasm]
#
# For a deployment that others should trust, pass a wasm from scripts/build.sh or
# from the "wasm" artifact of a CI run. Without one, this builds its own.
#
# The contract has no constructor, no admin and no upgrade, so there is nothing
# to configure afterwards. Deploying twice gives two separate contracts.
#
# After testnet was reset, the same deployer gets the same address back: the
# record keeps the salt that the address was made from.
#
# Needs stellar-cli 30 or newer. Set STELLAR to use a copy that is not on PATH.
set -euo pipefail
cd "$(dirname "$0")/.."

network="${1:-testnet}"
identity="${2:-handpenny-deployer}"
stellar="${STELLAR:-stellar}"
wasm="${3:-}"
record="deployments/$network.json"
field() { sed -n "s/.*\"$1\": \"\([^\"]*\)\".*/\1/p" "$record" 2>/dev/null || true; }

if ! "$stellar" keys address "$identity" >/dev/null 2>&1; then
  [ "$network" = testnet ] || { echo "no identity called $identity"; exit 1; }
  "$stellar" keys generate "$identity" --network testnet --fund >/dev/null 2>&1
fi
deployer="$("$stellar" keys address "$identity" 2>/dev/null)"

if [ -z "$wasm" ]; then
  "$stellar" contract build --locked >/dev/null 2>&1
  wasm="target/wasm32v1-none/release/handpenny.wasm"
fi
hash="$(sha256sum "$wasm" | cut -d' ' -f1)"

salt="$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')"
before="$(field contract)"
if [ "$(field deployer)" = "$deployer" ] &&
  ! "$stellar" contract fetch --id "$before" --network "$network" >/dev/null 2>&1; then
  echo "$before is gone from $network, so its address is free again"
  salt="$(field salt)"
  # A reset takes the deployer's test money too.
  [ "$network" != testnet ] || "$stellar" keys fund "$identity" --network testnet >/dev/null 2>&1 || true
fi
echo "deploying $hash as $deployer"

log="$(mktemp)"
id="$("$stellar" contract deploy --wasm "$wasm" --salt "$salt" \
  --source "$identity" --network "$network" 2>"$log")" || { cat "$log"; exit 1; }
tx="$(grep -oE '[0-9a-f]{64}' "$log" | grep -v "$hash" | tail -1)"
rm -f "$log"

mkdir -p deployments
cat >"$record" <<JSON
{
  "network": "$network",
  "contract": "$id",
  "wasmHash": "$hash",
  "deployTx": "$tx",
  "deployer": "$deployer",
  "salt": "$salt",
  "commit": "$(git rev-parse HEAD)",
  "deployedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
JSON
cat "$record"
scripts/keep-alive.sh "$network" "$identity"

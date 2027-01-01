#!/usr/bin/env bash
# Say whether dist/handpenny.wasm is what runs on a network, in Markdown.
#
#   scripts/compare.sh [network]
set -euo pipefail
cd "$(dirname "$0")/.."

network="${1:-testnet}"
field() { sed -n "s/.*\"$1\": \"\([^\"]*\)\".*/\1/p" "deployments/$network.json"; }
built="$(sha256sum dist/handpenny.wasm | cut -d' ' -f1)"
deployed="$(field wasmHash)"

echo "| | SHA-256 |"
echo "|---|---|"
echo "| Built from this commit | \`$built\` |"
echo "| On $network, at \`$(field contract)\` | \`$deployed\` |"
echo
if [ "$built" = "$deployed" ]; then
  echo "They are the same. The size is $(wc -c <dist/handpenny.wasm) bytes."
else
  echo "They differ. The contract has changed since it was last deployed."
fi

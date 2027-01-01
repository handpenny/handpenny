#!/usr/bin/env bash
# Bring in what has changed in the three repositories where the work goes on.
set -euo pipefail
cd "$(dirname "$0")/.."

pull() {
  git subtree pull --prefix="$1" "https://github.com/handpenny/$2" main \
    -m "chore: bring in changes to the $1"
}
pull contract handpenny-contracts
pull agent handpenny-agent
pull app handpenny-app

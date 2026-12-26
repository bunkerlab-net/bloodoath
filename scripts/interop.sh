#!/usr/bin/env bash
# Tests Bloodoath with real Credo 0.7.5, each as the issuer, the verifier, the wallet and one end of a connection.
set -euo pipefail
cd "$(dirname "$0")/.."

work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT

scripts/heavy.sh blood build assay.main --dev -o "$work/assay"
cd demo/assay/peer
bun install --frozen-lockfile --silent
node src/interop.ts "$work/assay"

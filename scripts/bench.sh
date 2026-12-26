#!/usr/bin/env bash
# Compares Bloodoath with Credo 0.7.5 and prints a table. The full results go to target/bench.json.
#
# Usage: scripts/bench.sh [OPERATION...], for example: scripts/bench.sh sd-jwt-verify
#        scripts/bench.sh --flows    whole flows over HTTP, on one core and on several. Results: target/flows.json
# Settings: ROUNDS=5, WARM_MS=2000, RUN_MS=3000, CORE=2. BUSY=1 measures although the machine has other work.
# For the flows: ROUNDS=5, WARM_MS=5000, RUN_MS=10000, SERVER_CORES=4,5,6,7 and LOAD_CORES=8,9,10,11.
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p target
if [ "${1:-}" = "--flows" ]; then
  scripts/heavy.sh blood build assay.main --release -o target/assay >&2
elif [ "${1:-}" != "--measure" ]; then
  scripts/heavy.sh blood build demo/titer --release -o target/titer >&2
fi
(cd demo/assay/peer && bun install --frozen-lockfile --silent)

# The lock keeps builds of other worktrees away while something is measured.
measure() {
  read -r load _ < /proc/loadavg
  if [ -z "${BUSY:-}" ] && [ "${load%.*}" -ge 2 ]; then
    echo "The load is $load, so the times would say little. Wait, or set BUSY=1." >&2
    exit 1
  fi
  cd demo/assay/peer
  if [ "${1:-}" = "--flows" ]; then exec node src/flows.ts ../../../target/assay ../../../target/flows.json; fi
  exec node src/bench.ts ../../../target/titer ../../../target/bench.json "$@"
}
if [ "${1:-}" = "--measure" ]; then shift; measure "$@"; fi
exec scripts/heavy.sh scripts/bench.sh --measure "$@"

#!/usr/bin/env bash
# Compares Bloodoath with Credo 0.7.5, and prints tables in Markdown. docs/benchmarks.md explains them.
#
# Usage: scripts/bench.sh                 every operation, about 25 minutes
#        scripts/bench.sh OPERATION...    only these, for example: scripts/bench.sh sd-jwt-verify
#        scripts/bench.sh --flows         whole flows over HTTP, and the processor and memory that they need, about 20 minutes
#        scripts/bench.sh --service       the flows again, with the records in PostgreSQL and the keys in OpenBao, about 20 minutes
#        scripts/bench.sh --all           all three, and a report in target/benchmarks.md
#
# It needs Linux, and the tools that `mise install` installs. `--service` also needs Docker. It builds everything itself. Close other programs first: it
# refuses to measure on a busy machine, unless BUSY=1.
# Settings: ROUNDS=5, WARM_MS and RUN_MS for each round. ROUNDS=1 RUN_MS=1000 WARM_MS=1000 gives a quick impression.
# It chooses the cores itself. CORE=2 for the operations, SERVER_CORES=4-7, LOAD_CORES=8-11 and
# SERVICE_CORES=0-3 for the flows choose others.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "${1:-}" != "--locked" ]; then
  if [ "$(uname)" != "Linux" ]; then
    echo "This needs Linux, because it reads the use of processor and memory from /proc." >&2
    exit 1
  fi
  for tool in blood bun node taskset flock; do
    if ! command -v "$tool" > /dev/null; then
      echo "$tool is missing. mise installs blood, bun and node. taskset and flock belong to util-linux." >&2
      exit 1
    fi
  done
  # Before the build, which is work itself. The lock keeps builds of other worktrees away while something is measured.
  exec scripts/heavy.sh scripts/bench.sh --locked "$@"
fi
shift

read -r load _ < /proc/loadavg
if [ -z "${BUSY:-}" ] && [ "${load%.*}" -ge 2 ]; then
  echo "The load is $load, so the times would say little. Wait, or set BUSY=1." >&2
  exit 1
fi

mkdir -p target
(cd demo/assay/peer && bun install --frozen-lockfile --silent)

operations() {
  blood build demo/titer --release -o target/titer >&2
  (cd demo/assay/peer && node src/bench.ts ../../../target/titer ../../../target/bench.json "$@")
}
flows() {
  blood build assay.main --release -o target/assay >&2
  (cd demo/assay/peer && node src/flows.ts ../../../target/assay ../../../target/flows.json)
}
service() {
  blood build assay.main --release -o target/assay >&2
  (cd demo/assay/peer && node src/flows.ts ../../../target/assay ../../../target/service.json service)
}

case "${1:-}" in
  --flows) flows ;;
  --service) service ;;
  --all) { operations && flows && service; } | tee target/benchmarks.md ;;
  *) operations "$@" ;;
esac

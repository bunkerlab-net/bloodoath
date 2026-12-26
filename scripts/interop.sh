#!/usr/bin/env bash
# Tests Bloodoath with real Credo 0.7.5, each as the issuer, the verifier, the wallet and one end of a connection. Needs
# Docker: both run in one container without a network, where their names lead back to it.
# `ONLY` picks the cases whose name has this text, and `PEER_LOG=1` shows Credo's log.
set -euo pipefail
cd "$(dirname "$0")/.."

work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT

scripts/heavy.sh blood build assay.main --dev -o "$work/assay"
(cd demo/assay/peer && bun install --frozen-lockfile --silent)

# On the same image as the first stage of the Dockerfile, whose glibc is as new as the one of a build machine. Node needs
# libatomic.
image="$(docker build --quiet - <<EOF
FROM $(sed -n 's/^FROM \(.*\) AS tools$/\1/p' Dockerfile)
RUN apt-get update && apt-get install --yes --no-install-recommends libatomic1
EOF
)"
docker run --rm --init --network none --add-host credo.test:127.0.0.1 --add-host oath.test:127.0.0.1 \
    --env ONLY --env PEER_LOG --volume "$work:/work:ro" --volume "$PWD/demo/assay/peer:/peer:ro" --workdir /peer \
    --volume "$(node -p process.execPath):/usr/local/bin/node:ro" "$image" node src/interop.ts /work/assay

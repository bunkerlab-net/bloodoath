#!/usr/bin/env bash
# Tests Bloodoath with real Credo, each as the issuer, the verifier, the wallet and one end of a connection: with 0.7.5, and
# with the pinned alpha of 0.8 for DIDComm v2. An argument, `peer` or `alpha`, picks one of the two. Needs Docker: both run in one container without a network, where their names lead back to it.
# `ONLY` picks the cases whose name has this text, and `PEER_LOG=1` shows Credo's log.
set -euo pipefail
cd "$(dirname "$0")/.."

work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT

scripts/heavy.sh blood build assay.main --dev -o "$work/assay"
for one in peer alpha; do (cd "demo/assay/$one" && bun install --frozen-lockfile --silent); done

# On the same image as the first stage of the Dockerfile, whose glibc is as new as the one of a build machine. Node needs
# libatomic.
image="$(docker build --quiet - <<EOF
FROM $(sed -n 's/^FROM \(.*\) AS tools$/\1/p' Dockerfile)
RUN apt-get update && apt-get install --yes --no-install-recommends libatomic1
EOF
)"
status=0
for one in ${1:-peer alpha}; do
    echo "== $one"
    docker run --rm --init --network none --add-host credo.test:127.0.0.1 --add-host oath.test:127.0.0.1 \
        --env ONLY --env PEER_LOG --volume "$work:/work:ro" --volume "$PWD/demo/assay:/assay:ro" --workdir "/assay/$one" \
        --volume "$(node -p process.execPath):/usr/local/bin/node:ro" "$image" node --preserve-symlinks src/interop.ts /work/assay || status=1
done
exit "$status"

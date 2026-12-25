#!/usr/bin/env bash
# Runs the demo on this machine, at http://localhost:8080, until Ctrl-C.
# Needs Docker and OpenSSL. Settings can be overridden, for example: OATH_LOG_LEVEL=debug scripts/run-local.sh
#
# OpenBao runs in a container and keeps its keys in memory, so the SQLite file is a new one each time too: its
# records would name keys that are gone. The demo logs in with an AppRole. The root token stays in this script.
set -euo pipefail
cd "$(dirname "$0")/.."

container="oath-local-$$"
work="$(mktemp -d)"
renewing=
cleanup() {
    if [ -n "$renewing" ]; then kill "$renewing" 2> /dev/null || true; fi
    docker rm --force "$container" > /dev/null 2>&1 || true
    rm -rf -- "$work"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

scripts/build-iris.sh
scripts/heavy.sh blood build heart.main --release -o target/oath-demo

root="$(openssl rand -hex 16)"
docker run --detach --rm --name "$container" --publish 127.0.0.1::8200 --env BAO_DEV_ROOT_TOKEN_ID="$root" \
    "${OPENBAO_IMAGE:-docker.io/openbao/openbao:2.7.4}" server -dev -dev-listen-address=0.0.0.0:8200 > /dev/null
# Runs `sh` in the container, where `bao` has the root token.
inside() { docker exec --interactive --env BAO_ADDR=http://127.0.0.1:8200 --env BAO_TOKEN="$root" "$container" sh -eu "$@"; }
tries=0
until inside -c 'bao status' > /dev/null 2>&1; do
    tries=$((tries + 1))
    if [ "$tries" -gt 100 ]; then
        docker logs "$container" >&2
        exit 1
    fi
    sleep 0.1
done

# The setup that the README tells people to do.
awk '/^```sh$/ { on = 1; next } /^```$/ { on = 0 } on' packages/spleen/README.md > "$work/setup.sh"
inside < "$work/setup.sh" > /dev/null
wrap() {
    inside -c 'bao write -f -wrap-ttl=15m -field=wrapping_token auth/approle/role/oath/secret-id' > "$work/next"
    mv "$work/next" "$work/wrapped-secret-id"
}
wrap
while sleep 600; do wrap; done &
renewing=$!

OATH_DB_URL="${OATH_DB_URL:-sqlite:$work/oath.db}" \
    OATH_PUBLIC_URL="${OATH_PUBLIC_URL:-http://localhost:${OATH_HTTP_PORT:-8080}}" \
    OATH_BAO_URL="http://127.0.0.1:$(docker port "$container" 8200/tcp | sed -n '1s/.*://p')" \
    OATH_BAO_AUTH=approle \
    OATH_BAO_ROLE_ID="$(inside -c 'bao read -field=role_id auth/approle/role/oath/role-id')" \
    OATH_BAO_WRAPPED_SECRET_ID_FILE="$work/wrapped-secret-id" \
    OATH_ASSETS_DIR=target/iris \
    OATH_LOG_FORMAT="${OATH_LOG_FORMAT:-pretty}" \
    target/oath-demo start

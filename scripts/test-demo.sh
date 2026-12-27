#!/usr/bin/env bash
# Tests the running demo with Docker Compose: both replicas answer, no request fails while one of them is lost, and
# everything recovers when OpenBao restarts. It has a project of its own, and leaves nothing behind.
set -euo pipefail
cd "$(dirname "$0")/.."

export COMPOSE_PROJECT_NAME="oath-demo-test" OATH_PORT="${OATH_PORT:-18080}"
url="http://localhost:$OATH_PORT"
work="$(mktemp -d)"
finish() {
    local code=$?
    if [ "$code" -ne 0 ]; then docker compose logs --tail 40 >&2 || true; fi
    docker compose down --volumes --timeout 5 > /dev/null 2>&1 || true
    rm -rf -- "$work"
}
trap finish EXIT
trap 'exit 130' INT TERM

fail() { echo "FAILED: $*" >&2; exit 1; }
status() { curl -s -o /dev/null -m 10 -w '%{http_code}' "$url$1"; }
# Whether a replica is ready, from inside of its container.
is_ready() { docker compose exec -T "$1" wget -q -O /dev/null http://127.0.0.1:9000/health/ready 2> /dev/null; }
# Tries until it works. until_so SECONDS COMMAND...
until_so() {
    local end=$((SECONDS + $1))
    shift
    until "$@"; do [ "$SECONDS" -lt "$end" ] || return 1; done
}
is_lost() { ! is_ready "$1"; }

scripts/heavy.sh docker compose build --quiet
docker compose up --wait --wait-timeout 180 --quiet-pull > /dev/null 2>&1 || fail 'the demo did not start'
echo 'started'

for path in / /surface.wasm; do [ "$(status "$path")" = 200 ] || fail "$path does not answer"; done
for path in /metrics /health/ready /did.jsonl /tails/none /elsewhere; do [ "$(status "$path")" = 404 ] || fail "$path is not a 404"; done
# What Bloodoath says to a message that is none, and to a content type that it doesn't have.
for own in 'application/didcomm-envelope-enc 400' 'application/didcomm-encrypted+json 400' 'text/plain 415'; do
    got="$(curl -s -o /dev/null -m 10 -w '%{http_code}' -H "Content-Type: ${own% *}" -d '{}' "$url/didcomm")"
    [ "$got" = "${own#* }" ] || fail "a message of type ${own% *} got $got"
done
echo 'Bloodoath answers at its own paths'
seen="$(for _ in 1 2 3 4; do curl -sI "$url/" | tr -d '\r' | sed -n 's/^X-Replica: //Ip'; done | sort -u | grep -c .)"
[ "$seen" -eq 2 ] || fail "$seen of 2 replicas answer"
echo 'both replicas answer, and health and metrics are private'

places="$(docker compose exec -T postgres psql -U oath -d oath -Atc "SELECT DISTINCT schemaname || ' ' || (tablename LIKE 'oath\_%') FROM pg_tables WHERE tablename LIKE 'oath\_%' OR tablename = 'visitor' ORDER BY 1")"
[ "$places" = $'oath true\npublic false' ] || fail "the tables are in the wrong schemas: $places"
echo 'Bloodoath has a schema of its own'

# The public URL says `localhost`, so this address stands for the one that another device uses.
other="http://127.0.0.1:$OATH_PORT"
visit() { curl -s -o /dev/null -m 10 -w '%{http_code}' -c "$work/cookies" -H "Origin: $1" -H 'Content-Type: application/json' -d '{"name":"Ann"}' "$other/demo/api/visit"; }
[ "$(visit http://evil.example)" = 403 ] || fail 'a page of another site can open a wallet'
[ "$(visit "$other")" = 204 ] || fail 'the page does not work at another address of this machine'
[ "$(curl -s -m 10 -b "$work/cookies" "$other/demo/api/me")" = '{"name":"Ann"}' ] || fail 'the cookie does not open the wallet'
echo 'the demo works at another address of this machine'

ask() { status / >> "$work/codes" || true; echo >> "$work/codes"; }
# Asks for the page for as long as the command runs, and returns how the command ended.
ask_during() {
    "$@" > /dev/null 2>&1 &
    local running=$!
    while kill -0 "$running" 2> /dev/null; do ask; done
    wait "$running"
}
ask_during docker compose kill --signal KILL demo-1
for _ in {1..100}; do ask; done
ask_during docker compose up --wait --no-recreate demo-1 || fail 'a killed replica did not come back'
ask_during docker compose restart demo-2
ask_during until_so 60 is_ready demo-2 || fail 'a restarted replica did not come back'
total="$(grep -c . "$work/codes")"
good="$(grep -c '^200$' "$work/codes" || true)"
[ "$total" -eq "$good" ] || fail "$((total - good)) of $total requests failed while a replica was lost"
echo "all $total requests succeeded while one replica was killed and the other one restarted"

docker compose stop openbao > /dev/null 2>&1
until_so 40 is_lost demo-1 || fail 'a replica without OpenBao counts as ready'
docker compose start openbao > /dev/null 2>&1
for replica in demo-1 demo-2; do until_so 60 is_ready "$replica" || fail "$replica did not recover after OpenBao came back"; done
[ "$(status /)" = 200 ] || fail 'the demo does not answer after OpenBao came back'
echo 'recovered after OpenBao was gone'

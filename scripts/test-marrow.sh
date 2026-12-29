#!/usr/bin/env bash
# Runs the tests of every package that stores something, on SQLite and on PostgreSQL. It fails if any of the tests
# did not really use PostgreSQL. Needs Docker.
#
# POSTGRES_CONTAINER names a running container to use, as CI does. Without it, the script starts
# one from POSTGRES_IMAGE and removes it again. With POSTGRES_VERSION, such as 18, it fails on a server of another version.
# Arguments go to `blood test`, for example: scripts/test-marrow.sh -k lease
set -euo pipefail
cd "$(dirname "$0")/.."

container="${POSTGRES_CONTAINER:-}"
if [ -z "$container" ]; then
    container="oath-marrow-test-$$"
    trap 'docker rm --force "$container" > /dev/null 2>&1 || true' EXIT
    trap 'exit 130' INT TERM
    # `fsync=off` is safe here because nothing outlives the container. The container's own time limit
    # removes it if this script is killed. A run that compiles everything can take 45 minutes.
    docker run --detach --rm --name "$container" --publish 127.0.0.1::5432 \
        --env POSTGRES_PASSWORD=marrow --entrypoint timeout "${POSTGRES_IMAGE:-docker.io/postgres:19-alpine}" \
        7200 docker-entrypoint.sh postgres -c fsync=off -c max_connections=300 > /dev/null
fi

# The image starts a temporary server first, which only listens on its Unix socket.
end=$((SECONDS + 60))
until docker exec "$container" pg_isready --quiet --host 127.0.0.1 --username postgres; do
    if [ "$SECONDS" -ge "$end" ]; then
        echo "PostgreSQL did not start" >&2
        docker logs "$container" >&2
        exit 1
    fi
done

# A container of CI also listens on IPv6, which is a second line.
port="$(docker port "$container" 5432/tcp | sed -n '1s/.*://p')"
version="$(docker exec "$container" postgres --version)"
echo "Testing on $version, port $port"
if [ -n "${POSTGRES_VERSION:-}" ] && [[ "$version" != *" $POSTGRES_VERSION."* ]]; then
    echo "This is not PostgreSQL $POSTGRES_VERSION" >&2
    exit 1
fi

# How a test takes a PostgreSQL schema of its own.
uses='let pool = vial\.postgres(url)?'
# GitHub runs all tests here, so that none runs twice. Other tools set `CI` too. The tests of `iris` need another engine
# and no database, so it has a job of its own.
if [ -n "${GITHUB_ACTIONS:-}" ]; then
    mapfile -t packages < <(printf '%s\n' packages/*/package.blood demo/*/package.blood | cut -d / -f 1,2 | grep -vx demo/iris)
else
    mapfile -t packages < <(grep -rl --include='*_tests.blood' "$uses" packages/*/src demo/*/src | cut -d / -f 1,2 | sort -u)
fi

# One test looks for random safe primes, which sometimes takes minutes. Blood refuses a limit for a test that is not in
# the run, so only a run of everything has it.
limits=(--timeout 120)
# The mathematics of AnonCreds is 5 times faster when it is optimized. Building that takes longer, so it only pays in CI,
# which keeps what it has built.
if [ -n "${GITHUB_ACTIONS:-}" ]; then limits+=(--release); fi
if [ "$#" -eq 0 ]; then limits+=(--timeout 'antibody.a new key of a credential definition is valid=1200'); fi

# Blood would otherwise repeat the verdict of a run without a database.
BLOOD_NO_VERDICT_CACHE=1 \
OATH_TEST_PG_URL="postgres://postgres:marrow@127.0.0.1:$port/postgres?sslmode=disable" \
    scripts/heavy.sh blood test "${packages[@]}" "${limits[@]}" "$@"

# Each test that uses PostgreSQL creates a schema of its own, so the server knows how many did.
used="$(docker exec "$container" psql --username postgres --tuples-only --no-align \
    --command "SELECT count(*) FROM pg_namespace WHERE nspname LIKE 't\_%'")"
expected=1
if [ "$#" -eq 0 ]; then
    expected="$(grep -rh --include='*_tests.blood' "$uses" packages/*/src demo/*/src | wc -l)"
fi
if [ "$used" -lt "$expected" ]; then
    echo "PostgreSQL WAS NOT TESTED: $used of $expected tests used it" >&2
    exit 1
fi
echo "$used tests used PostgreSQL"

#!/usr/bin/env bash
# Runs the tests of `spleen` against a real OpenBao. It fails if any of the tests did not really use it.
# Needs Docker and OpenSSL. Arguments go to `blood test`, for example: scripts/test-spleen.sh -k login
#
# OpenBao is set up with the blocks of packages/spleen/README.md. Its root token stays in this script. The
# tests get files with credentials, as an application would.
#
# The Kubernetes login is real on both sides of OpenBao: Bloodoath sends a signed service account token, OpenBao
# checks its signature, and asks the TokenReview API of a cluster over TLS. That API is a stand-in here, which
# looks at the time in the token and answers as Kubernetes does. So this does not cover the right to use that
# API, for which a cluster looks at the service account of OpenBao, and the tokens that a kubelet writes.
set -euo pipefail
cd "$(dirname "$0")/.."

container="oath-spleen-test-$$"
work="$(mktemp -d)"
trap 'docker rm --force "$container-cluster" "$container" > /dev/null 2>&1 || true; rm -rf -- "$work"' EXIT
trap 'exit 130' INT TERM

root="$(openssl rand -hex 16)"
# The container's own time limit removes it if this script is killed.
docker run --detach --rm --name "$container" --publish 127.0.0.1::8200 --add-host kubernetes.default.svc:127.0.0.1 \
    --env BAO_DEV_ROOT_TOKEN_ID="$root" --entrypoint timeout "${OPENBAO_IMAGE:-docker.io/openbao/openbao:2.7.4}" \
    1800 bao server -dev -dev-listen-address=0.0.0.0:8200 > /dev/null

# Runs `sh` in the container, where `bao` has the root token.
inside() { docker exec --interactive --env BAO_ADDR=http://127.0.0.1:8200 --env BAO_TOKEN="$root" "$container" sh -eu "$@"; }

tries=0
until inside -c 'bao status' > /dev/null 2>&1; do
    tries=$((tries + 1))
    if [ "$tries" -gt 120 ]; then
        echo "OpenBao did not start" >&2
        docker logs "$container" >&2
        exit 1
    fi
    sleep 0.5
done
port="$(docker port "$container" 8200/tcp | sed -n '1s/.*://p')"
echo "Testing on $(docker exec "$container" bao version), port $port"

# The setup that the README tells people to do.
awk '/^```sh$/ { on = 1; next } /^```$/ { on = 0 } on' packages/spleen/README.md > "$work/setup.sh"
inside < "$work/setup.sh" > /dev/null

# A cluster signs its tokens. This one has two service accounts in the namespace `oath`.
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$work/cluster.pem" 2>> "$work/log"
openssl pkey -in "$work/cluster.pem" -pubout -out "$work/cluster.pub"
encode() { base64 --wrap=0 | tr '+/' '-_' | tr -d '='; }
# service_account_token NAME SECONDS FILE
service_account_token() {
    local now text
    now="$(date +%s)"
    text="$(printf '{"alg":"RS256","kid":"test"}' | encode).$(printf '{"iss":"https://kubernetes.default.svc","sub":"system:serviceaccount:oath:%s","aud":["openbao"],"iat":%s,"nbf":%s,"exp":%s,"kubernetes.io":{"namespace":"oath","serviceaccount":{"name":"%s","uid":"uid-%s"}}}' \
        "$1" "$((now - 7200))" "$((now - 7200))" "$((now + $2))" "$1" "$1" | encode)"
    printf '%s.%s\n' "$text" "$(printf '%s' "$text" | openssl dgst -sha256 -sign "$work/cluster.pem" | encode)" > "$work/$3"
}
service_account_token oath 3600 jwt
service_account_token oath -60 jwt-expired
service_account_token somebody 3600 jwt-other

# The stand-in for the TokenReview API. It shares the network of OpenBao.
mkdir "$work/cluster"
cat > "$work/cluster/review" << 'REVIEW'
#!/bin/sh
len=0
while read -r line; do
    line="$(printf '%s' "$line" | tr -d '\r')"
    [ -n "$line" ] || break
    case "$line" in [Cc]ontent-[Ll]ength:*) len="${line#*: }" ;; esac
done
token="$(head -c "$len" | sed 's/.*"token":"\([^"]*\)".*/\1/')"
claims="$(printf '%s==' "$(printf '%s' "$token" | cut -d . -f 2 | tr -- '-_' '+/')" | base64 -d 2> /dev/null)"
name="$(printf '%s' "$claims" | sed 's/.*"serviceaccount":{"name":"\([^"]*\)".*/\1/')"
end="$(printf '%s' "$claims" | sed 's/.*"exp":\([0-9]*\).*/\1/')"
if [ "$end" -gt "$(date +%s)" ]; then
    status="{\"authenticated\":true,\"user\":{\"username\":\"system:serviceaccount:oath:$name\",\"uid\":\"uid-$name\",\"groups\":[\"system:serviceaccounts\",\"system:serviceaccounts:oath\",\"system:authenticated\"]},\"audiences\":[\"openbao\"]}"
else
    status='{"authenticated":false,"error":"token has expired"}'
fi
body="{\"kind\":\"TokenReview\",\"apiVersion\":\"authentication.k8s.io/v1\",\"status\":$status}"
printf 'HTTP/1.1 201 Created\r\nContent-Type: application/json\r\nContent-Length: %s\r\nConnection: close\r\n\r\n%s' "${#body}" "$body"
REVIEW
chmod +x "$work/cluster/review"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=cluster-ca \
    -keyout "$work/ca.pem" -out "$work/ca.crt" 2>> "$work/log"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=kubernetes -CA "$work/ca.crt" -CAkey "$work/ca.pem" \
    -addext subjectAltName=DNS:kubernetes.default.svc -addext basicConstraints=critical,CA:FALSE \
    -keyout "$work/cluster/server.pem" -out "$work/cluster/server.crt" 2>> "$work/log"
docker run --detach --rm --name "$container-cluster" --network "container:$container" --volume "$work/cluster:/cluster:ro" \
    --entrypoint timeout docker.io/alpine/socat:1.8.1.3 1800 \
    socat OPENSSL-LISTEN:8443,bind=127.0.0.1,fork,reuseaddr,cert=/cluster/server.crt,key=/cluster/server.pem,verify=0 EXEC:/cluster/review > /dev/null
docker cp --quiet "$work/ca.crt" "$container:/tmp/ca.crt"
docker cp --quiet "$work/cluster.pub" "$container:/tmp/cluster.pub"
inside -c 'bao write auth/kubernetes/config kubernetes_host=https://kubernetes.default.svc:8443 \
    disable_local_ca_jwt=true kubernetes_ca_cert=@/tmp/ca.crt pem_keys=@/tmp/cluster.pub' > /dev/null
# The same role with a lease of 3 seconds.
inside -c 'bao write auth/kubernetes/role/oath-brief bound_service_account_names=oath bound_service_account_namespaces=oath audience=openbao \
    token_policies=oath token_no_default_policy=true token_type=batch token_ttl=3s token_max_ttl=3s' > /dev/null

# Wrapped SecretIDs. Compiling the tests can take longer than the 15 minutes of the README.
inside -c 'bao read -field=role_id auth/approle/role/oath/role-id' > "$work/role-id"
for name in wrapped-1 wrapped-2 wrapped-used; do
    inside -c 'bao write -f -wrap-ttl=30m -field=wrapping_token auth/approle/role/oath/secret-id' > "$work/$name"
done
# shellcheck disable=SC2016 # The shell in the container expands it.
inside -c 'BAO_TOKEN="$(cat)" bao unwrap' < "$work/wrapped-used" > /dev/null

# Keys that somebody else made, for the imports.
key() { openssl genpkey -out "$work/$1.pem" "${@:2}" 2>> "$work/log" && openssl pkey -in "$work/$1.pem" -pubout -out "$work/$1.pub"; }
key ed25519 -algorithm ED25519
key x25519 -algorithm X25519
for curve in P-256 P-384 P-521 secp256k1; do key "$curve" -algorithm EC -pkeyopt "ec_paramgen_curve:$curve"; done
for bits in 2048 3072 4096; do key "rsa-$bits" -algorithm RSA -pkeyopt "rsa_keygen_bits:$bits"; done

# Blood would otherwise repeat the verdict of a run without a server.
BLOOD_NO_VERDICT_CACHE=1 \
OATH_TEST_BAO_URL="http://127.0.0.1:$port" OATH_TEST_BAO_DIR="$work" \
    scripts/heavy.sh blood test packages/spleen --timeout 120 "$@"

# Each test that uses OpenBao leaves a secret of a tenant of its own there.
uses='let one = visit()?'
used="$(inside -c 'bao kv list -format=json oath-kv' | grep -c '"[0-9a-f]\{32\}/"' || true)"
expected=1
if [ "$#" -eq 0 ]; then expected="$(cat packages/spleen/src/*_tests.blood | grep -c "$uses")"; fi
if [ "$used" -lt "$expected" ]; then
    echo "OPENBAO WAS NOT TESTED: $used of $expected tests used it" >&2
    exit 1
fi
echo "$used tests used OpenBao"

#!/usr/bin/env bash
# Tests the demo in the cluster that scripts/cluster-up.sh and Tilt made: any replica can do any step, no request fails while
# one is killed, a frozen database or OpenBao makes the replicas unready without a restart, and strangers reach nothing.
set -euo pipefail
cd "$(dirname "$0")/.."
export KUBECONFIG="$PWD/.tmp/kind-oath.yaml"

work="$(mktemp -d)"
paused=""
node() { docker exec oath-control-plane "$@"; }
finish() {
    if [ -n "$paused" ]; then node ctr -n k8s.io tasks resume "$paused" > /dev/null 2>&1 || true; fi
    k delete namespace strangers --ignore-not-found --wait=false > /dev/null 2>&1 || true
    rm -rf -- "$work"
}
trap finish EXIT
trap 'exit 130' INT TERM

fail() { echo "FAILED: $*" >&2; exit 1; }
k() { kubectl --context kind-oath "$@"; }
demo=app.kubernetes.io/name=oath-demo
pods() { k -n oath get pods -l "$demo" --field-selector status.phase=Running -o name; }
# until_ready BOOLEAN: waits until all replicas are ready, or none.
until_ready() { k -n oath wait pod -l "$demo" --for="condition=Ready=$1" --timeout=120s > /dev/null; }
restarts() { k -n oath get pods -l "$demo" -o json | jq '[.items[].status.containerStatuses[] | select(.name == "oath-demo") | .restartCount] | add'; }

k -n oath rollout status deployment/oath-demo --timeout=180s > /dev/null
mapfile -t replicas < <(pods)
[ "${#replicas[@]}" -ge 3 ] || fail "only ${#replicas[@]} replicas run"

# say REPLICA CALL JSON: asks one replica, from inside of its pod.
cookie=""
say() {
    k -n oath exec "$1" -c oath-demo -- wget -q -S -O - --header "Cookie: $cookie" --header 'Origin: http://127.0.0.1:8080' \
        --header 'Content-Type: application/json' --post-data "$3" "http://127.0.0.1:8080/demo/api/$2" 2> "$work/headers" || fail "$2 at $1: $(grep HTTP/ "$work/headers")"
}
say "${replicas[0]}" visit '{"name":"Ann"}' > /dev/null
cookie="$(sed -n 's/^ *[Ss]et-[Cc]ookie: \([^;]*\).*/\1/p' "$work/headers")"
[ -n "$cookie" ] || fail 'a visit gives no cookie'
claims="$(say "${replicas[1]}" faber/catalog '{}' | jq -c '.credentials[] | select(.id == "library") | .claims | map({key: .name, value: .sample}) | from_entries')"
link="$(say "${replicas[1]}" faber/offer "{\"credential\":\"library\",\"claims\":$claims}" | jq .link)"
say "${replicas[2]}" wallet/accept-offer "{\"text\":$link}" > /dev/null
[ "$(say "${replicas[0]}" wallet/cards '{}' | jq -r '.cards[0].title')" = 'Library card' ] || fail 'the first replica does not have the credential'
echo 'every step of an issuance worked at another replica'

# From the node, so that no port-forward is part of the test.
gateway="$(k -n istio-system get service istio-ingressgateway -o jsonpath='{.spec.clusterIP}')"
load() { node sh -c "seq 32 | xargs -P 32 -I{} curl -s -o /dev/null -m 10 -w '%{http_code}\n' -H 'Host: oath.localhost' http://$gateway/" >> "$work/codes" || true; }
load_during() {
    "$@" > /dev/null &
    local running=$!
    while kill -0 "$running" 2> /dev/null; do load; done
    wait "$running"
}
load_during k -n oath delete "${replicas[0]}" --force --grace-period=0
load_during k -n oath rollout status deployment/oath-demo --timeout=180s
load_during k -n oath rollout restart deployment/oath-demo
load_during k -n oath rollout status deployment/oath-demo --timeout=300s
total="$(grep -c . "$work/codes")"
good="$(grep -c '^200$' "$work/codes" || true)"
[ "$total" -eq "$good" ] || fail "$((total - good)) of $total requests failed: $(sort "$work/codes" | uniq -c | paste -sd' ')"
echo "all $total requests succeeded during a forced kill and a rolling restart, 32 at a time"

# Old pods are gone before anything counts all pods.
k -n oath wait pod -l "$demo,pod-template-hash!=$(k -n oath get rs -l "$demo" --sort-by=.metadata.creationTimestamp -o json | jq -r '.items[-1].metadata.labels["pod-template-hash"]')" --for=delete --timeout=120s > /dev/null
until_ready true
before="$(restarts)"
freeze() { # NAMESPACE POD CONTAINER
    paused="$(k -n "$1" get pod "$2" -o json | jq -r --arg name "$3" '.status.containerStatuses[] | select(.name == $name) | .containerID | sub("containerd://"; "")')"
    node ctr -n k8s.io tasks pause "$paused"
    until_ready false || fail "replicas stay ready while $2 is frozen"
    node ctr -n k8s.io tasks resume "$paused"
    paused=""
    until_ready true || fail "replicas do not recover after $2 was frozen"
}
freeze oath oath-demo-postgresql-0 "$(k -n oath get pod oath-demo-postgresql-0 -o jsonpath='{.spec.containers[0].name}')"
freeze openbao openbao-0 openbao
k -n openbao delete pod openbao-0 > /dev/null
k -n openbao rollout status statefulset/openbao --timeout=180s > /dev/null
until_ready true || fail 'replicas do not recover after OpenBao restarted'
[ "$(restarts)" = "$before" ] || fail 'a replica restarted because something else was gone'
echo 'a frozen database, a frozen OpenBao and its restart made replicas unready, and none restarted'

k create namespace strangers > /dev/null
k -n strangers run stranger --image=docker.io/alpine:3 --restart=Never --command -- tail -f /dev/null > /dev/null
k -n strangers wait pod/stranger --for=condition=Ready --timeout=120s > /dev/null
address() { k -n "$1" get pod "$2" -o jsonpath='{.status.podIP}'; }
one="$(pods | sed -n 1p)"
replica="$(address oath "${one#pod/}")"
# The stranger has a network: it reaches the cluster's DNS.
k -n strangers exec stranger -- nslookup kubernetes.default.svc.cluster.local > /dev/null || fail 'the stranger has no network, so the next checks would say nothing'
for target in "$replica 8080" "$replica 9000" "$(address oath oath-demo-postgresql-0) 5432" "$(address openbao openbao-0) 8200"; do
    # shellcheck disable=SC2086 # Two arguments.
    if k -n strangers exec stranger -- nc -z -w 3 $target 2> /dev/null; then fail "a stranger reaches $target"; fi
done
echo 'a pod of another namespace reaches no port of the demo, PostgreSQL or OpenBao'

# Only counts leave the pipes.
secrets() { k get secrets -A -o json | jq -r '.items[].data // {} | .[] | @base64d'; }
[ "$(secrets | wc -l)" -gt 0 ] || fail 'the secrets of the cluster can not be read'
found="$(secrets | grep -a -c -E '(^|[^A-Za-z0-9._-])(hv)?[sbr]\.[A-Za-z0-9_-]{24,}' || true)"
[ "$found" = 0 ] || fail "$found lines in secrets of the cluster look like OpenBao tokens"
echo 'no secret of the cluster has an OpenBao token'

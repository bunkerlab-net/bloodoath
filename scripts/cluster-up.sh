#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export KUBECONFIG="$PWD/.tmp/kind-oath.yaml"
k() { kubectl --context kind-oath "$@"; }

mkdir -p .tmp
clusters=$(kind get clusters)
if [[ -e $KUBECONFIG ]] || grep -qx oath <<<"$clusters"; then
  echo 'Refusing to replace an existing oath cluster or kubeconfig.' >&2
  exit 1
fi
kind create cluster --name oath --kubeconfig "$KUBECONFIG" --config deploy/kind/cluster.yaml --wait 120s
trap 'scripts/cluster-down.sh' EXIT

# Kind's default CNI routes packets but does not enforce NetworkPolicy.
addon() {
  curl -fsSL --max-time 60 "$1" -o ".tmp/$2.yaml"
  echo "$3  .tmp/$2.yaml" | sha256sum -c -
}
addon https://raw.githubusercontent.com/kubernetes-sigs/kube-network-policies/v1.2.0/install.yaml policies \
  640ec607b1251094106e417c426bc9c03063b79180eacfb18f22df5728176063
k apply -f .tmp/policies.yaml
addon https://github.com/kubernetes-sigs/metrics-server/releases/download/v0.9.2/components.yaml metrics \
  2c8b89d78dadd8e0b73c8d00a684d5e5e067f622616ef0f6af9b0278638cf504
# Kind uses self-signed kubelet serving certificates.
sed '/- --kubelet-use-node-status-port/a\        - --kubelet-insecure-tls' .tmp/metrics.yaml | k apply -f -

istioctl --context kind-oath install -y --set tag=1.32.2 --set values.gateways.istio-ingressgateway.type=ClusterIP
k -n kube-system rollout status daemonset/kube-network-policies --timeout=120s
k -n kube-system rollout status deployment/metrics-server --timeout=120s

# OpenBao unseals itself with a key from a Secret, and keeps its data on a volume.
k create namespace openbao
openssl rand 32 | k -n openbao create secret generic openbao-seal --from-file=key=/dev/stdin
k apply -f deploy/kind/openbao.yaml
k -n openbao rollout status statefulset/openbao --timeout=180s
root=$(k -n openbao exec openbao-0 -- bao operator init -recovery-shares=1 -recovery-threshold=1 -format=json |
  sed -n 's/.*"root_token": "\(.*\)".*/\1/p')
# The setup that packages/spleen/README.md tells people to do. The root token is revoked at its end.
{
  echo "export BAO_TOKEN='$root'"
  # The token works before OpenBao is active, and until then it can't write. The address says 200 only then.
  # shellcheck disable=SC2016 # The shell in the container expands it.
  echo 'n=0; until wget -q -O /dev/null "$BAO_ADDR/v1/sys/health" 2> /dev/null && bao token lookup > /dev/null 2>&1; do n=$((n + 1)); [ "$n" -lt 60 ]; sleep 1; done'
  awk '/^```sh$/ { on = 1; next } /^```$/ { on = 0 } on' packages/spleen/README.md
  echo 'bao write auth/kubernetes/config kubernetes_host=https://kubernetes.default.svc'
  echo 'bao token revoke -self'
} | k -n openbao exec --stdin openbao-0 -- sh -eu > /dev/null

k create namespace oath
k label namespace oath istio-injection=enabled
printf 'KUBECONFIG=%q tilt up --context kind-oath\n' "$KUBECONFIG"
trap - EXIT

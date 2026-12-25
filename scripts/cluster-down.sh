#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export KUBECONFIG="$PWD/.tmp/kind-oath.yaml"
if [[ ! -f $KUBECONFIG ]]; then
  echo 'No oath cluster kubeconfig in this checkout.' >&2
  exit 1
fi
kind delete cluster --name oath --kubeconfig "$KUBECONFIG"
rm -f "$KUBECONFIG" .tmp/policies.yaml .tmp/metrics.yaml

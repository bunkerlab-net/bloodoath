#!/usr/bin/env bash
# Runs `blood lint`, and fails on advice too. Blood itself exits with 0 then. The commit hook and CI use this.
set -euo pipefail
cd "$(dirname "$0")/.."

code=0
findings=$(blood lint 2>&1) || code=$?
printf '%s\n' "$findings"
if [ "$code" -ne 0 ]; then exit "$code"; fi
if grep -q ' advice lint' <<< "$findings"; then exit 1; fi

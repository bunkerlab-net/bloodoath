#!/usr/bin/env bash
# Builds the demo frontend into a folder, in the image that has the right LLVM. Needs Docker.
#
# Usage: scripts/build-iris.sh [FOLDER], by default target/iris
set -euo pipefail
cd "$(dirname "$0")/.."

scripts/heavy.sh docker build --quiet --target iris --output "type=local,dest=${1:-target/iris}" .
ls -l "${1:-target/iris}"

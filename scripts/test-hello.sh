#!/usr/bin/env bash
# Follows "In your own project" in the README, with the files of this commit and the workspace file that the page shows.
set -euo pipefail
cd "$(dirname "$0")/.."

work="$(mktemp -d /tmp/oath-hello.XXXXXX)"
trap 'rm -rf -- "$work"' EXIT

fail() { echo "FAILED: $*" >&2; exit 1; }

mkdir "$work/bloodoath"
git ls-files -z packages demo/hello | xargs -0 cp --parents -t "$work/bloodoath"
cp -R "$work/bloodoath/demo/hello" "$work/app"
awk '/^```/ { inside = 0 } /^Workspace \{/ { inside = 1 } inside' README.md > "$work/workspace.blood"
grep -q "toolchain: \"$(blood --version | awk '{ print $2 }')\"" "$work/workspace.blood" || fail 'the README names another version of Blood'

# The code that the page shows is a part of the example, line by line.
awk '/^```/ { inside = 0 } /^\/\/ The college signs/ { inside = 1 } inside && NF' README.md > "$work/shown"
[ -s "$work/shown" ] || fail 'the README shows no code'
while IFS= read -r line; do grep -qF -- "$line" demo/hello/src/main.blood || fail "the example has no line like: $line"; done < "$work/shown"

cd "$work"
blood pkg lock > /dev/null
said="$(blood run hello.main)"
echo "$said"
grep -qx 'valid: true' <<< "$said" || fail 'the presentation is not valid'
grep -q '"degree":"Biology"' <<< "$said" || fail 'the employer does not see the degree'
! grep -q 'Ann' <<< "$said" || fail 'the employer sees the name'

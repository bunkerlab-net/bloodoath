#!/usr/bin/env bash
# Follows "In your own project" in the README, with the file that the page shows. Blood fetches the packages of this commit
# from a repository on this machine, which names its commits with SHA-256 as the one on GitHub does.
set -euo pipefail
cd "$(dirname "$0")/.."

work="$(mktemp -d /tmp/oath-hello.XXXXXX)"
trap 'rm -rf -- "$work"' EXIT

fail() { echo "FAILED: $*" >&2; exit 1; }

mkdir -p "$work/bloodoath" "$work/my-agent/src"
git ls-files -z workspace.blood packages | xargs -0 cp --parents -t "$work/bloodoath"
git init --quiet --object-format=sha256 --initial-branch=master "$work/bloodoath"
git -C "$work/bloodoath" add .
git -C "$work/bloodoath" -c user.name=test -c user.email=test@localhost -c commit.gpgsign=false commit --quiet --message 'This commit'

cp demo/hello/src/main.blood "$work/my-agent/src/"
awk '/^```/ { inside = 0 } /^Package \{/ { inside = 1 } inside' README.md > "$work/shown"
grep -q "toolchain: \"$(blood --version | awk '{ print $2 }')\"" "$work/shown" || fail 'the README names another version of Blood'
sed "s|https://github.com/bunkerlab-net/bloodoath|file://$work/bloodoath|" "$work/shown" > "$work/my-agent/package.blood"

# The code that the page shows is a part of the example, line by line.
awk '/^```/ { inside = 0 } /^\/\/ The college signs/ { inside = 1 } inside && NF' README.md > "$work/code"
[ -s "$work/code" ] || fail 'the README shows no code'
while IFS= read -r line; do grep -qF -- "$line" demo/hello/src/main.blood || fail "the example has no line like: $line"; done < "$work/code"

cd "$work/my-agent"
# Blood takes packages from this machine only in tests.
export BLOOD_PKG_ALLOW_LOCAL=1
blood pkg lock > /dev/null
commit="$(git -C "$work/bloodoath" rev-parse HEAD)"
grep -q "commit: \"$commit\"" package.lock || fail 'the lock file does not name the commit'
said="$(blood run hello.main)"
echo "$said"
grep -qx 'valid: true' <<< "$said" || fail 'the presentation is not valid'
grep -q '"degree":"Biology"' <<< "$said" || fail 'the employer does not see the degree'
! grep -q 'Ann' <<< "$said" || fail 'the employer sees the name'

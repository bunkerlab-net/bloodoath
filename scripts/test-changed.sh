#!/usr/bin/env bash
# Compiles everything, and runs the tests of the packages that the given files and those that Git is
# about to delete belong to. Finding the tests of other packages that a change reaches takes Blood most
# of a minute, so that is left to CI. CI also runs the tests with the tag `slow`.
#
# Usage: scripts/test-changed.sh FILE...
set -euo pipefail
cd "$(dirname "$0")/.."

# hk does not mention deleted files, and leaves out a step that has no others.
mapfile -t deleted < <(git diff --cached --name-only --no-renames --diff-filter=D)

declare -A packages=()
compile=false
for file in "$@" "${deleted[@]}"; do
    case "$file" in
        # `assay/peer` is TypeScript.
        *.md | */NOTICE | demo/assay/peer/*) ;;
        package.lock | workspace.blood) compile=true ;;
        packages/* | demo/*)
            compile=true
            package=$(cut -d/ -f1,2 <<< "$file")
            if [ -d "$package" ]; then packages[$package]=1; fi
            ;;
    esac
done
if $compile; then
    blood check
    # Advice fails it too, although Blood itself exits with 0 then.
    if ! findings=$(blood lint 2>&1) || grep -q ' advice lint' <<< "$findings"; then
        printf '%s\n' "$findings"
        exit 1
    fi
fi
if [ "${#packages[@]}" -eq 0 ]; then exit 0; fi

# `blood test` exits with 2 when a package has no tests, which is fine, but also when code does not
# compile. Only its message tells the two apart. The time limit for one test is that of CI, because
# others may use the processor at the same time.
test_packages() {
    local output code=0
    output=$(scripts/heavy.sh blood test "$@" --skip-tag slow --timeout 120 2>&1) || code=$?
    printf '%s\n' "$output"
    if [ "$code" -eq 2 ] && [[ $output == *"refused "*": no matching tests"* ]]; then return 0; fi
    return "$code"
}

# This clang rejects ui's desktop header. The frontend runs only as WebAssembly.
if [[ -v 'packages[demo/iris]' ]]; then
    unset 'packages[demo/iris]'
    test_packages --engine vm demo/iris
fi
if [ "${#packages[@]}" -gt 0 ]; then test_packages "${!packages[@]}"; fi

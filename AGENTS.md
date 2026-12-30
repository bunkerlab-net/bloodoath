# Bloodoath

Bloodoath is Credo 0.7.5 reimplemented in Blood, with a few features from a later release. Read `docs/architecture.md` before you change code: its rules are requirements.

- Bloodoath is a library in `packages/*`. `demo/*` is an application that uses it, and nothing in `packages/` may depend on it. A library package has no `main`, opens no port, reads no environment variable and sets up no logs.
- This is a Blood workspace (`workspace.blood`). Run `blood guide` for syntax, `blood guide std` for the standard library, and `blood guide list` for all topics.
- After edits, run `blood check`, `scripts/lint.sh` and `scripts/test-changed.sh FILE...`, which does both and runs the tests of the packages that those files belong to. The commit hook does the same. Any lint finding fails it and CI, advice too. Fix the cause, and don't suppress it. CI runs all tests, and so does `blood test`.
- A test takes less than a second on an idle machine, and `blood test PACKAGE --slowest 10` shows which ones don't. A test build is not optimized, so one new RSA key costs 2 seconds. Use a stored key or ES256, and `vial.sqlite`. If a check really needs more, give its test `@tag("slow")`: the commit hook skips it, and CI runs it.
- Never sleep, least of all in a test. Move the clock on with `std.sys.Clock.Test.advance`, let threads wait for a `Latch` or `Semaphore`, and put a stand-in in front of a server whose clock isn't ours. Don't allow `sleep_in_test`.
- Credo's source is the specification. Clone tag `v0.7.5` of `https://github.com/digital-credential-frameworks/credo-ts` into `.tmp/ref/credo-ts` and read the TypeScript before you write its Blood equivalent. `docs/architecture.md` lists what comes from tag `v0.8.0-alpha-20261224071842` instead. Take nothing else from there: that release also removes and renames parts that Bloodoath keeps. Never use Credo's `main` branch.
- One test run or build over several packages takes up to 5 GB of memory. Start each one with `scripts/heavy.sh`, which waits until no other worktree runs one. The commit hook and `scripts/test-marrow.sh` do that by themselves.
- Put scratch work and git worktrees in `.tmp/`, which Git ignores.
- Keep history linear. Bring a branch in by cherry-pick or squash, never with a merge commit.
- Name Docker images in full, such as `docker.io/postgres:19-alpine`, and prefer Alpine images. In workflows and the Dockerfile, pin images to a digest and GitHub Actions to a commit SHA.
- Text files are UTF-8 with `\n` line endings, no trailing whitespace, and a final newline. `hk check --all` verifies this.

## Blood 0.0.28 in practice

- `x.id()` that returns `view str` can't be passed on when the result may hold it. Return an owned `str`, or call `.to_owned()`.
- A trait can't extend another one. Write both bounds, `T: Kept + std.Json`, and call the trait's functions as `Kept.tags(x)`.
- A closure that uses `provide`, failures or services can't be expanded inside a generic function. Move it into a function without type parameters.
- `try f()` gives a `Result` only if `f` has one error type. With two, write `let x: Option<T> = try f()`.
- A closure that captures can't be stored in a variable. Write a function.
- Declare every package that the code names in its own `package.blood`, also one that a dependency brings along. `deps` is for the code, `test_deps` for tests only.
- A generic value that is changed in place needs the bound `std.Storable`, as in `T: Kept + std.Json + std.Storable`. Otherwise `T` might hold a view.
- `packages/*` ask for `crypto.Crypto` and `tls.Tls`, and never provide `crypto.Unaudited` or `tls.Unaudited`. The application chooses, once in its `main`. A test with PostgreSQL provides `vial.Wire.Plain`.
- Private functions are visible only in the same namespace. Test helpers for several packages belong in `vial`.

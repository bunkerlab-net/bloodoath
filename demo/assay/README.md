# assay

Tests Bloodoath against real Credo, each as the issuer, the verifier, the wallet and one end of a connection:

```sh
scripts/interop.sh
```

Both sides are an agent behind an HTTP server, and a test tells it what to do: `POST /do/offer`, `/do/receive`,
`/do/request` and so on. `src/` is the agent of Bloodoath, and `peer/` the one of Credo 0.7.5. `peer/src/main.ts` lists the
actions, and `peer/src/cases.ts` has the cases, which work with any two servers that have these actions.

If a case fails, see first whether Credo passes it with itself:

```sh
cd demo/assay/peer
bun install --frozen-lockfile
bun run self-test
```

`bun run parity` compares `docs/parity.md` with both libraries: each public function of Credo has a row, and each function
of Bloodoath that a row names exists.

The peer runs without Askar: records are in memory, and `peer/src/keys.ts` adds the one cipher that Credo has in Askar
only and DIDComm v1 needs. Both agents trust every certificate and keep their keys in memory, and whoever reaches the
port can use them, so they are for tests only.

`@hyperledger/anoncreds-nodejs` downloads its library when it is installed. No other package may run a script then. Bun installs the packages, and Credo runs in Node, which it is made for.

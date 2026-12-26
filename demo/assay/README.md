# assay

Tests Oath against real Credo.

`peer/` runs one agent of Credo 0.7.5 behind an HTTP server, and a test tells it what to do: `POST /do/offer`,
`/do/receive`, `/do/request` and so on. `src/main.ts` lists the actions. `src/cases.ts` has the cases, which work with any
two servers that have these actions.

```sh
cd demo/assay/peer
pnpm install --frozen-lockfile
pnpm run self-test     # Credo with itself
```

It runs without Askar: records are in memory, and `src/keys.ts` adds the one cipher that Credo has in Askar only and
DIDComm v1 needs. The agent trusts every certificate, and whoever reaches the port can use it, so it is for tests only.

`@hyperledger/anoncreds-nodejs` downloads its library when it is installed. No other package may run a script then.

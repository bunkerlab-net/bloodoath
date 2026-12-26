# assay

Tests Bloodoath against real Credo, each as the issuer, the verifier, the wallet and one end of a connection:

```sh
scripts/interop.sh        # with Credo 0.7.5, then with the pinned alpha of 0.8
scripts/interop.sh alpha  # with the alpha only
```

It needs Docker. Both agents run in one container without a network, as `https://credo.test` and `https://oath.test`,
because others find a `did:webvh` and the AnonCreds files below it only over TLS. The keys of the certificates exist in memory
only. `ONLY="mediator" scripts/interop.sh` runs the cases with that text in their name, and `PEER_LOG=1` shows Credo's log.

| Area | Cases, in both directions |
| --- | --- |
| OpenID4VCI | SD-JWT VC, mdoc, JWT VC and JSON-LD, in 1.0 and in the oldest draft of the format |
| OpenID4VP | The same formats, with DCQL and Presentation Exchange. Credo 0.7.5 can't show JSON-LD itself: it leaves an empty `id` in the presentation, which its own library refuses |
| DIDComm v1 | DID Exchange and Connections 1.0, messages, and a wallet behind a mediator with pickup 1.0 and 2.0 |
| DIDComm v1 and v2, with the alpha | Messages, a new DID on either side, a wallet behind a mediator (pickup 2.0 and 4.0), SD-JWT VC with Issue Credential 2.0, and DCQL with Present Proof 2.0 |
| AnonCreds | Published with a `did:webvh`, issued and proved over DIDComm with a predicate, revoked, and refused after that |

Not tested against real Credo: what else comes from the alpha, such as `ecdsa-jcs-2019` and the notification endpoint, Issue
Credential 1.0 and Present Proof 1.0, which need a ledger, and pickup over a WebSocket.

Both sides are an agent behind an HTTP server, and a test tells it what to do: `POST /do/offer`, `/do/receive`,
`/do/request` and so on. `src/` is the agent of Bloodoath, `peer/` the one of Credo 0.7.5, and `alpha/` the one of 0.8. In the last two,
`src/main.ts` lists the actions, and `src/cases.ts` has the cases, which work with any two servers that have these actions.
`alpha/` links to two files of `peer/`, so Node runs it with `--preserve-symlinks`.

If a case fails, see first whether Credo passes it with itself:

```sh
cd demo/assay/peer  # or alpha
bun install --frozen-lockfile
bun run self-test
```

`bun run parity` compares `docs/parity.md` with both libraries: each public function of Credo has a row, and each function
of Bloodoath that a row names exists.

The peer runs without Askar: records are in memory, and `peer/src/keys.ts` adds the one cipher that Credo has in Askar
only and DIDComm v1 needs. Both agents trust every certificate and keep their keys in memory, and whoever reaches the
port can use them, so they are for tests only.

`@hyperledger/anoncreds-nodejs` downloads its library when it is installed. No other package may run a script then. Bun installs the packages, and Credo runs in Node, which it is made for.

# Architecture

Oath is a reimplementation of Credo 0.7.5 in Blood. It is a workspace of library packages and one binary, `oath`, which serves OpenID4VC, DIDComm and a demo. Names on the wire are Credo's. The blood names are for our own code.

This page describes the target design. It does not report what works today.

## Rules

1. **Credo's source is the specification.** Read the TypeScript before writing its Blood equivalent. Wire names, message types, error codes, metadata fields, default paths and default settings stay identical. Where Credo calls an npm library, the specification is the RFC or draft that library implements, at the version in Credo's `pnpm-lock.yaml`.
2. **All code is Blood.** Exceptions: configuration formats, small shell scripts, the unchanged JavaScript of `ui.web`, one own file `packages/iris/web/bridge.js`, and the interop peer in `packages/assay/peer/`, which runs real Credo and is never shipped. Dependencies come from `std` and Blood's own packages.
3. **No state in a replica.** Anything a second replica could need is in the database or OpenBao. Memory may hold only: the current OpenBao token and SecretID, pooled connections, open WebSockets, and data compiled into the binary. Everything else that wants caching uses `marrow.cache`, a table.
4. **The tenant is always explicit.** Credo's `AgentContext` is `plasma.Tenant`, the first parameter of every function that touches storage or keys. There is no ambient tenant.
5. **Credo's dependency injection is services and layers.** A module that Credo lets you plug, such as a DID resolver, an AnonCreds registry or a transport, is a `service` with one `layer` for each implementation, or an `enum` when the set is closed.
6. **A change, its events and its outgoing messages are one transaction.** Events are rows in `event`. Outgoing DIDComm messages, webhooks and long jobs are rows in `outbox`.
7. **A trap kills the server.** Never index, add or convert request data with an operation that can trap. Use `get_view`, `checked_add` and the other forms that return an error.
8. **Every query runs on SQLite and PostgreSQL** and is tested on both.
9. **Secrets never reach logs or errors.** They use `std.crypto.Secret` or a linear type, and never `Show`.
10. **Tests are fast.** Each takes less than a second. Slow ones get `@tag("slow")`, which the commit hook skips and CI runs.

## Packages

| Package | Owns |
| --- | --- |
| `oath` | The binary and its command line |
| `heart` | Listeners, settings, health, metrics, routes, workers, shutdown |
| `iris` | WebAssembly demo frontend |
| `antigen` | Demo accounts, passkeys, sessions, user administration |
| `epitope` | WebAuthn checks |
| `vein` | OAuth 2.0, OpenID4VCI, OpenID4VP: issuer, holder, verifier |
| `nerve` | DIDComm protocols and their credential and proof formats |
| `synapse` | DIDComm envelopes, dispatch, transports, routing, pickup |
| `antibody` | AnonCreds objects, services and the registry service |
| `hemoglobin` | CL signatures, pairing, revocation accumulators |
| `tissue` | W3C credentials 1.1 and 2.0, linked data proofs, Data Integrity |
| `helix` | JSON-LD and RDF canonicalization |
| `serum` | SD-JWT, SD-JWT VC, type metadata, token status lists |
| `capsid` | mdoc, COSE, device response, DC API sessions |
| `receptor` | DCQL and DIF Presentation Exchange |
| `genome` | DID documents and methods |
| `spleen` | OpenBao client and the key service |
| `clot` | Cryptographic primitives, JOSE, X.509 |
| `cannula` | Every outbound HTTP and WebSocket call |
| `marrow` | Schema, records, leases, outbox, events, cache, one-time values |
| `plasma` | Shared types and encodings |
| `pulse` | JSON logs, Prometheus metrics, probe state |
| `assay` | Interop against real Credo, browser and cluster tests |
| `vial` | Prepared databases for tests, used in `test_deps` only |

Credo's packages for ledgers (`indy-vdr`, `cheqd`, `hedera`), Askar, React Native and Redis have no equivalent here. The DID resolver and the AnonCreds registry are services, so a ledger can be added as a layer.

## Databases

PostgreSQL 18 or 19 is for production, and high availability requires it. **SQLite supports exactly one replica**, because it is one local file.

Replicas may start, stop and fail in any order. One at a time migrates, under a PostgreSQL advisory lock, and the others stay unready. Work that must happen once takes a lease or a row of the outbox, which another replica takes over when its time ends. Time limits use the database's clock.

[The page of `marrow`](../packages/marrow/README.md) has the calls.

## Keys

Private keys live in OpenBao. A key that its transit engine can use never leaves it. OpenBao can't calculate with X25519, secp256k1, symmetric JOSE keys and AnonCreds keys, so they are in its KV engine. Oath reads one of them for one operation and wipes it.

DIDComm v1 addresses people by Ed25519 key and encrypts to that same key converted to X25519, which transit can't do. Those keys are in KV too. Ed25519 keys that sign credentials are in transit.

A record stores a key as `plasma.KeyRef`, whose text says which engine has it: `t:<id>` or `k:<id>`.

Oath signs in to OpenBao with a Kubernetes service account token or an AppRole, and holds a batch token for 10 minutes. There is no setting for a token.

## Records

Records are stored unencrypted, as in Credo's Drizzle storage. Encrypt the database's volume.

## Cryptography

Blood's `std.crypto` and `tls` are pre-alpha and unaudited, and Oath adds more of its own. All of it needs an independent audit before Oath protects anything real.

## Known problems of Blood 0.0.23

None that needed a workaround so far.

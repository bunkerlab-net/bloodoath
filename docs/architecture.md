# Architecture

Bloodoath is a reimplementation of Credo 0.7.5 in Blood, as a library for other applications. This repository also has a demo, which is one of them. Names on the wire are Credo's. The blood names are for our own code.

Four things come from a later release, Credo `v0.8.0-alpha-20261224071842`:

- DIDComm v2, next to v1. It also follows [DIDComm Messaging v2.1](https://identity.foundation/didcomm-messaging/spec/v2.1/). As in Credo, an application has to turn it on, and each connection keeps the version that it started with.
- SD-JWT credentials and DCQL queries over DIDComm, on both versions. Credo calls these formats experimental.
- The Data Integrity suite `ecdsa-jcs-2019`, for P-256 and P-384 keys.
- The issuer's notification endpoint of OpenID4VCI, where a wallet says whether it accepted a credential. It is on by default.

This page describes the target design. It does not report what works today.

## Rules

1. **Credo's source is the specification.** Read the TypeScript before writing its Blood equivalent. Wire names, message types, error codes, metadata fields, default paths and default settings stay identical. Where Credo calls an npm library, the specification is the RFC or draft that library implements, at the version in Credo's `pnpm-lock.yaml`.
2. **All code is Blood.** Exceptions: configuration formats, small shell scripts, the unchanged JavaScript of `ui.web`, one own file `demo/iris/web/bridge.js`, and the interop peer in `demo/assay/peer/`, which runs real Credo and is never shipped. Dependencies come from `std` and Blood's own packages.
3. **No state in a replica.** Anything a second replica could need is in the database or OpenBao. Memory may hold only: the current OpenBao token and SecretID, pooled connections, open WebSockets, and data compiled into the binary. Everything else that wants caching uses `marrow.cache`, a table.
4. **The tenant is always explicit.** Credo's `AgentContext` is `plasma.Tenant`, the first parameter of every function that touches storage or keys. There is no ambient tenant.
5. **Credo's dependency injection is services and layers.** A module that Credo lets you plug, such as a DID resolver, an AnonCreds registry or a transport, is a `service` with one `layer` for each implementation, or an `enum` when the set is closed.
6. **A change, its events and its outgoing messages are one transaction.** Events are rows in `oath_event`. Outgoing DIDComm messages, webhooks and long jobs are rows in `oath_outbox`.
7. **A trap kills the server.** Never index, add or convert request data with an operation that can trap. Use `get_view`, `checked_add` and the other forms that return an error.
8. **Every query runs on SQLite and PostgreSQL** and is tested on both.
9. **Secrets never reach logs or errors.** They use `std.crypto.Secret` or a linear type, and never `Show`.
10. **Tests are fast.** Each takes less than a second. Slow ones get `@tag("slow")`, which the commit hook skips and CI runs.

## Library and application

Bloodoath is a library. It has no `main`, opens no port, reads no environment variable, and sets up no logs or metrics. That is the application's work:

| The application | Bloodoath |
| --- | --- |
| Provides the database connection as `sql.Db`, and OpenBao through `spleen` | Stores records and uses keys through them |
| Fills in `oath.Config`, wherever its values come from | Has Credo's defaults for everything that Credo has one for |
| Calls `oath.migrate` before it serves requests | Creates and changes its tables |
| Runs the HTTP server, and gives the requests for Bloodoath's paths to `oath.answer` | Answers them |
| Runs `oath.work` in two loops on each replica, one for quick errands and one for long jobs | Sends what is in the outbox, deletes keys that have no use any more, and finishes long jobs |
| Calls `oath.sweep` once a minute | Removes what has expired |
| Provides `std.Log` | Writes to it |
| Calls `oath.examine` for its health checks | Says whether the database and OpenBao answer |

A program that needs only a part, such as SD-JWT, can depend on that package alone.

## Packages

`packages/` is the library.

| Package | Owns |
| --- | --- |
| `oath` | What an application calls: configuration, routes, workers, health |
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
| `ventricle` | One open SQLite file for all requests of a server with a single replica |
| `plasma` | Shared types and encodings |
| `vial` | Prepared databases for tests, used in `test_deps` only |

`demo/` is an application that uses the library, as anybody else's would. Nothing in `packages/` may depend on it.

| Package | Owns |
| --- | --- |
| `heart` | The program: settings, listeners, health, shutdown. Also the API of the frontend: a visitor's wallet, which a cookie opens without a login, connections, and the desks of an issuer and a verifier that everybody shares |
| `iris` | WebAssembly frontend |
| `pulse` | JSON logs, Prometheus metrics, probe state |
| `assay` | Interop against real Credo, browser and cluster tests |
| `hello` | The example of the README, in one file |
| `titer` | Bloodoath's side of the benchmark against Credo. Credo's side is in the interop peer |

Credo's packages for ledgers (`indy-vdr`, `cheqd`, `hedera`), Askar, React Native and Redis have no equivalent here. The DID resolver and the AnonCreds registry are services, so a ledger can be added as a layer.

## Databases

PostgreSQL 18 or 19 is for production, and high availability requires it. **SQLite supports exactly one replica**, because it is one local file.

Bloodoath lives in the application's database. On PostgreSQL its tables are in a schema of their own, `oath` unless the application names another, which the first migration creates. Their names start with `oath_`, and it tracks its own migrations, so the two never meet. It needs the right to create that schema, and never to create a database. [The page of `marrow`](../packages/marrow/README.md#rights-in-postgresql) lists all rights. The application provides the connection, and can put its own changes and Bloodoath's into one transaction.

Replicas may start, stop and fail in any order. One at a time migrates, under a PostgreSQL advisory lock, and the others wait. Work that must happen once takes a lease or a row of the outbox, which another replica takes over when its time ends. Time limits use the database's clock.

[The page of `marrow`](../packages/marrow/README.md) has the calls.

## Keys

Private keys live in OpenBao. A key that its transit engine can use never leaves it. OpenBao can't calculate with X25519, secp256k1, symmetric JOSE keys and AnonCreds keys, so they are in its KV engine. Bloodoath reads one of them for one operation and wipes it.

DIDComm v1 addresses people by Ed25519 key and encrypts to that same key converted to X25519, which transit can't do. Those keys are in KV too. DIDComm v2 has separate keys, so its signing keys are in transit and only its agreement keys are in KV. Ed25519 keys that sign credentials are in transit.

A record stores a key as `plasma.KeyRef`, whose text says which engine has it: `t:<id>` or `k:<id>`.

Bloodoath signs in to OpenBao with a Kubernetes service account token or an AppRole, and holds a batch token for 10 minutes. There is no setting for a token.

## Records

Records are stored unencrypted, as in Credo's Drizzle storage. Encrypt the database's volume.

## Cryptography

Blood's `std.crypto` and `tls` are pre-alpha and unaudited, and Bloodoath adds more of its own. All of it needs an independent audit before Bloodoath protects anything real. The application chooses who does TLS and the password check of PostgreSQL, with the layers for `tls.Tls` and `crypto.Crypto`. The demo takes Blood's own, because AWS-LC has no archive for the static musl binary in its image. [Our own review](crypto-review.md) says what we checked, what we found, and what a quantum computer would break.

## Known problems of Blood 0.0.28

- Clang 23.1.0 to 23.1.6 can translate loops wrongly when it optimizes. Blood warns about it and builds all the same. `mise.toml` pins 23.1.7, which is fixed. The image has Clang 21.
- With the Clang that mise installs, Blood refuses packages that contain C, such as `tls.awslc`, because the compiler's headers are in the home folder. `BLOOD_CC=/usr/bin/clang` takes another one.
- Its TLS speaks version 1.3 only, so Bloodoath can't reach a server that offers nothing newer than 1.2.
- The system's resolver can't be interrupted, so a slow name server can hold a call beyond its time limit. Limit it in the system's settings, for example with `options timeout:2 attempts:1` in `resolv.conf`.

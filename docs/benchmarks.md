# Benchmark against Credo

`scripts/bench.sh` runs the same operations in Bloodoath and in Credo 0.7.5. Both read the same inputs from `demo/titer/inputs.json`,
and both keep keys in memory. Each result is checked once outside of the measured time.

Measured on 2026-12-26 with a 13th Gen Intel(R) Core(TM) i7-1355U, Linux 7.3.6-17-omarchy and Node 26.15.1, on one core. The sides took turns for
5 rounds, each with 2 seconds of warm-up and 3 seconds of measuring. The numbers are medians of the rounds. "No difference" means that
the rounds of the two sides overlap.

## Results

| Operation | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (µs) | Peak memory, Bloodoath / Credo (MB) |
| --- | --: | --: | --- | --: | --: |
| `did-key-create` | 4403 | 2664 | Bloodoath 1.7x | 252 / 401 | 115 / 324 |
| `did-key-resolve` | 9453 | 1889 | Bloodoath 5.0x | 109 / 536 | 13.5 / 243 |
| `did-jwk-create` | 7663 | 10835 | Credo 1.4x | 151 / 94 | 180 / 433 |
| `did-jwk-resolve` | 210158 | 209134 | No difference | 4.9 / 4.68 | 22.4 / 477 |
| `did-peer-create` | 4400 | 2690 | Bloodoath 1.6x | 252 / 399 | 115 / 324 |
| `did-peer-resolve` | 9544 | 1903 | Bloodoath 5.0x | 108 / 534 | 13.4 / 243 |
| `sd-jwt-issue` | 4586 | 1008 | Bloodoath 4.5x | 234 / 1995 | 13.5 / 438 |
| `sd-jwt-present` | 6452 | 1894 | Bloodoath 3.4x | 164 / 660 | 13.6 / 313 |
| `sd-jwt-verify` | 6165 | 1351 | Bloodoath 4.6x | 167 / 844 | 13.6 / 350 |
| `mdoc-issue` | 8648 | 1580 | Bloodoath 5.5x | 120 / 945 | 13.5 / 474 |
| `mdoc-verify` | 5742 | 98.6 | Bloodoath 58.3x | 179 / 13901 | 13.2 / 419 |
| `jwt-vc-issue` | 2840 | 1174 | Bloodoath 2.4x | 385 / 910 | 13.5 / 306 |
| `jwt-vc-verify` | 3834 | 1290 | Bloodoath 3.0x | 267 / 826 | 13.5 / 282 |
| `ldp-vc-issue` | 955 | 426 | Bloodoath 2.2x | 1117 / 3705 | 13.5 / 264 |
| `ldp-vc-verify` | 1272 | 274 | Bloodoath 4.6x | 824 / 5640 | 13.6 / 319 |
| `dcql-10` | 22408 | 2670 | Bloodoath 8.4x | 47 / 383 | 14.1 / 471 |
| `dcql-100` | 3803 | 267 | Bloodoath 14.2x | 281 / 6278 | 13.7 / 473 |
| `dcql-1000` | 368 | 26.3 | Bloodoath 14.0x | 2790 / 48139 | 20.4 / 478 |
| `pex-10` | 5873 | 447 | Bloodoath 13.2x | 176 / 2703 | 13.5 / 250 |
| `pex-100` | 619 | 21 | Bloodoath 29.5x | 1662 / 49571 | 14.5 / 373 |
| `pex-1000` | 61.4 | 0.273 | Bloodoath 224.8x | 16554 / 3660437 | 26.7 / 476 |

A laptop measured this, so compare the two sides and not the numbers with those of another machine. The rate of one side
differed between rounds by up to 42 percent (`did-key-resolve`, Credo).

## Why some rows differ so much

CPU profiles of Credo, taken after the run, show where its time goes:

- `mdoc-verify`: a third is `asn1js`, which parses the certificates.
- `pex-1000`: 62 percent is `@astronautlabs/jsonpath`, which parses and follows the paths of the definition. One selection takes
  3.7 seconds, so a round measured only one.
- `did-key-resolve`: three quarters is Ed25519 arithmetic in JavaScript, from `@stablelib/ed25519`.
- `did-jwk-create`: Node makes the key with OpenSSL, and that is faster than `clot`.

In the rows that create keys, the memory of both sides grows with the number of keys, because they stay in memory.

## AnonCreds

Here Credo is ahead. It calls native code, the Rust library `anoncreds-rs`, and `hemoglobin` does the same arithmetic in Blood. Both
sides work on the same request, credential and proofs, which that library made. The proof shows one attribute and compares
another one. With revocation, it covers two credentials, and shows that one of them is not revoked.

| Operation | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (ms) | Peak memory, Bloodoath / Credo (MB) |
| --- | --: | --: | --- | --: | --: |
| `anoncreds-prove` | 8.91 | 26 | Credo 2.9x | 113 / 38.6 | 14.2 / 240 |
| `anoncreds-verify` | 11.9 | 26.8 | Credo 2.3x | 84.5 / 37.7 | 14 / 222 |
| `anoncreds-verify-revocation` | 4.29 | 11.8 | Credo 2.8x | 240 / 85.3 | 14.2 / 224 |

These rows are from a second run on the same day, with the same settings.

## DIDComm envelopes

| Operation | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (µs) | Peak memory, Bloodoath / Credo (MB) |
| --- | --: | --: | --- | --: | --: |
| `didcomm-v1-pack` | 5641 | 286 | Bloodoath 19.7x | 182 / 3695 | 13 / 266 |
| `didcomm-v1-pack-anonymous` | 7439 | 465 | Bloodoath 16.0x | 138 / 2178 | 13.1 / 265 |

**These two rows are not a comparison with Credo as people use it.** Credo's own key service for Node can't encrypt DIDComm v1
messages. Its users have Askar for that, which is native code. The test peer does it with `tweetnacl` in JavaScript instead, and that
is half of the measured time.

## Whole flows over HTTP

`scripts/bench.sh --flows` starts the two servers of the interop test, and the same small wallet drives both.

- `issue`: an offer, the token, a nonce and the credential, with OpenID4VCI 1.0. The credential is an SD-JWT VC.
- `present`: a request with DCQL, and the answer with two claims, with OpenID4VP 1.0 and `direct_post`.

16 flows are open at any time. The times are from the first request of a flow to its last answer. Both sides keep their keys in
memory and their records in one SQLite file, Credo with its own `drizzle-storage` and `libsql`.

| Flow | Cores | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (ms) | CPU time per flow, Bloodoath / Credo (ms) | Peak memory, Bloodoath / Credo (MB) |
| --- | --: | --: | --: | --- | --: | --: | --: |
| `issue` | 1 | 110 | 76 | Bloodoath 1.4x | 164 / 235 | 8.99 / 13 | 39.9 / 409 |
| `issue` | 4 | 163 | 165 | Credo 1.01x | 109 / 113 | 10 / 23.3 | 40.1 / 1376 |
| `present` | 1 | 168 | 93.8 | Bloodoath 1.8x | 110 / 190 | 5.9 / 10.5 | 40.9 / 362 |
| `present` | 4 | 235 | 191 | Bloodoath 1.2x | 77 / 102 | 6.52 / 20.4 | 40.9 / 1252 |

Measured on 2026-12-26 on the machine above, in 5 rounds with 5 seconds of warm-up and 10 seconds of measuring. The servers had
the slower cores 4 to 7, and the wallet had others, which were at most 16 percent busy.

- On four cores, Credo is four processes that share the file, because Node runs JavaScript on one thread. Their memory is added up.
- Bloodoath is one process, and used about 1.6 of the four cores, because its requests wait for the single SQLite connection. Credo
  used all four. A server with several replicas uses PostgreSQL, which these rows don't measure.
- With its records in the memory of each process, which no server could do in production, Credo issued 306 and presented 415 per
  second on four cores.
- Credo's SQLite storage has no column for the version of an offer. So it sends the credential in the form of an older draft, which
  the wallet accepts here. The alpha of 0.8 stores the version.

## What is not measured yet

- An application as deployed, with PostgreSQL and OpenBao on both sides.
- Issuing AnonCreds credentials, and making their keys.
- DIDComm v2.

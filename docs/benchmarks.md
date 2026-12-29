# Benchmark against Credo

This compares Bloodoath with Credo 0.7.5: single operations, whole flows over HTTP, the same flows with PostgreSQL and OpenBao, and
how much processor and memory both need for them. The numbers below are from a laptop. Compare the two sides with each other, and
not with numbers of another machine or another run: between two runs on the same day, the same program differed by 6 percent here.

## Run it yourself

You need Linux, [mise](https://mise.jdx.dev), and Docker for PostgreSQL and OpenBao. Close other programs, and connect a laptop to
power.

```sh
mise trust && mise install            # Blood, Bun and Node in the right versions
mise x -- scripts/bench.sh --all      # everything, about 80 minutes. The report is in target/benchmarks.md
```

| Command | Measures |
| --- | --- |
| `scripts/bench.sh` | Every operation. All numbers go to `target/bench.json` |
| `scripts/bench.sh sd-jwt-verify dcql-100` | Only these operations |
| `scripts/bench.sh --flows` | The flows, with processor and memory. All numbers go to `target/flows.json` |
| `scripts/bench.sh --service` | The flows again, with the records in PostgreSQL and the keys in OpenBao. All numbers go to `target/service.json` |

For a quick impression, put `ROUNDS=1 WARM_MS=1000 RUN_MS=1000` in front. The script builds both sides, says which tools are missing,
and refuses to start on a busy machine. It chooses the cores itself: the servers get equal ones, and the wallets that send the
requests get others. PostgreSQL and OpenBao get what is left. `CORE`, `SERVER_CORES`, `LOAD_CORES` and `SERVICE_CORES` change that.

## How it measures

- The sides take turns, round after round, so a warm machine affects both. The tables have the median of the rounds. "No
  difference" means that the rounds of the two sides overlap.
- Both read the same inputs from `demo/titer/inputs.json`. Each result is checked once outside of the measured time.
- Both keep their keys in memory, except in the part with OpenBao.
- `anoncreds-keys` has no warm-up and 60 seconds for each round, because one key takes about a second.
- An operation that creates a DID also saves its record. Both sides get a new SQLite file for each run, with the same journal and
  sync mode, Credo through its own `drizzle-storage`. The other operations have their records in memory: Bloodoath in SQLite,
  Credo in a `Map` of JavaScript.
- Bloodoath is a release build, and Node runs with `NODE_ENV=production`.

## Operations

Measured on 2026-12-29 with a 13th Gen Intel(R) Core(TM) i7-1355U, Linux 7.3.6-17-omarchy, Blood 0.0.26, Clang 23.1.7 and Node 26.15.1: on core 2, 5 rounds with 2 seconds of
warm-up and 3 seconds of measuring.

| Operation | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (µs) | Peak memory, Bloodoath / Credo (MB) |
| --- | --: | --: | --- | --: | --: |
| `did-key-create` | 7488 | 1976 | Bloodoath 3.8x | 149 / 566 | 43.9 / 330 |
| `did-key-resolve` | 57563 | 1897 | Bloodoath 30.3x | 18.0 / 535 | 17.0 / 256 |
| `did-jwk-create` | 8348 | 4699 | Bloodoath 1.8x | 135 / 242 | 45.0 / 363 |
| `did-jwk-resolve` | 591878 | 210382 | Bloodoath 2.8x | 1.90 / 4.56 | 41.6 / 489 |
| `did-peer-create` | 7520 | 1994 | Bloodoath 3.8x | 149 / 549 | 44.1 / 329 |
| `did-peer-resolve` | 58342 | 1908 | Bloodoath 30.6x | 17.7 / 532 | 17.2 / 260 |
| `sd-jwt-issue` | 5544 | 1030 | Bloodoath 5.4x | 193 / 1922 | 15.3 / 440 |
| `sd-jwt-present` | 7130 | 1870 | Bloodoath 3.8x | 147 / 669 | 15.4 / 334 |
| `sd-jwt-verify` | 7655 | 1340 | Bloodoath 5.7x | 135 / 848 | 15.4 / 373 |
| `mdoc-issue` | 9478 | 1491 | Bloodoath 6.4x | 109 / 1151 | 15.3 / 522 |
| `mdoc-verify` | 5996 | 100 | Bloodoath 59.8x | 171 / 13220 | 15.2 / 358 |
| `jwt-vc-issue` | 8155 | 1167 | Bloodoath 7.0x | 133 / 915 | 15.5 / 329 |
| `jwt-vc-verify` | 18930 | 1287 | Bloodoath 14.7x | 54.4 / 830 | 15.7 / 304 |
| `ldp-vc-issue` | 5531 | 426 | Bloodoath 13.0x | 201 / 3707 | 15.2 / 284 |
| `ldp-vc-verify` | 11011 | 276 | Bloodoath 39.9x | 94.0 / 5418 | 15.4 / 344 |
| `dcql-10` | 24495 | 2620 | Bloodoath 9.3x | 42.6 / 391 | 16.2 / 393 |
| `dcql-100` | 4306 | 269 | Bloodoath 16.0x | 249 / 6105 | 15.9 / 397 |
| `dcql-1000` | 414 | 27.2 | Bloodoath 15.3x | 2477 / 45964 | 22.7 / 499 |
| `pex-10` | 7206 | 444 | Bloodoath 16.2x | 145 / 2728 | 15.6 / 273 |
| `pex-100` | 718 | 20.6 | Bloodoath 34.9x | 1434 / 52686 | 16.8 / 390 |
| `pex-1000` | 70.4 | 0.276 | Bloodoath 255.5x | 14430 / 3628312 | 28.9 / 400 |
| `didcomm-v1-pack` | 11280 | 285 | Bloodoath 39.6x | 91.6 / 3713 | 14.9 / 284 |
| `didcomm-v1-pack-anonymous` | 20999 | 462 | Bloodoath 45.5x | 49.3 / 2203 | 15.3 / 287 |
| `anoncreds-issue` | 80.5 | 50.3 | Bloodoath 1.6x | 16303 / 24834 | 15.9 / 241 |
| `anoncreds-prove` | 78.1 | 26.3 | Bloodoath 3.0x | 12941 / 38246 | 15.8 / 250 |
| `anoncreds-verify` | 91.9 | 27.0 | Bloodoath 3.4x | 11026 / 37417 | 15.9 / 243 |
| `anoncreds-verify-revocation` | 34.9 | 11.9 | Bloodoath 2.9x | 28814 / 84871 | 16.0 / 246 |
| `anoncreds-keys` | 1.65 | 0.487 | Bloodoath 3.4x | 1398403 / 4779745 | 16.6 / 240 |

What is behind the largest differences, from processor profiles:

- `anoncreds-*`: Credo calls `anoncreds-rs`, a native Rust library. `hemoglobin` does the same arithmetic in Blood. Both sides
  work on the same key, request, credential and proofs, which that library made. The proof shows one attribute and compares
  another one. With revocation, it covers two credentials, and shows that one of them is not revoked.
- `anoncreds-keys`: finds two safe primes, so the time of a single key is a matter of luck. Half of the keys took less than 0.55
  seconds in Bloodoath and 1.9 in Credo. Each round made at least 90 and 28 keys.
- `ldp-vc-*`: Bloodoath contains the usual JSON-LD contexts as finished definitions, made by the compiler. Credentials with other
  contexts gain less.
- `mdoc-verify`: a third of Credo's time is `asn1js`, which parses the certificates.
- `pex-1000`: 62 percent of Credo's time is `@astronautlabs/jsonpath`, which parses and follows the paths of the definition. One
  selection takes 3.8 seconds, so a round measured only one.
- `did-key-resolve`: three quarters of Credo's time is Ed25519 arithmetic in JavaScript, from `@stablelib/ed25519`.
- `did-jwk-create`: mostly measures how a record is saved, because the key and the DID cost little. When nothing was written to a
  file, and Credo had only a `Map`, Credo was ahead with 9543 per second against 8980, measured with Blood 0.0.23.
- `didcomm-v1-pack*`: **this is not a comparison with Credo as people use it.** Credo's own key service for Node can't encrypt
  DIDComm v1 messages. Its users have Askar for that, which is native code. The test peer does it with `tweetnacl` in JavaScript
  instead, and that is half of the measured time.

A few hours earlier, the same machine measured the version without the last improvements. Credo's numbers were the same within
2 percent. These rows of Bloodoath changed most:

| Operation | Before, per second | Now, per second | Why |
| --- | --: | --: | --- |
| `ldp-vc-verify` | 1888 | 11011 | JSON-LD contexts prepared by the compiler |
| `anoncreds-keys` | 0.410 | 1.65 | A sieve leaves fewer candidates for the 64 rounds of the primality test |
| `ldp-vc-issue` | 1394 | 5531 | As `ldp-vc-verify` |
| `anoncreds-issue` | 35.6 | 80.5 | Powers are calculated for each of the two primes |
| `did-key-resolve` | 26509 | 57563 | Faster check of points on the curve |

In the rows that create keys, the memory of both sides grows with the number of keys, because they stay in memory.

## Whole flows over HTTP

The servers are those of the interop test, and the same small wallet drives both.

- `issue`: an offer, the token, a nonce and the credential, with OpenID4VCI 1.0. The credential is an SD-JWT VC.
- `present`: a request with DCQL, and the answer with two claims, with OpenID4VP 1.0 and `direct_post`.

The times are from the first request of a flow to its last answer. Both sides keep their records in one SQLite file, Credo with
its own `drizzle-storage` and `libsql`. The keys are in memory.

Measured on 2026-12-29 with a 13th Gen Intel(R) Core(TM) i7-1355U, Linux 7.3.6-17-omarchy, Blood 0.0.26, Clang 23.1.7 and Node 26.15.1: servers on core 4, 5, 6, 7, wallets on core 8, 9, 10, 11, 5 rounds with
5 seconds of warm-up and 10 seconds of measuring, 16 flows open at a time.

| Flow | Cores | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (ms) | CPU time per flow, Bloodoath / Credo (ms) |
| --- | --: | --: | --: | --- | --: | --: |
| `issue` | 1 | 226 | 76.4 | Bloodoath 3.0x | 86.2 / 232 | 4.36 / 12.9 |
| `issue` | 4 | 295 | 164 | Bloodoath 1.8x | 58.1 / 114 | 5.26 / 23.5 |
| `present` | 1 | 332 | 92.6 | Bloodoath 3.6x | 61.5 / 190 | 2.96 / 10.6 |
| `present` | 4 | 446 | 189 | Bloodoath 2.4x | 38.3 / 103 | 3.38 / 20.7 |

- On four cores, Credo is four processes that share the file, because Node runs JavaScript on one thread.
- Bloodoath is one process, and used 1.5 of the four cores, because SQLite lets only one request write at a time. A server with
  several replicas uses PostgreSQL. [Below](#with-postgresql-and-openbao) are the numbers for that.
- With its records in the memory of each process, which no server could do in production, Credo issued 306 and presented 415 per
  second on four cores in an earlier measurement.
- Credo's SQLite storage has no column for the version of an offer. So it sends the credential in the form of an older draft, which
  the wallet accepts here. The alpha of 0.8 stores the version.

## Processor and memory

The same servers and flows, first without a request, then with the same number of flows per second on both sides, then with as many as
they can take. The common rate is half of what the slower side can do.

One process of Bloodoath against 4 of Credo, on 4 cores. The first process answers after 9.82 / 1689 ms.

| Load | Processor cores in use, Bloodoath / Credo | Memory, Bloodoath / Credo (MB) | Peak memory, Bloodoath / Credo (MB) | p95, Bloodoath / Credo (ms) |
| --- | --: | --: | --: | --: |
| Idle | 0.003 / 0.000 | 21.2 / 773 | 21.3 / 773 |  |
| `issue`, 82 per second | 0.434 / 1.84 | 43.0 / 925 | 43.4 / 984 | 15.8 / 34.6 |
| `issue`, as many as possible | 1.55 / 3.85 | 43.8 / 1028 | 44.0 / 1143 | 58.1 / 114 |
| `present`, 94 per second | 0.337 / 1.58 | 43.2 / 869 | 43.4 / 908 | 11.8 / 26.6 |
| `present`, as many as possible | 1.51 / 3.89 | 43.8 / 944 | 44.0 / 1011 | 38.3 / 103 |

- At the same rate, Bloodoath needs about a quarter of the processor time that Credo needs, and less than 5 percent of its memory.
- The processor column is the average number of busy cores while measuring. The memory column is the average of the time, and
  adds up all processes of a side. Of a page that several processes share, each counts its part (`Pss` in Linux).
- A single Credo process needs about a quarter of the memory in the table, and can use one core.

## With PostgreSQL and OpenBao

This is how a server with several replicas is deployed. Both sides use the same two containers, one side after the other:
PostgreSQL 19 with its defaults, which waits for the disk at each commit, and OpenBao, which makes the signatures.

- Credo keeps its records with its own `drizzle-storage` and `pg`. Its four processes have ten connections each, and Bloodoath
  has forty, with as many workers.
- Credo has no key service for OpenBao. `demo/assay/peer/src/bao.ts` is one for this benchmark. It puts keys where `spleen` puts
  them and makes the same calls. Each server logs in with an AppRole.
- Each measurement gets an empty database. PostgreSQL collects its statistics after the warm-up (`ANALYZE`), which it would do
  by itself a minute later. Without them it takes a wrong index for some searches.
- 64 flows are open at a time, because waiting for the disk leaves the servers idle with fewer.

Measured on 2026-12-29 with a 13th Gen Intel(R) Core(TM) i7-1355U, Linux 7.3.6-17-omarchy, Blood 0.0.26, Clang 23.1.7 and Node 26.15.1: servers on core 4, 5, 6, 7, wallets on core 8, 9, 10, 11, 5 rounds with
5 seconds of warm-up and 10 seconds of measuring, 64 flows open at a time. PostgreSQL 19.0 and OpenBao 2.7.4 ran on core 0, 1, 2, 3.

| Flow | Cores | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (ms) | CPU time per flow, Bloodoath / Credo (ms) | CPU time of PostgreSQL (ms) | CPU time of OpenBao (ms) |
| --- | --: | --: | --: | --- | --: | --: | --: | --: |
| `issue` | 1 | 269 | 56.4 | Bloodoath 4.8x | 267 / 1216 | 3.22 / 17.2 | 4.18 / 4.24 | 2.04 / 4.31 |
| `issue` | 4 | 430 | 129 | Bloodoath 3.3x | 180 / 554 | 3.95 / 30.1 | 5.17 / 5.98 | 2.43 / 5.41 |
| `present` | 1 | 448 | 104 | Bloodoath 4.3x | 168 / 728 | 2.01 / 9.39 | 2.61 / 2.64 | 0.610 / 1.07 |
| `present` | 4 | 726 | 266 | Bloodoath 2.7x | 110 / 284 | 2.59 / 14.5 | 3.48 / 4.49 | 0.765 / 1.28 |

One process of Bloodoath against 4 of Credo, on 4 cores. The first process answers after 58.8 / 1930 ms.

| Load | Processor cores in use, Bloodoath / Credo | Memory, Bloodoath / Credo (MB) | Peak memory, Bloodoath / Credo (MB) | p95, Bloodoath / Credo (ms) |
| --- | --: | --: | --: | --: |
| Idle | 0.003 / 0.001 | 16.0 / 774 | 16.0 / 774 |  |
| `issue`, 64 per second | 0.208 / 1.90 | 34.3 / 1060 | 35.8 / 1202 | 59.4 / 134 |
| `issue`, as many as possible | 1.70 / 3.87 | 38.1 / 1253 | 38.5 / 1384 | 180 / 554 |
| `present`, 133 per second | 0.265 / 2.00 | 34.6 / 977 | 35.2 / 1052 | 49.4 / 59.0 |
| `present`, as many as possible | 1.88 / 3.88 | 38.7 / 1093 | 39.0 / 1250 | 110 / 284 |

- Credo uses all of its cores. Bloodoath used 1.7 to 1.9 of the four, because it waited for the disk.
- At the same rate of `issue`, the disk decides the time of the slowest flows on both sides. The median was 55 ms for Bloodoath
  and 84 ms for Credo.
- PostgreSQL works about as much for one side as for the other. OpenBao works more for Credo, because Credo asks for the public
  key before each signature, to find the key service that has the key.
- OpenBao runs in its development mode, which keeps everything in memory.
- The demo has 12 workers and 10 connections for each replica, so it doesn't reach these numbers. `OATH_WORKERS` and
  `OATH_DB_CONNECTIONS` change that.

## What is not measured yet

- DIDComm v2.

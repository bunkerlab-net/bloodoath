# Benchmark against Credo

This compares Bloodoath with Credo 0.7.5: single operations, whole flows over HTTP, the same flows with PostgreSQL and OpenBao, and
how much processor and memory both need for them. The numbers below are from a laptop. Compare the two sides with each other, and
not with numbers of another machine or another run: between two runs on the same day, the same program differed by 6 percent here.

## Run it yourself

You need Linux, [mise](https://mise.jdx.dev), and Docker for PostgreSQL and OpenBao. Close other programs, and connect a laptop to
power.

```sh
mise trust && mise install            # Blood, Bun and Node in the right versions
mise x -- scripts/bench.sh --all      # everything, about 70 minutes. The report is in target/benchmarks.md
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
- An operation that creates a DID also saves its record. Both sides get a new SQLite file for each run, with the same journal and
  sync mode, Credo through its own `drizzle-storage`. The other operations have their records in memory: Bloodoath in SQLite,
  Credo in a `Map` of JavaScript.
- Bloodoath is a release build, and Node runs with `NODE_ENV=production`.

## Operations

Measured on 2026-12-27 with a 13th Gen Intel(R) Core(TM) i7-1355U, Linux 7.3.6-17-omarchy, Blood 0.0.25 and Node 26.15.1: on core 2, 5 rounds with 2 seconds of
warm-up and 3 seconds of measuring.

| Operation | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (µs) | Peak memory, Bloodoath / Credo (MB) |
| --- | --: | --: | --- | --: | --: |
| `did-key-create` | 5928 | 1874 | Bloodoath 3.2x | 196 / 629 | 41.5 / 325 |
| `did-key-resolve` | 25797 | 1859 | Bloodoath 13.9x | 40.4 / 548 | 14.7 / 261 |
| `did-jwk-create` | 7509 | 4419 | Bloodoath 1.7x | 156 / 267 | 43.0 / 363 |
| `did-jwk-resolve` | 574274 | 201875 | Bloodoath 2.8x | 1.80 / 4.92 | 39.9 / 477 |
| `did-peer-create` | 5980 | 1900 | Bloodoath 3.1x | 194 / 610 | 41.5 / 327 |
| `did-peer-resolve` | 26350 | 1875 | Bloodoath 14.1x | 39.7 / 545 | 14.7 / 256 |
| `sd-jwt-issue` | 4508 | 949 | Bloodoath 4.8x | 245 / 2198 | 14.2 / 421 |
| `sd-jwt-present` | 6231 | 1775 | Bloodoath 3.5x | 175 / 774 | 14.3 / 332 |
| `sd-jwt-verify` | 6443 | 1278 | Bloodoath 5.0x | 163 / 966 | 14.3 / 367 |
| `mdoc-issue` | 9413 | 1461 | Bloodoath 6.4x | 112 / 1149 | 14.2 / 513 |
| `mdoc-verify` | 6054 | 92.1 | Bloodoath 65.7x | 172 / 14901 | 14.0 / 356 |
| `jwt-vc-issue` | 6482 | 1130 | Bloodoath 5.7x | 172 / 1002 | 14.1 / 327 |
| `jwt-vc-verify` | 13294 | 1242 | Bloodoath 10.7x | 79.0 / 904 | 14.5 / 304 |
| `ldp-vc-issue` | 1354 | 403 | Bloodoath 3.4x | 796 / 4030 | 14.2 / 282 |
| `ldp-vc-verify` | 1809 | 258 | Bloodoath 7.0x | 595 / 6021 | 14.2 / 341 |
| `dcql-10` | 22596 | 2540 | Bloodoath 8.9x | 48.1 / 419 | 15.1 / 394 |
| `dcql-100` | 3838 | 258 | Bloodoath 14.9x | 284 / 6479 | 14.9 / 399 |
| `dcql-1000` | 363 | 25.5 | Bloodoath 14.2x | 3014 / 49329 | 21.6 / 486 |
| `pex-10` | 5918 | 421 | Bloodoath 14.1x | 181 / 2990 | 14.4 / 273 |
| `pex-100` | 621 | 19.8 | Bloodoath 31.4x | 1682 / 59508 | 15.7 / 390 |
| `pex-1000` | 60.4 | 0.262 | Bloodoath 230.6x | 16945 / 3819296 | 27.8 / 397 |
| `didcomm-v1-pack` | 9026 | 277 | Bloodoath 32.6x | 115 / 3864 | 13.8 / 283 |
| `didcomm-v1-pack-anonymous` | 14532 | 451 | Bloodoath 32.2x | 72.0 / 2301 | 14.0 / 289 |
| `anoncreds-prove` | 62.4 | 25.9 | Bloodoath 2.4x | 16258 / 38980 | 14.9 / 248 |
| `anoncreds-verify` | 79.0 | 27.0 | Bloodoath 2.9x | 12818 / 37464 | 14.7 / 242 |
| `anoncreds-verify-revocation` | 30.7 | 11.8 | Bloodoath 2.6x | 32930 / 85138 | 15.1 / 242 |

What is behind the largest differences, from processor profiles:

- `anoncreds-*`: Credo calls `anoncreds-rs`, a native Rust library. `hemoglobin` does the same arithmetic in Blood. Both sides
  work on the same request, credential and proofs, which that library made. The proof shows one attribute and compares another
  one. With revocation, it covers two credentials, and shows that one of them is not revoked.
- `mdoc-verify`: a third of Credo's time is `asn1js`, which parses the certificates.
- `pex-1000`: 62 percent of Credo's time is `@astronautlabs/jsonpath`, which parses and follows the paths of the definition. One
  selection takes 3.8 seconds, so a round measured only one.
- `did-key-resolve`: three quarters of Credo's time is Ed25519 arithmetic in JavaScript, from `@stablelib/ed25519`.
- `did-jwk-create`: mostly measures how a record is saved, because the key and the DID cost little. When nothing was written to a
  file, and Credo had only a `Map`, Credo was ahead with 9543 per second against 8980, measured with Blood 0.0.23.
- `didcomm-v1-pack*`: **this is not a comparison with Credo as people use it.** Credo's own key service for Node can't encrypt
  DIDComm v1 messages. Its users have Askar for that, which is native code. The test peer does it with `tweetnacl` in JavaScript
  instead, and that is half of the measured time.

Most rows got faster with Blood 0.0.25, `jwt-vc-verify` from 5049 to 13294. AnonCreds first got about 5 percent slower,
because the innermost loop was no longer inlined. The three rows above were measured again after a change of `hemoglobin`,
which had 37.1, 57.4 and 20.3 per second before: a proof no longer repeats a primality test, and needs fewer
multiplications.

In the rows that create keys, the memory of both sides grows with the number of keys, because they stay in memory.

## Whole flows over HTTP

The servers are those of the interop test, and the same small wallet drives both.

- `issue`: an offer, the token, a nonce and the credential, with OpenID4VCI 1.0. The credential is an SD-JWT VC.
- `present`: a request with DCQL, and the answer with two claims, with OpenID4VP 1.0 and `direct_post`.

The times are from the first request of a flow to its last answer. Both sides keep their records in one SQLite file, Credo with
its own `drizzle-storage` and `libsql`. The keys are in memory.

Measured on 2026-12-27 with a 13th Gen Intel(R) Core(TM) i7-1355U, Linux 7.3.6-17-omarchy, Blood 0.0.25 and Node 26.15.1: servers on core 4, 5, 6, 7, wallets on core 8, 9, 10, 11, 5 rounds with
5 seconds of warm-up and 10 seconds of measuring, 16 flows open at a time.

| Flow | Cores | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (ms) | CPU time per flow, Bloodoath / Credo (ms) |
| --- | --: | --: | --: | --- | --: | --: |
| `issue` | 1 | 154 | 71.7 | Bloodoath 2.1x | 117 / 247 | 6.38 / 13.7 |
| `issue` | 4 | 222 | 156 | Bloodoath 1.4x | 80.1 / 120 | 7.29 / 24.7 |
| `present` | 1 | 233 | 88.1 | Bloodoath 2.6x | 79.4 / 200 | 4.23 / 11.2 |
| `present` | 4 | 332 | 182 | Bloodoath 1.8x | 54.2 / 108 | 4.82 / 21.4 |

- On four cores, Credo is four processes that share the file, because Node runs JavaScript on one thread.
- Bloodoath is one process, and used 1.6 of the four cores, because its requests wait for the single SQLite connection. A server
  with several replicas uses PostgreSQL. [Below](#with-postgresql-and-openbao) are the numbers for that.
- With its records in the memory of each process, which no server could do in production, Credo issued 306 and presented 415 per
  second on four cores in an earlier measurement.
- Credo's SQLite storage has no column for the version of an offer. So it sends the credential in the form of an older draft, which
  the wallet accepts here. The alpha of 0.8 stores the version.

## Processor and memory

The same servers and flows, first without a request, then with the same number of flows per second on both sides, then with as many as
they can take. The common rate is half of what the slower side can do.

One process of Bloodoath against 4 of Credo, on 4 cores. The first process answers after 10.6 / 1769 ms.

| Load | Processor cores in use, Bloodoath / Credo | Memory, Bloodoath / Credo (MB) | Peak memory, Bloodoath / Credo (MB) | p95, Bloodoath / Credo (ms) |
| --- | --: | --: | --: | --: |
| Idle | 0.004 / 0.000 | 18.7 / 771 | 18.7 / 771 |  |
| `issue`, 77 per second | 0.489 / 1.85 | 40.0 / 914 | 40.1 / 971 | 19.7 / 36.9 |
| `issue`, as many as possible | 1.61 / 3.84 | 40.2 / 1015 | 40.3 / 1127 | 80.1 / 120 |
| `present`, 90 per second | 0.385 / 1.60 | 40.4 / 863 | 40.6 / 905 | 13.9 / 27.9 |
| `present`, as many as possible | 1.60 / 3.89 | 41.2 / 940 | 41.4 / 1000 | 54.2 / 108 |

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

Measured on 2026-12-27 with a 13th Gen Intel(R) Core(TM) i7-1355U, Linux 7.3.6-17-omarchy, Blood 0.0.25 and Node 26.15.1: servers on core 4, 5, 6, 7, wallets on core 8, 9, 10, 11, 5 rounds with
5 seconds of warm-up and 10 seconds of measuring, 64 flows open at a time. PostgreSQL 19.0 and OpenBao 2.7.4 ran on core 0, 1, 2, 3.

| Flow | Cores | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (ms) | CPU time per flow, Bloodoath / Credo (ms) | CPU time of PostgreSQL (ms) | CPU time of OpenBao (ms) |
| --- | --: | --: | --: | --- | --: | --: | --: | --: |
| `issue` | 1 | 219 | 52.8 | Bloodoath 4.2x | 332 / 1303 | 3.99 / 18.4 | 4.73 / 4.61 | 2.18 / 4.50 |
| `issue` | 4 | 364 | 119 | Bloodoath 3.1x | 207 / 602 | 4.95 / 32.5 | 5.77 / 6.42 | 2.65 / 5.75 |
| `present` | 1 | 361 | 97.1 | Bloodoath 3.7x | 207 / 763 | 2.46 / 9.96 | 2.84 / 2.84 | 0.635 / 1.13 |
| `present` | 4 | 639 | 252 | Bloodoath 2.5x | 128 / 299 | 3.24 / 15.4 | 3.97 / 4.56 | 0.827 / 1.35 |

One process of Bloodoath against 4 of Credo, on 4 cores. The first process answers after 58.6 / 2016 ms.

| Load | Processor cores in use, Bloodoath / Credo | Memory, Bloodoath / Credo (MB) | Peak memory, Bloodoath / Credo (MB) | p95, Bloodoath / Credo (ms) |
| --- | --: | --: | --: | --: |
| Idle | 0.004 / 0.001 | 15.1 / 773 | 15.1 / 773 |  |
| `issue`, 59 per second | 0.248 / 1.86 | 33.1 / 1040 | 34.4 / 1164 | 84.0 / 105 |
| `issue`, as many as possible | 1.82 / 3.87 | 36.4 / 1231 | 36.8 / 1375 | 207 / 602 |
| `present`, 126 per second | 0.321 / 2.03 | 34.0 / 965 | 34.9 / 1040 | 50.7 / 59.7 |
| `present`, as many as possible | 2.08 / 3.86 | 37.5 / 1072 | 37.9 / 1230 | 128 / 299 |

- Credo uses all of its cores. Bloodoath used 1.8 to 2.1 of the four, because it waited for the disk.
- At the same rate of `issue`, the disk decides the time of the slowest flows on both sides. The median was 56 ms for Bloodoath
  and 85 ms for Credo.
- PostgreSQL works about as much for one side as for the other. OpenBao works more for Credo, because Credo asks for the public
  key before each signature, to find the key service that has the key.
- OpenBao runs in its development mode, which keeps everything in memory.
- The demo has 12 workers and 10 connections for each replica, so it doesn't reach these numbers. `OATH_WORKERS` and
  `OATH_DB_CONNECTIONS` change that.

## What is not measured yet

- Issuing AnonCreds credentials, and making their keys.
- DIDComm v2.

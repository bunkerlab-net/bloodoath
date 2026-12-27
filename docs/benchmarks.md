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

Measured on 2026-12-26 with a 13th Gen Intel(R) Core(TM) i7-1355U, Linux 7.3.6-17-omarchy and Node 26.15.1: on core 2, 5 rounds with 2 seconds of
warm-up and 3 seconds of measuring. The `did-*` rows were measured again on 2026-12-27.

| Operation | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (µs) | Peak memory, Bloodoath / Credo (MB) |
| --- | --: | --: | --- | --: | --: |
| `did-key-create` | 5660 | 1900 | Bloodoath 3.0x | 207 / 621 | 42.0 / 325 |
| `did-key-resolve` | 25380 | 1858 | Bloodoath 13.7x | 40.9 / 546 | 14.2 / 240 |
| `did-jwk-create` | 6955 | 4417 | Bloodoath 1.6x | 171 / 269 | 43.4 / 366 |
| `did-jwk-resolve` | 531955 | 200532 | Bloodoath 2.7x | 1.94 / 5.02 | 37.4 / 479 |
| `did-peer-create` | 5661 | 1911 | Bloodoath 3.0x | 206 / 618 | 42.2 / 327 |
| `did-peer-resolve` | 25963 | 1876 | Bloodoath 13.8x | 40.0 / 542 | 14.0 / 245 |
| `sd-jwt-issue` | 4320 | 1012 | Bloodoath 4.3x | 249 / 1986 | 14.0 / 439 |
| `sd-jwt-present` | 6071 | 1890 | Bloodoath 3.2x | 174 / 644 | 14.1 / 316 |
| `sd-jwt-verify` | 6210 | 1347 | Bloodoath 4.6x | 166 / 836 | 14.1 / 352 |
| `mdoc-issue` | 8686 | 1583 | Bloodoath 5.5x | 119 / 950 | 14.1 / 477 |
| `mdoc-verify` | 5800 | 99.2 | Bloodoath 58.5x | 177 / 13891 | 14.0 / 422 |
| `jwt-vc-issue` | 3345 | 1171 | Bloodoath 2.9x | 331 / 916 | 14.0 / 306 |
| `jwt-vc-verify` | 5049 | 1291 | Bloodoath 3.9x | 204 / 824 | 13.9 / 283 |
| `ldp-vc-issue` | 1065 | 423 | Bloodoath 2.5x | 1016 / 3890 | 14.0 / 285 |
| `ldp-vc-verify` | 1374 | 275 | Bloodoath 5.0x | 763 / 5502 | 14.0 / 323 |
| `dcql-10` | 22490 | 2625 | Bloodoath 8.6x | 46.4 / 386 | 14.6 / 477 |
| `dcql-100` | 3825 | 271 | Bloodoath 14.1x | 279 / 6224 | 14.2 / 472 |
| `dcql-1000` | 369 | 26.7 | Bloodoath 13.8x | 2772 / 47289 | 20.9 / 483 |
| `pex-10` | 5861 | 447 | Bloodoath 13.1x | 177 / 2711 | 14.1 / 251 |
| `pex-100` | 619 | 21.1 | Bloodoath 29.3x | 1661 / 50586 | 15.0 / 379 |
| `pex-1000` | 61.4 | 0.275 | Bloodoath 223.5x | 16513 / 3639922 | 27.2 / 481 |
| `didcomm-v1-pack` | 8940 | 285 | Bloodoath 31.3x | 116 / 3741 | 13.5 / 268 |
| `didcomm-v1-pack-anonymous` | 14424 | 464 | Bloodoath 31.1x | 71.9 / 2187 | 13.5 / 266 |
| `anoncreds-prove` | 41.6 | 26.1 | Bloodoath 1.6x | 24314 / 38369 | 14.2 / 240 |
| `anoncreds-verify` | 61.1 | 27.1 | Bloodoath 2.3x | 16526 / 37305 | 14.0 / 225 |
| `anoncreds-verify-revocation` | 20.1 | 11.9 | Bloodoath 1.7x | 50136 / 84702 | 14.8 / 225 |

What is behind the largest differences, from processor profiles:

- `anoncreds-*`: Credo calls `anoncreds-rs`, a native Rust library. `hemoglobin` does the same arithmetic in Blood. Both sides
  work on the same request, credential and proofs, which that library made. The proof shows one attribute and compares another
  one. With revocation, it covers two credentials, and shows that one of them is not revoked.
- `mdoc-verify`: a third of Credo's time is `asn1js`, which parses the certificates.
- `pex-1000`: 62 percent of Credo's time is `@astronautlabs/jsonpath`, which parses and follows the paths of the definition. One
  selection takes 3.6 seconds, so a round measured only one.
- `did-key-resolve`: three quarters of Credo's time is Ed25519 arithmetic in JavaScript, from `@stablelib/ed25519`.
- `did-jwk-create`: mostly measures how a record is saved, because the key and the DID cost little. When nothing was written to a
  file, and Credo had only a `Map`, Credo was ahead with 9543 per second against 8980.
- `didcomm-v1-pack*`: **this is not a comparison with Credo as people use it.** Credo's own key service for Node can't encrypt
  DIDComm v1 messages. Its users have Askar for that, which is native code. The test peer does it with `tweetnacl` in JavaScript
  instead, and that is half of the measured time.

In the rows that create keys, the memory of both sides grows with the number of keys, because they stay in memory.

## Whole flows over HTTP

The servers are those of the interop test, and the same small wallet drives both.

- `issue`: an offer, the token, a nonce and the credential, with OpenID4VCI 1.0. The credential is an SD-JWT VC.
- `present`: a request with DCQL, and the answer with two claims, with OpenID4VP 1.0 and `direct_post`.

The times are from the first request of a flow to its last answer. Both sides keep their records in one SQLite file, Credo with
its own `drizzle-storage` and `libsql`. The keys are in memory.

Measured on 2026-12-26 with a 13th Gen Intel(R) Core(TM) i7-1355U, Linux 7.3.6-17-omarchy and Node 26.15.1: servers on core 4, 5, 6, 7, wallets on core 8, 9, 10, 11, 5 rounds with
5 seconds of warm-up and 10 seconds of measuring, 16 flows open at a time.

| Flow | Cores | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (ms) | CPU time per flow, Bloodoath / Credo (ms) |
| --- | --: | --: | --: | --- | --: | --: |
| `issue` | 1 | 144 | 75.9 | Bloodoath 1.9x | 125 / 235 | 6.86 / 13.0 |
| `issue` | 4 | 215 | 164 | Bloodoath 1.3x | 82.2 / 114 | 7.90 / 23.4 |
| `present` | 1 | 218 | 92.8 | Bloodoath 2.3x | 85.3 / 191 | 4.54 / 10.6 |
| `present` | 4 | 323 | 188 | Bloodoath 1.7x | 56.0 / 103 | 5.20 / 20.7 |

- On four cores, Credo is four processes that share the file, because Node runs JavaScript on one thread.
- Bloodoath is one process, and used 1.7 of the four cores, because its requests wait for the single SQLite connection. A server
  with several replicas uses PostgreSQL. [Below](#with-postgresql-and-openbao) are the numbers for that.
- With its records in the memory of each process, which no server could do in production, Credo issued 306 and presented 415 per
  second on four cores.
- Credo's SQLite storage has no column for the version of an offer. So it sends the credential in the form of an older draft, which
  the wallet accepts here. The alpha of 0.8 stores the version.

## Processor and memory

The same servers and flows, first without a request, then with the same number of flows per second on both sides, then with as many as
they can take. The common rate is half of what the slower side can do.

One process of Bloodoath against 4 of Credo, on 4 cores. The first process answers after 19.6 / 1657 ms.

| Load | Processor cores in use, Bloodoath / Credo | Memory, Bloodoath / Credo (MB) | Peak memory, Bloodoath / Credo (MB) | p95, Bloodoath / Credo (ms) |
| --- | --: | --: | --: | --: |
| Idle | 0.004 / 0.000 | 16.7 / 765 | 16.7 / 765 |  |
| `issue`, 82 per second | 0.564 / 1.83 | 37.5 / 911 | 37.6 / 973 | 19.8 / 34.7 |
| `issue`, as many as possible | 1.70 / 3.84 | 37.8 / 1027 | 37.8 / 1142 | 82.2 / 114 |
| `present`, 94 per second | 0.432 / 1.58 | 38.0 / 858 | 38.1 / 896 | 14.2 / 26.6 |
| `present`, as many as possible | 1.68 / 3.90 | 38.7 / 939 | 38.9 / 1006 | 56.0 / 103 |

- At the same rate, Bloodoath needs about 30 percent of the processor time that Credo needs, and 4 percent of its memory.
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

Measured on 2026-12-26 with a 13th Gen Intel(R) Core(TM) i7-1355U, Linux 7.3.6-17-omarchy and Node 26.15.1: servers on core 4, 5, 6, 7, wallets on core 8, 9, 10, 11, 5 rounds with
5 seconds of warm-up and 10 seconds of measuring, 64 flows open at a time. PostgreSQL 19.0 and OpenBao 2.7.4 ran on core 0, 1, 2, 3.

| Flow | Cores | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (ms) | CPU time per flow, Bloodoath / Credo (ms) | CPU time of PostgreSQL (ms) | CPU time of OpenBao (ms) |
| --- | --: | --: | --: | --- | --: | --: | --: | --: |
| `issue` | 1 | 193 | 51.8 | Bloodoath 3.7x | 378 / 1337 | 4.66 / 18.6 | 4.78 / 4.72 | 2.17 / 4.54 |
| `issue` | 4 | 379 | 119 | Bloodoath 3.2x | 200 / 606 | 5.87 / 32.5 | 5.90 / 6.45 | 2.70 / 5.71 |
| `present` | 1 | 310 | 97.2 | Bloodoath 3.2x | 247 / 758 | 2.94 / 9.99 | 2.84 / 2.88 | 0.637 / 1.09 |
| `present` | 4 | 638 | 250 | Bloodoath 2.5x | 127 / 305 | 3.82 / 15.5 | 4.05 / 4.53 | 0.835 / 1.34 |

One process of Bloodoath against 4 of Credo, on 4 cores. The first process answers after 63.6 / 2040 ms.

| Load | Processor cores in use, Bloodoath / Credo | Memory, Bloodoath / Credo (MB) | Peak memory, Bloodoath / Credo (MB) | p95, Bloodoath / Credo (ms) |
| --- | --: | --: | --: | --: |
| Idle | 0.004 / 0.002 | 17.0 / 772 | 17.0 / 773 |  |
| `issue`, 59 per second | 0.291 / 1.88 | 34.7 / 1058 | 36.0 / 1176 | 98.1 / 104 |
| `issue`, as many as possible | 2.21 / 3.86 | 39.0 / 1215 | 39.4 / 1367 | 200 / 606 |
| `present`, 125 per second | 0.375 / 2.02 | 35.4 / 975 | 36.1 / 1045 | 32.0 / 58.7 |
| `present`, as many as possible | 2.44 / 3.87 | 39.6 / 1064 | 40.0 / 1190 | 127 / 305 |

- Credo uses all of its cores. Bloodoath used 2.2 to 2.4 of the four, because it waited for the disk.
- At the same rate of `issue`, the disk decides the time of the slowest flows on both sides. The median was 57 ms for Bloodoath
  and 86 ms for Credo.
- PostgreSQL works about as much for one side as for the other. OpenBao works more for Credo, because Credo asks for the public
  key before each signature, to find the key service that has the key.
- OpenBao runs in its development mode, which keeps everything in memory.
- The demo has 12 workers and 10 connections for each replica, so it doesn't reach these numbers. `OATH_WORKERS` and
  `OATH_DB_CONNECTIONS` change that.

## What is not measured yet

- Issuing AnonCreds credentials, and making their keys.
- DIDComm v2.

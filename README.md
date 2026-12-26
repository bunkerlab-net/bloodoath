# Bloodoath

Trust in Blood.

Bloodoath is a library for applications that issue, hold and verify digital credentials. It is [Credo](https://github.com/digital-credential-frameworks/credo-ts) 0.7.5 with DIDComm v2 added, rewritten in [Blood](https://github.com/anomalyco/blood), with its keys in [OpenBao](https://openbao.org). The package that you add is called `oath`.

**Do not protect anything real with it.** Bloodoath is unfinished, and nobody has audited its cryptography or Blood's.

- `packages/` is the library. [Library and application](docs/architecture.md#library-and-application) says what it does and what is left to you.
- `demo/` is an application that uses it, with a server and a frontend.

## Develop

```sh
mise install
blood pkg fetch
blood check
blood lint
blood test
hk install --mise
```

`scripts/test-marrow.sh` also tests on PostgreSQL, and `scripts/test-spleen.sh` on OpenBao. Both need Docker.

`scripts/bench.sh --all` compares Bloodoath with Credo 0.7.5: the speed of single operations and of whole flows, and the processor and memory that both need. It needs Linux and an idle machine. [docs/benchmarks.md](docs/benchmarks.md) explains it and has the results.

## Run the demo

```sh
docker compose up --build --wait
```

Then open <http://localhost:8080>, or port 8080 of this machine from another device in your network. It runs two replicas behind a proxy, with PostgreSQL and OpenBao. Enter a name to get a
wallet, take a credential from Faber College, and show it to Acme. There is no login: a cookie opens the wallet, and it
travels over plain HTTP, so anybody in your network can read it. Use made-up data. `compose.yaml` says how to stop the demo and how to delete its data. `scripts/test-demo.sh` tests all of this, also what happens when a replica or OpenBao is lost.

For Kubernetes there is a chart in `deploy/helm/oath-demo`. `scripts/cluster-up.sh` makes a local Kind cluster with Istio
and OpenBao, and prints the Tilt command that runs the chart there. The chart knows OpenBao's Kubernetes login only: a
wrapped SecretID works once, so replicas can't share one. When Tilt is done, `scripts/test-cluster.sh` kills a replica under
load, freezes the database and OpenBao, and checks what a stranger's pod can reach.

## Read

- [Architecture](docs/architecture.md): the rules, and what each package owns
- [Credo's functions in Bloodoath](docs/parity.md): which function takes the place of which
- [Storage](packages/marrow/README.md)
- [Cryptography](packages/clot/README.md)

## License

[Apache License 2.0](LICENSE). [NOTICE](NOTICE) names the projects that Bloodoath builds on.

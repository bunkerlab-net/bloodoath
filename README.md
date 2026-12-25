# Oath

Trust in Blood.

Oath is a library for applications that issue, hold and verify digital credentials. It is [Credo](https://github.com/digital-credential-frameworks/credo-ts) 0.7.5 with DIDComm v2 added, rewritten in [Blood](https://github.com/anomalyco/blood), with its keys in [OpenBao](https://openbao.org).

**Do not protect anything real with it.** Oath is unfinished, and nobody has audited its cryptography or Blood's.

- `packages/` is the library. [Library and application](docs/architecture.md#library-and-application) says what it does and what is left to you.
- `demo/` is an application that uses it, with a server, passkeys and a frontend.

## Develop

```sh
mise install
blood pkg fetch
blood check
blood test
hk install --mise
```

`scripts/test-marrow.sh` also tests on PostgreSQL, and `scripts/test-spleen.sh` on OpenBao. Both need Docker.

`scripts/run-local.sh` runs the demo with OpenBao and SQLite at <http://localhost:8080>. So far it shows two buttons and
checks its own health: accounts and credentials come later. `oath-demo --help` lists the settings.

`scripts/cluster-up.sh` makes a local Kind cluster with Istio and OpenBao, and prints the Tilt command that runs three
replicas of the demo with PostgreSQL at <http://oath.localhost:8080>. `scripts/cluster-down.sh` removes it. The chart in
`deploy/helm/oath-demo` knows the Kubernetes login only: a wrapped SecretID works once, so replicas can't share one.

- [Architecture](docs/architecture.md): the rules, and what each package owns
- [Storage](packages/marrow/README.md)
- [Cryptography](packages/clot/README.md)

## License

[Apache License 2.0](LICENSE). [NOTICE](NOTICE) names the projects that Oath builds on.

# Oath

Trust in Blood.

Oath issues, holds and verifies digital credentials. It is [Credo](https://github.com/digital-credential-frameworks/credo-ts) 0.7.5, rewritten in [Blood](https://github.com/anomalyco/blood), with its keys in [OpenBao](https://openbao.org).

**Do not protect anything real with it.** Oath is unfinished, and nobody has audited its cryptography or Blood's.

## Develop

```sh
mise install
blood pkg fetch
blood check
blood test
hk install --mise
```

`scripts/test-marrow.sh` also tests on PostgreSQL and needs Docker.

- [Architecture](docs/architecture.md): the rules, and what each package owns
- [Storage](packages/marrow/README.md)
- [Cryptography](packages/clot/README.md)

## License

[Apache License 2.0](LICENSE). [NOTICE](NOTICE) names the projects that Oath builds on.

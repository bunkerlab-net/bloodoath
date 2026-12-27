# Bloodoath

Trust in Blood.

Bloodoath is a library for applications that issue, hold and verify digital credentials. It is [Credo](https://github.com/digital-credential-frameworks/credo-ts) 0.7.5 with DIDComm v2 added, rewritten in [Blood](https://github.com/anomalyco/blood), with its keys in [OpenBao](https://openbao.org). The package that you add is called `oath`.

**Do not protect anything real with it.** Bloodoath is unfinished, and nobody has audited its cryptography or Blood's.

- `packages/` is the library. [Library and application](docs/architecture.md#library-and-application) says what it does and what is left to you.
- `demo/` is an application that uses it, with a server and a frontend. `demo/hello` is the smallest one.

## Hello World

A college issues a degree, a student shows a part of it, and an employer checks that part. You need
[mise](https://mise.jdx.dev), activated in your shell, which installs Blood, and Clang.

```sh
git clone https://github.com/bunkerlab-net/bloodoath
cd bloodoath
mise trust && mise install
blood run hello.main
```

```text
valid: true
the employer sees: {"vct":"https://college.example/degree", ... ,"degree":"Biology"}
```

The degree also has the name of the student, which the employer does not see. This is the part of
[`demo/hello/src/main.blood`](demo/hello/src/main.blood) that does it:

```blood
// The college signs. The student can hold back each claim that is named in `_sd`.
let degree = serum.sign(college, serum.SignOptions {
    payload: std.json.Value.parse(r#"{"vct": "https://college.example/degree", "name": "Ann", "degree": "Biology"}"#)?,
    frame: .Some(std.json.Value.parse(r#"{"_sd": ["name", "degree"]}"#)?),
    issuer: .Did { did_url: issuer }, holder: .Some(.Did { did_url: holder }), now_ms: plasma.now_ms(),
})?

// The student shows the degree, and not the name.
let shown = degree.present(student, serum.PresentOptions {
    disclose: .Paths([[receptor.Step.Key("degree")]]),
    verifier: .Some(serum.Audience { audience: EMPLOYER, nonce: NONCE, issued_at_ms: plasma.now_ms() }),
})?

// The employer checks the signatures of both, and who the degree is for.
let checked = serum.verify(plasma.Tenant.root(), shown, serum.VerifyOptions {
    moment: capsid.Moment { now_ms: plasma.now_ms() },
    key_binding: .Some(serum.Expected { audience: EMPLOYER, nonce: NONCE }),
})?
```

The rest of the file creates the two DIDs and chooses where records and keys are. Here that is memory, so it needs no
database and no OpenBao.

### In your own project

Clone Bloodoath into your workspace, and start with a copy of the example:

```sh
mkdir my-agent && cd my-agent
mise use github:anomalyco/blood@0.0.25
git clone https://github.com/bunkerlab-net/bloodoath
cp -R bloodoath/demo/hello app
```

Add a file `workspace.blood`:

```blood
Workspace {
    members: ["app", "bloodoath/packages/*"]
    toolchain: "0.0.25"
    grants: [
        Grant { via: ["sql.pg", "pg"], caps: [.Clock, .Fs, .Net, .Random] }
        Grant { via: ["sql.sqlite", "bsqlite"], caps: [.Clock, .Fs, .Stdio] }
        Grant { via: ["http", "schedule"], caps: [.Clock] }
    ]
}
```

```sh
blood pkg lock
blood run hello.main
```

`blood pkg add` can't fetch Bloodoath: this repository names its commits with SHA-256, and Blood 0.0.25 only knows SHA-1.

### Next

| You want to | Read |
| --- | --- |
| Keep records in PostgreSQL | [Storage](packages/marrow/README.md#the-schema-in-postgresql), also for the rights that the database user needs |
| Keep keys in OpenBao | [Keys](packages/spleen/README.md) |
| Answer wallets and other agents over HTTP | [What an application calls](packages/oath/README.md) |
| Issue, receive and request credentials with OpenID4VCI and OpenID4VP | [`vein`](packages/vein/README.md) |
| Connect, issue and mediate with DIDComm | [`nerve`](packages/nerve/README.md) |
| Find a function that you know from Credo | [Credo's functions in Bloodoath](docs/parity.md) |
| See all of it work together | [The demo](#run-the-demo) |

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

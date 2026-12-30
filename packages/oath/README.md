# oath

What an application calls. It joins the other packages: settings, requests, background work and health. Everything that
a person starts, such as offering a credential, is a function of the package that does it.

Nobody has audited this library. Don't protect anything real with it yet.

## Use

```blood
let config = oath.Config.at("https://example.com")

oath.migrate()?                              // once, before serving
oath.answer(config, call)                    // for each request, on a worker thread
oath.work(config, .Quick)?                   // in four loops on each replica
oath.work(config, .Long)?                    // in one more loop on each replica
oath.sweep()?                                // once a minute
oath.examine()                               // every few seconds, for the probes
```

| Function | What the application does with it |
| --- | --- |
| `answer(config, call)` | Sends the `Reply`. `.None` means that the path is not one of ours. Stop reading a body at `oath.MAX_BODY`, and pass on the headers in `oath.HEADERS` |
| `work(config, lane)` | Calls it again at once after `true`, and after a second or two after `false`. Long jobs have a lane of their own, so that messages don't wait for them |
| `sweep()` | Calls it again at once until it returns 0 |
| `examine()` | Tells the probes. A replica that is not ready gets no requests. It also renews the token of OpenBao |

### How long a thread is busy

Requests and messages can name servers of strangers, for example with a `did:web`, and we wait for those servers.

- `config.request_limit_ms` is the time for all calls to other servers that one request causes, 20 seconds by default.
  After that, each call fails at once as if nobody could reach the server. The database and OpenBao are not in it, and
  neither is the wait for a mediator of ours to take a new key (`config.didcomm.mediator_wait_ms`).
- So a few strangers can keep a few threads busy. Give `answer` worker threads of its own, apart from those for the
  application's other pages.
- `config.errand_limit_ms` is the same for one errand of the lane `Quick`. An errand of the lane `Long` has 14 minutes.
- `nerve.Socket` and the functions that a person starts have no limit but that of each call. Call `cannula.Budget.begin(ms)`
  before them and `cannula.Budget.end()` after them to set one.

### How many loops

Run four loops for `Quick` and one for `Long` on each replica. Loops and replicas share the work by themselves: an errand
goes to one of them, and an errand for a receiver that another loop is busy with is passed over. So one slow receiver
keeps one loop busy for up to `errand_limit_ms` at a time, delays its own messages, and nobody else's. Four slow
receivers at the same moment keep four loops busy. Run more loops if `Quick` errands wait although the receivers are well.

If strangers can have a tenant, set `config.errands_per_tenant` to less than the number of all loops. Then one of them can't
occupy every loop with slow receivers of their own. Somebody with many tenants still can, so limit those too. Set
`config.didcomm.max_connections` as well: anybody can start a connection with a public DID or an invitation for many.

Messages for one connection go out in their order. If one fails, the next ones for this connection wait until it was
sent, or given up after six attempts in 13 minutes.

An errand that failed for good counts in `examine().lost_errands` for 7 days. Then `sweep` deletes it.

`demo/heart` is an application that does all of this.

## Paths

| Path below `public_url` | What |
| --- | --- |
| `/oid4vci/...` | Issuers. Change it with `config.issuer.base_url` |
| `/.well-known/openid-credential-issuer/...`, `/.well-known/oauth-authorization-server/...` | The metadata of issuers. These are at the root of the host, also if `public_url` has a path |
| `/oid4vp/...` | Verifiers. Change it with `config.verifier.base_url` |
| `/didcomm` | `POST` for DIDComm messages. For WebSockets, open a `nerve.Socket` for each, and add their `wss://` URL to `config.didcomm.wire.endpoints` |
| `/tails/<hash>` | Tails files. Give `config.tails_url()` to `antibody.register_revocation_registry` |

The files of `did:webvh` DIDs, and the AnonCreds objects beside them, are wherever their DID says. So pass every `GET`
of the host to `answer` that nothing else answers.

## Layers

These functions need `oath.Body`. From the outside to the inside:

| Service | Layer |
| --- | --- |
| `tls.Tls`, `crypto.Crypto` | `tls.Unaudited` and `crypto.Unaudited`, which are Blood's own, or those of AWS-LC in Blood's packages `tls.awslc` and `crypto.awslc`. Provide them once in `main`, because a TLS connection works only inside of the `provide` that it began in |
| `sql.Db` | `sql.pg.Pooled(pool)`, or `sql.sqlite.Open(path)` for one replica with SQLite, as [`ventricle`](../ventricle/README.md) describes |
| `std.Log` | The application's |
| `cannula.Cannula` | `Cannula.Live(config)`. It reaches no private address unless told to |
| `spleen.Keys`, `spleen.Access` | `Keys.Bao(config)` |
| `cannula.Budget`, `cannula.Cannula` | `Cannula.Budgeted()`. Provide it anew for each request and each errand, or once for each thread. It holds the time that is left. It has to be inside of `Keys.Bao`, and outside of everything below, because a layer keeps the `Cannula` that it was provided with |
| `genome.Resolvers`, `genome.Registrars` | `Resolvers.Builtin(config)`, `Registrars.Builtin()` |
| `antibody.Registries` | `Registries.WebVh()` |
| `serum.TypeMetadata` | `TypeMetadata.Https()` |
| `tissue.Contexts` | `Contexts.Bundled()`, and `Contexts.Remote()` inside of it to load others |
| `tissue.Grafts` | `Grafts.Nothing()` |
| `vein.Trusts` | `Trusts.Unset()`, `Trusts.Certificates(roots)`, or the application's own. With `Unset`, a verifier accepts a credential of any DID, as Credo does, so look at the issuer |
| `vein.vp.Vetting` | `Vetting.Nothing()`, or the application's own |
| `vein.vci.Issuing` | The application's own, which makes the credentials. `Issuing.Nothing()` for an application that issues none |
| `vein.vci.Authorizing` | `Authorizing.Nothing()`, or the application's own |
| `vein.vci.Approving` | `Approving.Everything()`, or the application's own |
| `nerve.Choices` | `Choices.Settings()`, or the application's own, which decides about credentials and proofs over DIDComm |
| `synapse.Handlers` | `Handlers.Nothing()`, and one layer inside of it for each DIDComm protocol of the application's own. `config.didcomm.spoken` turns on those of `nerve` |

An application adds a DID method, a registry or a protocol with a layer that asks the one around it for everything else.
`src/oath_tests.blood` has the whole list in the order that compiles.

# oath

What an application calls. It joins the other packages: settings, requests, background work and health. Everything that
a person starts, such as offering a credential, is a function of the package that does it.

Nobody has audited this library. Don't protect anything real with it yet.

## Use

```blood
let config = oath.Config.at("https://example.com")

oath.migrate()?                              // once, before serving
oath.answer(config, call)                    // for each request, on a worker thread
oath.work(config, .Quick)?                   // in a loop on each replica
oath.work(config, .Long)?                    // in another loop on each replica
oath.sweep()?                                // once a minute
oath.examine()                               // every few seconds, for the probes
```

| Function | What the application does with it |
| --- | --- |
| `answer(config, call)` | Sends the `Reply`. `.None` means that the path is not one of ours. Stop reading a body at `oath.MAX_BODY`, and pass on the headers in `oath.HEADERS` |
| `work(config, lane)` | Calls it again at once after `true`, and after a second or two after `false`. Long jobs have a lane of their own, so that messages don't wait for them |
| `sweep()` | Calls it again at once until it returns 0 |
| `examine()` | Tells the probes. A replica that is not ready gets no requests. It also renews the token of OpenBao |

`demo/heart` is an application that does all of this.

## Paths

| Path below `public_url` | What |
| --- | --- |
| `/oid4vci/...` | Issuers. Change it with `config.issuer.base_url` |
| `/.well-known/openid-credential-issuer/...`, `/.well-known/oauth-authorization-server/...` | The metadata of issuers. These are at the root of the host, also if `public_url` has a path |
| `/oid4vp/...` | Verifiers. Change it with `config.verifier.base_url` |
| `/didcomm` | `POST` for DIDComm messages. For WebSockets, open a `nerve.Socket` for each |
| `/tails/<hash>` | Tails files. Give `config.tails_url()` to `antibody.register_revocation_registry` |

The files of `did:webvh` DIDs, and the AnonCreds objects beside them, are wherever their DID says. So pass every `GET`
of the host to `answer` that nothing else answers.

## Layers

These functions need `oath.Body`. From the outside to the inside:

| Service | Layer |
| --- | --- |
| `sql.Db` | `sql.pg.Pooled(pool)`, or `sql.sqlite.Open(path)` for one replica |
| `std.Log` | The application's |
| `cannula.Cannula` | `Cannula.Live(config)`. It reaches no private address unless told to |
| `spleen.Keys`, `spleen.Access` | `Keys.Bao(config)` |
| `genome.Resolvers`, `genome.Registrars` | `Resolvers.Builtin(config)`, `Registrars.Builtin()` |
| `antibody.Registries` | `Registries.WebVh()` |
| `serum.TypeMetadata` | `TypeMetadata.Https()` |
| `tissue.Contexts` | `Contexts.Bundled()`, and `Contexts.Remote()` inside of it to load others |
| `tissue.Grafts` | `Grafts.Nothing()` |
| `vein.Trusts` | `Trusts.Unset()`, `Trusts.Certificates(roots)`, or the application's own |
| `vein.vp.Vetting` | `Vetting.Nothing()`, or the application's own |
| `vein.vci.Issuing` | The application's own, which makes the credentials. `Issuing.Nothing()` for an application that issues none |
| `vein.vci.Authorizing` | `Authorizing.Nothing()`, or the application's own |
| `vein.vci.Approving` | `Approving.Everything()`, or the application's own |
| `nerve.Choices` | `Choices.Settings()`, or the application's own, which decides about credentials and proofs over DIDComm |
| `synapse.Handlers` | `Handlers.Nothing()`, and one layer inside of it for each DIDComm protocol of the application's own. `config.didcomm.spoken` turns on those of `nerve` |

An application adds a DID method, a registry or a protocol with a layer that asks the one around it for everything else.
`src/oath_tests.blood` has the whole list in the order that compiles.

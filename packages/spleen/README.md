# spleen

Keys, and the operations with them. OpenBao holds every key. It replaces Credo's key management backends (`kms`, and the
key services of Node and Askar).

```blood
let config = spleen.Config {
    url: "https://openbao.example:8200",
    login: spleen.Login.kubernetes("oath", "/var/run/secrets/openbao/token"),
}
provide { tls.Unaudited, cannula.Cannula.Live(cannula.Config {}), spleen.Keys.Bao(config) } {
    let (key, public) = spleen.Keys.create(tenant, .None, .P256, .Sign)?
    let signature = spleen.Keys.sign(tenant, key, .ES256, "message")?
}
```

The layer needs `cannula.Cannula` and `std.Log`, and the clock, files and random bytes of the system. If OpenBao's
certificate comes from a private authority, name that in `cannula.Config.authorities`.

## Functions

| Function | Does |
| --- | --- |
| `Keys.create`, `import`, `import_shared` | Make a key, or take one |
| `Keys.public` | The public half, without reading the private one |
| `Keys.sign`, `agree`, `encrypt`, `decrypt` | Use a key |
| `Keys.keep`, `reveal` | Store a secret that only its owner understands, and give it back |
| `Keys.delete` | Delete a key |
| `Keys.discard` | Delete a key after the step that made it failed. If that fails too, the log says which key stays |
| `Keys.clear` | Delete all keys of a tenant. Call it before `marrow.tenant.delete` |
| `Access.is_ready` | Whether there is a valid token, for the readiness check |
| `Access.is_reachable` | Whether OpenBao answers and is not sealed |
| `Keys.Bao(config)` | The layer for both services. It fails with `BadConfig` |
| `Login.kubernetes`, `Login.app_role` | The two logins at their usual mounts. Build the variant yourself for another one |
| `place`, `shape_of`, `refer` | Where a key goes, what it is, and its reference |

For tests of other packages, `vial.Keys.Memory()` keeps keys in memory.

A `Fault` and a log line have our own words, and at most a status number. They never have a token, a key, a text of the
caller or a text of OpenBao.

## Where a key is

| Key | Engine | Path |
| --- | --- | --- |
| Ed25519, P-256, P-384, P-521 and RSA, for `Sign` | transit | `oath-transit/keys/<tenant>.<id>.k` |
| Everything else | KV version 2 | `oath-kv/data/<tenant>/<id>` |
| An empty entry for each key in transit, which is also the claim on an id that a caller chose | KV version 2 | `oath-kv/data/<tenant>/<id>.t` |

A key in transit never leaves OpenBao. A key in KV is read for one operation and wiped. Its purpose is stored together
with it and checked at each use, whatever the caller says.

Nothing is cached, and that includes public keys. So most operations are one call to OpenBao. These need more:

- `create` in transit: 2, or 3 with an id of the caller. `import` to transit: 3, or 4 with such an id.
- `create`, `import` and `keep` in KV: 2.
- `delete`: 2 in KV, and 6 in transit.
- `clear`: 2, and for each key one more than `delete`.

Of any number of callers who create one id at the same time, one gets the key, and the others get `Duplicate`. OpenBao's
transit engine doesn't promise that, so the claim in KV decides. If a replica dies between the claim and the key, the id
is free again after a minute.

## Set up OpenBao

The application's administrator does this once. `scripts/test-spleen.sh` runs these same blocks.

The engines, and a policy that allows only what Bloodoath does. `export` and `backup` would let a private key out, so they are
denied by name too, in case that another policy allows them.

```sh
bao secrets enable -path=oath-transit transit
bao secrets enable -path=oath-kv -version=2 kv
bao policy write oath - <<'POLICY'
path "oath-transit/keys/+" { capabilities = ["create", "read", "update", "delete"] }
path "oath-transit/keys/+/config" { capabilities = ["create", "update"] }
path "oath-transit/keys/+/import" { capabilities = ["create", "update"] }
path "oath-transit/sign/*" { capabilities = ["create", "update"] }
path "oath-transit/wrapping_key" { capabilities = ["read"] }
path "oath-transit/export/*" { capabilities = ["deny"] }
path "oath-transit/backup/*" { capabilities = ["deny"] }
path "oath-kv/data/*" { capabilities = ["create", "read", "update"] }
path "oath-kv/metadata/*" { capabilities = ["create", "read", "update", "delete"] }
path "oath-kv/metadata/+/" { capabilities = ["list"] }
POLICY
```

For Kubernetes, a role that only the service account `oath` in the namespace `oath` can use:

```sh
bao auth enable kubernetes
bao write auth/kubernetes/role/oath \
    bound_service_account_names=oath bound_service_account_namespaces=oath audience=openbao \
    token_policies=oath token_no_default_policy=true token_type=batch token_ttl=10m token_max_ttl=10m
```

OpenBao asks the cluster about each token (TokenReview). If OpenBao runs in the same cluster, it does so as its own
service account, which needs the role `system:auth-delegator`:

```console
$ bao write auth/kubernetes/config kubernetes_host=https://kubernetes.default.svc
```

Elsewhere, OpenBao needs the cluster's certificate authority in `kubernetes_ca_cert`, `disable_local_ca_jwt=true`, and in
`token_reviewer_jwt` the token of a service account with that role. Without `token_reviewer_jwt` it would ask with Bloodoath's
token, which Kubernetes refuses because its audience is `openbao` only. That token in OpenBao lives long, so prefer an
OpenBao inside of the cluster, or the AppRole.

Mount a projected service account token with the audience `openbao` and `expirationSeconds: 600`. Kubernetes renews the
file.

Anywhere else, an AppRole:

```sh
bao auth enable approle
bao write auth/approle/role/oath \
    bind_secret_id=true secret_id_ttl=1h secret_id_num_uses=0 \
    token_policies=oath token_no_default_policy=true token_type=batch token_ttl=10m token_max_ttl=10m
```

Whoever deploys Bloodoath writes a wrapped SecretID into the file, at the start and then at least every 50 minutes:

```console
$ bao write -f -wrap-ttl=15m -field=wrapping_token auth/approle/role/oath/secret-id > /run/oath/wrapped-secret-id
```

- Keep `-wrap-ttl` above 7 minutes. Bloodoath looks at the file when it logs in, which it does at least every 7 minutes.
- Each replica needs a file of its own, because a wrapped SecretID can be unwrapped once.
- If the log says that OpenBao refused a wrapped SecretID that was new, somebody else may have unwrapped it. Treat that
  as a theft, and destroy the SecretIDs of the role.

There is no setting for a token, on purpose.

## How long things live

| What | How long |
| --- | --- |
| Token | 10 minutes. Bloodoath logs in again after two thirds of that, and at once if OpenBao refuses it |
| SecretID in memory | Until the file has a new one or OpenBao refuses it, so for an hour at most |
| Wrapped SecretID | 15 minutes, or until Bloodoath unwraps it |
| Service account token | 10 minutes. Bloodoath reads the file at each login and keeps nothing |

All threads share the token. One of them logs in, and the others go on with the old token while it is valid. After a
login that failed, nobody tries again for 5 seconds, and calls without a valid token fail with `Unavailable`.

The package starts no thread. `Access.is_ready` renews the token when that is due, so an application that asks every few
seconds keeps its token fresh and recovers by itself. Ask on every replica also when no request comes. A call that logs in
can take up to 10 seconds, and other calls only look at the clock.

## Not supported

- Credo's `verify`, and encryption to somebody else's public key. They need no private key, so `clot` does them.
- Credo's key derivation inside of the key service. `agree` returns the raw shared secret, and `clot` derives the key.
- Ed448 and ML-DSA keys, and RSA keys of other sizes than 2048, 3072 and 4096 bits.
- Keys that OpenBao should rotate. A new key gets a new id, because the id stands in DID documents and records.
- Namespaces of OpenBao, and other names for the two engines.
- Secrets of more than 512 KiB.

## Known weaknesses

- `is_ready` doesn't notice that OpenBao is gone or sealed while the token is valid, which can be for 10 minutes. Ask
  `is_reachable` too.
- A call that times out may still have made its key. With an id of the caller, the next `create` then gives `Duplicate`.
  With a random id, an unused key stays in OpenBao until `clear` deletes it.
- A caller who asks transit for a signature with an algorithm of another key gets `Unsupported`, but OpenBao has made a
  signature that nobody sees.
- `cannula` opens a connection for each call, and does not wipe every copy of a request header, so parts of a token can
  stay in freed memory until its lease is over.
- Bloodoath doesn't check who wrapped the SecretID (`sys/wrapping/lookup`).

## Tests

`blood test packages/spleen` needs no server and says nothing about the real one. `scripts/test-spleen.sh` starts OpenBao
in Docker and runs all tests against it. It fails if fewer tests than expected used the server.

Credo's own tests of its key services (`NodeKeyManagementService.test.ts`, `AskarKeyManagementService.test.ts`,
`KeyManagementApi.test.ts`) have their cases in `live_tests.blood`, except these:

- `verify`, HPKE, ECDH-ES and DIDComm envelopes are tested in `clot`, and `randomBytes` is `std`'s.
- The choice between several backends and its config. There is one backend, chosen by the layer that is provided.
- Invalid input for `createKey` and others, such as an unknown `kty`. Those values don't exist as types here.
- PS512 with a key below 4096 bits, and HS512 with a key below 512 bits. `Keys.sign` follows `clot`, which allows both.
- What Askar can't do, such as RSA and P-521. OpenBao can.

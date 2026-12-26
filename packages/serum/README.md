# serum

SD-JWT (RFC 9901), SD-JWT VC with type metadata, token status lists, and the revocation of X.509 certificates. It does
what `modules/sd-jwt-vc` and `modules/token-status-list` of Credo 0.7.5 do, with `@sd-jwt/core` 0.21.1 and
`@owf/token-status-list` below them, and Credo's `X509RevocationService`.

The cryptography is not audited. Don't protect anything real with it yet.

## Issue, store, present, verify

```blood
let credential = serum.sign(tenant, serum.SignOptions {
    payload, issuer: .Did { did_url }, holder: .Some(.Did { did_url: holder_did_url }), frame: .Some(frame), now_ms,
})?
let record = marrow.record.create(tenant, plasma.new_id()?, serum.SdJwtVcRecord.new([(credential, .None)], .None)?)?

let copy = serum.use_instance(tenant, record.id, .NewOrFirst)?
let shown = copy.credential.present(tenant, serum.PresentOptions { disclose: .Paths(paths), verifier: .Some(audience), key: copy.key })?

let checked = serum.verify(tenant, shown, serum.VerifyOptions { moment, trusted, key_binding: .Some(expected) })?
if checked.is_valid() { .. }
```

- `sign`, `SdJwtVc.parse`, `SdJwtVc.present`, `verify`. `VerificationResult` has Credo's names for the single checks, and
  `Verification.error` says what was wrong. `verify` itself fails only if the database does.
- `SdJwtVcRecord.new`, `first`, `describe`, `can_use`, and `use_instance`, which gives each new copy to one request only.
- `SdJwtVc.describe` and `SdJwtVcRecord.describe` make a `receptor.Credential`. For a presentation, check the key
  binding first: `holder_bound` only says that there is one.
- `read_holder`, `holder_key`: whom a payload is bound to by `cnf`, and with which key.

A frame is Credo's `IDisclosureFrame`, for example `{"_sd": ["name"], "address": {"_sd": ["city"], "_sd_decoy": 2}}`.

`trusted: .None` accepts every DID and no certificate, as Credo does. An empty list accepts nobody.

## Generic SD-JWT

For other credentials that are SD-JWTs, with any `typ` and header.

- `issue(tenant, signatory, Draft)`, `bind_key`, `sign_token`, `Signatory.new`, and `Signatory.of_service` for a public key that the key service returned
- `SdJwt.parse` applies all rules about digests and disclosures. `claims` is the processed payload, `places` says where
  each disclosure is.
- `SdJwt.disclose`, `choose`, `disclosed_paths`, `without_key_binding`. A `Choice` is all, some paths, or Credo's frame.
- `Token.check_signature`, `SdJwt.check_key_binding`, `time_fault`. The caller must call them: `parse` checks no
  signature and no time.

Limits: 1 MiB for a token, 5,000 disclosures, 32 levels in one JSON text and 64 with disclosures inside of each other,
20,000 values in one JSON text, 8 MiB for the paths of all claims together.

## Type metadata

`fetch_type_metadata(vct, integrity, options)` works without a credential, and `SdJwtVc.fetch_type_metadata` with one. The
service `TypeMetadata` finds documents. `TypeMetadata.Https()` asks the `vct` itself, then `/.well-known/vct`. An
application that knows other names puts its own layer above it, and must check the integrity of what it finds.

## Status lists

- `StatusList.new`, `get`, `set`, `compress`, `decompress`, which stops at 16 MiB
- `create_status_list`, `update_status_list`, for a JWT or a CWT. A DID can only sign a JWT, as in Credo.
- `fetch_status_list`, `StatusToken.parse`, `check_signature`, `check_claims`, `status_list`
- `mdoc_status(query, check)` answers `capsid`, for status lists and for the identifier lists of ISO 18013-5:

  ```blood
  response.verify(transcript, trust, moment, { query => serum.mdoc_status(query, serum.RevocationCheck {})? })?
  ```

A list that was verified is kept in `marrow`'s cache until its `ttl` or `exp`, at most for a day. A list without `ttl` is
not kept. All tenants share the cache, so a list from it is verified again, with the trust of whoever asks.

Whoever publishes a list stores the token with `marrow.record` and changes it with `save`. Otherwise, two replicas could
start from the same token, and one revocation would be lost.

## Revocation of certificates

`validate_chain` checks a chain and that nothing in it was revoked, `check_line` does the second part only, and `standing`
gives the answer for one certificate. `fetch_revocation_list` reads one list. `RevocationCheck` has Credo's options with
its documented defaults: `SoftFail`, the full chain, 5 seconds, and an hour in the cache.

With `SoftFail`, a list that can't be fetched is no reason to refuse. Somebody who controls the verifier's network can
therefore hide a revocation. Use `Require` where that matters.

## What Credo 0.7.5 accepts and this refuses

Each has a test. The names are those of the fixes in Credo's 0.8.0 alpha.

| Fix | What is refused |
|---|---|
| `sd-jwt-vc-non-disclosable-claims` | A credential in which `iss`, `nbf`, `exp`, `cnf`, `vct`, `vct#integrity` or `status`, or a part of them, can be held back |
| `sd-jwt-vc-status-list-absolute-kid` | A status list whose `iss` is trusted and whose `kid` is a key of another DID |
| `core-sd-jwt-0-23-1` | Type metadata about another `vct` than the one that was asked for |
| `x509-revocation-default` | An issuer or list signer with a revoked certificate. 0.7.5 looks only if told |
| `sd-jwt-vc-holder-key-id` | Presenting or storing a credential with `cnf.jwk` without saying where the holder's key is. 0.7.5 guesses it from the credential, so an issuer could bind a credential to another key of the holder |

One thing is accepted that 0.7.5 refuses: a `cnf.kid` whose key is in `authentication` of the holder's DID document. A key
in `assertionMethod`, which 0.7.5 wants, still works.

Other differences:

- Salts have 128 bits, as RFC 9901 recommends.
- Status lists come from `https` addresses only, as in the alpha.
- The `typ` of a status list must be right, so that another token of the same key can't pass for a list.
- A presentation can't be reduced to fewer claims, because its key binding would not fit any more.
- `Expected.max_age_s` limits the age of a key binding. The default is no limit, as in Credo.

## Not supported

- Issuers with JWT VC issuer metadata (`/.well-known/jwt-vc-issuer`). Credo has only DIDs and `x5c`.
- Status lists in a `COSE_Mac0`, and status mechanisms other than `status_list` for SD-JWT VCs. As in Credo, another one
  is not looked at.
- The JSON serialization of SD-JWTs (RFC 9901, section 8), which Credo doesn't have either.
- Revocation lists that an authority other than the issuer signs (indirect CRLs), and OCSP.

## Known weaknesses

- Decoys in an array stand after the real elements, as in the library that Credo uses. Whoever sees the token can guess
  that the last ones are decoys.
- An issuer learns from requests for its status list that somebody checks a credential, if it uses a list for few people.

## Tests

`testdata/` has the examples of RFC 9901, those of the status list draft (version 12), the cases of `@sd-jwt/core`, and
Credo's fixtures. `NOTICE` says where each file comes from. The issuer's and holder's keys are Credo's, so signatures of
Ed25519 are compared byte for byte.

`SdJwtVcService.test.ts`, `sdJwtVc.test.ts`, `SdJwtVcRecord.test.ts` and `TokenStatusListService.test.ts` are ported, several
cases in one test. These are left out:

| Case | Why |
|---|---|
| "the generic callback takes precedence over the deprecated x509 callback", "falls back to the deprecated x509 callback .." | There are no callbacks. The caller passes `trusted` |
| "throws error for unsupported format", "throws error when key has no algorithm", "throws error when updating with invalid token type" | The types don't allow it |
| `fetchTokenStatusList`: "method exists and can be invoked", "type inference works" | They test TypeScript |
| "Fetch type metadata with custom resolver ..", seven cases | One test shows that an application's layer is asked first, also for extended types. The other cases test how Credo passes options to the callback |
| `SdJwtVcModule.test.ts` | There is no dependency injection |

A verifier needs 0.3 to 0.4 ms for a presentation with 100 disclosures and a key binding, with P-256 and without a
network, on the development machine:

```sh
blood test packages/serum/src/timing_tests.blood --release --show-output
```

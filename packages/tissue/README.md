# tissue

W3C Verifiable Credentials 1.1 and 2.0 and their presentations, in every format that Credo has, and Data Integrity proofs.
It does what `modules/vc` and `modules/w3c-di` of Credo 0.7.5 do, with `ecdsa-jcs-2019` and the security fixes of the
0.8.0 alpha.

The cryptography is not audited. Don't protect anything real with it yet.

| Format | Data model | Secured with |
|---|---|---|
| `jwt_vc`, `jwt_vp` | 1.1 | JWT with the claim `vc` or `vp` |
| `ldp_vc`, `ldp_vp` | 1.1 | `Ed25519Signature2018`, `Ed25519Signature2020` |
| `vc+jwt`, `vp+jwt` | 2.0 | JWT (VC-JOSE-COSE) |
| `vc+sd-jwt`, `vp+sd-jwt` | 2.0 | SD-JWT, on `serum` |
| `di_vc`, `di_vp` | 2.0 | `eddsa-jcs-2022`, `ecdsa-jcs-2019` with P-256 and P-384 |

## Sign, store, present, verify

```blood
let credential = tissue.sign_credential(tenant, tissue.SignCredentialOptions {
    credential: tissue.Credential.parse(text)?, format: .DiVc, verification_method: issuer_key, now_ms,
})?
let record = marrow.record.create(tenant, plasma.new_id()?, tissue.W3cV2CredentialRecord.new([credential])?)?

let copy = tissue.use_instance<tissue.W3cV2CredentialRecord>(tenant, record.id, .NewOrFirst)?
let shown = tissue.sign_presentation(tenant, tissue.SignPresentationOptions {
    presentation: tissue.Presentation.new(.V2, [copy.credential], .None, .None)?, format: .JwtW3cVp, challenge, domain, now_ms,
})?

let checked = tissue.verify_presentation_text(tenant, shown.encoded(), tissue.VerifyPresentationOptions { moment, challenge, domain, trust })?
if checked.is_valid { .. }
```

- `sign_credential`, `verify_credential`, `verify_credential_text`, `sign_presentation`, `verify_presentation`,
  `verify_presentation_text`: one function each for all formats. Verifying fails only if the database does. Everything else
  is in the result, whose `validations` have Credo's names.
- `Credential.from_value`, `parse`, `id`, `types`, `contexts`, `issuer_id`, `subject_ids`, `schema_ids`;
  `Presentation.new`, `from_value`, `id`, `holder_id`. Members that nobody knows are kept.
- `VerifiableCredential.parse`, `from_value`, `format`, `encoded`, `to_value`, `disclose`;
  `VerifiablePresentation.parse`, `from_value`, `format`, `encoded`, `to_value`, `to_data_uri`. Reading checks no signature.
- `W3cCredentialRecord.new`, `W3cV2CredentialRecord.new`, `use_instance`, which gives each new copy to one request only.
- `describe(record, id)` and `VerifiablePresentation.describe(result, types)` make a `receptor.Credential`. `expanded_types`
  gives the types of an `ldp_vc` or `di_vc` that DCQL asks for.
- For whoever promises a credential before signing it: `check_frame` refuses a disclosure frame that signing would refuse,
  and `LinkedSuite.context` is the context that a suite adds to a document.

**What a verifier must do.** Give each `challenge` to one request and accept it once. Set `domain`. Look at `is_bound` of each
credential: a credential that names neither a subject nor a key can be shown by anybody, and is valid all the same.

`Trust` is everybody, one list of DIDs, or a list for each credential. An empty list trusts nobody.

**Status.** Nobody examines a `credentialStatus` here, as in Credo. By default a credential of 1.1 that has one is refused. One
of 2.0 is accepted, and **may be revoked**. Then `has_unexamined_status` of its result is true, `validations` has no
`credentialStatus`, and the credential and the presentation have a warning. Examine the status, or set `checks_status` to
refuse such credentials.

## Data Integrity for other documents

`create_proof`, `verify_proof`, `verify_proof_set` for sets and chains, `verify_proof_document` for bytes, `cryptosuite_for`.
`ProofVerdict.errors` has the error types of the specification.

A document may get more contexts behind those of its proof, because the specification allows that. Then `verified_document` has
contexts that nobody signed. `verify_credential` and `verify_presentation` refuse such a document.

## Contexts

The service `Contexts` finds contexts that `helix` doesn't have. `Contexts.Bundled()` finds none. `Contexts.Given(texts)` takes
them from the application. `Contexts.Remote()` fetches them from `https` addresses and keeps them for an hour in `marrow`'s
cache.

## Cryptosuites of other packages

The service `Grafts` checks proofs that this package doesn't know. `Grafts.Nothing()` knows none. `antibody` adds
`anoncreds-2023` with a layer of its own. See the comment on `Grafts`.

## Limits

1 MiB, 20,000 values and 32 levels for one JSON document, 16 proofs, 64 credentials in a presentation, 8 contexts of one
document that `helix` doesn't have. A presentation inside of a presentation is refused.

## What Credo 0.7.5 accepts and this refuses

Each has a test. The names are those of the fixes in Credo's 0.8.0 alpha.

| Fix | What is refused |
|---|---|
| `data-integrity-uncovered-context` | A credential with a context that its proof doesn't cover |
| `w3c-di-proof-expires` | A proof after its `expires`, or before its `created` |
| `w3c-signer-controller` | A key that a DID document lists and another DID controls |
| `w3c-trusted-issuers-per-credential`, `w3c-v2-trusted-issuers` | A credential whose own list of issuers doesn't have its issuer |
| `w3c-v2-di-validity-period` | A `di_vc` outside of `validFrom` and `validUntil` |
| `w3c-v2-holder-binding` | A credential with `cnf` that somebody else presents, and a key binding for another verifier |
| `w3c-v2-holder-signing-key` | Signing a presentation that verifiers would refuse |
| `w3c-v2-sd-jwt-presentation-fixes` | Holding back `issuer`, `validFrom`, `validUntil` and others of [these](src/sign.blood). Presentations also have `iat` and the context for undefined terms |
| `ldp-non-did-issuer-trust` | An `ldp_vc` whose issuer is no DID |
| `ldp-vp-holder-binding-proofs` | An `ldp_vp` that names the holder's key only in a wrong proof |
| `ldp-vp-holder-binding-subject-ids` | An `ldp_vc` whose subject has another name for `id`, shown by somebody else |

`data-integrity-circular-references` is about JavaScript objects that contain themselves. JSON can't, and the limit on levels
applies to values that a program made.

Also refused, for which the alpha has no fix with a name:

- An `ldp_vc` with another name for a member of the data model. A linked data signature covers what a name means. So a holder
  could add a context with a second name for `expirationDate` or `credentialStatus`, and the checks would find neither.
- An `ldp_vc` in which a claim turns into `@index`, because the signature leaves such a claim out.
- Whole numbers that JSON readers don't agree on, such as 9007199254740993, and objects with a name twice.
- A credential whose date is a leap second. JavaScript can't read it, so Credo ignores the date.
- With a list of trusted issuers, a `di_vc` with a proof by somebody who is not on it. Every proof has to be right, so each
  signer is a server that must be asked.

An issuer that is not trusted is refused before its DID is resolved, and verifying a presentation ends at the first credential
that is not valid. So `PresentationResult.credentials` can be shorter than the presentation if that is not valid.

Credo 0.7.5 reports `credentialStatus: { isValid: true }` for a credential of 2.0 whose status it did not look at. This reports
no such check, and says that the status was not examined.

Accepted although 0.7.5 refuses it: an object inside of `@context` with `eddsa-jcs-2022`.

## Not supported

- Issuers with X.509 certificates, which Credo doesn't have for these credentials either.
- Checking `credentialStatus`, `credentialSchema`, `refreshService`, `termsOfUse` and `evidence`.
- The cryptosuites with RDF canonicalization (`eddsa-rdfc-2022`, `ecdsa-rdfc-2019`) and selective disclosure.
- `jwt_vc` with more than one subject, and mixing credentials of both data models in one presentation.
- DCQL has no name for `vc+jwt`, so no DCQL query finds such a credential.

## Known weaknesses

- In linked data, a holder can still give a claim of the subject another name that means the same. An application that reads
  claims from an `ldp_vc` should accept only contexts that it knows.
- Whoever serves a context decides what a credential means. Prefer `Contexts.Given`.
- As in Credo, one right proof is enough for an `ldp_vc` with several by the issuer. A `di_vc` needs all of its proofs to be
  right.
- Without a list of trusted issuers, a presentation can name an issuer with a slow server for each of its credentials, up to
  64, as long as each answers. Whoever needs one credential should refuse a presentation with more before verifying it.

## Tests

`testdata/` has the vectors of the two Data Integrity specifications, and credentials that Credo and `vc.js` made. `NOTICE`
says where each comes from. The Ed25519 vector is also signed again and compared byte for byte.

The cases of `modules/vc` and `modules/w3c-di` are ported, many of them in one test. These are left out:

| Case | Why |
|---|---|
| `W3cDataIntegrityApi.test.ts`, `W3cCredentialsModule.test.ts`, `W3cV2CredentialsApi.test.ts`, `JsonLdModule.test.ts` | They test that calls are passed on, and dependency injection |
| `createProof` with a cryptosuite that returns something wrong, "calls proofSerialization ..", "does not mutate .." | They replace a cryptosuite by a mock, or test JavaScript objects |
| "undefined" members and array elements | JSON has no `undefined` |
| Hashes of contexts (step 3c), and loaders of a validator | `helix` has the contexts compiled in |
| "injects VC2 @context when missing" | A `Credential` always has one |
| Intermediate values of examples 31 to 36 | The final signature of the same example is compared, which depends on them |
| Cases for AnonCreds records and tags | `antibody` has them |

The storage tests also run on PostgreSQL:

```sh
GITHUB_ACTIONS=1 scripts/test-marrow.sh packages/tissue
```

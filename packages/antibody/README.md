# antibody

AnonCreds v1 above the mathematics of `hemoglobin`: the objects with the JSON of anoncreds-rs 0.2.3, the issuer, holder
and verifier of Credo 0.7.5, and the registries that publish schemas and definitions, with `did:webvh` as the first one.

Every function that touches records or keys takes the tenant first. Private keys and link secrets are in the key
service, are read for one operation, and are wiped.

## Setting up

```blood
provide { genome.Resolvers.Builtin(config) } {
    provide { antibody.Registries.WebVh() } {
        let schema = antibody.register_schema(tenant, antibody.new_schema(did, "person", "1.0", ["name", "age"])?, options)?
        let wish = antibody.create_credential_definition(tenant, antibody.NewDefinition {
            issuer_id: did, schema_id: schema.id ?? "", tag: "default", support_revocation: true, options,
        })?
    }
}
```

`Registries` is a service. An application adds a registry with a layer that answers for its identifiers and passes the
others on, as the comment in `src/registry.blood` shows. The service is not `shareable`, because its layers need the
database, so a server provides it in each worker.

**The worker.** Safe primes take from seconds to minutes. So `create_credential_definition` stores a record in the state
`generating` and an errand. A worker of the application does the rest:

```blood
if marrow.outbox.take(antibody.errands(), antibody.ERRAND_TTL_MS)? is .Some(errand) { antibody.work(errand)? }
```

The record becomes `ready`, `failed` with a reason, or `waiting` if the registry needs something. After the last two,
`retry_credential_definition` starts again.

**What to serve.** `find_attested_resource(url)` gives the JSON for a URL below a `did:webvh` of ours, and
`marrow.tails.find(hash)` the tails file for the last part of a `tails_url`. An application that hosts its issuers must set
`public_url` in `genome.Config`. Without it, their resources are fetched over HTTPS like those of anybody else.

## Issuer

| Function | Does |
| --- | --- |
| `register_schema`, `get_created_schemas` | Publishes and lists schemas |
| `create_credential_definition`, `find_credential_definition`, `retry_credential_definition`, `delete_credential_definition`, `get_created_credential_definitions` | Definitions with a key of ours |
| `register_credential_definition` | Publishes a definition whose key is elsewhere |
| `register_revocation_registry`, `get_created_revocation_registries` | Makes a revocation registry with its tails file and first status list, and publishes it |
| `create_credential_offer(tenant, cred_def_id)` | An unqualified identifier gives an offer with unqualified ones |
| `create_credential(tenant, offer, request, values, place)` | Signs. `place` names the revocation registry, and an index if the caller chose or reserved one |
| `reserve_revocation_index` | An index to name in an offer |
| `revoke(tenant, rev_reg_id, revoked, restored)` | Changes the status list and publishes it. Give it all indexes of a registry at once: see [Revoke many credentials](#revoke-many-credentials) |
| `own_status_list` | The current list, published or not |
| `errands`, `work` | The jobs of this package |

### Revoke many credentials

One call of `revoke` takes any number of indexes of one registry, and makes one status list with one signature. So group the
credentials by registry, and call it once for each:

```blood
let gone = antibody.revoke(tenant, rev_reg_id, [17, 23, 4711], [])?
```

Each status list has the time from which it counts, in seconds, and no two lists of a registry have the same. So a registry gets
at most one list for each second. The first change of a second is published at once. All others until the next second share one
list, which an errand publishes then, and `is_published` is `false` until that. A single call for each credential therefore works
too, and is at most about a second late, but each call reads and stores the whole list, which has a place for every credential of
the registry.

The errands need `oath.work` to run. Without it, a list that waits for its second is not published until the next change.

## Holder

| Function | Does |
| --- | --- |
| `create_link_secret`, `store_link_secret`, `link_secret_of`, `get_link_secret_ids` | Link secrets. The first one is the default |
| `create_credential_request(tenant, offer, options)` | Gives the request, and the metadata to keep for it |
| `store_credential`, `store_w3c_credential` | Check a credential and store it |
| `prepare_credential`, `prepare_w3c_credential` | Check a credential and give its record, for a caller that stores it in a transaction of its own |
| `get_credential`, `get_raw_credential`, `get_credentials`, `delete_credential` | Stored credentials |
| `credentials_for_request`, `credentials_for_referent`, `select_credentials` | What fits a request |
| `create_proof`, `create_w3c_proof` | Answer a request |
| `create_presentation_for_definition` | Answers a definition of Presentation Exchange |
| `fetch_tails` | A tails file, checked against hash and size, and then kept |

## Verifier

| Function | Does |
| --- | --- |
| `verify_proof(tenant, request, presentation)` | Returns if everything holds, and fails with the reason if not. `Unavailable` says nothing about the presentation |
| `verify_w3c_proof` | The same for the W3C form. Returns the referents whose value stayed hidden |
| `verify_presentation_for_definition` | Checks an answer to a definition of Presentation Exchange |

The caller compares the request with the one that it sent, and lets each nonce be used once.

## Objects and calculations

These need no database, and `nerve` can use them for messages.

- Objects: `Schema`, `CredentialDefinition`, `RevocationRegistryDefinition`, `RevocationStatusList`, `CredentialOffer`,
  `CredentialRequest`, `CredentialRequestMetadata`, `Credential`, `ProofRequest`, `Presentation`. Read those from
  outside with `read` or `read_value`, which check size and depth first, and requests with `ProofRequest.parse`.
- Values: `encode_value`, `encode_text`, `credential_values`, `ensure_values_match`, `ensure_attributes_match`.
- Requests: `is_same_request`, `request_from_preview`, `ensure_distinct_names`, `ensure_best_practice`, `uses_unqualified`.
- Indy: `Indy.parse`, `is_unqualified`, `to_unqualified`, `to_qualified`, and `unqualified` and `qualified` of the
  definitions.
- W3C form: `credential_to_w3c`, `credential_from_w3c`, `process_w3c_credential`, `w3c_details`, `create_w3c_presentation`,
  `verify_w3c_presentation`.
- Registries: `get_schema`, `get_credential_definition`, `get_revocation_registry_definition` and
  `get_revocation_status_list` answer as Credo's `AnonCredsApi`. The functions `fetch_...` fail instead.
- The steps by themselves: `KeySet`, `NewRegistry`, `sign_credential`, `sign_revocable_credential`, `new_offer`, `new_request`,
  `process_credential`, `revocation_state`, `create_presentation`, `verify_presentation`.

## Several replicas

- **Indexes.** An index is a record that can exist once. A credential request can have its index again when a step is
  repeated, and another request can't.
- **Revocations.** The status list is one record, and a change needs its last version. The change and the errand that
  publishes it are one transaction, so a list that could not be published now is published later. Its times always grow.
  Before a replica publishes a list, it marks its time as taken in the record, so two lists never go out with one time.
- **Keys of definitions.** The record names the key before it exists. If two workers make one, the first that is stored
  counts for both. A job that fails or whose record is gone deletes its key.
- **Unfinished registries.** If a replica dies while it makes a revocation registry, an errand removes the record in the
  state `created` and its key after 15 minutes.

## Where it differs from Credo

These are stricter, because Credo or anoncreds-rs accepts what is wrong:

- The proof must be about the predicates of the request. anoncreds-rs takes the holder's word, so a proof of 18 answers a
  request for 65.
- A revocable credential must name its registry when the request has an interval, and the registry must belong to the
  credential definition.
- A revealed value must fit its encoding, also in the W3C form. The verifier learns which values stayed hidden.
- The schema of a presentation must be the one of the credential definition.
- A holder can't start a proof with a revoked credential. Credo makes one that no verifier accepts.
- An issuer refuses an encoding that does not follow from the value.
- `did:webvh`: a question for a time before the first status list finds nothing. Credo answers with the newest list. The
  list must name its registry. Only the suite `eddsa-jcs-2022` counts, and a proof may not have expired.
- A request for a revocation status with no `from` means the status at `to`, as Aries RFC 0441 says. anoncreds-rs takes 0
  instead, so a revoked credential passes with a status from before. An interval without any time is never fulfilled.
- A condition on a value that stays hidden fails, also in `$neq` and `$not`. So does the opposite of a condition that
  nobody can check, such as `$gt` or an unknown tag.
- One credential must have all names of a group, also in the W3C form. anoncreds-rs takes them from several there.
- `did:webvh`: only the host of an issuer says what the issuer published. The database answers for DIDs at the `public_url` of
  `genome.Config`. What was checked with a DID record of the tenant (`Found.is_own_word`) is not cached for the others.

From Credo 0.8, because 0.7.5 is wrong here:

- `webvh-attested-resource-key-match`: the signing key is found by its whole id. 0.7.5 compares only the end, so it signs in
  the name of `subkeys/1` with the key of `keys/1`.
- `webvh-assertion-method-types`: a method signs if its key is Ed25519, whatever its type is.

These have another shape:

- Attested resources are stored and linked here. Credo gives them back, and the application publishes them.
- A credential definition of ours is one record, and not three. A stored credential is an `AnonCredsCredentialRecord` in the
  legacy form. Credo 0.7.5 writes a `W3cCredentialRecord`, and still reads the other.
- `register_revocation_registry` also publishes the first status list.
- Status lists for proofs always come from the registry and never from the cache, as in Credo.

## Limits

| Input | Most |
| --- | --- |
| An object as JSON | 4 MiB, 400,000 values, 32 levels |
| Attributes of a schema | 125 |
| Places of a revocation registry | 100,000. The first and the last can't be used |
| Credentials in a presentation | As many as the request has parts |
| Identifier | 2,048 bytes |

## Known weaknesses

- The tails file of a registry with 100,000 places has 25.6 MB. A holder gets it only if it arrives within
  `cannula.Config.total_timeout_ms`, 15 seconds unless changed.
- Making a registry calculates two points of a curve for each place, inside of the call. Do it in a worker if it is large.
- An errand of a definition is taken for 15 minutes. If the search takes longer, a second worker starts one too. That
  costs time and does no harm.
- A resolver keeps nothing about a `did:webvh`, so a server can show an old state of a registry. See `genome`.
- Some calculations of `hemoglobin` take variable time, as its README says, and nothing here has been audited.

## Tests

`blood test packages/antibody`, and `GITHUB_ACTIONS=1 scripts/test-marrow.sh packages/antibody` for PostgreSQL. The tests
with the tag `slow` include one that looks for safe primes, which takes a minute on average.

`revoking_model_tests.blood` has models of how replicas publish status lists and give out indexes. They check the rules, but
unlike the models in `marrow`, nobody compares them with the code step by step.

**Compared with the real library.** `testdata/rust.json` and `testdata/tails.bin` were made by anoncreds-rs 0.2.3 with
`testdata/record.rs.txt`: credentials with and without revocation, a presentation of two credentials with predicates, the W3C
form, and a revoked one. All secrets in there were made for the tests. To repeat it, outside of this repository:

1. Clone `anoncreds-rs` at `v0.2.3`. Make a Cargo project from `record.rs.txt`, whose first lines name its dependencies.
2. `cargo run --release -- record DIR` writes both files again.
3. `blood test packages/antibody --tag slow --timeout 900` writes `target/antibody.json` and `target/antibody-new-key.json`.
4. `cargo run --release -- verify packages/antibody/testdata/rust.json target/antibody.json` lets the Rust library check what
   Blood made. It ends with an error if anything is refused.

`testdata/encodings.json` has the cases of Credo's `credential.test.ts`, and `testdata/webvh.json` those of its
`mock-resources.ts`. Three of the four proofs in that file are not valid, because Credo's tests replace the check. The tests
sign these again.

### Cases of Credo that are left out

| Credo test | Why |
| --- | --- |
| `AnonCredsModule.test.ts`, `AnonCredsModuleConfig.test.ts` | They test dependency injection. Layers take that place |
| `credentialPreviewAttributes.test.ts` | Previews are messages of DIDComm, which `nerve` has |
| `W3cAnonCredsCredentialRecord.test.ts` | It tests the tags of `W3cCredentialRecord`, which is `tissue`'s |
| `WebVhTransform.test.ts` | It tests how a class is made from JSON. The same shapes are read by the resolver's tests |
| `verifyProof` with a mocked Data Integrity API | There is no such API here. The cases with a damaged proof are kept |
| `anoncreds/src/updates` | Migrations of old Credo storage |
| `anoncreds/tests/*-flow*.test.ts`, `v2-*.test.ts` | They run over DIDComm, so they belong to `nerve`. Their steps without messages are in `service_tests.blood` and `exchange_tests.blood` |

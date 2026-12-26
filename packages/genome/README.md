# genome

DIDs and their documents: reading them, resolving, creating, updating, deactivating and storing them. It takes the place of Credo 0.7.5's `dids` module and of the DID methods of its `webvh` module.

Methods: `did:key`, `did:jwk`, `did:peer` (0, 1, 2 and 4) and `did:webvh` 1.0 resolve and can be created. `did:web` resolves. Only `did:webvh` can be updated and deactivated.

Every function that touches records or keys takes the tenant first.

## Setting up

The resolver and the registrar are services, so an application can add a method with a layer above the built-in one.

```blood
provide { genome.Resolvers.Builtin(genome.Config { public_url: .Some("https://agent.example") }), genome.Registrars.Builtin() } {
    let made = genome.create(tenant, genome.CreateOptions { method: .Some("webvh"), domain: .Some("agent.example"), path: .Some("dids/alice") })
    let found = genome.resolve(tenant, did, genome.ResolveOptions {})?
}
```

`Resolvers.Builtin` needs `cannula.Cannula`, `sql.Db` and a clock. `Registrars.Builtin` needs `spleen.Keys`, `sql.Db`, a clock and randomness. Neither service is `shareable`, because their layers need the database. A server provides them in each worker.

## Resolving and registering

| Function | Does |
| --- | --- |
| `resolve(tenant, did_url, options)` | Gives a `Resolution` with Credo's metadata and error names. A DID that does not resolve is not a failure |
| `resolve_did_document(tenant, did_url)` | The document, or fails |
| `invalidate_cache(tenant, did)` | Forgets a cached resolution |
| `create(tenant, options)` | Creates a DID. The result says `finished` or `failed` with a reason |
| `update(tenant, options)`, `deactivate(tenant, options)` | For `did:webvh` |
| `Resolution.to_value(r)`, `OperationResult.to_value(r)` | The results as JSON with Credo's names |
| `resolve_resource(did_url)` | Fetches the file of a `did:webvh` DID URL with a path. The content is not checked |
| `did_web_url(did)` | The URL of a `did:web` |

`ResolveOptions` has Credo's defaults: the cache is used and written for 300 seconds, and a DID of ours is read from its record. The cache is `marrow`'s table, never memory. It is shared between tenants for the public methods (`Config.public_did_methods`) and used for `did:web` and `did:webvh` only.

## Records

`DidRecord` has Credo's record type, tags and roles.

| Function | Does |
| --- | --- |
| `import_did(tenant, did, document, keys, overwrite)` | Stores a DID that was made elsewhere as ours |
| `get_created_dids(tenant, method, did)` | Our DIDs |
| `find_created_did`, `find_received_did`, `find_all_by_did` | By DID or another name of it |
| `find_created_did_by_recipient_key`, `find_received_did_by_recipient_key`, `find_all_dids_by_recipient_key` | By the key that a message is for |
| `store_created_did`, `store_received_did`, `save_did_record`, `update_did_record`, `delete_did_record`, `find_did_record`, `find_did_records` | The records themselves. `update_did_record` fails with `marrow.Conflict` if somebody was faster |
| `resolve_created_did_document_with_keys`, `resolve_verification_method_from_created_did` | A DID of ours with the key service's names of its keys |
| `DidRecord.new`, `metadata_value`, `set_metadata`, `tag`, `set_tag`, `kms_key_id_for` | Parts of a record |

## Documents

`DidDocument` keeps the JSON that it read, so members that it does not know are written back.

| Function | Does |
| --- | --- |
| `parse_did(text)`, `percent_decode(text)`, `relative_id(did, reference)` | DID URLs, with the rules of `did-resolver` |
| `DidDocument.parse`, `from_value`, `to_value`, `to_json`, `new` | Reading and writing |
| `id`, `context`, `also_known_as`, `controller`, `verification_methods`, `relationship`, `services` | Members |
| `set_id`, `add_context`, `add_controller`, `set_also_known_as`, `add_service`, `set_services`, `add_verification_method`, `add_reference`, `add_embedded`, `remove` | Changing |
| `dereference_key`, `dereference_verification_method`, `find_verification_method`, `methods_by_purpose`, `methods_by_type_and_purpose`, `find_method_by_public_key` | Finding methods |
| `services_of_type`, `services_of_class`, `didcomm_services`, `didcomm_v2_services`, `recipient_keys`, `recipient_keys_with_methods`, `agreement_keys`, `all_recipient_keys`, `find_matching_ed25519_key` | Services and message keys. `all_recipient_keys` has those of both versions of DIDComm |
| `VerificationMethod.from_value`, `to_value`, `multikey`, `json_web_key_2020`, `ed25519_2018`, `ed25519_2020`, `x25519_2019`, `secp256k1_2019`, `public_key_of`, `verification_method_types_for`, `verification_method_for` | Methods and their keys |
| `Service.new`, `didcomm_v1`, `indy_agent`, `didcomm_v2`, `from_value`, `to_value`, `class`, `v2_endpoints`, `endpoint_uri`, `protocol_scheme`, `to_new_didcomm_v2` | Services |

## The methods by themselves

- `did:key` and `did:jwk`: `did_key_of`, `did_key_public`, `did_key_document`, `key_did_document`, `did_jwk_of`, `did_jwk_document`, `did_key_to_verkey`, `verkey_to_did_key`, `verkey_public`.
- `did:peer`: `peer0_did`, `peer0_document`, `peer1_did` (over JSON), `peer2_did`, `peer2_document`, `encode_peer4`, `peer4_dids`, `peer4_document`, `create_peer_did_document_from_services`, `is_valid_peer_did`, `peer_num_algo`, `is_short_form_did_peer4`, `is_long_form_did_peer4`, `short_form_did`, `is_same_did`, `alternative_dids_for_peer_did`.
- `did:webvh` logs (`genome.webvh`): `read_log` and `Reading.conclude` check a log and its witness proofs, also for an older version. `create_entry`, `next_entry`, `sign_witness_proof`, `log_text` and `did_web_document` write one. `location_of`, `parse_domain`, `path_segment` and `resource_url` turn DIDs into URLs.

## Hosting a did:webvh

The files are data in the records. The application serves them.

| Function | Gives |
| --- | --- |
| `find_hosted(url)`, `hosted_at(location)` | The tenant and DID of a URL |
| `hosted_log(tenant, did)` | `did.jsonl` |
| `hosted_witness_file(tenant, did)` | `did-witness.json` |
| `hosted_did_web(tenant, did)` | `did.json` |
| `set_witness_file(tenant, did, file)` | Stores witness proofs after checking the log with them |
| `import_webvh(tenant, log, witnesses, keys, update_keys)` | Hosts a log that was made elsewhere |

One location has one DID, for all tenants.

`Resolver.authority` is the host and port of `Config.public_url`. Only DIDs of this host are read from the database for other tenants. A tenant can import a DID of any other host too, and then only that tenant sees it so.

## Where it differs from Credo

- `did:webvh` update: the `id` stays the DID. `didwebvh-ts` would make another `controller` of the input the `id`, which gives a document that does not resolve where the log is published. The `controller` member itself is set as asked. Everything else is as in Credo, also that capability relationships come from the `purpose` of the methods only, and that an update fails if the first method with a multikey is not an update key.
- `did:webvh` deactivate works. Credo answers "Method not implemented". It takes all update keys away, as the specification advises.
- `did:key` also takes RSA, Ed448 and ML-DSA keys, which Credo refuses.
- `public_key_of` also reads `JsonWebKey` and `X25519KeyAgreementKey2020`.
- `did:web`: a decoded part of the DID may not hold `/`, `?`, `#`, `@`, `\` or a space. As everywhere, `cannula` refuses private addresses.
- A `did:peer:2` has at most 100 keys and services.
- What a DID record of a tenant says never gets into the cache that all tenants share. A tenant can import the DID of anybody, with any document.

These come from Credo 0.8, because 0.7.5 is wrong or unsafe here:

- A key of the key service belongs to the method with exactly its id. 0.7.5 compares only the end of the ids, so `subkeys/1` would sign with the key of `keys/1`.
- Ids are resolved against the DID and compared as a whole. A document with two different keys under one id gives neither.
- A `did:jwk` with a private key is refused. Its `use` decides whether the key may sign or agree.
- Methods whose key can't be read are passed over when a method is looked for by its key.
- A DID with a DIDComm v2 service is also found by the keys in its `keyAgreement`.

`did:webvh` behaves as `didwebvh-ts`, which Credo uses: a deactivated DID has no document unless a version is asked for, and the implicit `#files` endpoint ends with a slash.

## Limits

| Input | Most |
| --- | --- |
| DID URL | 65,536 bytes |
| DID document, JWK, service | 1 MiB, 20,000 values, 32 levels |
| Keys, references to keys, services and recipient keys of a document | 1,000 together |
| `did.jsonl` | 2 MiB, 10,000 entries, 32 levels and 20,000 values in an entry |
| `did-witness.json` | 1 MiB, 40,000 values, 8 levels |
| Proofs of an entry, keys of a parameter | 32, 100 |
| `did:peer:4` | a document of about 11 KB |

An entry of a log may be at most 5 minutes ahead of the clock of the reader.

## Known weaknesses

- A resolver keeps nothing about a `did:webvh`, so a server that serves an older, shorter log is believed. This undoes a key rotation or a deactivation for that reader. Watchers are not asked.
- A cached resolution is served for its lifetime, also if the DID was changed or deactivated meanwhile. A change through `update` or `deactivate` forgets the entry of this database only. The `ttl` of a `did:webvh` is not read.
- The registrar makes no DID with witnesses, pre-rotation or portability, rotates no update key, and can't update a DID that has witnesses or pre-rotation. Write such logs with `genome.webvh` and use `import_webvh`.
- Deleting a record leaves its keys in the key service.
- Nothing here has been audited.

## Tests

`blood test packages/genome`, and `scripts/test-marrow.sh` for PostgreSQL. The sources of the fixtures and vectors are in `NOTICE`.

The test suite of the Decentralized Identity Foundation: of 106 published logs, 84 give the expected result and 22 differ from it in a way that the test lists case by case. The test fails if a listed case differs in another way or stops differing. All 24 DID to URL cases pass, the probes included.

| Difference from another implementation | Cases |
| --- | --- |
| `rust` writes `#files` without the slash | 15 |
| `dart`, `java`, `java-eecc`, `python` and `rust` keep the document of a deactivated DID | 5 |
| `python` ignores `versionNumber` and answers with the last version | 2 |

The suite's `script.yaml` files, from which the implementations make their logs, are not run.

### Cases of Credo that are left out

| Credo test | Why |
| --- | --- |
| `DidsModule.test.ts`, `DidsModuleConfig.test.ts` | They test dependency injection and lists of resolvers. Layers take that place |
| `dids-registrar.test.ts`, the exact DIDs from a seed | A test can't put a chosen private key into the key service. The same derivations are checked against the `did:key` and `did:peer` fixtures |
| `peerDidNumAlgo1.test.ts`, the aries-framework-go document | Credo skips it itself |
| `peerDidNumAlgo2.test.ts`, the two out of band services | They belong to the DIDComm package |
| `WebVhDidRegistrar.boundary.test.ts`, `parseResourceId` | It belongs to the AnonCreds package |
| `WebVhDidResolver.integration.test.ts`, the real resources | They need the network. Fetching a resource is tested with a canned answer |

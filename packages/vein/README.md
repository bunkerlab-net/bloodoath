# vein

OAuth 2.0 and the protocols of OpenID for Verifiable Credentials on top of it. The namespace `vein` has what both share, and `vein.vp` is OpenID4VP: verifier and wallet. It follows Credo 0.7.5 (`packages/openid4vc`) and `@openid4vc/*` 0.6.0, with the fixes of the 0.8.0 alpha that are listed below.

Nobody has audited this package.

## Serving

The application has the HTTP server. It hands each request to one function and sends what it returns. `.None` means that the path is not one of these.

```blood
let reply = vein.vp.answer(config, vein.Call { method: "POST", path, query, headers, body })
```

`config.base_url` is where the application serves verifiers, such as `https://example.com/oid4vp`.

| Path | What |
|---|---|
| `POST <base>/<verifier>/authorize` | Takes the answers of wallets |
| `GET <base>/<verifier>/authorization-requests/<id>` | Gives a signed request. Also `POST`, if the draft has `request_uri_method: .Post` |

Stop reading a body at `vein.MAX_BODY` (5 MiB). The function waits only for the database, the key service and `cannula`, so run it on a worker.

Call `vein.errands()` and `vein.work(errand)` from the loop that takes the outbox. This deletes the encryption keys of sessions that have ended.

## Verifier

| Function | What |
|---|---|
| `create_verifier`, `find_verifier`, `update_verifier`, `delete_verifier` | Verifiers of a tenant. The id is in the addresses, and no two tenants can have the same one |
| `create_request(tenant, config, verifier_id, draft)` | Makes a request and its session. See `RequestDraft` |
| `verify_response(tenant, config, session_id, response, origin)` | Checks an answer. The route calls it. Call it yourself for the Digital Credentials API |
| `verified_response(tenant, config, session_id)` | Reads the answer of a verified session again |
| `find_session`, `search_sessions`, `delete_session` | Sessions. `delete_session` returns false if there is none, where Credo throws |
| `redeem_response_code(tenant, code)` | The session behind a `response_code`. A code works once |
| `Verified.to_value()` | The answer as JSON |

A session is `RequestCreated`, `RequestUriRetrieved`, `ResponseVerified` or `Error`. Each change writes one event with the topic `SESSION_CHANGED` in the same transaction. Of any number of replicas that get one answer at the same time, one ends the session. If this side fails, for example because the key service does not answer, the session still waits, and the wallet can send the same answer again.

**`format` of a whole presentation definition is not enforced**, as in Credo. Only `format` of an input descriptor is. If a definition has it, `ExchangeAnswer.unenforced_format` repeats it, and `to_value()` has it as `unenforcedFormat`. Put `format` on each descriptor, or look at the format of each presentation.

## Wallet

| Function | What |
|---|---|
| `resolve(tenant, wallet, source, options)` | Reads a request, checks who asks, and finds credentials. Fails with `RequestFault` once the parameters are known |
| `find_matches(tenant, wallet, payload)` | Finds credentials again, after the user has thought about it |
| `Matches.can_be_satisfied()`, `.select()`, `.pick(query_id, record)` | Chooses credentials, alone or after the user |
| `accept(tenant, wallet, payload, origin, selection)` | Shows the credentials and sends the answer |
| `decline(wallet, refusal)` | Tells the verifier that there is no answer |

`accept` does not check who asks. Give it only the `payload` of a `Resolved`.

## Services of the application

| Service | What |
|---|---|
| `vein.Trusts` | Whom to trust for what (`getTrustedIssuersForVerification`). `Trusts.Unset()` accepts every DID and no certificate. `Trusts.Certificates(roots)` adds certificates |
| `vein.vp.Vetting` | Further checks before a session counts as verified (`verifiedAuthorizationResponseHandler`). `Vetting.Nothing()` has none |

Decide trust on `Asked.query_id`, not on the `vct` of the credential. Anybody can publish a type that extends another one.

## Shared base

| Function | What |
|---|---|
| `signer_of`, `verify_jwt`, `sign_jwt` | JWTs whose signer is a DID, a JWK or a chain of certificates |
| `signature_algorithms()` | What is advertised. It has no symmetric algorithm |
| `create_dpop`, `verify_dpop` | DPoP proofs. A proof works once on all replicas |
| `create_pkce`, `verify_pkce` | PKCE |
| `fetch_json`, `fetch_jwks`, `well_known_url`, `fetch_authorization_server_metadata` | Documents of other servers |
| `Call.parameters()`, `read_form`, `write_form`, `with_query` | Bodies and addresses |
| `Error.why()`, `.answer()`, `.is_ours()` | The reason for the application, and the answer for the other side |
| `host_of(url)` | The host of an address |

Inside of the package, `claim_actor`, `find_actor` and `release_actor` map the id of an issuer or a verifier to its tenant.

## Supported

- Versions `v1` (default), `v1.draft24` and `v1.draft21`.
- Client ids `redirect_uri`, `x509_san_dns`, `x509_hash`, `decentralized_identifier` (`did`) and `origin` (`web-origin`).
- Response modes `direct_post`, `direct_post.jwt`, `dc_api` and `dc_api.jwt`. Encryption is `ECDH-ES` with `A128GCM`, `A256GCM` or `A128CBC-HS256`.
- `dc+sd-jwt`, `vc+sd-jwt`, `mso_mdoc`, `jwt_vc_json`, `ldp_vc`, and the W3C 2.0 formats that those names stand for.

## Not supported

- The client ids `verifier_attestation`, `openid_federation`, `x509_san_uri` and a pre-registered one, `presentation_definition_uri`, `client_metadata_uri`, and a `scope` that stands for a query. Credo refuses them too.
- Signed answers that are not encrypted, and encrypted requests.
- Credentials without holder binding, as in Credo.
- Transaction data that is signed by another credential than an SD-JWT VC, as in Credo.
- Several presentations for one query in a draft.
- SHA-1 for transaction data, which Credo prefers if a verifier allows it.
- ISO 18013-7 over the Digital Credentials API (`org-iso-mdoc`). It is in `capsid`.

## Differences from Credo 0.7.5

From the 0.8.0 alpha, each with a test:

| Change | Test |
|---|---|
| `openid4vp-trust-dcql-query-id` | `choice_tests` |
| `openid4vp-redirect-uri-live-session` | `ending_tests` |
| `openid4vp-validate-dcql-query` | `choice_tests` |
| `openid4vc-transaction-data-credential-ids`, `quiet-owls-reject` | `format_tests` |
| `openid4vc-exclude-symmetric-algorithms` | `choice_tests` |
| `openid4vc-decrypt-bound-key` | `refusal_tests` |
| `mdoc-per-document-trust` | `choice_tests` |
| `get-domain-from-url-hostname` | `base_tests`, `refusal_tests` |
| `openid4vc-concurrent-session-updates` | `ending_tests` |
| `openid4vp-decline-authorization-request`, `openid4vp-authorization-error-response` | `ending_tests` |
| `verifier-verified-authorization-response-handler` | `ending_tests` |
| `verifier-session-metadata-and-issuer-record-reuse` (the verifier's part) | `ending_tests` |
| `openid4vp-authorization-request-base-uri` | `choice_tests` |
| `openid4vp-store-response-on-failed-verification`, `openid4vp-verified-event-response` | `ending_tests` |
| `openid4vp-draft21-x509-hash`, `verifier-mdoc-legacy-cose-algs` | `choice_tests` |
| `openid4vp-binary-apu-mdoc-nonce`, `openid4vc-base-path-413` | `refusal_tests` |

Of Oath alone:

- `request_uri_method: .Post` and `response_code` on the side of the verifier.
- A wallet gets no reason why a presentation was refused. The session has it.
- An address with a user name is refused everywhere.
- A redirect can't have a scheme that a browser runs, such as `javascript:`.
- The wallet refuses an expired request, and an `x509_san_dns` request whose `response_uri` has another host.
- The key of a session is deleted when the session ends, or a minute after it expires.
- A wallet answers a request of draft 24 by `did` or `redirect_uri` as draft 24. Credo's wallet answers as 1.0, and Credo's verifier then refuses mdocs and everything over the Digital Credentials API.
- `x509_hash` is newer than draft 24. A verifier can't use both for mdocs or over the Digital Credentials API, because wallets would take the request for 1.0.

## Credo's functions

| Credo | Oath |
|---|---|
| `verifier.createVerifier` | `vein.vp.create_verifier` |
| `verifier.getVerifierByVerifierId`, `getAllVerifiers` | `vein.vp.find_verifier`, `marrow.record.search<OpenId4VcVerifierRecord>` |
| `verifier.updateVerifierMetadata` | `vein.vp.update_verifier` |
| `verifier.createAuthorizationRequest` | `vein.vp.create_request` |
| `verifier.verifyAuthorizationResponse` | `vein.vp.verify_response` |
| `verifier.getVerifiedAuthorizationResponse` | `vein.vp.verified_response` |
| `verifier.getVerificationSessionById`, `findVerificationSessionsByQuery`, `deleteVerificationSessionById` | `vein.vp.find_session`, `search_sessions`, `delete_session` |
| `holder.resolveOpenId4VpAuthorizationRequest` | `vein.vp.resolve` |
| `holder.acceptOpenId4VpAuthorizationRequest` | `vein.vp.accept` |
| `holder.declineOpenId4VpAuthorizationRequest` (alpha) | `vein.vp.decline` |
| `holder.selectCredentialsForDcqlRequest`, `selectCredentialsForPresentationExchangeRequest` | `vein.vp.Matches.select` |

## Weaknesses

- `Vetting` can be asked twice about one answer that arrives twice at the same time.
- A redirect without `adds_response_code` does not show that the browser belongs to who presented the credentials.
- An unsigned request (`redirect_uri`) proves nothing about the verifier. Show its address to the user.

## Tests

`vp/library_tests` reads what `@openid4vc/openid4vp` 0.6.0 made: requests in all three versions, encrypted answers, and how it guesses versions and names in 34 requests. `testdata/README.md` says how this was recorded. `format_tests` has the encrypted answer of OpenID4VP 1.0, section 8.3. The examples of that specification for session transcripts are in `capsid`.

The cases of Credo's `openid4vp-*.e2e.test.ts` and `openid4vc-verifier.test.ts` are in `flow_tests`, `format_tests`, `choice_tests` and `ending_tests`. Issuing over OpenID4VCI, which some of those cases do first, is left out: the credentials are put into the wallet. `OpenId4VcVerifierModule.test.ts` is about Credo's dependency injection, which Oath does not have.

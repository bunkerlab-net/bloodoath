# vein

OAuth 2.0 and the protocols of OpenID for Verifiable Credentials on top of it. The namespace `vein` has what both share, `vein.vp` is OpenID4VP (verifier and wallet), and `vein.vci` is OpenID4VCI (issuer, its authorization server, and wallet). It follows Credo 0.7.5 (`packages/openid4vc`) and `@openid4vc/*` 0.6.0, with the fixes of the 0.8.0 alpha that are listed below.

Nobody has audited this package.

## Serving

The application has the HTTP server. It hands each request to these functions, and sends what the first one returns. `.None` means that the path is not one of theirs.

```blood
let call = vein.Call { method: "POST", path, query, headers, body }
let own = vein.vci.answer(issuing, call)
let reply = if own.is_some() { own } else { vein.vp.answer(verifying, call) }
```

`Reply.detail` says why something failed. It is for the log of the application: never send it.

`base_url` of `vein.vp.Config` is where the application serves verifiers, such as `https://example.com/oid4vp`. That of `vein.vci.Config` is for issuers, such as `https://example.com/oid4vci`.

| Path | What |
|---|---|
| `POST <base>/<verifier>/authorize` | Takes the answers of wallets |
| `GET <base>/<verifier>/authorization-requests/<id>` | Gives a signed request. Also `POST`, if the draft has `request_uri_method: .Post` |
| `GET /.well-known/openid-credential-issuer/oid4vci/<id>` | Metadata of the issuer. A JWT if the wallet prefers it and the issuer signs. Also at `<issuer>/.well-known/openid-credential-issuer`, for old wallets |
| `GET /.well-known/oauth-authorization-server/oid4vci/<id>` | Metadata of its authorization server. Also below the issuer |
| `GET <issuer>/offers/<id>`, `GET <issuer>/jwks` | Offers, and the keys for access tokens |
| `POST <issuer>/par`, `/challenge`, `/client-attestation-challenge`, `/token`, `/nonce` | The authorization server |
| `GET <issuer>/authorize`, `/redirect` | The browser, on its way to and from a chained server |
| `POST <issuer>/credential`, `/deferred-credential`, `/notification` | Credentials |

`<issuer>` stands for `base_url` and the id of the issuer. The two addresses below `/.well-known/` are at the root of the host, so a proxy has to send them here too. `Config.paths` changes the others.

Stop reading a body at `vein.MAX_BODY` (5 MiB). The function waits only for the database, the key service and `cannula`, so run it on a worker.

Call `vein.errands()` and `vein.work(errand)` from the loop that takes the outbox. This deletes the keys of sessions that have ended.

## Verifier (`vein.vp`)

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

## Wallet of OpenID4VP

| Function | What |
|---|---|
| `resolve(tenant, wallet, source, options)` | Reads a request, checks who asks, and finds credentials. Fails with `RequestFault` once the parameters are known |
| `find_matches(tenant, wallet, payload)` | Finds credentials again, after the user has thought about it |
| `Matches.can_be_satisfied()`, `.select()`, `.pick(query_id, record)` | Chooses credentials, alone or after the user |
| `accept(tenant, wallet, payload, origin, selection)` | Shows the credentials and sends the answer |
| `decline(wallet, refusal)` | Tells the verifier that there is no answer |

`accept` does not check who asks. Give it only the `payload` of a `Resolved`.

## Issuer (`vein.vci`)

| Function | What |
|---|---|
| `create_issuer`, `find_issuer`, `update_issuer`, `delete_issuer` | Issuers of a tenant. `update_issuer` replaces all settings, except the signer of the metadata (`MetadataSigner.Keep`) |
| `metadata_of(tenant, config, issuer_id)` | The metadata of the issuer and of its authorization server |
| `rotate_access_token_key(tenant, issuer_id, key)` | A new key for tokens. Those of the old key still work |
| `delete_previous_access_token_keys(tenant, issuer_id, only)` | Ends them |
| `create_credential_offer(tenant, config, issuer_id, draft)` | Makes an offer and its session. See `OfferDraft` |
| `create_stateless_offer(..)` | An offer without a session, for another authorization server |
| `find_session`, `search_sessions`, `delete_session` | Sessions |

The defaults are those of Credo 0.7.5: an offer is `v1.draft15`, and neither PKCE, DPoP nor a wallet attestation is required. For new applications, set `version: .V1`, `pkce_required` and `dpop_required`.

Each change of a session writes one event with the topic `SESSION_CHANGED` in the same transaction, and the first notification for a credential writes `NOTIFICATION_RECEIVED`. A code, a nonce, a refresh token, a challenge and a proof work once on all replicas. Of any number of replicas that get one request at the same time, one goes on. A wrong nonce or a credential that somebody has already lets the session go on. A proof that is wrong ends it.

### What a caller provides

`vein.vci.answer` needs the bundle `vein.vci.Serving`:

| Service | Layer to begin with |
|---|---|
| `vein.vci.Issuing` | None. Only the application knows what to issue |
| `vein.vci.Authorizing` | `Authorizing.Nothing()`: offers only, without a presentation and without wallets that come by themselves |
| `vein.vci.Approving` | `Approving.Everything()`: no further checks (`verifiedRequestHandler`) |
| `vein.Trusts` | `Trusts.Unset()` trusts no certificate and nobody's attestation. Attestations need `Trusts.Certificates(roots)`, and a certificate that signs them, or a layer of the application that names DIDs |
| `vein.vp.Vetting` | `Vetting.Nothing()` |
| `cannula.Cannula`, `genome.Resolvers`, `serum.TypeMetadata`, `tissue.Contexts`, `tissue.Grafts` | As for `vein.vp` |
| `spleen.Keys`, `sql.Db`, `std.sys.Clock`, `std.sys.Random` | |

`Issuing.issue` gets the session, the request, and the keys that the wallet has proven, and returns one `Draft` for each key or `Decision.Later`. `vein` checks that each draft fits the configuration and its key, and signs it. A request can be refused after `issue` was asked, for example because another replica was faster. So it must not do anything that may happen only once, such as taking a payment or a place in a status list that nobody frees. Do that on the event `Completed`.

For a presentation during issuance, set `Config.verifier`, and let `Authorizing.presentation` call `vein.vp.create_request` with a verifier of the same tenant. Serve `vein.vp.answer` too. Without a verified presentation, `/credential` then refuses every token. So such an offer can't have a pre-authorized code too.

The wallet needs `vein.vci.Binding`, which chooses the keys for a credential.

## Wallet of OpenID4VCI

| Function | What |
|---|---|
| `resolve_offer(tenant, wallet, offer)`, `resolve_issuer(tenant, wallet, url)` | Reads an offer and the metadata of the issuer, in every version |
| `IssuerMetadata.wish(ids, server)` | Begins without an offer |
| `start(tenant, wallet, resolved, ask)` | Begins the authorization code flow: a browser or a presentation |
| `read_authorization_response`, `finish_presentation` | The code from either |
| `request_token`, `refresh_token` | Tokens. A refresh token works once, so store the new ones |
| `request_credentials`, `request_deferred` | Credentials that were checked. Nothing is stored yet |
| `Received.store(tenant)` | Stores one in the records of its format |
| `notify` | Tells the issuer what became of it |

Between the steps, the application keeps `Started`, `Tokens` and `Deferred`. They have JSON forms, and `Tokens` is a secret.

## Services of the application

| Service | What |
|---|---|
| `vein.Trusts` | Whom to trust for what (`getTrustedIssuersForVerification`). `Trusts.Unset()` accepts every DID and no certificate. `Trusts.Certificates(roots)` adds certificates. For `Cause.ClientAttestation` and `Cause.KeyAttestation`, the default is nobody for DIDs too, because every wallet can make a DID and attest itself |
| `vein.vci.Issuing`, `Authorizing`, `Approving`, `Binding` | See above |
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

OpenID4VCI:

- Versions `v1.draft15` (default), `v1` and `v1.draft11-14`.
- Pre-authorized code with a transaction code, authorization code, refresh token, chained and external authorization servers, token introspection, and a presentation during issuance.
- PAR, PKCE (`S256`), DPoP, attestations of wallets (also with one proof for both) and of keys, nonces, batches of up to 100, deferral, notifications, signed metadata, and encryption of requests and answers.
- The formats above and `jwt_vc_json-ld`.

## Not supported

OpenID4VCI:

- `credential_identifier` and `authorization_details`, the proof type `di_vp`, and an authorization request in a JWT (`request`). Credo refuses them too.
- Credentials that are bound to no key, as in Credo.
- A DID for an mdoc, a JWK for a W3C credential, and a DID together with a key attestation.
- W3C 2.0 credentials with `jwt_vc_json` or `ldp_vc`. `vc+sd-jwt` has them.
- An encrypted answer with a deferred credential before 1.0.

OpenID4VP:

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

For OpenID4VCI:

| Change | Test |
|---|---|
| `tx-code-attempt-limit`, `token-endpoint-issuer-scope`, `issuer-binding-methods`, `openid4vc-recoverable-credential-errors` | `refusal_tests` |
| `reject-jwk-signed-issuer-metadata`, `openid4vci-issued-credential-type` | `life_tests` |
| `reject-jwk-wallet-attestations`, `openid4vci-bind-client-instance-key` | `token_tests` |
| `openid4vci-refresh-token-dpop-binding`, `openid4vci-verify-refresh-token-first`, `openid4vci-refresh-before-credential-request` | `token_tests` |
| `openid4vc-exclude-symmetric-algorithms` | `life_tests`, `refusal_tests` |
| `openid4vc-concurrent-session-updates` | `race_tests`, `authorize_tests` |
| `openid4vc-credential-request-encryption`, `openid4vc-credential-response-encryption`, `holder-credential-encryption` | `life_tests` |
| `openid4vc-signed-issuer-metadata`, `openid4vci-issuer-info`, `access-token-key-rotation`, `openid4vc-issuer-endpoint-status-codes` | `life_tests` |
| `openid4vci-auth-code-flow-state`, `chained-upstream-dpop`, `chained-dpop-default-policy`, `chained-dpop-disable` | `authorize_tests` |
| `issuer-attestation-jwts-verified-request-handler` | `refusal_tests` |

Of Bloodoath alone, for OpenID4VCI:

- The answer of an introspection counts only if the token is active, and is for this issuer if it says for whom it is.
- A proof for a client attestation without `iat` may be valid for five minutes at most.
- An access token of another server needs `exp`.
- An access token counts only if its server is the one that the offer names for this grant. Otherwise a wallet could go around a transaction code, a login or a presentation. Credo takes a token of any server of the issuer.
- `/credential` wants a verified presentation if the session requires one, whatever the token says.
- `dpop_required` counts for tokens of other servers too, also with an offer. Credo looks at it only without an offer.
- A DID can sign an attestation of a wallet or of its keys only if `Trusts` names it. Credo accepts every DID.
- Client secrets are references to `spleen` (`clientSecretKey`), and not in the record.
- The wallet stores nothing by itself. It refuses a credential that is bound to another key than those that it proved.

Of Bloodoath alone, for OpenID4VP:

- `request_uri_method: .Post` and `response_code` on the side of the verifier.
- A wallet gets no reason why a presentation was refused. The session has it.
- The submission is compared with the definition, and the number of credentials with the query, before any presentation is verified. The first presentation that is wrong ends the rest. Credo verifies all of them first.
- An address with a user name is refused everywhere.
- A redirect can't have a scheme that a browser runs, such as `javascript:`.
- The wallet refuses an expired request, and an `x509_san_dns` request whose `response_uri` has another host.
- The key of a session is deleted when the session ends, or a minute after it expires.
- A wallet answers a request of draft 24 by `did` or `redirect_uri` as draft 24. Credo's wallet answers as 1.0, and Credo's verifier then refuses mdocs and everything over the Digital Credentials API.
- `x509_hash` is newer than draft 24. A verifier can't use both for mdocs or over the Digital Credentials API, because wallets would take the request for 1.0.

## Credo's functions

| Credo | Bloodoath |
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
| `issuer.createIssuer`, `getIssuerByIssuerId`, `getAllIssuers` | `vein.vci.create_issuer`, `find_issuer`, `marrow.record.search<OpenId4VcIssuerRecord>` |
| `issuer.updateIssuerMetadata`, `updateIssuer` | `vein.vci.update_issuer` |
| `issuer.rotateAccessTokenSigningKey` | `vein.vci.rotate_access_token_key`, `delete_previous_access_token_keys` |
| `issuer.createCredentialOffer`, `createStatelessCredentialOffer` | `vein.vci.create_credential_offer`, `create_stateless_offer` |
| `issuer.createCredentialResponse`, `createDeferredCredentialResponse` | `vein.vci.answer`, which asks `Issuing` |
| `issuer.getIssuerMetadata` | `vein.vci.metadata_of` |
| `issuer.getIssuanceSessionById`, `deleteIssuanceSessionById` | `vein.vci.find_session`, `delete_session` |
| `holder.resolveIssuerMetadata`, `resolveCredentialOffer` | `vein.vci.resolve_issuer`, `resolve_offer` |
| `holder.resolveOpenId4VciAuthorizationRequest` | `vein.vci.start` |
| `holder.retrieveAuthorizationCodeUsingPresentation` | `vein.vci.finish_presentation` |
| `holder.parseAuthorizationCodeFromAuthorizationResponse` | `vein.vci.read_authorization_response` |
| `holder.requestToken`, `refreshToken` | `vein.vci.request_token`, `refresh_token` |
| `holder.requestCredentials`, `requestDeferredCredentials` | `vein.vci.request_credentials`, `request_deferred` |
| `holder.sendNotification` | `vein.vci.notify` |

## Weaknesses

- `Issuing` and `Approving` can be asked about a request that is refused afterwards.
- Without DPoP, who steals an access token can use it for as long as it lasts, 3 minutes by default. DPoP is off by default, as in Credo.
- A chained server without `redirectUris` lets a wallet name any https address or scheme of an app for the way back. Set them.
- An external authorization server is asked for its metadata and keys at each request, because nothing is cached.
- The status of a W3C credential is not read. `Shown.has_unexamined_status()` says that there is one, so that the
  credential may be revoked.
- `Vetting` can be asked twice about one answer that arrives twice at the same time.
- A redirect without `adds_response_code` does not show that the browser belongs to who presented the credentials.
- An unsigned request (`redirect_uri`) proves nothing about the verifier. Show its address to the user.

## Tests

### OpenID4VCI

`vci/library_tests` works in both directions with `@openid4vc/openid4vci` 0.6.0. It repeats the 37 requests that the library's wallet sent to our issuer, and our wallet reads the answers of an issuer that was made with the library. That issuer checked what our wallet sent: tokens, DPoP, PKCE, PAR, proofs, deferral and notifications. `testdata/README.md` says how this was recorded.

The cases of Credo's `openid4vci*.e2e.test.ts`, `openid4vc-batch-issuance`, `openid4vc-presentation-during-issuance` and `openid4vc-wallet-key-attestation` are in `flow_tests`, `authorize_tests`, `token_tests` and `life_tests`. Those of `openid4vci-holder.test.ts`, with answers that Animo, MATTR and walt.id gave in 2024, are in `other_tests`. Credo pretends there that MATTR's credential is valid. It has expired, and here the wallet refuses it. Left out:

- A presentation with a presentation definition before issuance: only DCQL is tested there. `vein.vp` tests both.
- A presentation during issuance together with a batch of mdocs and a key attestation. Each of them has its own test.

`race_tests` has two replicas on SQLite, and eight on PostgreSQL with `scripts/test-marrow.sh`. Three tests take more than a second and have the tag `slow`.

### OpenID4VP

`vp/library_tests` reads what `@openid4vc/openid4vp` 0.6.0 made: requests in all three versions, encrypted answers, and how it guesses versions and names in 34 requests. `testdata/README.md` says how this was recorded. `format_tests` has the encrypted answer of OpenID4VP 1.0, section 8.3. The examples of that specification for session transcripts are in `capsid`.

The cases of Credo's `openid4vp-*.e2e.test.ts` and `openid4vc-verifier.test.ts` are in `flow_tests`, `format_tests`, `choice_tests` and `ending_tests`. Issuing over OpenID4VCI, which some of those cases do first, is left out: the credentials are put into the wallet. `OpenId4VcVerifierModule.test.ts` is about Credo's dependency injection, which Bloodoath does not have.

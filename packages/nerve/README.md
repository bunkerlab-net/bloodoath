# nerve

The protocols of DIDComm: invitations, connections, messages between people, mediation, credentials, proofs, and the
smaller ones. v1 is Credo 0.7.5, v2 is the 0.8.0 alpha (commit `4c6f49b`) with DIDComm Messaging v2.1. `synapse` opens
and seals the messages.

## Protocols

| Setting in `Spoken` | Protocols | DIDComm |
|---|---|---|
| `out_of_band` | Out-of-Band 1.1, `connections/1.0/invitation`, messages with `~service` | v1 |
| | Out-of-Band 2.0 | v2 |
| `did_exchange`, `connections` | DID Exchange 1.1, Connections 1.0 | v1 |
| `did_rotate` | DID Rotate 1.0 with hangup. In v2, `from_prior` does this | v1 |
| `trust_ping` | Trust Ping 1.0, 2.0 | v1, v2 |
| `basic_messages` | Basic Message 1.0, and 2.0 | v1, both |
| `discover_features` | Discover Features 1.0, and 2.0 | v1, both |
| `problem_reports` | `notification/1.0/problem-report`; Report Problem 2.0, Empty 1.0 | v1; v2 |
| `mediation` | Coordinate Mediation 1.0, 2.0 | v1, v2 |
| `message_pickup` | Message Pickup 1.0 and 2.0, 4.0 | v1, v2 |
| `issue_credential`, `issue_credential_v1` | Issue Credential 2.0; 1.0 | both; v1 |
| `present_proof`, `present_proof_v1` | Present Proof 2.0; 1.0 | both; v1 |
| `revocation_notification` | Revocation Notification 1.0, 2.0, for holders | both |
| `action_menu`, `question_answer`, `drpc` | Action Menu 1.0, Question Answer 1.0, DRPC 1.0 | v1 |

The last row and the two versions 1.0 are off by default, because these are separate packages in Credo. DIDComm v2 is off until
`Config.wire.didcomm_versions` has it. `synapse` refuses an envelope of the other version than that of the connection, and
a protocol that does not run over the version gets a problem report.

## What an application calls

```blood
provide { synapse.Handlers.Nothing(), nerve.Protocols(config) } {
    let answer = synapse.receive_http(config.wire, media, body)?
}
```

`Protocols` has every layer that the settings turn on. To add a protocol, put its layer behind it in the list. A layer
wraps the ones before it. Do the errands of both packages:

- `marrow.outbox.take(nerve.ERRANDS, nerve.ERRAND_TTL_MS)`, then `nerve.run_errand(config, errand)`
- `marrow.outbox.take(synapse.ERRANDS, ..)`, then `synapse.run_errand(config.wire, errand)`

Several workers can do so at the same time. The messages that one mediator kept for us are opened one after the other.

`config.wire` is the `synapse.Config` with the endpoints, the versions, and whether we are a mediator. Functions that
send something store the message with the change, and a worker sends it. Only a new key behind a mediator is different:
`create_routing` waits until the mediator knows the key.

| Area | Functions |
|---|---|
| Invitations | `create_invitation`, `create_legacy_invitation`, `create_legacy_connectionless_invitation`, `receive_invitation`, `receive_invitation_from_url`, `receive_implicit_invitation`, `accept_invitation`, `find_out_of_band`, `find_out_of_bands`, `find_by_created_invitation_id`, `find_by_received_invitation_id`, `delete_out_of_band` |
| Their form | `Invitation.from_url`, `in_url`, `from_value`, `to_url`, `to_wire`, `to_value`, `request_messages`, `OutOfBandRecord.invitation` |
| Connections | `accept_request`, `accept_response`, `find_connections`, `add_connection_type`, `remove_connection_type`, `rotate`, `hangup`, `remove_previous_dids`, `delete_connection`, `send_ping`, `report_problem`. One connection by id is `synapse.find_connection` |
| Text | `send_basic_message`, `find_basic_messages`, `find_basic_message`, `delete_basic_message` |
| Features | `features`, `query_features`, `disclose_features` |
| Ways | `create_routing` |
| Having a mediator | `request_mediation`, `set_default_mediator`, `find_default_mediator`, `notify_keylist_update`, `query_keylist` (v2), `find_mediation`, `find_mediations`, `find_mediation_by_connection` |
| Being a mediator | `grant_mediation`, `deny_mediation`, `mediator_routing_did` (v2) |
| Picking up | `pick_up`, `pick_up_live` |
| A socket that somebody opened to us | `Socket.new`, `receive`, `collect`, `sent`, `put_back`, `is_live`. It is `synapse.Session` with live mode |
| Menus | `request_menu`, `send_menu`, `perform_action`, `find_active_menu`, `clear_active_menu` |
| Questions | `send_question`, `send_answer`, `find_questions`, `find_question` |
| Calls | `send_drpc_request`, `send_drpc_response`, `find_calls`, `find_call`, `delete_call` |
| Credentials, issuer | `offer_credential`, `create_credential_offer`, `accept_credential_proposal`, `negotiate_credential_proposal`, `accept_credential_request`, `send_revocation_notification` |
| Credentials, holder | `propose_credential`, `accept_credential_offer`, `negotiate_credential_offer`, `decline_credential_offer`, `accept_credential` |
| Credentials, both | `send_credential_problem`, `credential_format_data`, `find_credential_exchange`, `find_credential_exchanges`, `delete_credential_exchange` |
| Proofs, verifier | `request_proof`, `create_proof_request`, `accept_proof_proposal`, `negotiate_proof_proposal`, `accept_presentation` |
| Proofs, holder | `propose_proof`, `create_proof_proposal`, `proof_candidates`, `ProofCandidates.select`, `accept_proof_request`, `negotiate_proof_request`, `decline_proof_request` |
| Proofs, both | `send_proof_problem`, `proof_format_data`, `find_proof_exchange`, `find_proof_exchanges`, `delete_proof_exchange` |

### Credentials and proofs

| `Config.credential_formats` | Default | Content |
|---|---|---|
| `AnonCreds` | On | AnonCreds |
| `Indy` | Off | The same with old identifiers. The only format of version 1.0 |
| `DataIntegrity` | On | RFC 0809: a link secret (`anoncreds-2023`), or a proof for version 1.1 or 2.0 (`eddsa-jcs-2022`, `ecdsa-jcs-2019`) |
| `JsonLd` | On | RFC 0593: version 1.1 with `Ed25519Signature2018` or `Ed25519Signature2020` |
| `W3cV2SdJwt` | On | RFC 0881: version 2.0 as an SD-JWT |
| `SdJwtVc` | Off, experimental | RFC 0884: SD-JWT VC |

| `Config.proof_formats` | Default | Content |
|---|---|---|
| `AnonCreds`, `Indy` | On, off | AnonCreds, with new and old identifiers |
| `PresentationExchange` | On | RFC 0510: W3C credentials of version 1.1, and AnonCreds in their W3C form |
| `Dcql` | Off, experimental | RFC 0882: `dc+sd-jwt`, `vc+sd-jwt`, `ldp_vc` |

The formats in one request for a proof are alternatives, as in RFC 0454 and Credo: the holder can answer one of them. What
is asked for inside of a format must all be there. With `contentApproved`, a presentation needs every format to be
acknowledged by itself.

**Who decides.** `auto_accept_credentials` and `auto_accept_proofs`, or `auto_accept` of one exchange, answer by themselves.
Before that, a handler asks the service `Choices`, where an application says `Rules`, `Wait`, `Accept` or `Decline`. The
message, the decision and the answer are stored in one transaction. After `Wait`, any replica can go on with the
functions above. `Choices.Settings()` leaves everything to the settings. If an answer can't be made, for example because
the key is missing, the message is stored and waits for the application.

**Services.** `Protocols` also needs the bundle `Papers`: `antibody.Registries`, `tissue.Contexts`, `tissue.Grafts` and
`serum.TypeMetadata`. `tissue.Grafts.Nothing()` is right, because this package calls `antibody` itself.

**What a presentation is made for.** The nonce of an AnonCreds or DCQL request is always new. Presentation Exchange gets a
random challenge, and our DID in the connection as its domain, unless the caller gives others. Use a challenge of your
own only once. A DCQL request names our DID as its audience. Without a connection, the caller names the DID of the
invitation's service in `audience_did`.

### Without an endpoint

Somebody who has no endpoint asks a mediator:

1. Accept the mediator's invitation, then `request_mediation(tenant, config, connection_id)`.
2. When the event `DidCommMediationStateChanged` says `granted`, call `set_default_mediator`. New invitations and DIDs
   then lead to the mediator.
3. Call `pick_up` from time to time, or run `pick_up_live` in a task. One replica at a time should do this, for example
   under `marrow.lease`.

## Records, states and events

States and names of members are Credo's. An event has the id of the record, `state` and `previousState`, and not the
whole record as in Credo. Two events of one millisecond have no order, so follow `previousState`.

| Record | States | Event |
|---|---|---|
| `OutOfBandRecord` | Sender: `await-response`, `done`. Receiver: `initial`, `prepare-response`, `done` | `DidCommOutOfBandStateChanged`, and `DidCommHandshakeReused` |
| `ConnectionRecord` | Requester: `request-sent`, `response-received`, `completed`. Responder: `request-received`, `response-sent`, `completed`. Both: `abandoned` | `ConnectionStateChanged`, `ConnectionDidRotated` |
| `MediationRecord` | `requested`, `granted`, `denied` | `DidCommMediationStateChanged`, `DidCommRecipientKeylistUpdated` |
| `BasicMessageRecord` | None | `DidCommBasicMessageStateChanged` |
| `ActionMenuRecord`, one for each role in a connection | Requester: `awaiting-root-menu`, `preparing-selection`, `done`. Responder: `preparing-root-menu`, `awaiting-selection`, `done`. Both: `null` | `ActionMenuStateChanged` |
| `QuestionAnswerRecord` | `question-sent`, `answer-received`; `question-received`, `answer-sent` | `QuestionAnswerStateChanged` |
| `DrpcRecord` | `request-sent` or `request-received`, then `completed` | `DrpcRequestStateChanged`, `DrpcResponseStateChanged` |
| `CredentialRecord` | Issuer: `proposal-received`, `offer-sent`, `request-received`, `credential-issued`, `done`. Holder: `proposal-sent`, `offer-received`, `request-sent`, `credential-received`, `done`, `declined`. Both: `abandoned` | `DidCommCredentialStateChanged`, `DidCommRevocationNotificationReceived` |
| `ProofRecord` | Verifier: `proposal-received`, `request-sent`, `presentation-received`, `done`. Prover: `proposal-sent`, `request-received`, `presentation-sent`, `done`, `declined`. Both: `abandoned` | `DidCommProofStateChanged` |

Events without a record: `DidCommTrustPingReceivedEvent`, `DidCommTrustPingResponseReceivedEvent`,
`DidCommFeatureQueryReceived`, `DidCommFeatureDisclosureReceived`, `DidCommMessagePickupCompleted`, and
`DidCommProblemReportReceived`, which Credo only logs.

## Writing another protocol

- One layer of `synapse.Handlers` for each protocol, as `Questions` in `question.blood`.
- A handler begins with `Inbound.ready_connection()`, or with `current_connection()` if it changes who the other side is
  or what it gets from us. It checks everything, and collects what follows in a `Change`.
  `Change.commit()` stores the records, events, answer and errands in one transaction, together with the mark that the
  message was handled.
- A new kind of record needs a variant in `Write`. What must exist once gets a unique value in `Kept.uniques`.
- A test is a scene in `scenes_tests.blood` with people from `harness_tests.blood`. It runs on both databases, and every
  message goes through the outbox, the envelope and `receive_http`.

## Replicas

Records are saved with the version that was read, so of two replicas with the same request, response or reuse one wins.
The other answers 503 or 409, and the sender tries again. An invitation for one use is closed in the transaction that
stores its connection. Two first messages of v2 give their connection the same id, so there is one.
Different requests or presentations for one exchange at the same time are answered once. `antibody` reserves the places in
a revocation registry, and a step that is lost can leave a place unused, but never gives one out twice.

## What Credo 0.7.5 accepts and this refuses

| Fix | What is refused |
|---|---|
| `didcomm-authenticated-connection-changes` | Whatever changes a record without a proven sender, also a message inside of an invitation |
| `did-created-key-binding` and the check of signatures | A response whose DID document is signed only with its own keys, and not with a key of the invitation |
| | A request that was not sealed with a key of its DID |
| `didcomm-hangup-abandoned` | Messages on a connection that was hung up. It gets the state `abandoned` |
| | In v1, a rotation, a hangup, a reuse of the connection, or a message about mediation or pickup from a DID that was replaced |
| | A delivery or a batch of Message Pickup from anybody but a mediator that we asked for mediation. `pick_up` fails for others too |
| `mediator-keylist-key-ownership` | A key that another client of the mediator has. `create_routing` then fails. 0.7.5 goes on with a key that gets no messages |
| | An answer to a keylist update that does not name every key. 0.7.5 looks only at the entries that are there |
| `quiet-sessions-reply` | Live mode on a single HTTP request. Pickup 2.0 answers `live_delivery: false`, 4.0 with `e.m.live-mode-not-supported` |
| | An answer that the question did not offer |
| | An empty list of DRPC requests, and a menu with two options of one name |
| | Lists with more than 100 entries, and more than 10 services or 10 keys of a service |
| `revocation-notification-holder-role` | A revocation notification from a holder, or from anybody but the issuer of the exchange |
| `verify-di-v1-credential` | A credential of version 1.1 in the format `dataIntegrity` whose proof is wrong |
| `w3c-v2-sd-jwt-0881-binding-rules` | A proof of a key with an algorithm, DID method or purpose that the offer does not have, and a credential that is bound to another key. The same for `dataIntegrity` |
| `credential-offer-parent-thread-id` | A message with a parent thread in an invitation |
| | A request for `jsonld` that differs from the offer. 0.7.5 signs what the request says |
| | A request without an offer in its thread, which 0.7.5 stores and can't answer |
| | A sealed message with only a `~service`, from somebody without a connection and in no invitation |
| | Messages with a format or an attachment twice, or with more than 10 formats |
| | A presentation with a credential that is bound to nobody, or that its submission does not name |

Also from the alpha, as they change neither the wire nor a default: padded and standard base64 in URLs, short URLs that
keep the kind of the invitation, reuse for each DID of an invitation and for the older forms of a DID, and the removal of
a connection's keys at the mediator after a hangup.

## Different from Credo

- Private addresses in a short URL are refused, for each redirect too, and one from `https` to `http`.
- The invitation in a connection by a public DID is a new record for each use, and the owner of the DID accepts each
  request, as in Credo.
- `reuse_wait_ms` is an errand. If nobody answers in this time, a worker makes a new connection.
- A message that was picked up becomes an errand in the transaction that confirms it. If a replica dies, it is opened
  later. A delivery with something in it that can't be read is confirmed too, or it would come again forever. One that is
  refused later is only logged, as if it had come over HTTP.
- A delivery has at most half as many bytes as a message may have, so that its receiver can read it.
- Pickup messages are never put into the queue.
- A receiver of Pickup 4.0 asks again until a delivery is empty, because nobody answers its confirmation.
- `recvRequest` and `recvResponse` of DRPC, `returnWhenIsConnected` and the synchronous queries of features wait in
  memory in Credo. Here the application reads the event or the record.
- Attributes of a feature other than `id` and `roles` are kept in the event and can't be sent.
- Linked attachments of credential previews don't exist in 0.7.5, and neither do they here.
- One DCQL presentation that is wrong makes the whole answer wrong. The alpha drops it and looks at the rest.
- A DCQL query with a format that nobody knows is refused, also if it is optional.
- `w3cV2SdJwt` can be issued to a bare key, but our holder only proves the key of a DID: the stored credential has no place
  for the name of the key.
- A presentation definition can ask an AnonCreds credential only for what its proof covers: the issuer and the subject's
  claims. Its `type`, context, dates and the `schema` of version 1 match nothing.
- `tissue` accepts a W3C credential of version 2 whose `credentialStatus` nobody can read. Ask `Credential.has_status()`
  before you rely on it.
- `expiresTime` of proof requests is a feature of the alpha that nobody acts on, and is not here.

## Known weaknesses

- DID Rotate 1.0 has no proof that the other side has the new DID. Whoever they name gets our messages.
- Version 1.0 of Message Pickup confirms nothing. If the answer gets lost, so do its messages.
- Two replicas can both ask a mediator for the same queue. Each message still goes to one of them.
- If a step fails after a new key was made, the key stays in OpenBao without use, unless the mediator refused it.
- A connection of v2 by a first message needs `auto_create_connection_on_first_message`, which is off as in the alpha.
- `max_connections` refuses requests and first messages when a tenant has so many connections. Credo has no such limit, and
  here it is off without a setting. Several messages at the same moment can go over it by their number.
- A status of Pickup 4.0 says `live_delivery` only as the answer to a change of the mode, because no replica knows which
  sockets the others hold.

## Tests

`blood test packages/nerve` runs every scene on SQLite, and `scripts/test-marrow.sh packages/nerve` on PostgreSQL too.
The invitations in `oob_tests.blood` are the fixtures of Credo's `OutOfBandInvitation.test.ts`,
`ConnectionInvitationMessage.test.ts` and `parseInvitation.test.ts`. The text with the hovercraft is the example of Aries
RFC 0095. `old_document_tests.blood` has the document of Credo's `connections/__tests__/helpers.test.ts` and what becomes
of it.

`testdata/credo-*.json` has whole exchanges between two agents of real Credo, as plaintext: 0.7.5 for every format of both
protocols, and the alpha for `sdJwtVc` and `dcql`. `recorded_tests.blood` receives them, and compares every message with the
one that we write for the same input, down to the content of the attachments. A holder with a link secret can't take
Credo's credential there, because only Credo has that secret. `KNOWN` lists the differences that are meant:

- Credo writes an empty `~attach` in requests for credentials.
- The alpha names the invitation in its first messages of a connection of v2. We do too, but only when they are sent.

`testdata/rfc.json` has the examples of the RFCs that are whole. The others have words where the content belongs.

These cases of Credo have no test here:

| Case | Why |
|---|---|
| `*Module.test.ts`, `*ModuleConfig.test.ts` | They test modules and dependency injection |
| `ConnectionRepository.test.ts` | Connections are not cached |
| `ConnectionService.test.ts`: `getById` and the like | They test a mock |
| `v1-connectionless-proofs.e2e.test.ts`: both sides with a mediator | `mediation_tests.blood` has the way through a mediator, and the scenes for proofs the exchange without a connection |
| `V*CredentialProtocol*.test.ts`, `V*ProofProtocol.test.ts` | They test mocks. The scenes go through the same steps with real formats |
| `anoncreds/src/updates/**` | They upgrade databases of old versions of Credo |
| The examples of RFC 0036, 0037, 0453 and 0454 | They are templates without content. The recorded messages have the same members |
| `MessagePickupSessionService.test.ts`, `MessagePickupApi.test.ts` | There is no table of sessions. `Socket` belongs to one socket |
| `mediation.test.ts`: restart of the recipient | Every step here runs with a new connection to the database |
| `models/did/*.test.ts` | They test classes. `old_document_tests.blood` tests what becomes of such a document |
| The cases that wait for an answer (`awaitDisclosures`, `awaitCompletion`, DRPC timeouts) | Nothing waits in memory |

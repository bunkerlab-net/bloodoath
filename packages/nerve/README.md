# nerve

The protocols of DIDComm: invitations, connections, messages between people, mediation, and the smaller ones. v1 is
Credo 0.7.5, v2 is the 0.8.0 alpha (commit `4c6f49b`) with DIDComm Messaging v2.1. `synapse` opens and seals the
messages.

Issue Credential, Present Proof and Revocation Notification are not here yet.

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
| `action_menu`, `question_answer`, `drpc` | Action Menu 1.0, Question Answer 1.0, DRPC 1.0 | v1 |

The last row is off by default, because these are separate packages in Credo. DIDComm v2 is off until
`Config.wire.didcomm_versions` has it. A message on a connection of the other version is refused with a problem report.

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

Events without a record: `DidCommTrustPingReceivedEvent`, `DidCommTrustPingResponseReceivedEvent`,
`DidCommFeatureQueryReceived`, `DidCommFeatureDisclosureReceived`, `DidCommMessagePickupCompleted`, and
`DidCommProblemReportReceived`, which Credo only logs.

## Writing another protocol

- One layer of `synapse.Handlers` for each protocol, as `Questions` in `question.blood`.
- A handler begins with `Inbound.ready_connection()`, checks everything, and collects what follows in a `Change`.
  `Change.commit()` stores the records, events, answer and errands in one transaction, together with the mark that the
  message was handled.
- A new kind of record needs a variant in `Write`. What must exist once gets a unique value in `Kept.uniques`.
- A test is a scene in `scenes_tests.blood` with people from `harness_tests.blood`. It runs on both databases, and every
  message goes through the outbox, the envelope and `receive_http`.

## Replicas

Records are saved with the version that was read, so of two replicas with the same request, response or reuse one wins.
The other answers 503 or 409, and the sender tries again. An invitation for one use is closed in the transaction that
stores its connection. Two first messages of v2 give their connection the same id, so there is one.

## What Credo 0.7.5 accepts and this refuses

| Fix | What is refused |
|---|---|
| `didcomm-authenticated-connection-changes` | Whatever changes a record without a proven sender, also a message inside of an invitation |
| `did-created-key-binding` and the check of signatures | A response whose DID document is signed only with its own keys, and not with a key of the invitation |
| | A request that was not sealed with a key of its DID |
| `didcomm-hangup-abandoned` | Messages on a connection that was hung up. It gets the state `abandoned` |
| `mediator-keylist-key-ownership` | A key that another client of the mediator has. `create_routing` then fails. 0.7.5 goes on with a key that gets no messages |
| | An answer to a keylist update that does not name every key. 0.7.5 looks only at the entries that are there |
| `quiet-sessions-reply` | Live mode on a single HTTP request. Pickup 2.0 answers `live_delivery: false`, 4.0 with `e.m.live-mode-not-supported` |
| | An answer that the question did not offer |
| | An empty list of DRPC requests, and a menu with two options of one name |
| | Lists with more than 100 entries, and more than 10 services or 10 keys of a service |

Also from the alpha, as they change neither the wire nor a default: padded and standard base64 in URLs, short URLs that
keep the kind of the invitation, reuse for each DID of an invitation and for the older forms of a DID, and the removal of
a connection's keys at the mediator after a hangup.

## Different from Credo

- Private addresses in a short URL are refused, for each redirect too, and one from `https` to `http`.
- The invitation in a connection by a public DID is a new record for each use, and the owner of the DID accepts each
  request, as in Credo.
- `reuse_wait_ms` is an errand. If nobody answers in this time, a worker makes a new connection.
- A message that was picked up becomes an errand in the transaction that confirms it. If a replica dies, it is opened
  later. A delivery with something in it that can't be read is confirmed too, or it would come again forever.
- A delivery has at most half as many bytes as a message may have, so that its receiver can read it.
- Pickup messages are never put into the queue.
- A receiver of Pickup 4.0 asks again until a delivery is empty, because nobody answers its confirmation.
- `recvRequest` and `recvResponse` of DRPC, `returnWhenIsConnected` and the synchronous queries of features wait in
  memory in Credo. Here the application reads the event or the record.
- Attributes of a feature other than `id` and `roles` are kept in the event and can't be sent.

## Known weaknesses

- DID Rotate 1.0 has no proof that the other side has the new DID. Whoever they name gets our messages.
- Version 1.0 of Message Pickup confirms nothing. If the answer gets lost, so do its messages.
- Two replicas can both ask a mediator for the same queue. Each message still goes to one of them.
- If a step fails after a new key was made, the key stays in OpenBao without use, unless the mediator refused it.
- A connection of v2 by a first message needs `auto_create_connection_on_first_message`, which is off as in the alpha.
- A status of Pickup 4.0 says `live_delivery` only as the answer to a change of the mode, because no replica knows which
  sockets the others hold.

## Tests

`blood test packages/nerve` runs every scene on SQLite, and `scripts/test-marrow.sh packages/nerve` on PostgreSQL too.
The invitations in `oob_tests.blood` are the fixtures of Credo's `OutOfBandInvitation.test.ts`,
`ConnectionInvitationMessage.test.ts` and `parseInvitation.test.ts`. The text with the hovercraft is the example of Aries
RFC 0095. `old_document_tests.blood` has the document of Credo's `connections/__tests__/helpers.test.ts` and what becomes
of it. All other messages in the tests are written after the RFCs, and are not copied from them.

These cases of Credo have no test here:

| Case | Why |
|---|---|
| `*Module.test.ts`, `*ModuleConfig.test.ts` | They test modules and dependency injection |
| `ConnectionRepository.test.ts` | Connections are not cached |
| `ConnectionService.test.ts`: `assertConnectionOrOutOfBandExchange`, `getById` and the like | The first belongs to messages without a connection, which only credentials and proofs send. The others test a mock |
| `MessagePickupSessionService.test.ts`, `MessagePickupApi.test.ts` | There is no table of sessions. `Socket` belongs to one socket |
| `mediation.test.ts`: restart of the recipient | Every step here runs with a new connection to the database |
| `models/did/*.test.ts` | They test classes. `old_document_tests.blood` tests what becomes of such a document |
| The cases that wait for an answer (`awaitDisclosures`, `awaitCompletion`, DRPC timeouts) | Nothing waits in memory |

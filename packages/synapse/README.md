# synapse

The transport half of DIDComm: messages, envelopes, receiving, sending, mediation and the queue, for DIDComm v1
(Credo 0.7.5) and DIDComm v2.1 (Credo 0.8.0 alpha). The protocols are in `nerve`, which adds them as a layer of
`Handlers`.

DIDComm v2 is off by default. `Config { didcomm_versions: [.V1, .V2] }` turns it on.

## What an application calls

| Function | Does |
|---|---|
| `receive_http(config, media, body, owner)` | Handles the body of a `POST` and gives the `Answer` to send back, if there is one. On a fault, answer with `Fault.status()` |
| `Session.new(config, owner)`, `Session.receive(frame)` | The same for a WebSocket. The application keeps the session while the socket is open |
| `Session.collect()`, `Session.sent(ids)`, `Session.put_back(ids)` | What waits for the other end of the socket. Call `collect` twice a second |
| `run_errand(config, errand)` | Does one row that `marrow.outbox.take(synapse.ERRANDS, ..)` gave. Take it for longer than sending takes: 15 seconds for each way to the receiver, or what a `cannula.Budget` allows for all of them |

Everything here needs the bundle `Wire`. Without `owner`, a message is for the tenant that has the key or DID that it
was sealed for.

Messages for one connection are sent one after the other, in their order. If one can't be delivered, the others for this
connection wait until it was sent or given up, and those for other connections go on. So any number of workers can call
`run_errand` at the same time.

## What a protocol calls

```blood
layer Pings(): synapse.Handlers needs { synapse.Handlers, sql.Db, std.sys.Random } {
    fn handles(kind: synapse.MessageType) -> bool { kind.protocol.name == "trust_ping" || synapse.Handlers.handles(kind) }
    fn handle(inbound: synapse.Inbound) -> Option<synapse.Outbound> fails { synapse.Fault } {
        if !inbound.message.is(PING) { return synapse.Handlers.handle(inbound)? }
        let answer = synapse.Message.new(PING_RESPONSE)?
        answer.set_thread_id(inbound.message.thread_id())
        .Some(synapse.Outbound { message: answer })
    }
    fn welcome(inbound: synapse.Inbound) -> Option<str> fails { synapse.Fault } { synapse.Handlers.welcome(inbound)? }
}
```

- A layer that needs `Handlers` wraps the one around it. That is how middleware works. A chain ends with
  `Handlers.Nothing()`.
- `Inbound.ready_connection()` gives the connection only if the envelope proves that its other side sent the message.
  Start with it whenever something changes. `ready_connection_unproven()` is for handlers that change nothing.
- `Inbound.current_connection()` also wants the DID that the other side has now. Use it for everything that decides who
  the other side is or what it gets from us, such as a new DID, an end, mediation and the queue.
- `Inbound.settle()` marks the message as handled. Call it in the transaction of the change. If the handler does not,
  the receiver does it afterwards.
- `post(tenant, outbound)` and `Inbound.post(outbound)` store a message in the outbox. Call them in the transaction of
  the change that the message follows from.
- `welcome` is asked when a DID without a connection writes to a DID of ours with v2, which can answer an invitation.

| Area | Functions |
|---|---|
| Messages | `Message.new`, `parse`, `from_value`, `from_v2`, `to_v2`, and one function for each decorator |
| Types | `MessageType.parse`, `ProtocolUri.parse`, `supports_message`, `supports_protocol` |
| Attachments | `Attachment.bytes`, `content_json`, `sign`, `signers`, `sign_field`, `open_signed_field` (`~sig`) |
| Problem reports | `ProblemReport.to_message`, `to_message_v2`, `from_message` |
| Envelopes | `pack_v1`, `pack_authcrypt`, `pack_anoncrypt`, `pack_signed` |
| Connections | `ConnectionRecord`, `find_connection`, `find_by_dids`, `remember_did`, `make_from_prior` |
| Our keys | `route_did` for each new DID that gets messages, `expect_key` for a key that has no DID yet |
| Ways | `routes_of`, `versions_of` |
| Mediation | `MediationRecord`, `granted_to`, `update_keylist`, `mediator_routing_keys`, `queue_message` |
| Stored messages | `save_message`, `save_or_update_message`, `find_message` |

Call `route_did` in the transaction that stores a DID. Without it, a message for that DID goes to the root tenant, which
has no key for it.

## Each message once

A message is claimed for 60 seconds before its handler runs, and remembered for 24 hours after it. If a replica dies, the
sender can send it again when the claim is over. While somebody is at it, the answer is 503. Credo handles a message as
often as it arrives.

Two messages of one sender can arrive together and change the same record. The one that loses changes nothing and is handled
again at once, up to five times, because Credo never sends a message again. After that the answer is 503.

An id counts for its sender only, so nobody can use up the ids of somebody else.

## What Credo 0.7.5 accepts and this refuses

| Fix | What is refused |
|---|---|
| `didcomm-v1-unpack-recipient-cap`, `tenants-inbound-recipient-cap` | An envelope with more than 8 recipients, before any key or tenant is looked for. The settings can allow more |
| | A message of v2 that is only signed and names more than 8 receivers. Each name costs a lookup |
| `didcomm-authenticated-connection-changes` | A message that nobody proved, on a connection that it would change |
| | A message without an envelope from the network: over HTTP, on a socket, or as the answer to a message of ours. Only `receive_plain` takes one, from a protocol that found it in an invitation |
| | An envelope of v1 on a connection of v2, and the reverse |
| | In v1, a new DID, a hangup, or a message about mediation or pickup from a DID that the other side has replaced. Its other messages are still delivered, and the answers go to the new DID |
| `mediator-keylist-key-ownership` | A key or DID that another receiver registered, in whichever form it is written. The database checks it, so it holds for replicas too |

Also taken from the alpha, as they change neither the wire nor a default:

- A DID URL that names a service finds only that one (`didcomm-service-lookup`).
- A mediator that loses the race for the routing key deletes the one it made.
- An answer goes back only on the request that it answers (`quiet-sessions-reply`).
- A forward for a receiver who is offline is queued in both versions.
- Our keys are found by whole ids, never by the end of one.

## Different from the alpha

- If a message can't be sealed with v2, it is not sent. The alpha then sends it with v1, which the other side did not
  agree to.
- A handler has to give its answer or store it. There is no search for another open session of a connection, because it
  can be at another replica. The queue takes that place.

DIDComm v2.1 contradicts itself about a message whose `to` does not name the receiver. "Message Layer Addressing
Consistency" calls it an error, and "Message Headers" says that it must be accepted with a warning. Like the alpha, this
accepts it and logs a warning, except for a signed message in an envelope, which has to name the receiver.

## Limits

| Setting | Default |
|---|---|
| `max_message_bytes` | 5 MiB, as Credo's transports |
| `max_v1_envelope_recipients`, `max_v2_envelope_recipients` | 8 |
| `max_attachments`, `max_attachment_bytes` | 100, and 2 MiB each |
| `max_queued_messages`, `max_queued_bytes` for each receiver | 5,000 and 50 MiB. Forwards that wait in the outbox count too |
| `max_recipient_keys` for each receiver | 1,000 |

An envelope of v2 has at most two layers of encryption and one signature. A mediator takes one layer off a forward for
each call. A DID document gives at most 10 ways with 10 keys each.

A forward for a full queue is refused with 503. One that can't be delivered or queued is dropped after its last attempt,
and does not count as a lost errand.

## Known weaknesses

- Replicas that queue at the same moment can go over the limits of the queue by the messages that they hold.
- A receiver can get a message twice, if a replica dies between sending it and removing its row.
- An outbound WebSocket is opened for one message, and waits for at most one answer. An application that wants to stay
  connected to a mediator keeps a socket of `cannula` and gives what arrives to `Session.receive`.
- `Fault.Undecryptable` does not say why, on purpose.
- The Ed25519 keys of v1 are in OpenBao's KV engine, because the transit engine can't use them for key agreement.
- If an answer on the same request gets lost, sending the message again brings no second one, because it was handled.
- A message that fails for a reason of its own holds up the later ones for the same connection, for up to 13 minutes.
- A socket stays bound to whoever opened it. If the other side replaces its DID later, a socket that was opened with the old
  one gets messages until it closes.

## Not supported

P-521 and Ed448 for DIDComm v2, `A192CBC-HS384`, and more than one signature on a message.

A `from_prior` whose `iss` is only an alias (`alsoKnownAs`) of the DID in the connection. The alpha follows it if both
documents name each other, and here the message is refused.

## Tests

`blood test packages/synapse` runs on SQLite, and `scripts/test-marrow.sh packages/synapse` on PostgreSQL too. `testdata/`
has the vectors of the DIDComm v2.1 appendix, those of SICPA in Credo's repository, two envelopes that Credo 0.5 made, and
the examples of Aries RFC 0019.

RFC 0019 has no private keys for its examples, so nobody can open them. The tests read them and find their recipients.
The appendix also has an example with P-521, which is left out.

`timing_tests.blood` measures packing and opening. With keys in memory and SQLite, one recipient, on an i7-1355U that
was also doing other work:

| Envelope | Pack | Open |
|---|---|---|
| v1 authcrypt | 0.43 ms | 0.97 ms |
| v2 authcrypt, X25519 | 0.26 ms | 0.49 ms |
| v2 authcrypt, P-256 | 0.34 ms | 0.82 ms |
| v2 authcrypt, P-384 | 0.80 ms | 1.49 ms |

These cases of Credo's transport half have no test here:

| Case | Why |
|---|---|
| `DidCommConfig.test.ts`, `MediatorModule.test.ts`, `MediationRecipientModule.test.ts` | They test modules and dependency injection |
| `DidCommMessageHandlerRegistry.test.ts` | There is no registry. `Handlers.handles` answers, and `supports_message` has the rules for versions |
| `DidCommDispatcher.test.ts`: the fallback handler, the handler that a middleware sets | The outermost layer decides both |
| `DidCommMessageProcessingFailed.test.ts` | The caller gets the fault as a value |
| `TransportService.test.ts`, and the cases of `DidCommMessageSender.test.ts` about finding a session | Sessions are not kept in a table. `Session` belongs to one socket |
| `DidCommMessageSender.test.ts`: `transportPriority`, no outbound transport | The document's order counts, and both transports are always there |
| `MediationRecipientService.test.ts`, `RoutingService.test.ts`, `mediation.test.ts`, `parseInvitation.test.ts` | They belong to protocols, which are in `nerve` |
| `updates/` | They change databases of older Credo versions |

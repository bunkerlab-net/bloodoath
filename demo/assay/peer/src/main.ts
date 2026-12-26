// The peer: real Credo behind an HTTP server that does what a test tells it.
//
//   PORT=4000 PEER_URL=http://localhost:4000 node src/main.ts
//
// `POST /do/<name>` with JSON calls one of the functions in `actions`, and answers with JSON. A failure is status 500 with
// its message. Everybody who reaches it can use the agent, so it belongs on a test network only.
import { once } from 'node:events'
import { DidCommAutoAcceptProof, DidCommHandshakeProtocol } from '@credo-ts/didcomm'
import express from 'express'
import { CONFIGURATIONS, type Peer, present, receive, startAgent } from './agent.ts'
import { openSchool, revoke, type School } from './school.ts'

type VciVersion = 'v1' | 'v1.draft15' | 'v1.draft11-14'
type VpVersion = 'v1' | 'v1.draft24' | 'v1.draft21'

const actions = {
  /** Who this is. */
  about: async (peer: Peer) => ({
    did: peer.identity.did,
    didUrl: peer.identity.didUrl,
    certificate: peer.identity.certificate.toString('pem'),
    // Credo 0.7.5 leaves an empty `id` in each presentation, which its JSON-LD library refuses.
    showsJsonLd: false,
  }),

  /** Offers a credential, and says how to get it. */
  offer: async (peer: Peer, own: { configuration: keyof typeof CONFIGURATIONS; version?: VciVersion; hasCode?: boolean }) => {
    const { credentialOffer, issuanceSession } = await peer.agent.openid4vc.issuer.createCredentialOffer({
      issuerId: peer.issuerId,
      credentialConfigurationIds: [own.configuration],
      version: own.version,
      preAuthorizedCodeFlowConfig: { txCode: own.hasCode ? { input_mode: 'numeric', length: 4 } : undefined },
    })
    return { offer: credentialOffer, sessionId: issuanceSession.id, txCode: issuanceSession.userPin }
  },
  issuance: async (peer: Peer, own: { sessionId: string }) => {
    const { state, errorMessage } = await peer.agent.openid4vc.issuer.getIssuanceSessionById(own.sessionId)
    return { state, errorMessage }
  },
  /** Takes an offer into the wallet, and returns the types of the records. */
  receive: async (peer: Peer, own: { offer: string; txCode?: string; bindsToDid?: boolean }) => receive(peer, own.offer, own),

  /** Asks for credentials with DCQL or with Presentation Exchange. */
  request: async (peer: Peer, own: { dcql?: object; definition?: object; version?: VpVersion; mode?: 'direct_post' | 'direct_post.jwt'; signer?: 'did' | 'x5c' }) => {
    const { authorizationRequest, verificationSession } = await peer.agent.openid4vc.verifier.createAuthorizationRequest({
      verifierId: peer.verifierId,
      requestSigner:
        own.signer === 'x5c'
          ? { method: 'x5c', x5c: [peer.identity.certificate], clientIdPrefix: 'x509_san_dns' }
          : { method: 'did', didUrl: peer.identity.didUrl },
      responseMode: own.mode ?? 'direct_post.jwt',
      version: own.version,
      // The tests write the queries, and Credo checks them.
      dcql: own.dcql ? { query: own.dcql as never } : undefined,
      presentationExchange: own.definition ? { definition: own.definition as never } : undefined,
    })
    return { request: authorizationRequest, sessionId: verificationSession.id }
  },
  verification: async (peer: Peer, own: { sessionId: string }) => {
    const { state, errorMessage } = await peer.agent.openid4vc.verifier.getVerificationSessionById(own.sessionId)
    return { state, errorMessage }
  },
  present: async (peer: Peer, own: { request: string }) => present(peer, own.request),

  resolve: async (peer: Peer, own: { did: string }) => {
    const { didDocument, didResolutionMetadata } = await peer.agent.dids.resolve(own.did, { useCache: false })
    return { document: didDocument?.toJSON() ?? null, error: didResolutionMetadata.error, message: didResolutionMetadata.message }
  },

  /** Invites somebody to a connection, whose messages come through a mediator if there is one. */
  invite: async (peer: Peer, own: { protocol?: 'did-exchange' | 'connections'; mediationId?: string }) => {
    const { mediationRecipient, oob } = peer.agent.didcomm
    const record = await oob.createInvitation({
      routing: own.mediationId ? await mediationRecipient.getRouting({ mediatorId: own.mediationId }) : undefined,
      handshakeProtocols: [own.protocol === 'connections' ? DidCommHandshakeProtocol.Connections : DidCommHandshakeProtocol.DidExchange],
    })
    return { url: record.outOfBandInvitation.toUrl({ domain: 'https://peer.example' }), oobId: record.id }
  },
  join: async (peer: Peer, own: { url: string }) => {
    const { connectionRecord } = await peer.agent.didcomm.oob.receiveInvitationFromUrl(own.url, { label: 'peer' })
    return { connectionId: connectionRecord?.id }
  },
  /** The connections, or those of one invitation. */
  connections: async (peer: Peer, own: { oobId?: string }) => {
    const { connections } = peer.agent.didcomm
    const found = own.oobId ? await connections.findAllByOutOfBandId(own.oobId) : await connections.getAll()
    return found.map(({ id, state, theirLabel, isReady }) => ({ id, state, theirLabel, isReady }))
  },
  /** Asks the other end of a connection to be our mediator. */
  mediate: async (peer: Peer, own: { connectionId: string }) => {
    const connection = await peer.agent.didcomm.connections.getById(own.connectionId)
    return { mediationId: (await peer.agent.didcomm.mediationRecipient.requestMediation(connection)).id }
  },
  mediation: async (peer: Peer, own: { mediationId: string }) => {
    const found = (await peer.agent.didcomm.mediationRecipient.getMediators()).find((one) => one.id === own.mediationId)
    return { state: found?.state }
  },
  /** Asks the mediator for the messages that wait there. */
  pickUp: async (peer: Peer, own: { connectionId: string; version: 'v1' | 'v2' }) => {
    await peer.agent.didcomm.messagePickup.pickupMessages({ connectionId: own.connectionId, protocolVersion: own.version, awaitCompletion: false })
    return {}
  },
  write: async (peer: Peer, own: { connectionId: string; text: string }) => {
    await peer.agent.didcomm.basicMessages.sendMessage(own.connectionId, own.text)
    return {}
  },
  messages: async (peer: Peer, own: { connectionId: string }) => {
    const found = await peer.agent.didcomm.basicMessages.findAllByQuery({ connectionId: own.connectionId })
    return found.map(({ role, content }) => ({ role, content }))
  },

  /** Publishes a school that issues student cards with AnonCreds. Making its keys can take minutes. */
  openSchool,
  /** Offers a student card over a connection. The wallet takes it without asking. */
  enroll: async (peer: Peer, own: School & { connectionId: string; index: number; name: string; age: string }) => {
    const { id } = await peer.agent.didcomm.credentials.offerCredential({
      connectionId: own.connectionId,
      protocolVersion: 'v2',
      credentialFormats: {
        anoncreds: {
          credentialDefinitionId: own.credentialDefinitionId,
          revocationRegistryDefinitionId: own.registryId,
          revocationRegistryIndex: own.index,
          attributes: [
            { name: 'name', value: own.name },
            { name: 'age', value: own.age },
          ],
        },
      },
    })
    return { exchangeId: id }
  },
  enrolled: async (peer: Peer, own: { exchangeId: string }) => {
    const { state, errorMessage } = await peer.agent.didcomm.credentials.getById(own.exchangeId)
    return { state, errorMessage }
  },
  /** Revokes a card. `index` is its place, which only Credo leaves to the application. */
  expel: async (peer: Peer, own: { registryId: string; index: number; exchangeId: string }) => {
    await revoke(peer, own.registryId, own.index)
    return {}
  },
  /** Asks over a connection for the name on a student card, and for a proof that its holder is an adult. */
  inspect: async (peer: Peer, own: { connectionId: string; credentialDefinitionId: string }) => {
    const now = Math.floor(Date.now() / 1000)
    const restrictions = [{ cred_def_id: own.credentialDefinitionId }]
    const { id } = await peer.agent.didcomm.proofs.requestProof({
      connectionId: own.connectionId,
      protocolVersion: 'v2',
      autoAcceptProof: DidCommAutoAcceptProof.Always,
      proofFormats: {
        anoncreds: {
          name: 'student',
          version: '1.0',
          non_revoked: { from: now, to: now },
          requested_attributes: { name: { name: 'name', restrictions } },
          requested_predicates: { adult: { name: 'age', p_type: '>=', p_value: 18, restrictions } },
        },
      },
    })
    return { exchangeId: id }
  },
  inspected: async (peer: Peer, own: { exchangeId: string }) => {
    const { state, isVerified, errorMessage } = await peer.agent.didcomm.proofs.getById(own.exchangeId)
    return { state, isVerified, errorMessage }
  },
  /** The requests for a proof on a connection that wait for an answer. */
  inspections: async (peer: Peer, own: { connectionId: string }) => {
    const found = await peer.agent.didcomm.proofs.findAllByQuery({ connectionId: own.connectionId })
    return found.filter((one) => one.state === 'request-received').map((one) => one.id)
  },
  /** Answers one with the first cards that fit, and fails without. */
  prove: async (peer: Peer, own: { exchangeId: string }) => {
    await peer.agent.didcomm.proofs.acceptRequest({ proofExchangeRecordId: own.exchangeId })
    return {}
  },
} satisfies Record<string, (peer: Peer, own: never) => Promise<unknown>>

export type Actions = typeof actions

/** Serves a new agent, and returns when it is ready. */
export async function serve(port: number, url: string) {
  const app = express()
  const peer = await startAgent(app, url)
  app.get('/ready', (_request, response) => void response.send('ready'))
  app.post('/do/:name', express.json({ limit: '5mb' }), async (request, response) => {
    const act = Object.hasOwn(actions, request.params.name) ? (actions as Record<string, (peer: Peer, own: unknown) => Promise<unknown>>)[request.params.name] : undefined
    if (!act) return void response.status(404).json({ error: `no action ${request.params.name}` })
    try {
      response.json(await act(peer, request.body ?? {}))
    } catch (error) {
      const cause = error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : ''
      response.status(500).json({ error: `${error instanceof Error ? error.message : error}${cause}` })
    }
  })
  const server = app.listen(port)
  await once(server, 'listening')
  return {
    stop: async () => {
      server.closeAllConnections()
      server.close()
      await peer.agent.shutdown()
    },
  }
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 4000)
  await serve(port, process.env.PEER_URL ?? `http://localhost:${port}`)
  console.log(`Credo 0.7.5 listens on port ${port}`)
}

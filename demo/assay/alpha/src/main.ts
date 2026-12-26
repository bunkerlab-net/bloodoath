// What a test can tell the alpha of Credo 0.8. `demo/assay` has the same actions.
import { DidCommAutoAcceptProof } from '@credo-ts/didcomm'
import { serveActions } from '../../peer/src/tools.ts'
import { type Peer, startAgent } from './agent.ts'

type Version = 'v1' | 'v2'

const actions = {
  invite: async (peer: Peer, own: { version: Version; mediationId?: string }) => {
    const { mediationRecipient, oob } = peer.agent.didcomm
    const record = await oob.createInvitation({
      didCommVersion: own.version,
      routing: own.mediationId ? await mediationRecipient.getRouting({ mediatorId: own.mediationId }) : undefined,
    })
    return { url: record.outOfBandInvitation.toUrl({ domain: 'https://peer.example' }), oobId: record.id }
  },
  join: async (peer: Peer, own: { url: string }) => {
    const { connectionRecord } = await peer.agent.didcomm.oob.receiveInvitationFromUrl(own.url, { label: 'peer' })
    return { connectionId: connectionRecord?.id }
  },
  connections: async (peer: Peer, own: { oobId?: string }) => {
    const { connections } = peer.agent.didcomm
    const found = own.oobId ? await connections.findAllByOutOfBandId(own.oobId) : await connections.getAll()
    return found.map(({ id, isReady, didcommVersion, did, theirDid }) => ({ id, isReady, version: didcommVersion ?? 'v1', did, theirDid }))
  },
  write: async (peer: Peer, own: { connectionId: string; text: string }) => {
    await peer.agent.didcomm.basicMessages.sendMessage({ connectionId: own.connectionId, content: own.text })
    return {}
  },
  messages: async (peer: Peer, own: { connectionId: string }) => {
    const found = await peer.agent.didcomm.basicMessages.findAllByQuery({ connectionId: own.connectionId })
    return found.map(({ role, content }) => ({ role, content }))
  },
  /** Takes a new DID for a connection. */
  rotate: async (peer: Peer, own: { connectionId: string }) => peer.agent.didcomm.connections.rotate({ connectionId: own.connectionId }),

  mediate: async (peer: Peer, own: { connectionId: string }) => {
    const connection = await peer.agent.didcomm.connections.getById(own.connectionId)
    return { mediationId: (await peer.agent.didcomm.mediationRecipient.requestMediation(connection)).id }
  },
  mediation: async (peer: Peer, own: { mediationId: string }) => {
    const found = (await peer.agent.didcomm.mediationRecipient.getMediators()).find((one) => one.id === own.mediationId)
    return { state: found?.state }
  },
  pickUp: async (peer: Peer, own: { connectionId: string; version: 'v2' | 'v4' }) => {
    await peer.agent.didcomm.messagePickup.pickupMessages({ connectionId: own.connectionId, protocolVersion: own.version, awaitCompletion: false })
    return {}
  },

  /** Offers an SD-JWT VC over a connection. */
  award: async (peer: Peer, own: { connectionId: string }) => {
    const { id } = await peer.agent.didcomm.credentials.offerCredential({
      connectionId: own.connectionId,
      protocolVersion: 'v2',
      credentialFormats: {
        sdJwtVc: {
          credential: { vct: 'urn:peer:degree', iss: peer.did, degree: 'bachelor', name: 'Alice' },
          bindingRequired: true,
          selectivelyDisclosableClaims: [['degree'], ['name']],
          didCommSignedAttachmentBinding: { algsSupported: ['EdDSA'], didMethodsSupported: ['key'], jwkSupported: true },
        },
      },
    })
    return { exchangeId: id }
  },
  /** Takes what is offered on a connection, with our DID as the holder, and says whether there was an offer. */
  take: async (peer: Peer, own: { connectionId: string }) => {
    const [found] = (await peer.agent.didcomm.credentials.findAllByQuery({ connectionId: own.connectionId })).filter((one) => one.state === 'offer-received')
    if (!found) return { took: false }
    await peer.agent.didcomm.credentials.acceptOffer({
      credentialExchangeRecordId: found.id,
      credentialFormats: { sdJwtVc: { didCommSignedAttachment: { kid: peer.didUrl } } },
    })
    return { took: true }
  },
  enrolled: async (peer: Peer, own: { exchangeId: string }) => {
    const { state, errorMessage } = await peer.agent.didcomm.credentials.getById(own.exchangeId)
    return { state, errorMessage }
  },
  /** Asks over a connection for the degree, with DCQL. */
  question: async (peer: Peer, own: { connectionId: string; vct: string }) => {
    const { id } = await peer.agent.didcomm.proofs.requestProof({
      connectionId: own.connectionId,
      protocolVersion: 'v2',
      autoAcceptProof: DidCommAutoAcceptProof.Always,
      proofFormats: { dcql: { dcqlQuery: { credentials: [{ id: 'degree', format: 'dc+sd-jwt', meta: { vct_values: [own.vct] }, claims: [{ path: ['degree'] }] }] } } },
    })
    return { exchangeId: id }
  },
  inspected: async (peer: Peer, own: { exchangeId: string }) => {
    const { state, isVerified, errorMessage } = await peer.agent.didcomm.proofs.getById(own.exchangeId)
    return { state, isVerified, errorMessage }
  },
  inspections: async (peer: Peer, own: { connectionId: string }) => {
    const found = await peer.agent.didcomm.proofs.findAllByQuery({ connectionId: own.connectionId })
    return found.filter((one) => one.state === 'request-received').map((one) => one.id)
  },
  prove: async (peer: Peer, own: { exchangeId: string }) => {
    await peer.agent.didcomm.proofs.acceptRequest({ proofExchangeRecordId: own.exchangeId })
    return {}
  },
} satisfies Record<string, (peer: Peer, own: never) => Promise<unknown>>

export type Actions = typeof actions

export const serve = (port: number, url: string) => serveActions<Peer>(port, actions, (app) => startAgent(app, url))

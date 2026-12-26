// An agent of the pinned alpha of Credo 0.8 that speaks DIDComm v1 and v2, for what 0.7.5 does not have.
import { Agent, ConsoleLogger, DidKey, Kms, LogLevel } from '@credo-ts/core'
import {
  DidCommAutoAcceptCredential,
  DidCommCredentialV2Protocol,
  DidCommDcqlProofFormatService,
  DidCommHttpOutboundTransport,
  DidCommModule,
  DidCommProofV2Protocol,
  DidCommSdJwtVcCredentialFormatService,
} from '@credo-ts/didcomm'
import { agentDependencies, DidCommHttpInboundTransport } from '@credo-ts/node'
import type { Express } from 'express'
import { PeerKeys } from './keys.ts'
import { MemoryStorageModule } from './storage.ts'

const modulesFor = (app: Express, url: string) => ({
  storage: new MemoryStorageModule(),
  kms: new Kms.KeyManagementModule({ backends: [new PeerKeys()] }),
  didcomm: new DidCommModule({
    didcommVersions: ['v1', 'v2'],
    endpoints: [`${url}/didcomm`],
    transports: {
      inbound: [new DidCommHttpInboundTransport({ app, path: '/didcomm', port: 0 })],
      outbound: [new DidCommHttpOutboundTransport()],
    },
    connections: { autoAcceptConnections: true, autoCreateConnectionOnFirstMessage: true },
    basicMessages: { protocols: ['v1', 'v2'] },
    mediator: { autoAcceptMediationRequests: true, mediationProtocolVersions: ['v1', 'v2'] },
    mediationRecipient: { mediationProtocolVersions: ['v1', 'v2'] },
    credentials: {
      autoAcceptCredentials: DidCommAutoAcceptCredential.Always,
      credentialProtocols: [new DidCommCredentialV2Protocol({ credentialFormats: [new DidCommSdJwtVcCredentialFormatService()] })],
    },
    proofs: { proofProtocols: [new DidCommProofV2Protocol({ proofFormats: [new DidCommDcqlProofFormatService()] })] },
  }),
})

export async function startAgent(app: Express, url: string): Promise<Peer> {
  const agent = new Agent({
    config: { allowInsecureHttpUrls: true, logger: new ConsoleLogger(process.env.PEER_LOG ? LogLevel.Debug : LogLevel.Off) },
    dependencies: agentDependencies,
    modules: modulesFor(app, url),
  })
  await agent.initialize()
  const { didState } = await agent.dids.create({ method: 'key', options: { createKey: { type: { kty: 'OKP', crv: 'Ed25519' } } } })
  if (!didState.did) throw new Error(`no DID: ${JSON.stringify(didState)}`)
  return { agent, did: didState.did, didUrl: `${didState.did}#${DidKey.fromDid(didState.did).publicJwk.fingerprint}` }
}

export interface Peer {
  agent: Agent<ReturnType<typeof modulesFor>>
  did: string
  didUrl: string
}

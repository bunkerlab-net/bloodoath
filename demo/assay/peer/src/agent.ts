// One Credo agent that can be an issuer, a wallet, a verifier and a DIDComm agent. It trusts every certificate, because
// the tests check the other side's trust.
import { randomUUID } from 'node:crypto'
import { AnonCredsModule } from '@credo-ts/anoncreds'
import { AnonCredsDidCommCredentialFormatService, AnonCredsDidCommProofFormatService } from '@credo-ts/anoncreds/didcomm'
import {
  Agent,
  ClaimFormat,
  ConsoleLogger,
  DidJwk,
  DidKey,
  DidsModule,
  Kms,
  LogLevel,
  MdocRecord,
  parseDid,
  W3cCredential,
  W3cCredentialRecord,
  W3cCredentialSubject,
  W3cIssuer,
  W3cV2CredentialRecord,
  w3cDate,
  type X509Certificate,
  X509Module,
  X509Service,
} from '@credo-ts/core'
import {
  DidCommAutoAcceptCredential,
  DidCommCredentialV2Protocol,
  DidCommHttpOutboundTransport,
  DidCommModule,
  DidCommProofV2Protocol,
  DidCommWsOutboundTransport,
} from '@credo-ts/didcomm'
import { agentDependencies, DidCommHttpInboundTransport } from '@credo-ts/node'
import {
  type OpenId4VcIssuerModuleConfigOptions,
  OpenId4VciCredentialFormatProfile as Format,
  type OpenId4VciCredentialConfigurationsSupportedWithFormats,
  type OpenId4VciCredentialRequestToCredentialMapper,
  OpenId4VcModule,
  type OpenId4VcVerifierModuleConfigOptions,
} from '@credo-ts/openid4vc'
import { WebVhAnonCredsRegistry, WebVhDidRegistrar, WebVhDidResolver, WebVhModule } from '@credo-ts/webvh'
import { NativeAnoncreds } from '@hyperledger/anoncreds-nodejs'
import type { Express } from 'express'
import { BaoKeys } from './bao.ts'
import { PeerKeys } from './keys.ts'
import { PeerTails } from './school.ts'
import { openDatabase } from './database.ts'
import { MemoryStorageModule } from './storage.ts'

export const VCT = 'https://peer.example/degree'
export const DOCTYPE = 'org.iso.18013.5.1.mDL'
const NAMESPACE = 'org.iso.18013.5.1'
const DAY = 86_400_000

const proofs = { jwt: { proof_signing_alg_values_supported: ['ES256', 'EdDSA'] } }
const w3cTypes: [string, ...string[]] = ['VerifiableCredential', 'UniversityDegreeCredential']
/** What the words of the JSON-LD degree mean. Without it, its signature would not cover them. */
const w3cContext = [
  'https://www.w3.org/2018/credentials/v1',
  { UniversityDegreeCredential: 'https://peer.example/terms#UniversityDegreeCredential', degree: 'https://peer.example/terms#degree' },
]

/** What the issuer offers. The names say the format. */
export const CONFIGURATIONS = {
  'sd-jwt': {
    format: Format.SdJwtDc,
    vct: VCT,
    scope: 'degree-sd-jwt',
    cryptographic_binding_methods_supported: ['jwk', 'did:key', 'did:jwk'],
    credential_signing_alg_values_supported: ['EdDSA', 'ES256'],
    proof_types_supported: proofs,
  },
  // The name of the format before OpenID4VCI 1.0.
  'sd-jwt-draft': {
    format: Format.SdJwtVc,
    vct: VCT,
    scope: 'degree-sd-jwt-draft',
    cryptographic_binding_methods_supported: ['jwk', 'did:key', 'did:jwk'],
    credential_signing_alg_values_supported: ['EdDSA', 'ES256'],
    proof_types_supported: proofs,
  },
  mdoc: {
    format: Format.MsoMdoc,
    doctype: DOCTYPE,
    scope: 'licence',
    cryptographic_binding_methods_supported: ['cose_key', 'jwk'],
    proof_types_supported: { jwt: { proof_signing_alg_values_supported: ['ES256'] } },
  },
  jwt: {
    format: Format.JwtVcJson,
    scope: 'degree-jwt',
    cryptographic_binding_methods_supported: ['did:key', 'did:jwk'],
    credential_signing_alg_values_supported: ['EdDSA', 'ES256'],
    credential_definition: { type: w3cTypes },
    proof_types_supported: proofs,
  },
  'json-ld': {
    format: Format.LdpVc,
    scope: 'degree-json-ld',
    cryptographic_binding_methods_supported: ['did:key', 'did:jwk'],
    credential_signing_alg_values_supported: ['Ed25519Signature2018'],
    // OpenID4VCI in Credo knows only URLs here. The credential has the other terms.
    credential_definition: { '@context': ['https://www.w3.org/2018/credentials/v1'], type: w3cTypes },
    // Credo's wallet looks for the name of a signature suite here, and others for that of an algorithm.
    proof_types_supported: { jwt: { proof_signing_alg_values_supported: ['EdDSA', 'Ed25519Signature2018'] } },
  },
} satisfies OpenId4VciCredentialConfigurationsSupportedWithFormats

type Identity = { did: string; didUrl: string; certificate: X509Certificate }

const mapper =
  (issuer: () => Identity): OpenId4VciCredentialRequestToCredentialMapper =>
  async ({ holderBinding, credentialConfiguration }) => {
    const { did, didUrl, certificate } = issuer()
    if (credentialConfiguration.format === Format.SdJwtDc || credentialConfiguration.format === Format.SdJwtVc)
      return {
        type: 'credentials',
        format: ClaimFormat.SdJwtDc,
        credentials: holderBinding.keys.map((holder) => ({
          payload: { vct: VCT, university: 'innsbruck', degree: 'bachelor', name: 'Alice' },
          holder,
          issuer: { method: 'did', didUrl },
          disclosureFrame: { _sd: ['university', 'name'] },
        })),
      }
    if (credentialConfiguration.format === Format.MsoMdoc)
      return {
        type: 'credentials',
        format: ClaimFormat.MsoMdoc,
        credentials: holderBinding.keys.map((holder) => {
          if (holder.method !== 'jwk') throw new Error('an mdoc is bound to a key')
          return {
            issuerCertificate: certificate,
            holderKey: holder.jwk,
            docType: DOCTYPE,
            validityInfo: { validUntil: new Date(Date.now() + 30 * DAY) },
            namespaces: { [NAMESPACE]: { family_name: 'Doe', given_name: 'Alice', age_over_18: true } },
          }
        }),
      }
    if (credentialConfiguration.format === Format.JwtVcJson || credentialConfiguration.format === Format.LdpVc)
      return {
        type: 'credentials',
        format: credentialConfiguration.format === Format.LdpVc ? ClaimFormat.LdpVc : ClaimFormat.JwtVc,
        credentials: holderBinding.keys.map((holder) => {
          if (holder.method !== 'did') throw new Error('a W3C credential is bound to a DID')
          return {
            verificationMethod: didUrl,
            // Credo can't sign JSON-LD without `id` and `expirationDate`.
            credential: new W3cCredential({
              id: `urn:uuid:${randomUUID()}`,
              context: credentialConfiguration.format === Format.LdpVc ? w3cContext : undefined,
              type: w3cTypes,
              issuer: new W3cIssuer({ id: did }),
              issuanceDate: w3cDate(Date.now()),
              expirationDate: w3cDate(Date.now() + 30 * DAY),
              credentialSubject: new W3cCredentialSubject({ id: parseDid(holder.didUrl).did, claims: { degree: 'bachelor' } }),
            }),
          }
        }),
      }
    throw new Error(`nothing to issue as ${credentialConfiguration.format}`)
  }

const didcommFor = (app: Express, url: string) =>
  new DidCommModule({
    endpoints: [`${url}/didcomm`],
    transports: {
      inbound: [new DidCommHttpInboundTransport({ app, path: '/didcomm', port: 0 })],
      outbound: [new DidCommHttpOutboundTransport(), new DidCommWsOutboundTransport()],
    },
    connections: { autoAcceptConnections: true },
    mediator: { autoAcceptMediationRequests: true },
    credentials: {
      autoAcceptCredentials: DidCommAutoAcceptCredential.Always,
      credentialProtocols: [new DidCommCredentialV2Protocol({ credentialFormats: [new AnonCredsDidCommCredentialFormatService()] })],
    },
    proofs: { proofProtocols: [new DidCommProofV2Protocol({ proofFormats: [new AnonCredsDidCommProofFormatService()] })] },
  })

/** Starts an agent whose OpenID routes are on `app`, and whose DIDComm messages come to `/didcomm` there. */
export async function startAgent(app: Express, url: string): Promise<Peer> {
  let identity: Identity | undefined
  const issuer = () => {
    if (!identity) throw new Error('the agent is not ready')
    return identity
  }
  const files = new Map<string, string | Buffer>()
  const host = (at: string, body: string | Buffer) => void files.set(new URL(at).pathname, body)
  app.use((request, response, next) => {
    const body = request.method === 'GET' ? files.get(request.path) : undefined
    if (body === undefined) return next()
    response.type(typeof body === 'string' ? 'application/json' : 'application/octet-stream').send(body)
  })
  const agent = new Agent({
    config: {
      allowInsecureHttpUrls: true,
      logger: new ConsoleLogger(process.env.PEER_LOG ? LogLevel.Debug : LogLevel.Off),
    },
    dependencies: agentDependencies,
    modules: {
      storage: process.env.PEER_DB ? await openDatabase(process.env.PEER_DB) : new MemoryStorageModule(),
      kms: new Kms.KeyManagementModule({ backends: [keys()] }),
      dids: new DidsModule({ resolvers: [new WebVhDidResolver()], registrars: [new WebVhDidRegistrar()] }),
      webvh: new WebVhModule(),
      anoncreds: new AnonCredsModule({ registries: [new WebVhAnonCredsRegistry()], anoncreds: NativeAnoncreds, tailsFileService: new PeerTails(url, host) }),
      x509: new X509Module({
        getTrustedCertificatesForVerification: (_context, { certificateChain }) => certificateChain.map((one) => one.toString('pem')),
      }),
      openid4vc: new OpenId4VcModule({
        app,
        issuer: { baseUrl: `${url}/oid4vci`, credentialRequestToCredentialMapper: mapper(issuer) },
        verifier: { baseUrl: `${url}/oid4vp` },
      }),
      didcomm: didcommFor(app, url),
    },
  })
  await agent.initialize()

  const made = await agent.dids.create({ method: 'key', options: { createKey: { type: { kty: 'OKP', crv: 'Ed25519' } } } })
  const did = made.didState.did
  if (!did) throw new Error(`no DID: ${JSON.stringify(made.didState)}`)
  const key = await agent.kms.createKey({ type: { kty: 'EC', crv: 'P-256' } })
  const certificate = await X509Service.createCertificate(agent.context, {
    authorityKey: Kms.PublicJwk.fromPublicJwk(key.publicJwk),
    issuer: { countryName: 'DE', commonName: 'Peer' },
    validity: { notBefore: new Date(Date.now() - DAY), notAfter: new Date(Date.now() + 365 * DAY) },
    extensions: { subjectAlternativeName: { name: [{ type: 'dns', value: new URL(url).hostname }] } },
  })
  // Whoever signs with the certificate looks for its key by this id.
  certificate.publicJwk.keyId = key.keyId
  identity = { did, didUrl: `${did}#${DidKey.fromDid(did).publicJwk.fingerprint}`, certificate }

  const { issuerId } = await agent.openid4vc.issuer.createIssuer({ credentialConfigurationsSupported: CONFIGURATIONS })
  const { verifierId } = await agent.openid4vc.verifier.createVerifier()
  return { agent, identity, issuerId, verifierId, url, host }
}

type PeerModules = {
  storage: MemoryStorageModule | Awaited<ReturnType<typeof openDatabase>>
  kms: Kms.KeyManagementModule
  dids: DidsModule
  webvh: WebVhModule
  anoncreds: AnonCredsModule
  x509: X509Module
  openid4vc: OpenId4VcModule<OpenId4VcIssuerModuleConfigOptions, OpenId4VcVerifierModuleConfigOptions>
  didcomm: ReturnType<typeof didcommFor>
}

/** The keys are in memory, unless the environment names an OpenBao. */
function keys() {
  const { PEER_BAO, PEER_BAO_ROLE, PEER_BAO_SECRET } = process.env
  if (!PEER_BAO) return new PeerKeys()
  if (!PEER_BAO_ROLE || !PEER_BAO_SECRET) throw new Error('PEER_BAO also needs PEER_BAO_ROLE and PEER_BAO_SECRET')
  return new BaoKeys(PEER_BAO, PEER_BAO_ROLE, PEER_BAO_SECRET)
}

export interface Peer {
  agent: Agent<PeerModules>
  identity: Identity
  issuerId: string
  verifierId: string
  url: string
  /** Serves a file at this URL, which is one of ours. */
  host: (url: string, body: string | Buffer) => void
}

/** Makes a key for a new credential, and binds it by DID if the issuer allows that and the format needs it. */
export async function receive({ agent }: Peer, offer: string, options: { txCode?: string; bindsToDid?: boolean }) {
  const resolvedCredentialOffer = await agent.openid4vc.holder.resolveCredentialOffer(offer)
  const token = await agent.openid4vc.holder.requestToken({ resolvedCredentialOffer, txCode: options.txCode })
  const { credentials } = await agent.openid4vc.holder.requestCredentials({
    resolvedCredentialOffer,
    ...token,
    credentialBindingResolver: async ({ supportedDidMethods, supportsAllDidMethods, supportsJwk, proofTypes }) => {
      const key = await agent.kms.createKeyForSignatureAlgorithm({ algorithm: proofTypes.jwt?.supportedSignatureAlgorithms[0] ?? 'ES256' })
      const publicJwk = Kms.PublicJwk.fromPublicJwk(key.publicJwk)
      if (supportsJwk && !options.bindsToDid) return { method: 'jwk', keys: [publicJwk] }
      if (supportsAllDidMethods || supportedDidMethods?.includes('did:key')) {
        await agent.dids.create({ method: 'key', options: { keyId: key.keyId } })
        const own = new DidKey(publicJwk)
        return { method: 'did', didUrls: [`${own.did}#${own.publicJwk.fingerprint}`] }
      }
      await agent.dids.create({ method: 'jwk', options: { keyId: key.keyId } })
      return { method: 'did', didUrls: [`${DidJwk.fromPublicJwk(publicJwk).did}#0`] }
    },
  })
  const kinds: string[] = []
  for (const { record } of credentials) {
    kinds.push(record.type)
    if (record instanceof W3cCredentialRecord) await agent.w3cCredentials.store({ record })
    else if (record instanceof W3cV2CredentialRecord) await agent.w3cV2Credentials.store({ record })
    else if (record instanceof MdocRecord) await agent.mdoc.store({ record })
    else await agent.sdJwtVc.store({ record })
  }
  return kinds
}

/** Answers a request for credentials with the first ones that fit. */
export async function present({ agent }: Peer, request: string) {
  const { holder } = agent.openid4vc
  const { authorizationRequestPayload, dcql, presentationExchange } = await holder.resolveOpenId4VpAuthorizationRequest(request)
  const { serverResponse } = await holder.acceptOpenId4VpAuthorizationRequest({
    authorizationRequestPayload,
    dcql: dcql && { credentials: holder.selectCredentialsForDcqlRequest(dcql.queryResult) },
    presentationExchange: presentationExchange && {
      credentials: holder.selectCredentialsForPresentationExchangeRequest(presentationExchange.credentialsForRequest),
    },
  })
  return { status: serverResponse?.status, body: serverResponse?.body }
}

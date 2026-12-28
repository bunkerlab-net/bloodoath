// Runs one operation of Credo again and again, and prints what it cost as JSON. `demo/titer` does the same with Bloodoath: the
// same names, algorithms and sizes, and the same file of inputs. Keys are in memory on both sides, and so are records without
// the name of a SQLite file.
//
//     node src/titer.ts sd-jwt-verify 2000 5000 ../../titer/inputs.json
//     node src/titer.ts did-key-create 2000 5000 ../../titer/inputs.json new.db
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  Agent,
  ClaimFormat,
  ConsoleLogger,
  type DcqlQuery,
  DcqlService,
  DidsModule,
  type DifPresentationExchangeDefinition,
  DifPresentationExchangeService,
  JsonTransformer,
  Kms,
  LogLevel,
  Mdoc,
  PeerDidNumAlgo,
  SdJwtVcRecord,
  W3cCredential,
  W3cJsonLdVerifiableCredential,
  X509KeyUsage,
  X509Service,
} from '@credo-ts/core'
import { DidCommBasicMessage, DidCommEnvelopeService, DidCommModule } from '@credo-ts/didcomm'
import { agentDependencies } from '@credo-ts/node'
import { Credential, CredentialDefinition, Presentation } from '@hyperledger/anoncreds-nodejs'
import { openDatabase } from './database.ts'
import { PeerKeys } from './keys.ts'
import { MemoryStorageModule } from './storage.ts'

const [name = '', warm = '', time = '', file = '', place = ''] = process.argv.slice(2)
const inputs = JSON.parse(readFileSync(file, 'utf8'))
const DAY = 86_400_000
const DOCTYPE = 'org.iso.18013.5.1.mDL'
const AUDIENCE = 'https://verifier.example'
const NONCE = 'n-0S6_WzA2Mj'

const newAgent = async () => {
  const agent = new Agent({
    config: { logger: new ConsoleLogger(LogLevel.Off) },
    dependencies: agentDependencies,
    modules: {
      storage: place ? await openDatabase(place) : new MemoryStorageModule(),
      kms: new Kms.KeyManagementModule({ backends: [new PeerKeys()] }),
      dids: new DidsModule(),
      didcomm: new DidCommModule({ endpoints: [], transports: {} }),
    },
  })
  await agent.initialize()
  return agent
}

type Titer = Awaited<ReturnType<typeof newAgent>>
type Method = 'key' | 'jwk' | 'peer'

const must = (is: unknown, why: string) => {
  if (!is) throw new Error(why)
}

const newParty = async (agent: Titer, method: Method, crv: 'Ed25519' | 'P-256') => {
  const type = crv === 'P-256' ? ({ kty: 'EC', crv } as const) : ({ kty: 'OKP', crv } as const)
  const options = method === 'peer' ? { numAlgo: PeerDidNumAlgo.InceptionKeyWithoutDoc, createKey: { type } } : { createKey: { type } }
  const { didState } = await agent.dids.create({ method, options })
  if (!didState.did) throw new Error(`no DID: ${JSON.stringify(didState)}`)
  return { did: didState.did, kid: method === 'jwk' ? `${didState.did}#0` : `${didState.did}#${didState.did.split(':')[2]}` }
}

/** One operation, checked once by whoever returns it. */
type Work = () => Promise<unknown>

const resolving = async (method: Method): Promise<Work> => {
  const { did } = await newParty(await newAgent(), method, 'Ed25519')
  // Another agent, so that no record of the DID helps.
  const agent = await newAgent()
  const resolve = () => agent.dids.resolve(did, { useCache: false, useLocalCreatedDidRecord: false })
  must((await resolve()).didDocument, 'the DID does not resolve')
  return resolve
}

const degree = async (agent: Titer) => {
  const [issuer, holder] = [await newParty(agent, 'key', 'P-256'), await newParty(agent, 'key', 'P-256')]
  return (vct: string) =>
    agent.sdJwtVc.sign({
      payload: { ...inputs.claims, vct },
      issuer: { method: 'did', didUrl: issuer.kid },
      holder: { method: 'did', didUrl: holder.kid },
      disclosureFrame: { _sd: Object.keys(inputs.claims) },
    })
}

const sdJwt = async (): Promise<Work> => {
  const agent = await newAgent()
  const issue = await degree(agent)
  const { compact } = await issue(inputs.vct)
  const presentationFrame = Object.fromEntries(inputs.shown.map((one: string) => [one, true]))
  const show = () =>
    agent.sdJwtVc.present({
      sdJwtVc: compact,
      presentationFrame,
      verifierMetadata: { audience: AUDIENCE, nonce: NONCE, issuedAt: Math.floor(Date.now() / 1000) },
    })
  const shown = await show()
  const verifier = await newAgent()
  const check = async () => {
    const made = await verifier.sdJwtVc.verify({ compactSdJwtVc: shown, keyBinding: { audience: AUDIENCE, nonce: NONCE } })
    must(made.isValid, 'the SD-JWT VC is not valid')
  }
  await check()
  must(shown.split('~').length === inputs.shown.length + 2, 'it shows something else than what was asked for')
  if (name === 'sd-jwt-issue') return () => issue(inputs.vct)
  return name === 'sd-jwt-present' ? show : check
}

/** The issuer's certificate is in the document, and the verifier trusts the root above it. */
const mdoc = async (): Promise<Work> => {
  const agent = await newAgent()
  const newKey = async () => {
    const { keyId, publicJwk } = await agent.kms.createKey({ type: { kty: 'EC', crv: 'P-256' } })
    const own = Kms.PublicJwk.fromPublicJwk(publicJwk)
    own.keyId = keyId
    return own
  }
  const [above, key, device] = [await newKey(), await newKey(), await newKey()]
  const shared = {
    authorityKey: above,
    issuer: { countryName: 'DE', commonName: 'Titer root' },
    validity: { notBefore: new Date(Date.now() - DAY), notAfter: new Date(Date.now() + 365 * DAY) },
  }
  const root = await X509Service.createCertificate(agent.context, {
    ...shared,
    extensions: { basicConstraints: { ca: true, markAsCritical: true }, keyUsage: { usages: [X509KeyUsage.KeyCertSign], markAsCritical: true } },
  })
  const certificate = await X509Service.createCertificate(agent.context, {
    ...shared,
    subject: { countryName: 'DE', commonName: 'Titer' },
    subjectPublicKey: key,
    extensions: {
      keyUsage: { usages: [X509KeyUsage.DigitalSignature], markAsCritical: true },
      subjectAlternativeName: { name: [{ type: 'dns', value: 'issuer.example' }] },
    },
  })
  certificate.publicJwk.keyId = key.keyId
  const issue = () =>
    agent.mdoc.sign({
      docType: DOCTYPE,
      issuerCertificate: certificate,
      holderKey: device,
      validityInfo: { signed: new Date(Date.now() - 1000), validFrom: new Date(Date.now() - 1000), validUntil: new Date(Date.now() + 30 * DAY) },
      namespaces: { 'org.iso.18013.5.1': inputs.elements },
    })
  const encoded = (await issue()).base64Url
  const trustedCertificates = [root.toString('base64')]
  const check = async () => must((await agent.mdoc.verify(Mdoc.fromBase64Url(encoded), { trustedCertificates })).isValid, 'the mdoc is not valid')
  await check()
  return name === 'mdoc-issue' ? issue : check
}

const w3c = async (isJwt: boolean): Promise<Work> => {
  const agent = await newAgent()
  const [issuer, holder] = [await newParty(agent, 'key', 'Ed25519'), await newParty(agent, 'key', 'Ed25519')]
  const { subject, ...rest } = inputs.w3c
  const credential = JsonTransformer.fromJSON({ ...rest, issuer: issuer.did, credentialSubject: { ...subject, id: holder.did } }, W3cCredential)
  const issue = () =>
    isJwt
      ? agent.w3cCredentials.signCredential({ format: ClaimFormat.JwtVc, alg: 'EdDSA', credential, verificationMethod: issuer.kid })
      : agent.w3cCredentials.signCredential({ format: ClaimFormat.LdpVc, proofType: 'Ed25519Signature2018', credential, verificationMethod: issuer.kid })
  const { encoded } = await issue()
  const text = typeof encoded === 'string' ? encoded : JSON.stringify(encoded)
  const verifier = await newAgent()
  const check = async () => {
    const made = await verifier.w3cCredentials.verifyCredential(
      isJwt ? { credential: text } : { credential: JsonTransformer.fromJSON(JSON.parse(text), W3cJsonLdVerifiableCredential) }
    )
    must(made.isValid, `the credential is not valid: ${made.error}`)
  }
  await check()
  return name.endsWith('issue') ? issue : check
}

/** The search of a wallet over stored credentials, one in ten of which is of the type that is asked for. */
const query = async (isDcql: boolean, count: number): Promise<Work> => {
  const agent = await newAgent()
  const issue = await degree(agent)
  for (let i = 0; i < count; i++) {
    const { compact } = await issue(i % 10 === 9 ? inputs.vct : inputs.other_vct)
    await agent.sdJwtVc.store({ record: new SdJwtVcRecord({ credentialInstances: [{ compactSdJwtVc: compact }] }) })
  }
  const dcql = agent.dependencyManager.resolve(DcqlService)
  const exchange = agent.dependencyManager.resolve(DifPresentationExchangeService)
  const find = async () => {
    if (isDcql) {
      const made = await dcql.getCredentialsForRequest(agent.context, dcql.validateDcqlQuery(inputs.dcql as DcqlQuery))
      return made.credential_matches.pid?.valid_credentials?.length
    }
    const definition = inputs.pex as DifPresentationExchangeDefinition
    exchange.validatePresentationDefinition(definition)
    const made = await exchange.getCredentialsForRequest(agent.context, definition)
    return made.requirements[0]?.submissionEntry[0]?.verifiableCredentials.length
  }
  const found = await find()
  must(found === count / 10, `it finds ${found} credentials`)
  return find
}

const packing = async (isAnonymous: boolean): Promise<Work> => {
  const agent = await newAgent()
  const newKey = async () => {
    const { keyId, publicJwk } = await agent.kms.createKey({ type: { kty: 'OKP', crv: 'Ed25519' } })
    const own = Kms.PublicJwk.fromPublicJwk(publicJwk)
    own.keyId = keyId
    return own as Kms.PublicJwk<Kms.Ed25519PublicJwk>
  }
  const [sender, receiver] = [await newKey(), await newKey()]
  const envelopes = agent.dependencyManager.resolve(DidCommEnvelopeService)
  const message = new DidCommBasicMessage({ content: inputs.message, sentTime: new Date('2026-12-26T08:00:00Z') })
  const pack = () => envelopes.packMessage(agent.context, message, { recipientKeys: [receiver], routingKeys: [], senderKey: isAnonymous ? null : sender })
  must((await pack()).ciphertext, 'this is no envelope')
  return pack
}

/** What Credo's services for AnonCreds do: they call this Rust library with JSON. */
const anoncreds = async (): Promise<Work> => {
  const r = JSON.parse(readFileSync(join(dirname(file), inputs.anoncreds), 'utf8'))
  const published = { schemas: r.schemas, credentialDefinitions: r.definitions }
  const check = (shown: Presentation, isSmall: boolean) => {
    const registry = isSmall ? {} : { revocationRegistryDefinitions: r.registries, revocationStatusLists: r.lists }
    const isValid = shown.verify({ presentationRequest: isSmall ? r.asked_small : r.asked, ...published, ...registry })
    shown.handle.clear()
    must(isValid, 'the proof is not valid')
  }
  if (name === 'anoncreds-keys') {
    const schemaId = r.job.offer.schema_id
    return async () => {
      const made = CredentialDefinition.create({ schemaId, schema: r.schemas[schemaId], signatureType: 'CL', tag: 'titer', issuerId: r.schemas[schemaId].issuerId, supportRevocation: false })
      for (const one of Object.values(made)) one.handle.clear()
    }
  }
  if (name === 'anoncreds-issue') {
    const id = r.job.offer.cred_def_id
    const issue = () =>
      Credential.create({
        credentialDefinition: r.definitions[id],
        credentialDefinitionPrivate: r.keys[id].private,
        credentialOffer: r.job.offer,
        credentialRequest: r.job.request,
        attributeRawValues: { employer: 'Sanguinius', salary: '-40' },
      })
    const first = issue()
    // As the holder checks it before storing it.
    first.process({ credentialDefinition: r.definitions[id], credentialRequestMetadata: r.job.metadata, linkSecret: r.link_secret })
    first.handle.clear()
    return async () => {
      const made = issue()
      made.toJson()
      made.handle.clear()
    }
  }
  if (name === 'anoncreds-prove') {
    const prove = () =>
      Presentation.create({
        presentationRequest: r.asked_small,
        credentials: [{ credential: r.job.stored }],
        credentialsProve: [
          { entryIndex: 0, referent: 'employer', isPredicate: false, reveal: true },
          { entryIndex: 0, referent: 'poor', isPredicate: true, reveal: true },
        ],
        selfAttest: {},
        linkSecret: r.link_secret,
        ...published,
      })
    check(prove(), true)
    return async () => {
      const made = prove()
      made.toJson()
      made.handle.clear()
    }
  }
  const isSmall = name === 'anoncreds-verify'
  const verify = async () => check(Presentation.fromJson(isSmall ? r.presentation_small : r.presentation), isSmall)
  await verify()
  return verify
}

const prepare = async (): Promise<Work> => {
  const [first, second, third] = name.split('-')
  if (first === 'did') {
    const method = second as Method
    if (third === 'resolve') return resolving(method)
    const agent = await newAgent()
    return () => newParty(agent, method, 'Ed25519')
  }
  if (first === 'sd') return sdJwt()
  if (first === 'mdoc') return mdoc()
  if (first === 'jwt' || first === 'ldp') return w3c(first === 'jwt')
  if (first === 'dcql' || first === 'pex') return query(first === 'dcql', Number(second))
  if (first === 'anoncreds') return anoncreds()
  if (first === 'didcomm') return packing(name.endsWith('anonymous'))
  throw new Error('there is no such operation')
}

const work = await prepare()
const now = () => process.hrtime.bigint()
const times: bigint[] = []
const warmUntil = now() + BigInt(warm) * 1_000_000n
while (now() < warmUntil) await work()
const cpu = process.cpuUsage()
const started = now()
let last = started
while (last - started < BigInt(time) * 1_000_000n) {
  await work()
  const after = now()
  times.push(after - last)
  last = after
}
const used = process.cpuUsage(cpu)
times.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
const at = (percent: number) => Number(times[Math.min(Math.floor((times.length * percent) / 100), times.length - 1)])
console.log(
  JSON.stringify({
    operation: name,
    count: times.length,
    elapsed_ns: Number(last - started),
    cpu_ns: (used.user + used.system) * 1000,
    p50_ns: at(50),
    p95_ns: at(95),
    p99_ns: at(99),
    // Not `resourceUsage().maxRSS`: Linux keeps that across `exec`, so it can be the peak of whoever started this process.
    peak_kb: Number(/VmHWM:\s+(\d+)/.exec(readFileSync('/proc/self/status', 'utf8'))?.[1]),
  })
)
process.exit(0)

// AnonCreds of the peer: a school that publishes what it needs with a `did:webvh`, and issues student cards. Credo signs the
// files and leaves it to the application to serve them, which `Peer.host` does.
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { type AnonCredsRevocationRegistryDefinition, BasicTailsFileService } from '@credo-ts/anoncreds'
import type { AgentContext } from '@credo-ts/core'
import { type WebVhDidCreateOptions, WebVhAnonCredsRegistry, WebVhDidRecordMetadataKeys, WebVhDidResolver } from '@credo-ts/webvh'
import type { Peer } from './agent.ts'

type Host = (url: string, body: string | Buffer) => void
type Resource = { id: string; links?: Link[] } & Record<string, object>
type Link = { id: string; type: string; timestamp: number }

export type School = { issuerId: string; credentialDefinitionId: string; registryId: string }

/** Serves a new tails file at our own URL. */
export class PeerTails extends BasicTailsFileService {
  private readonly url: string
  private readonly host: Host

  public constructor(url: string, host: Host) {
    super()
    this.url = url
    this.host = host
  }

  public override async uploadTailsFile(_context: AgentContext, options: { revocationRegistryDefinition: AnonCredsRevocationRegistryDefinition }) {
    const { tailsHash, tailsLocation } = options.revocationRegistryDefinition.value
    const tailsFileUrl = `${this.url}/tails/${tailsHash}`
    this.host(tailsFileUrl, await readFile(tailsLocation))
    return { tailsFileUrl }
  }
}

const resolver = new WebVhDidResolver()
const registry = new WebVhAnonCredsRegistry()
/** The published file of each registry, which names its status lists. */
const registries = new Map<string, Resource>()

const publish = (peer: Peer, metadata: object): Resource => {
  const { attestedResource } = metadata as { attestedResource: Resource }
  peer.host(resolver.getBaseUrl(attestedResource.id), JSON.stringify(attestedResource))
  return attestedResource
}

/** Adds a status list to the file of its registry, which is where others look for the newest one. */
async function link(peer: Peer, registryId: string, list: Resource, timestamp: number) {
  const own = registries.get(registryId)
  if (!own) throw new Error('no such registry')
  const links = [...(own.links ?? []), { id: list.id, type: 'anonCredsStatusList', timestamp }]
  const { registrationMetadata } = await registry.updateRevocationRegistryDefinition(peer.agent.context, own, { links })
  registries.set(registryId, publish(peer, { attestedResource: registrationMetadata }))
}

const need = <T>(value: T | undefined, state: object): T => {
  if (value === undefined) throw new Error(`not published: ${JSON.stringify(state)}`)
  return value
}

export async function openSchool(peer: Peer): Promise<School> {
  const { anoncreds } = peer.agent.modules
  const { didState } = await peer.agent.dids.create<WebVhDidCreateOptions>({
    method: 'webvh',
    domain: new URL(peer.url).host,
    path: `schools/${randomUUID().slice(0, 8)}`,
  })
  const issuerId = need(didState.did, didState)
  const [record] = await peer.agent.dids.getCreatedDids({ did: issuerId })
  const log = need(record, didState).metadata.get(WebVhDidRecordMetadataKeys.DidLog) as unknown as object[]
  peer.host(`${resolver.getBaseUrl(issuerId)}/did.jsonl`, `${log.map((entry) => JSON.stringify(entry)).join('\n')}\n`)

  const schema = await anoncreds.registerSchema({ schema: { issuerId, name: 'student', version: '1.0', attrNames: ['name', 'age'] }, options: {} })
  publish(peer, schema.registrationMetadata)
  const definition = await anoncreds.registerCredentialDefinition({
    credentialDefinition: { issuerId, schemaId: need(schema.schemaState.schemaId, schema), tag: 'peer' },
    options: { supportRevocation: true },
  })
  publish(peer, definition.registrationMetadata)
  const credentialDefinitionId = need(definition.credentialDefinitionState.credentialDefinitionId, definition)
  const made = await anoncreds.registerRevocationRegistryDefinition({
    revocationRegistryDefinition: { issuerId, tag: 'seats', credentialDefinitionId, maximumCredentialNumber: 10 },
    options: {},
  })
  const registryId = need(made.revocationRegistryDefinitionState.revocationRegistryDefinitionId, made)
  registries.set(registryId, publish(peer, made.registrationMetadata))
  const list = await anoncreds.registerRevocationStatusList({ revocationStatusList: { issuerId, revocationRegistryDefinitionId: registryId }, options: {} })
  const { revocationStatusList } = list.revocationStatusListState
  await link(peer, registryId, publish(peer, list.registrationMetadata), need(revocationStatusList?.timestamp, list))
  return { issuerId, credentialDefinitionId, registryId }
}

export async function revoke(peer: Peer, registryId: string, index: number) {
  const made = await peer.agent.modules.anoncreds.updateRevocationStatusList({
    revocationStatusList: { revocationRegistryDefinitionId: registryId, revokedCredentialIndexes: [index] },
    options: {},
  })
  const { revocationStatusList } = made.revocationStatusListState
  await link(peer, registryId, publish(peer, made.registrationMetadata), need(revocationStatusList?.timestamp, made))
}

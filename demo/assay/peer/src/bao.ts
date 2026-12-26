// A key service for Credo whose keys are in OpenBao, for the benchmark. Credo has none, and Askar isn't used here. It puts
// keys where `packages/spleen` puts them and makes the same calls, so that both sides ask the same of OpenBao.
import { createHash, createPublicKey, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { type AgentContext, Kms } from '@credo-ts/core'
import { NodeKeyManagementService } from '@credo-ts/node'

/** Bloodoath also logs in again this long after a login. */
const LOGIN_MS = 6 * 60_000
const TIMEOUT_MS = 10_000

const refuse = () => {
  throw new Kms.KeyManagementError('this key service only makes keys for signatures')
}

/** Its name in transit, and the algorithm of its signatures. */
const kindOf = (type: Kms.KmsCreateKeyType) => {
  if (type.kty === 'OKP' && type.crv === 'Ed25519') return 'ed25519'
  if (type.kty === 'EC' && type.crv === 'P-256') return 'ecdsa-p256'
  return refuse()
}

interface TransitKey {
  type: string
  latest_version: number
  keys: Record<string, { public_key: string }>
}

const publicJwk = (keyId: string, key: TransitKey) => {
  const text = key.keys[key.latest_version]?.public_key ?? refuse()
  const jwk = key.type === 'ed25519' ? { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(text, 'base64').toString('base64url') } : createPublicKey(text).export({ format: 'jwk' })
  return { ...jwk, kid: keyId } as Kms.KmsJwkPublic & { kid: string }
}

/** Checks signatures itself, with the public key. Whatever needs a private key goes to OpenBao. */
export class BaoKeys extends NodeKeyManagementService {
  readonly #url: string
  readonly #role: string
  readonly #file: string
  #secret: { wrapped: string; id: string } | undefined
  #login: { token: Promise<string>; at: number } | undefined

  /** `file` has a wrapped SecretID for the AppRole `role`. */
  constructor(url: string, role: string, file: string) {
    super({ get: refuse, has: refuse, set: refuse, delete: refuse })
    this.#url = url
    this.#role = role
    this.#file = file
  }

  async #ask(token: string | undefined, method: 'GET' | 'POST', path: string, body?: object) {
    const response = await fetch(`${this.#url}/v1/${path}`, {
      method,
      headers: token ? { 'X-Vault-Token': token } : {},
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.status === 404) return undefined
    if (!response.ok) throw new Kms.KeyManagementError(`OpenBao answers ${response.status} to ${path.split('/')[0]}`)
    return await response.json()
  }

  async #logIn() {
    const wrapped = readFileSync(this.#file, 'utf8').trim()
    // It can be unwrapped once, and is good for more logins after that.
    if (this.#secret?.wrapped !== wrapped) this.#secret = { wrapped, id: (await this.#ask(wrapped, 'POST', 'sys/wrapping/unwrap')).data.secret_id }
    return (await this.#ask(undefined, 'POST', 'auth/approle/login', { role_id: this.#role, secret_id: this.#secret.id })).auth.client_token as string
  }

  async #call(method: 'GET' | 'POST', path: string, body?: object) {
    if (!this.#login || performance.now() - this.#login.at > LOGIN_MS) this.#login = { token: this.#logIn(), at: performance.now() }
    return await this.#ask(await this.#login.token, method, path, body)
  }

  override async getPublicKey(_context: AgentContext, keyId: string) {
    const answer = await this.#call('GET', `oath-transit/keys/root.${keyId}.k`)
    return answer ? publicJwk(keyId, answer.data) : null
  }

  override async createKey<Type extends Kms.KmsCreateKeyType>(_context: AgentContext, options: Kms.KmsCreateKeyOptions<Type>) {
    const type = kindOf(options.type)
    // The flows let the key service choose the id, so nobody else can have it.
    if (options.keyId) refuse()
    const keyId = randomUUID()
    await this.#call('POST', `oath-kv/data/root/${keyId}.t`, { options: { cas: 0 }, data: {} })
    const { data } = await this.#call('POST', `oath-transit/keys/root.${keyId}.k`, { type, exportable: false, allow_plaintext_backup: false })
    return { keyId, publicJwk: publicJwk(keyId, data) } as Kms.KmsCreateKeyReturn<Type>
  }

  override async sign(_context: AgentContext, { keyId, algorithm, data }: Kms.KmsSignOptions) {
    const at = `oath-transit/sign/root.${keyId}.k`
    const answer =
      algorithm === 'ES256'
        ? await this.#call('POST', `${at}/sha2-256`, { input: createHash('sha256').update(data).digest('base64'), marshaling_algorithm: 'jws', prehashed: true })
        : algorithm === 'EdDSA' || algorithm === 'Ed25519'
          ? await this.#call('POST', at, { input: Buffer.from(data).toString('base64') })
          : refuse()
    if (!answer) throw new Kms.KeyManagementKeyNotFoundError(keyId, [this.backend])
    return { signature: new Uint8Array(Buffer.from(answer.data.signature.split(':')[2], algorithm === 'ES256' ? 'base64url' : 'base64')) }
  }
}

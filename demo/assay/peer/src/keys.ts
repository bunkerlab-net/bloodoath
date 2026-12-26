// Credo's key service for Node, with the one cipher that DIDComm v1 needs. Credo has it only in Askar, which Bloodoath does
// not use, not even in tests. It is `crypto_box` of libsodium, and `crypto_box_seal` if there is no sender. The peer for the
// 0.8 alpha links to this file.
import { createHash, randomBytes } from 'node:crypto'
import { type AgentContext, Kms } from '@credo-ts/core'
import { NodeInMemoryKeyManagementStorage, NodeKeyManagementService } from '@credo-ts/node'
import { blake2b } from '@noble/hashes/blake2.js'
import nacl from 'tweetnacl'

const CIPHER = 'XSALSA20-POLY1305'
const AGREEMENT = 'ECDH-HSALSA20'

const bytes = (text: string) => new Uint8Array(Buffer.from(text, 'base64url'))

/** The nonce of `crypto_box_seal`. */
const sealNonce = (ephemeral: Uint8Array, recipient: Uint8Array) => blake2b(Buffer.concat([ephemeral, recipient]), { dkLen: 24 })

const publicBytes = (jwk: Kms.KmsJwkPublic) => {
  if (jwk.kty !== 'OKP' || jwk.crv !== 'X25519') throw new Kms.KeyManagementError('the other key must be an X25519 key')
  return bytes(jwk.x)
}

export class PeerKeys extends NodeKeyManagementService {
  readonly #storage: NodeInMemoryKeyManagementStorage

  constructor(storage = new NodeInMemoryKeyManagementStorage()) {
    super(storage)
    this.#storage = storage
  }

  override isOperationSupported(context: AgentContext, operation: Kms.KmsOperation) {
    if (operation.operation === 'encrypt' && operation.encryption.algorithm === CIPHER) return operation.keyAgreement?.algorithm === AGREEMENT
    if (operation.operation === 'decrypt' && operation.decryption.algorithm === CIPHER) return operation.keyAgreement?.algorithm === AGREEMENT
    return super.isOperationSupported(context, operation)
  }

  /** Our X25519 key. DIDComm v1 also uses an Ed25519 key as one. */
  async #secret(context: AgentContext, keyId: string) {
    const jwk = await this.#storage.get(context, keyId)
    if (jwk?.kty !== 'OKP') throw new Kms.KeyManagementKeyNotFoundError(keyId, [this.backend])
    if (jwk.crv === 'X25519') return bytes(jwk.d)
    if (jwk.crv === 'Ed25519') return new Uint8Array(createHash('sha512').update(bytes(jwk.d)).digest().subarray(0, 32))
    throw new Kms.KeyManagementError(`${jwk.crv} keys can't agree on a key`)
  }

  override async encrypt(context: AgentContext, options: Kms.KmsEncryptOptions): Promise<Kms.KmsEncryptReturn> {
    const agreement = options.key.keyAgreement
    if (options.encryption.algorithm !== CIPHER || agreement?.algorithm !== AGREEMENT) return super.encrypt(context, options)
    const data = new Uint8Array(options.data)
    const recipient = publicBytes(agreement.externalPublicJwk)
    if (!agreement.keyId) {
      const own = nacl.box.keyPair()
      const sealed = nacl.box(data, sealNonce(own.publicKey, recipient), recipient, own.secretKey)
      return { encrypted: new Uint8Array(Buffer.concat([own.publicKey, sealed])) }
    }
    const iv = new Uint8Array(randomBytes(nacl.box.nonceLength))
    return { encrypted: new Uint8Array(nacl.box(data, iv, recipient, await this.#secret(context, agreement.keyId))), iv }
  }

  override async decrypt(context: AgentContext, options: Kms.KmsDecryptOptions): Promise<Kms.KmsDecryptReturn> {
    const agreement = options.key.keyAgreement
    if (options.decryption.algorithm !== CIPHER || agreement?.algorithm !== AGREEMENT) return super.decrypt(context, options)
    const secret = await this.#secret(context, agreement.keyId)
    const sealed = new Uint8Array(options.encrypted)
    let plain: Uint8Array | null
    // Credo 0.8 has another name for it.
    const { externalPublicJwk, senderPublicJwk = externalPublicJwk } = agreement as { externalPublicJwk?: Kms.KmsJwkPublic; senderPublicJwk?: Kms.KmsJwkPublic }
    if (senderPublicJwk) {
      if (!options.decryption.iv) throw new Kms.KeyManagementError('the iv is missing')
      plain = nacl.box.open(sealed, new Uint8Array(options.decryption.iv), publicBytes(senderPublicJwk), secret)
    } else {
      const [ephemeral, rest] = [sealed.slice(0, 32), sealed.slice(32)]
      plain = nacl.box.open(rest, sealNonce(ephemeral, nacl.box.keyPair.fromSecretKey(secret).publicKey), ephemeral, secret)
    }
    if (!plain) throw new Kms.KeyManagementError('the message is for another key, or it was changed')
    return { data: new Uint8Array(plain) }
  }
}

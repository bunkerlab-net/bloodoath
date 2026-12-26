// Names with TLS for the servers of a test, on port 443. The keys exist in memory only. The authority is trusted by this
// process, and by every program that reads the certificates of the system: so this is for a container that is thrown away.
import { KeyObject, webcrypto } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { request as forward } from 'node:http'
import { createServer } from 'node:https'
import { setDefaultCACertificates } from 'node:tls'
import 'reflect-metadata'
import { BasicConstraintsExtension, SubjectAlternativeNameExtension, X509CertificateGenerator } from '@peculiar/x509'

const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }
const SYSTEM = '/etc/ssl/certs'

/** Serves `https://<name>` with what listens on the port of the name. */
export async function serveNames(ports: Record<string, number>) {
  const newKeys = () => webcrypto.subtle.generateKey(ALGORITHM, true, ['sign', 'verify']) as Promise<CryptoKeyPair>
  const [top, own] = [await newKeys(), await newKeys()]
  const dates = { notBefore: new Date(Date.now() - 60_000), notAfter: new Date(Date.now() + 86_400_000) }
  const authority = await X509CertificateGenerator.createSelfSigned(
    { name: 'CN=Interop authority', keys: top, signingAlgorithm: ALGORITHM, extensions: [new BasicConstraintsExtension(true, 0, true)], ...dates },
    webcrypto as Crypto
  )
  const certificate = await X509CertificateGenerator.create(
    {
      subject: 'CN=interop',
      issuer: authority.subject,
      publicKey: own.publicKey,
      signingKey: top.privateKey,
      signingAlgorithm: ALGORITHM,
      extensions: [new BasicConstraintsExtension(false), new SubjectAlternativeNameExtension(Object.keys(ports).map((value) => ({ type: 'dns' as const, value })))],
      ...dates,
    },
    webcrypto as Crypto
  )
  setDefaultCACertificates([authority.toString('pem')])
  mkdirSync(SYSTEM, { recursive: true })
  writeFileSync(`${SYSTEM}/ca-certificates.crt`, authority.toString('pem'))

  const key = KeyObject.from(own.privateKey as webcrypto.CryptoKey).export({ type: 'pkcs8', format: 'pem' })
  const server = createServer({ key, cert: certificate.toString('pem') }, (request, response) => {
    const { method, url: path, headers } = request
    const inner = forward({ port: ports[headers.host ?? ''], method, path, headers }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers)
      answer.pipe(response)
    })
    inner.on('error', () => response.writeHead(502).end())
    request.pipe(inner)
  }).listen(443)
  await once(server, 'listening')
  return server
}

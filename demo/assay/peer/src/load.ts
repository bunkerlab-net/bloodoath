// One process of the load for `flows.ts`: a small wallet that goes through a flow again and again.
//
// It says when it is warm, measures when its parent says so, and sends the time of each flow.
import { createHash, generateKeyPairSync, type KeyObject, sign } from 'node:crypto'
import { once } from 'node:events'
import type { Actions } from './main.ts'
import { asker } from './tools.ts'

const ask = asker<Actions>()

export type Load = { times_ms: number[]; elapsed_ms: number; busy: number }

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
const decode = (part: string | undefined) => JSON.parse(Buffer.from(part ?? '', 'base64url').toString())
const now = () => Math.floor(Date.now() / 1000)

const jwt = (key: KeyObject, header: object, payload: object) => {
  const text = `${encode({ alg: 'ES256', ...header })}.${encode(payload)}`
  return `${text}.${sign('sha256', Buffer.from(text), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`
}

const read = async (what: string, response: Response) => {
  const body = await response.text()
  if (!response.ok) throw new Error(`${what}: ${response.status} ${body}`)
  return body
}
const get = async (url: string) => read(url, await fetch(url))
const post = async (url: string, body?: string | URLSearchParams, headers?: Record<string, string>) =>
  read(url, await fetch(url, { method: 'POST', body, headers }))

/** A wallet for one server. What a wallet keeps between two flows, such as the metadata of the issuer, is read once. */
async function openWallet(url: string) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const jwk = publicKey.export({ format: 'jwk' })

  const takeOffer = async () => {
    const { offer, sessionId } = await ask(url, 'offer', { configuration: 'sd-jwt', version: 'v1' })
    const query = new URL(offer).searchParams
    const at = query.get('credential_offer_uri')
    return { sessionId, offer: JSON.parse(at ? await get(at) : (query.get('credential_offer') ?? '')) }
  }
  const metadata = async (issuer: string, kind: string) => {
    const { origin, pathname } = new URL(issuer)
    return JSON.parse(await get(`${origin}/.well-known/${kind}${pathname}`))
  }
  const issuer: string = (await takeOffer()).offer.credential_issuer
  const { credential_endpoint, nonce_endpoint, authorization_servers } = await metadata(issuer, 'openid-credential-issuer')
  const { token_endpoint } = await metadata(authorization_servers?.[0] ?? issuer, 'oauth-authorization-server')

  const issue = async () => {
    const { sessionId, offer } = await takeOffer()
    const grant = 'urn:ietf:params:oauth:grant-type:pre-authorized_code'
    const code = offer.grants[grant]['pre-authorized_code']
    const { access_token } = JSON.parse(await post(token_endpoint, new URLSearchParams({ grant_type: grant, 'pre-authorized_code': code })))
    const { c_nonce } = JSON.parse(await post(nonce_endpoint))
    const proof = jwt(privateKey, { typ: 'openid4vci-proof+jwt', jwk }, { aud: issuer, iat: now(), nonce: c_nonce })
    const { credentials } = JSON.parse(
      await post(credential_endpoint, JSON.stringify({ credential_configuration_id: 'sd-jwt', proofs: { jwt: [proof] } }), {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${access_token}`,
      })
    )
    // Credo's SQLite storage forgets the version of the offer, so Credo answers as in a draft.
    const credential: string = credentials[0].credential ?? credentials[0]
    const { cnf, degree } = decode(credential.split('.')[1])
    if (cnf.jwk.x !== jwk.x || degree !== 'bachelor') throw new Error('this is another credential')
    return { sessionId, credential }
  }
  const { credential, sessionId } = await issue()
  const { state } = await ask(url, 'issuance', { sessionId })
  if (state !== 'Completed') throw new Error(`the issuer says ${state}`)

  const dcql = { credentials: [{ id: 'degree', format: 'dc+sd-jwt', meta: { vct_values: [decode(credential.split('.')[1]).vct] }, claims: [{ path: ['degree'] }, { path: ['name'] }] }] }
  const present = async () => {
    const { request, sessionId } = await ask(url, 'request', { dcql, version: 'v1', mode: 'direct_post' })
    const signed = await get(new URL(request).searchParams.get('request_uri') ?? '')
    const { client_id, nonce, state, response_uri } = decode(signed.split('.')[1])
    const sd_hash = createHash('sha256').update(credential).digest('base64url')
    const shown = credential + jwt(privateKey, { typ: 'kb+jwt' }, { aud: client_id, nonce, iat: now(), sd_hash })
    // A server answers with an error if the presentation is not valid.
    await post(response_uri, new URLSearchParams({ vp_token: JSON.stringify({ degree: [shown] }), ...(state ? { state } : {}) }))
    return { sessionId }
  }
  const shown = await present()
  const verification = await ask(url, 'verification', { sessionId: shown.sessionId })
  if (verification.state !== 'ResponseVerified') throw new Error(`the verifier says ${verification.state}`)
  return { issue, present }
}

const [url, flow, together, warm, time, pace] = process.argv.slice(2)
if (!url || (flow !== 'issue' && flow !== 'present')) throw new Error('usage: load.ts URL issue|present TOGETHER WARM_MS RUN_MS [FLOWS_PER_SECOND]')
const run = (await openWallet(url))[flow]

/** Keeps `together` flows open until the time is over, and lets the last ones finish. */
const repeat = async (ms: number) => {
  const times_ms: number[] = []
  const start = performance.now()
  const one = async () => {
    while (performance.now() - start < ms) {
      const begun = performance.now()
      await run()
      times_ms.push(performance.now() - begun)
    }
  }
  await Promise.all(Array.from({ length: Number(together) }, one))
  return { times_ms, elapsed_ms: performance.now() - start }
}

/** Starts flows at a steady rate, whether the earlier ones are done or not. Time counts from when a flow should have started. */
const keepPace = async (ms: number, rate: number) => {
  const times_ms: number[] = []
  const start = performance.now()
  const flows = Array.from({ length: Math.max(1, Math.round((ms / 1000) * rate)) }, async (_, at) => {
    const due = start + (at * 1000) / rate
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, due - performance.now())))
    await run()
    times_ms.push(performance.now() - due)
  })
  await Promise.all(flows)
  return { times_ms, elapsed_ms: performance.now() - start }
}
const work = (ms: number) => (pace ? keepPace(ms, Number(pace)) : repeat(ms))

await work(Number(warm))
const go = once(process, 'message')
process.send?.('warm')
await go
const before = process.cpuUsage()
const measured = await work(Number(time))
const { user, system } = process.cpuUsage(before)
process.send?.({ ...measured, busy: (user + system) / 1000 / measured.elapsed_ms } satisfies Load)
process.disconnect?.()

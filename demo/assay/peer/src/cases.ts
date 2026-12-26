// What two agents do with each other. Each side is an HTTP server with the actions of `main.ts`: Credo, or Bloodoath behind
// the same actions. So one list of cases tests Credo with Credo, Credo with Bloodoath, and Bloodoath with Credo.
import assert from 'node:assert/strict'
import type { Actions } from './main.ts'

/** What an action answers, after its way through JSON. */
type Answer<N extends keyof Actions> = Awaited<ReturnType<Actions[N]>>

const ask = async <N extends keyof Actions>(url: string, name: N, own: object = {}): Promise<Answer<N>> => {
  const response = await fetch(`${url}/do/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(own),
    signal: AbortSignal.timeout(30_000),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(`${name}: ${body.error}`)
  return body
}

const until = async <T>(what: string, look: () => Promise<T | undefined | false>): Promise<T> => {
  const end = Date.now() + 10_000
  while (Date.now() < end) {
    const found = await look()
    if (found) return found
  }
  throw new Error(`${what} did not happen in 10 seconds`)
}

const vct = 'https://peer.example/degree'
const degree = { credentials: [{ id: 'degree', format: 'dc+sd-jwt', meta: { vct_values: [vct] }, claims: [{ path: ['degree'] }, { path: ['name'] }] }] }
const licence = {
  credentials: [{ id: 'licence', format: 'mso_mdoc', meta: { doctype_value: 'org.iso.18013.5.1.mDL' }, claims: [{ path: ['org.iso.18013.5.1', 'family_name'] }] }],
}
const w3c = (format: string, types: string[]) => ({ credentials: [{ id: 'degree', format, meta: { type_values: [types] }, claims: [{ path: ['credentialSubject', 'degree'] }] }] })
const nobody = { credentials: [{ id: 'other', format: 'dc+sd-jwt', meta: { vct_values: ['https://peer.example/other'] } }] }
const definition = { id: 'degree', input_descriptors: [{ id: 'degree', constraints: { fields: [{ path: ['$.vct'], filter: { type: 'string', const: vct } }] } }] }

/** Issues to `wallet` and asks it, and connects both. Prints a line for each case, and returns how many failed. `ONLY` picks the
 * cases whose name has this text. */
export async function play(wallet: string, issuer: string): Promise<number> {
  let failed = 0
  const test = async (name: string, run: () => Promise<void>) => {
    if (!name.includes(process.env.ONLY ?? '')) return
    try {
      await run()
      console.log(`  pass ${name}`)
    } catch (error) {
      failed++
      console.log(`  FAIL ${name}: ${error instanceof Error ? error.message : error}`)
    }
  }

  await test('each resolves the DID of the other', async () => {
    for (const [one, other] of [
      [wallet, issuer],
      [issuer, wallet],
    ]) {
      const { did } = await ask(one, 'about')
      assert.equal((await ask(other, 'resolve', { did })).document?.id, did)
    }
  })

  for (const [configuration, version, kind] of [
    ['sd-jwt', 'v1', 'SdJwtVcRecord'],
    ['sd-jwt-draft', 'v1.draft15', 'SdJwtVcRecord'],
    ['sd-jwt-draft', 'v1.draft11-14', 'SdJwtVcRecord'],
    ['mdoc', 'v1', 'MdocRecord'],
    ['jwt', 'v1', 'W3cCredentialRecord'],
    ['jwt', 'v1.draft11-14', 'W3cCredentialRecord'],
    ['json-ld', 'v1', 'W3cCredentialRecord'],
    ['json-ld', 'v1.draft11-14', 'W3cCredentialRecord'],
  ])
    await test(`issues ${configuration} in ${version}`, async () => {
      const { offer, sessionId, txCode } = await ask(issuer, 'offer', { configuration, version, hasCode: true })
      assert.deepEqual(await ask(wallet, 'receive', { offer, txCode }), [kind])
      assert.equal((await ask(issuer, 'issuance', { sessionId })).state, 'Completed')
    })

  await test('refuses a wrong transaction code', async () => {
    const { offer, sessionId, txCode } = await ask(issuer, 'offer', { configuration: 'sd-jwt', version: 'v1', hasCode: true })
    await assert.rejects(ask(wallet, 'receive', { offer, txCode: txCode === '0000' ? '1111' : '0000' }))
    assert.notEqual((await ask(issuer, 'issuance', { sessionId })).state, 'Completed')
  })

  const { showsJsonLd } = await ask(wallet, 'about')
  for (const [name, own] of [
    ['an SD-JWT in v1', { dcql: degree }],
    ['an SD-JWT in v1 without encryption', { dcql: degree, mode: 'direct_post' }],
    ['an SD-JWT to a verifier with a certificate', { dcql: degree, signer: 'x5c' }],
    ['an mdoc in v1', { dcql: licence, signer: 'x5c' }],
    ['a JWT VC in v1', { dcql: w3c('jwt_vc_json', ['UniversityDegreeCredential']) }],
    ...(showsJsonLd ? ([['a JSON-LD VC in v1', { dcql: w3c('ldp_vc', ['https://peer.example/terms#UniversityDegreeCredential']) }]] as const) : []),
    ['an SD-JWT in v1.draft21', { definition, version: 'v1.draft21' }],
    ['an SD-JWT in v1.draft24', { definition, version: 'v1.draft24' }],
  ] as const)
    await test(`shows ${name}`, async () => {
      const { request, sessionId } = await ask(issuer, 'request', own)
      assert.equal((await ask(wallet, 'present', { request })).status, 200)
      const { state, errorMessage } = await ask(issuer, 'verification', { sessionId })
      assert.equal(state, 'ResponseVerified', errorMessage)
    })

  await test('shows nothing if nothing fits', async () => {
    const { request, sessionId } = await ask(issuer, 'request', { dcql: nobody })
    await assert.rejects(ask(wallet, 'present', { request }))
    assert.notEqual((await ask(issuer, 'verification', { sessionId })).state, 'ResponseVerified')
  })

  for (const protocol of ['did-exchange', 'connections'])
    await test(`connects with ${protocol}, and talks both ways`, async () => {
      const { url, oobId } = await ask(issuer, 'invite', { protocol })
      const { connectionId: mine } = await ask(wallet, 'join', { url })
      const { id: theirs } = await until('the connection', async () => (await ask(issuer, 'connections', { oobId })).find((one) => one.isReady))
      await until('the other end', async () => (await ask(wallet, 'connections')).find((one) => one.id === mine && one.isReady))
      for (const [from, own, to, seen, text] of [
        [issuer, theirs, wallet, mine, 'hello'],
        [wallet, mine, issuer, theirs, 'good day'],
      ]) {
        await ask(from as string, 'write', { connectionId: own, text })
        await until(`the message "${text}"`, async () =>
          (await ask(to as string, 'messages', { connectionId: seen })).some((one) => one.role === 'receiver' && one.content === text)
        )
      }
    })

  for (const version of ['v1', 'v2'] as const)
    await test(`reaches the wallet through a mediator, with pickup ${version}`, async () => {
      const { url, oobId } = await ask(issuer, 'invite')
      const { connectionId: toMediator } = await ask(wallet, 'join', { url })
      await until('the connection to the mediator', async () => (await ask(issuer, 'connections', { oobId })).find((one) => one.isReady))
      await until('our end of it', async () => (await ask(wallet, 'connections')).find((one) => one.id === toMediator && one.isReady))
      const { mediationId } = await ask(wallet, 'mediate', { connectionId: toMediator })
      await until('the mediation', async () => (await ask(wallet, 'mediation', { mediationId })).state === 'granted')
      // The other side now writes to the wallet at the mediator, which keeps each message until the wallet asks for it.
      const invited = await ask(wallet, 'invite', { mediationId })
      const { connectionId: theirs } = await ask(issuer, 'join', { url: invited.url })
      const pickUp = () => ask(wallet, 'pickUp', { connectionId: toMediator, version })
      const mine = await until('the connection through the mediator', async () => {
        await pickUp()
        return (await ask(wallet, 'connections', { oobId: invited.oobId })).find((one) => one.isReady)
      })
      await until('the other end of it', async () => (await ask(issuer, 'connections')).find((one) => one.id === theirs && one.isReady))
      const text = `by way of ${version}`
      await ask(issuer, 'write', { connectionId: theirs, text })
      await until('the message', async () => {
        await pickUp()
        return (await ask(wallet, 'messages', { connectionId: mine.id })).some((one) => one.content === text)
      })
    })

  return failed
}

// What two agents do with each other. Each side is an HTTP server with the actions of `main.ts`: Credo, or Bloodoath behind
// the same actions. So one list of cases tests Credo with Credo, Credo with Bloodoath, and Bloodoath with Credo.
import assert from 'node:assert/strict'
import type { Actions } from './main.ts'

/** What an action answers, after its way through JSON. */
type Answer<N extends keyof Actions> = Awaited<ReturnType<Actions[N]>>

const ask = async <N extends keyof Actions>(url: string, name: N, own: object = {}, seconds = 30): Promise<Answer<N>> => {
  const response = await fetch(`${url}/do/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(own),
    signal: AbortSignal.timeout(seconds * 1_000),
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

/** Connects two agents, and returns the id that the connection has on each side. */
async function connect(host: string, guest: string, own: object = {}): Promise<[string, string]> {
  const { url, oobId } = await ask(host, 'invite', own)
  const { connectionId: mine } = await ask(guest, 'join', { url })
  if (!mine) throw new Error('the invitation gave no connection')
  const { id: theirs } = await until('the connection', async () => (await ask(host, 'connections', { oobId })).find((one) => one.isReady))
  await until('the other end', async () => (await ask(guest, 'connections')).find((one) => one.id === mine && one.isReady))
  return [theirs, mine]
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
      const [theirs, mine] = await connect(issuer, wallet, { protocol })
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
      const [, toMediator] = await connect(issuer, wallet)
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

  // Others find the files of a `did:webvh` only over TLS.
  if (issuer.startsWith('https:'))
    await test('issues a student card with AnonCreds, proves an age with it, and revokes it', async () => {
      const school = await ask(issuer, 'openSchool', {}, 900)
      const [theirs, mine] = await connect(issuer, wallet)
      const { exchangeId } = await ask(issuer, 'enroll', { ...school, connectionId: theirs, index: 1, name: 'Alice', age: '21' })
      await until('the student card', async () => {
        const { state, errorMessage } = await ask(issuer, 'enrolled', { exchangeId })
        if (errorMessage) throw new Error(errorMessage)
        return state === 'done'
      })
      const inspect = async () => {
        const { exchangeId: asked } = await ask(issuer, 'inspect', { connectionId: theirs, credentialDefinitionId: school.credentialDefinitionId })
        const got = await until('the request', async () => (await ask(wallet, 'inspections', { connectionId: mine }))[0])
        return { asked, got }
      }
      const first = await inspect()
      await ask(wallet, 'prove', { exchangeId: first.got })
      const seen = await until('the verdict', async () => {
        const now = await ask(issuer, 'inspected', { exchangeId: first.asked })
        return now.isVerified === undefined || now.isVerified === null ? undefined : now
      })
      assert.equal(seen.isVerified, true, seen.errorMessage)

      await ask(issuer, 'expel', { registryId: school.registryId, index: 1, exchangeId })
      const second = await inspect()
      await assert.rejects(ask(wallet, 'prove', { exchangeId: second.got }))
      assert.notEqual((await ask(issuer, 'inspected', { exchangeId: second.asked })).isVerified, true)
    })

  return failed
}

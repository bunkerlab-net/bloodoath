// What only Credo 0.8 has: DIDComm v2, and SD-JWT VC and DCQL over a connection. Both versions of DIDComm run side by side.
import assert from 'node:assert/strict'
import { asker, tester, until } from '../../peer/src/tools.ts'
import type { Actions } from './main.ts'

const ask = asker<Actions>()

type End = { url: string; id: string }

async function talk(from: End, to: End, text: string, before = async () => {}) {
  await ask(from.url, 'write', { connectionId: from.id, text })
  await until(`the message "${text}"`, async () => {
    await before()
    return (await ask(to.url, 'messages', { connectionId: to.id })).some((one) => one.role === 'receiver' && one.content === text)
  })
}

/** Connects two agents. With version 2 there is no handshake, so the host hears of the guest with its first message. */
async function connect(host: string, guest: string, version: 'v1' | 'v2', own: object = {}, before = async () => {}): Promise<[End, End]> {
  const { url, oobId } = await ask(host, 'invite', { version, ...own })
  const { connectionId } = await ask(guest, 'join', { url })
  if (!connectionId) throw new Error('the invitation gave no connection')
  if (version === 'v2') await ask(guest, 'write', { connectionId, text: 'first' })
  const theirs = await until('the connection', async () => {
    await before()
    return (await ask(host, 'connections', { oobId })).find((one) => one.isReady)
  })
  const mine = await until('the other end', async () => (await ask(guest, 'connections')).find((one) => one.id === connectionId && one.isReady))
  assert.deepEqual([theirs.version, mine.version], [version, version])
  return [
    { url: host, id: theirs.id },
    { url: guest, id: mine.id },
  ]
}

export async function play(wallet: string, issuer: string): Promise<number> {
  const { test, failed } = tester()

  for (const version of ['v1', 'v2'] as const) {
    await test(`talks both ways over ${version}`, async () => {
      const [theirs, mine] = await connect(issuer, wallet, version)
      await talk(theirs, mine, 'hello')
      await talk(mine, theirs, 'good day')
    })

    await test(`issues an SD-JWT VC and asks for it with DCQL over ${version}`, async () => {
      const [theirs, mine] = await connect(issuer, wallet, version)
      const { exchangeId } = await ask(issuer, 'award', { connectionId: theirs.id })
      await until('the offer', async () => (await ask(wallet, 'take', { connectionId: mine.id })).took)
      await until('the credential', async () => {
        const { state, errorMessage } = await ask(issuer, 'enrolled', { exchangeId })
        if (errorMessage) throw new Error(errorMessage)
        return state === 'done'
      })
      for (const [vct, fits] of [
        ['urn:peer:degree', true],
        ['urn:peer:other', false],
      ] as const) {
        const { exchangeId: asked } = await ask(issuer, 'question', { connectionId: theirs.id, vct })
        const got = await until('the request', async () => (await ask(wallet, 'inspections', { connectionId: mine.id }))[0])
        if (!fits) {
          await assert.rejects(ask(wallet, 'prove', { exchangeId: got }))
          continue
        }
        await ask(wallet, 'prove', { exchangeId: got })
        const seen = await until('the verdict', async () => {
          const now = await ask(issuer, 'inspected', { exchangeId: asked })
          return now.isVerified === undefined || now.isVerified === null ? undefined : now
        })
        assert.equal(seen.isVerified, true, seen.errorMessage)
      }
    })

    await test(`goes on after either side takes a new DID over ${version}`, async () => {
      const [theirs, mine] = await connect(issuer, wallet, version)
      for (const [one, other] of [
        [theirs, mine],
        [mine, theirs],
      ] as const) {
        const { newDid } = await ask(one.url, 'rotate', { connectionId: one.id })
        await talk(one, other, `from ${one === theirs ? 'their' : 'my'} new DID`)
        await until('the new DID at the other side', async () => (await ask(other.url, 'connections')).some((c) => c.id === other.id && c.theirDid && (newDid.startsWith(c.theirDid) || c.theirDid.startsWith(newDid))))
        await talk(other, one, `to ${one === theirs ? 'their' : 'my'} new DID`)
      }
    })

    await test(`reaches the wallet through a mediator over ${version}`, async () => {
      const [, toMediator] = await connect(issuer, wallet, version)
      const { mediationId } = await ask(wallet, 'mediate', { connectionId: toMediator.id })
      await until('the mediation', async () => (await ask(wallet, 'mediation', { mediationId })).state === 'granted')
      const pickUp = async () => void (await ask(wallet, 'pickUp', { connectionId: toMediator.id, version: version === 'v2' ? 'v4' : 'v2' }))
      const [mine, theirs] = await connect(wallet, issuer, version, { mediationId }, pickUp)
      await talk(theirs, mine, 'by way of the mediator', pickUp)
      await talk(mine, theirs, 'and back')
    })
  }

  return failed()
}

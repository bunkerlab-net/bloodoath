// What the peers of both Credo versions share. Nothing here needs Credo.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import express, { type Express } from 'express'
import { serveNames } from './names.ts'

export type ActionsOf<P> = Record<string, (peer: P, own: never) => Promise<unknown>>

/** What an action answers, after its way through JSON. */
type Answer<A, N extends keyof A> = A[N] extends (...own: never[]) => infer R ? Awaited<R> : never

/** Asks a server for one of these actions. */
export const asker =
  <A>() =>
  async <N extends keyof A & string>(url: string, name: N, own: object = {}, seconds = 30): Promise<Answer<A, N>> => {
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

export const until = async <T>(what: string, look: () => Promise<T | undefined | null | false>): Promise<T> => {
  const end = Date.now() + 10_000
  while (Date.now() < end) {
    const found = await look()
    if (found) return found
  }
  throw new Error(`${what} did not happen in 10 seconds`)
}

/** Runs cases and prints a line for each. `ONLY` picks those whose name has this text. */
export function tester() {
  let failed = 0
  return {
    failed: () => failed,
    test: async (name: string, run: () => Promise<void>) => {
      if (!name.includes(process.env.ONLY ?? '')) return
      try {
        await run()
        console.log(`  pass ${name}`)
      } catch (error) {
        failed++
        console.log(`  FAIL ${name}: ${error instanceof Error ? error.message : error}`)
      }
    },
  }
}

/** Serves the actions of an agent, which has its own routes on the same server, and returns when it is ready. */
export async function serveActions<P extends { agent: { shutdown(): Promise<void> } }>(port: number, actions: ActionsOf<P>, start: (app: Express) => Promise<P>) {
  const app = express()
  const peer = await start(app)
  app.get('/ready', (_request, response) => void response.send('ready'))
  app.post('/do/:name', express.json({ limit: '5mb' }), async (request, response) => {
    const act = Object.hasOwn(actions, request.params.name) ? actions[request.params.name] : undefined
    if (!act) return void response.status(404).json({ error: `no action ${request.params.name}` })
    try {
      response.json(await act(peer, (request.body ?? {}) as never))
    } catch (error) {
      const cause = error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : ''
      response.status(500).json({ error: `${error instanceof Error ? error.message : error}${cause}` })
    }
  })
  const server = app.listen(port)
  await once(server, 'listening')
  return {
    stop: async () => {
      server.closeAllConnections()
      server.close()
      await peer.agent.shutdown()
    },
  }
}

/**
 * Lets Credo and Bloodoath play the cases, each in both roles, and ends the process. The argument of the process is the
 * program of `demo/assay`. Both have a name with TLS, because a `did:webvh` needs one, so this needs the container of
 * `scripts/interop.sh`, where the names lead back to it.
 */
export async function playWithOath(serve: (port: number, url: string) => Promise<{ stop(): Promise<void> }>, play: (wallet: string, issuer: string) => Promise<number>) {
  const program = process.argv[2]
  if (!program) throw new Error('the argument is the program of demo/assay')
  const [credo, oath] = ['https://credo.test', 'https://oath.test']
  const front = await serveNames({ 'credo.test': 4021, 'oath.test': 4022 })
  const child = spawn(program, { env: { ...process.env, PORT: '4022', PEER_URL: oath, PEER_HOSTS: 'credo.test,oath.test' }, stdio: ['inherit', 'inherit', 'pipe'] })
  const listens = new Promise<void>((resolve) => {
    createInterface({ input: child.stderr }).on('line', (line) => {
      console.error(line)
      if (line.startsWith('Bloodoath listens')) resolve()
    })
  })
  const ended = once(child, 'exit').then(() => Promise.reject(new Error('Bloodoath did not start')))
  const peer = await serve(4021, credo)
  await Promise.race([listens, ended])

  console.log('Bloodoath is the wallet, and Credo issues and asks')
  let failed = await play(oath, credo)
  console.log('Credo is the wallet, and Bloodoath issues and asks')
  failed += await play(credo, oath)

  child.kill()
  front.close()
  await peer.stop()
  console.log(failed ? `${failed} failed` : 'ok')
  process.exit(failed ? 1 : 0)
}

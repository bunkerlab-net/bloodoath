// Credo with Bloodoath, each in both roles. The argument is the program of `demo/assay`.
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { play } from './cases.ts'
import { serve } from './main.ts'

const program = process.argv[2]
if (!program) throw new Error('usage: node src/interop.ts PROGRAM')

const [credo, oath] = ['http://localhost:4021', 'http://localhost:4022']
const child = spawn(program, { env: { ...process.env, PORT: '4022', PEER_URL: oath, PEER_HOSTS: 'localhost' }, stdio: 'inherit' })
const peer = await serve(4021, credo)
for (let tries = 0; ; tries++) {
  const ready = await fetch(`${oath}/ready`).catch(() => undefined)
  if (ready?.ok) break
  if (tries === 100 || child.exitCode !== null) throw new Error('Bloodoath did not start')
  await sleep(100)
}

console.log('Bloodoath is the wallet, and Credo issues and asks')
let failed = await play(oath, credo)
console.log('Credo is the wallet, and Bloodoath issues and asks')
failed += await play(credo, oath)

child.kill()
await peer.stop()
console.log(failed ? `${failed} failed` : 'ok')
process.exit(failed ? 1 : 0)

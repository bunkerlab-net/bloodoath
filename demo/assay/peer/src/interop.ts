// Credo with Bloodoath, each in both roles. The argument is the program of `demo/assay`.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { play } from './cases.ts'
import { serve } from './main.ts'

const program = process.argv[2]
if (!program) throw new Error('usage: node src/interop.ts PROGRAM')

const [credo, oath] = ['http://localhost:4021', 'http://localhost:4022']
const child = spawn(program, { env: { ...process.env, PORT: '4022', PEER_URL: oath, PEER_HOSTS: 'localhost' }, stdio: ['inherit', 'inherit', 'pipe'] })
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
await peer.stop()
console.log(failed ? `${failed} failed` : 'ok')
process.exit(failed ? 1 : 0)

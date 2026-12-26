// Credo with Bloodoath, each in both roles. The argument is the program of `demo/assay`. Both have a name with TLS, because a
// `did:webvh` needs one. `scripts/interop.sh` runs this in a container where the names lead back to it.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { play } from './cases.ts'
import { serve } from './main.ts'
import { serveNames } from './names.ts'

const program = process.argv[2]
if (!program) throw new Error('usage: node src/interop.ts PROGRAM')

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

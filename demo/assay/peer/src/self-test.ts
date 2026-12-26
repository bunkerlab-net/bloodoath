// Credo with itself. If this passes and a test with Bloodoath fails, the peer is not to blame.
import { play } from './cases.ts'
import { serve } from './main.ts'

const [wallet, issuer] = [4011, 4012]
const running = [await serve(wallet, `http://localhost:${wallet}`), await serve(issuer, `http://localhost:${issuer}`)]
const failed = await play(`http://localhost:${wallet}`, `http://localhost:${issuer}`)
for (const one of running) await one.stop()
console.log(failed ? `${failed} failed` : 'ok')
process.exit(failed ? 1 : 0)

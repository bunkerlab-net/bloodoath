// Plays the cases between two agents of the alpha, to see whether a failure is Credo's own.
import { play } from './cases.ts'
import { serve } from './main.ts'

const [wallet, issuer] = [4111, 4112]
const running = [await serve(wallet, `http://localhost:${wallet}`), await serve(issuer, `http://localhost:${issuer}`)]
const failed = await play(`http://localhost:${wallet}`, `http://localhost:${issuer}`)
for (const one of running) await one.stop()
console.log(failed ? `${failed} failed` : 'ok')
process.exit(failed ? 1 : 0)

// Starts the servers that the flows are measured against, and reads from Linux how much they use.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const TICKS_PER_SECOND = 100
/** How often to look at the memory. */
const LOOK_MS = 200

export type Server = Awaited<ReturnType<typeof start>>

/** Starts a server on these cores with these settings, and returns when it listens. */
export async function start(command: string[], port: number, cores: number[], settings: Record<string, string>) {
  const begun = performance.now()
  const child = spawn('taskset', ['-c', cores.join(','), ...command], {
    env: { ...process.env, NODE_ENV: 'production', PORT: `${port}`, PEER_URL: `http://localhost:${port}`, ...settings },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const { pid } = child
  if (!pid) throw new Error(`${command[0]} did not start`)
  const said: string[] = []
  await new Promise<void>((resolve, reject) => {
    for (const stream of [child.stdout, child.stderr])
      createInterface({ input: stream }).on('line', (line) => {
        said.push(line)
        if (line.includes('listens on port')) resolve()
      })
    child.once('exit', () => reject(new Error(`${command[0]} ended: ${said.join('\n')}`)))
  })
  return {
    url: `http://localhost:${port}`,
    start_ms: performance.now() - begun,
    cpu_ms: () => {
      // The name of the program is in brackets and can have spaces. User and system time are the 12th and 13th field after it.
      const fields = readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /, '').split(' ')
      return ((Number(fields[11]) + Number(fields[12])) * 1000) / TICKS_PER_SECOND
    },
    /** Memory in use. Of a page that several processes share, each counts its part, so the sum of all is right. */
    memory_mb: () => Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))?.[1]) / 1024,
    /** The last lines that it wrote. */
    log: () => said.slice(-5).join('\n'),
    stop: async () => {
      if (child.exitCode === null) {
        const ended = once(child, 'exit')
        child.kill()
        await ended
      }
    },
  }
}

/** Watches what the servers use together, until the returned function is called. */
export function watch(servers: Server[]) {
  const sum = (of: (one: Server) => number) => servers.reduce((all, one) => all + of(one), 0)
  const memory = [sum((one) => one.memory_mb())]
  const timer = setInterval(() => memory.push(sum((one) => one.memory_mb())), LOOK_MS)
  const [cpu, begun] = [sum((one) => one.cpu_ms()), performance.now()]
  return () => {
    const [cpu_ms, elapsed_ms] = [sum((one) => one.cpu_ms()) - cpu, performance.now() - begun]
    clearInterval(timer)
    memory.push(sum((one) => one.memory_mb()))
    return {
      cpu_ms,
      /** How many cores were busy on average. */
      cores: cpu_ms / elapsed_ms,
      memory_mb: memory.reduce((all, one) => all + one, 0) / memory.length,
      peak_mb: Math.max(...memory),
    }
  }
}

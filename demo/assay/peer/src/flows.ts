// Compares whole flows over HTTP, on one core and on several, and prints a table. `scripts/bench.sh --flows` starts it.
//
//     node src/flows.ts ASSAY RESULTS.json
//
// The same small wallet (`load.ts`) drives both sides, from cores that the servers don't use. Node runs JavaScript on one
// thread, so Credo gets a process for each core, and Bloodoath one process for all of them. Each side has one SQLite file.
import { fork, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { cpus, release, tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { Load } from './load.ts'
import { compare, median, rateOf, show } from './stats.ts'

const [assay, results] = process.argv.slice(2)
if (!assay || !results) throw new Error('usage: node src/flows.ts ASSAY RESULTS.json')

const env = (name: string, otherwise: number) => Number(process.env[name] ?? otherwise)
const [rounds, warm, time] = [env('ROUNDS', 5), env('WARM_MS', 5000), env('RUN_MS', 10_000)]
const serverCores = (process.env.SERVER_CORES ?? '4,5,6,7').split(',')
const loadCores = process.env.LOAD_CORES ?? '8,9,10,11'
/** The processes that make the load, and the flows that each has open. */
const [DRIVERS, TOGETHER] = [4, 4]
const TICKS_PER_SECOND = 100

/** Starts a server with this database on these cores, and returns when it listens. */
async function start(command: string[], port: number, cores: string[], database: string) {
  const child = spawn('taskset', ['-c', cores.join(','), ...command], {
    env: { ...process.env, NODE_ENV: 'production', PORT: `${port}`, PEER_URL: `http://localhost:${port}`, PEER_DB: database },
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
    cpu_ms: () => {
      // The name of the program is in brackets and can have spaces. User and system time are the 12th and 13th field after it.
      const fields = readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /, '').split(' ')
      return ((Number(fields[11]) + Number(fields[12])) * 1000) / TICKS_PER_SECOND
    },
    peak_kb: () => Number(/VmHWM:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))?.[1]),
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

/** Measures one flow against new servers. */
async function measure(side: 'oath' | 'credo', flow: string, cores: string[]) {
  const folder = mkdtempSync(join(tmpdir(), 'flows-'))
  const database = join(folder, 'flows.db')
  const servers: Awaited<ReturnType<typeof start>>[] = []
  try {
    if (side === 'oath') servers.push(await start([assay as string], 4100, cores, database))
    // One after the other, because the first one makes the tables.
    else for (const [at, core] of cores.entries()) servers.push(await start([process.execPath, 'src/main.ts'], 4200 + at, [core], database))
    const drivers = Array.from({ length: DRIVERS }, (_, at) =>
      fork('src/load.ts', [servers[at % servers.length]?.url ?? '', flow, `${TOGETHER}`, `${warm}`, `${time}`], {
        execPath: 'taskset',
        execArgv: ['-c', loadCores, process.execPath],
      })
    )
    const failed = Promise.race(
      drivers.map(async (one) => {
        const [code] = await once(one, 'exit')
        // One that ends well has sent its result, so this only settles for a failure.
        return code === 0 ? new Promise<never>(() => {}) : Promise.reject(new Error(`the load on ${side} failed. The servers say:\n${servers.map((one) => one.log()).join('\n')}`))
      })
    )
    const each = <T>() => Promise.race([Promise.all(drivers.map(async (one) => (await once(one, 'message'))[0] as T)), failed])
    await each<'warm'>()
    const before = servers.map((one) => one.cpu_ms())
    const loads = each<Load>()
    for (const one of drivers) one.send('go')
    const done = await loads
    const cpu_ms = servers.reduce((all, one, at) => all + one.cpu_ms() - (before[at] ?? 0), 0)
    const times = done.flatMap((one) => one.times_ms).toSorted((a, b) => a - b)
    const at = (share: number) => times[Math.min(times.length - 1, Math.floor(times.length * share))] ?? Number.NaN
    return {
      count: times.length,
      per_second: done.reduce((all, one) => all + (one.times_ms.length / one.elapsed_ms) * 1000, 0),
      p50_ms: at(0.5),
      p95_ms: at(0.95),
      p99_ms: at(0.99),
      cpu_ms: cpu_ms / times.length,
      peak_mb: servers.reduce((all, one) => all + one.peak_kb(), 0) / 1024,
      /** How busy the busiest process of the load was. Near 1, it is the load that is measured. */
      load: Math.max(...done.map((one) => one.busy)),
    }
  } finally {
    await Promise.all(servers.map((one) => one.stop()))
    rmSync(folder, { recursive: true })
  }
}

type Run = Awaited<ReturnType<typeof measure>>
const sum = (runs: Run[]) => {
  const middle = (of: keyof Run) => median(runs.map((one) => one[of]))
  return {
    ...rateOf(runs.map((one) => one.per_second)),
    p50_ms: middle('p50_ms'),
    p95_ms: middle('p95_ms'),
    p99_ms: middle('p99_ms'),
    cpu_ms: middle('cpu_ms'),
    peak_mb: middle('peak_mb'),
    load: Math.max(...runs.map((one) => one.load)),
    fewest: Math.min(...runs.map((one) => one.count)),
  }
}

const rows = []
for (const flow of ['issue', 'present'])
  for (const cores of [serverCores.slice(0, 1), serverCores]) {
    const runs: { oath: Run[]; credo: Run[] } = { oath: [], credo: [] }
    for (let round = 0; round < rounds; round++)
      for (const side of round % 2 === 0 ? (['oath', 'credo'] as const) : (['credo', 'oath'] as const)) runs[side].push(await measure(side, flow, cores))
    const [oath, credo] = [sum(runs.oath), sum(runs.credo)]
    rows.push({ flow, cores: cores.length, oath, credo, faster: compare(oath, credo) })
    console.error(`${flow} on ${cores.length}: ${rows.at(-1)?.faster}, load ${show(oath.load)} / ${show(credo.load)}`)
  }

const setup = { date: new Date().toISOString(), cpu: cpus()[0]?.model, serverCores, loadCores, kernel: release(), node: process.version, credo: '0.7.5', rounds, warm_ms: warm, run_ms: time, open: DRIVERS * TOGETHER }
writeFileSync(results, `${JSON.stringify({ setup, rows }, null, 2)}\n`)
console.log('| Flow | Cores | Faster | Bloodoath, per second | Credo, per second | Bloodoath p50 / p95 / p99 (ms) | Credo p50 / p95 / p99 (ms) | CPU per flow, Bloodoath / Credo (ms) | Peak memory, Bloodoath / Credo (MB) |')
console.log('|---|--:|---|--:|--:|--:|--:|--:|--:|')
for (const { flow, cores, oath, credo, faster } of rows) {
  const times = (one: ReturnType<typeof sum>) => `${show(one.p50_ms)} / ${show(one.p95_ms)} / ${show(one.p99_ms)}`
  console.log(
    `| \`${flow}\` | ${cores} | ${faster} | ${show(oath.per_second)} | ${show(credo.per_second)} | ${times(oath)} | ${times(credo)} | ${show(oath.cpu_ms)} / ${show(credo.cpu_ms)} | ${show(oath.peak_mb)} / ${show(credo.peak_mb)} |`
  )
}

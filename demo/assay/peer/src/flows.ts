// Compares whole flows over HTTP, and how much processor and memory the servers need for them. Prints two tables.
//
//     node src/flows.ts ASSAY RESULTS.json             `scripts/bench.sh --flows` starts it
//     node src/flows.ts ASSAY RESULTS.json service     `scripts/bench.sh --service` starts it
//
// The same small wallet (`load.ts`) drives both sides, from cores that the servers don't use. Node runs JavaScript on one
// thread, so Credo gets a process for each core, and Bloodoath one process for all of them. Each side has one SQLite file and
// its keys in memory. With `service`, the records are in PostgreSQL and the keys in OpenBao, the same two for both sides.
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadCores, serverCores, serviceCores } from './cores.ts'
import type { Load } from './load.ts'
import { type Server, start, watch } from './server.ts'
import { openService } from './service.ts'
import { compare, machine, median, rateOf, show } from './stats.ts'

const [assay, results, mode] = process.argv.slice(2)
if (!assay || !results || (mode && mode !== 'service')) throw new Error('usage: node src/flows.ts ASSAY RESULTS.json [service]')
const service = mode ? await openService(serviceCores) : undefined

const env = (name: string, otherwise: number) => Number(process.env[name] ?? otherwise)
const [rounds, warm, time] = [env('ROUNDS', 5), env('WARM_MS', 5000), env('RUN_MS', 10_000)]
/** The processes that make the load, and the flows that each has open. PostgreSQL waits for the disk, so there it takes more to
 *  keep a server busy. */
const [DRIVERS, TOGETHER] = [4, service ? 16 : 4]

type Side = 'oath' | 'credo'

function openFile() {
  const folder = mkdtempSync(join(tmpdir(), 'flows-'))
  return { env: { PEER_DB: join(folder, 'flows.db') }, settle: () => undefined, drop: () => rmSync(folder, { recursive: true }) }
}

/** Starts the servers of one side with an empty database, and stops them after `use`. */
async function serve<T>(side: Side, cores: number[], use: (servers: Server[], settle: () => unknown) => Promise<T>) {
  const database = await (service?.database() ?? openFile())
  const settings = () => ({ ...database.env, ...service?.login() })
  const servers: Server[] = []
  try {
    if (side === 'oath') servers.push(await start([assay as string], 4100, cores, settings()))
    // One after the other, because the first one makes the tables.
    else for (const [at, core] of cores.entries()) servers.push(await start([process.execPath, 'src/main.ts'], 4200 + at, [core], settings()))
    return await use(servers, database.settle)
  } finally {
    await Promise.all(servers.map((one) => one.stop()))
    await database.drop()
  }
}

/** What a side needs without a request. */
const rest = (side: Side) =>
  serve(side, serverCores, async (servers) => {
    const end = watch(servers)
    await new Promise((resolve) => setTimeout(resolve, time))
    const { cores, memory_mb, peak_mb } = end()
    return { start_ms: servers[0]?.start_ms ?? Number.NaN, cores, memory_mb, peak_mb }
  })

/** Measures one flow against new servers, as fast as they can or with this many flows per second. */
const measure = (side: Side, flow: string, cores: number[], pace?: number) =>
  serve(side, cores, async (servers, settle) => {
    const drivers = Array.from({ length: DRIVERS }, (_, at) =>
      fork('src/load.ts', [servers[at % servers.length]?.url ?? '', flow, `${TOGETHER}`, `${warm}`, `${time}`, ...(pace ? [`${pace / DRIVERS}`] : [])], {
        execPath: 'taskset',
        execArgv: ['-c', loadCores.join(','), process.execPath],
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
    await settle()
    const end = watch(servers)
    const behind = service?.cpu_ms() ?? [0, 0]
    const loads = each<Load>()
    for (const one of drivers) one.send('go')
    const done = await loads
    const { cpu_ms, ...used } = end()
    const [postgres, openbao] = service?.cpu_ms() ?? [0, 0]
    const times = done.flatMap((one) => one.times_ms).toSorted((a, b) => a - b)
    const at = (share: number) => times[Math.min(times.length - 1, Math.floor(times.length * share))] ?? Number.NaN
    return {
      ...used,
      count: times.length,
      per_second: done.reduce((all, one) => all + (one.times_ms.length / one.elapsed_ms) * 1000, 0),
      p50_ms: at(0.5),
      p95_ms: at(0.95),
      p99_ms: at(0.99),
      cpu_ms: cpu_ms / times.length,
      postgres_ms: (postgres - behind[0]) / times.length,
      openbao_ms: (openbao - behind[1]) / times.length,
      /** How busy the busiest process of the load was. Near 1, it is the load that is measured. */
      load: Math.max(...done.map((one) => one.busy)),
    }
  })

/** The median of each number. */
const middle = <T extends Record<string, number>>(runs: T[]) =>
  Object.fromEntries(Object.keys(runs[0] ?? {}).map((of) => [of, median(runs.map((one) => one[of] ?? Number.NaN))])) as T

/** Runs both sides by turns, so that a warm or busy machine affects both. */
async function inTurns<T extends Record<string, number>>(run: (side: Side) => Promise<T>) {
  const runs: Record<Side, T[]> = { oath: [], credo: [] }
  for (let round = 0; round < rounds; round++)
    for (const side of round % 2 === 0 ? (['oath', 'credo'] as const) : (['credo', 'oath'] as const)) runs[side].push(await run(side))
  return runs
}
const rate = (runs: { per_second: number }[]) => rateOf(runs.map((one) => one.per_second))

const flows = []
const resources = []
const resting = await inTurns(rest)
const idle = { oath: middle(resting.oath), credo: middle(resting.credo) }
resources.push({ state: 'Idle', ...idle })
for (const flow of ['issue', 'present']) {
  for (const cores of serverCores.length > 1 ? [serverCores.slice(0, 1), serverCores] : [serverCores]) {
    const runs = await inTurns((side) => measure(side, flow, cores))
    const [oath, credo] = [middle(runs.oath), middle(runs.credo)]
    const faster = compare(rate(runs.oath), rate(runs.credo))
    flows.push({ flow, cores: cores.length, oath: { ...oath, ...rate(runs.oath) }, credo: { ...credo, ...rate(runs.credo) }, faster })
    console.error(`${flow} on ${cores.length}: ${faster}, load ${show(oath.load)} / ${show(credo.load)}`)
    if (cores !== serverCores) continue
    // Half of what the slower side can do, so that neither falls behind.
    const pace = Math.max(1, Math.floor(Math.min(oath.per_second, credo.per_second) / 2))
    const steady = await inTurns((side) => measure(side, flow, cores, pace))
    resources.push({ state: `\`${flow}\`, ${pace} per second`, oath: middle(steady.oath), credo: middle(steady.credo) })
    resources.push({ state: `\`${flow}\`, as many as possible`, oath, credo })
  }
}

const setup = { ...machine(serverCores[0]), serverCores, loadCores, ...(service && { serviceCores, services: service.versions }), rounds, warm_ms: warm, run_ms: time, open: DRIVERS * TOGETHER }
writeFileSync(results, `${JSON.stringify({ setup, flows, resources }, null, 2)}\n`)

const pair = (oath: number, credo: number) => `${show(oath)} / ${show(credo)}`
console.log(`
Measured on ${setup.date.slice(0, 10)} with a ${setup.cpu}, Linux ${setup.kernel} and Node ${setup.node}: servers on core ${serverCores.join(', ')}, wallets on core ${loadCores.join(', ')}, ${rounds} rounds with
${warm / 1000} seconds of warm-up and ${time / 1000} seconds of measuring, ${setup.open} flows open at a time.${service ? ` ${service.versions} ran on core ${serviceCores.join(', ')}.` : ''}

| Flow | Cores | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (ms) | CPU time per flow, Bloodoath / Credo (ms) |${service ? ' CPU time of PostgreSQL (ms) | CPU time of OpenBao (ms) |' : ''}
| --- | --: | --: | --: | --- | --: | --: |${service ? ' --: | --: |' : ''}`)
for (const { flow, cores, oath, credo, faster } of flows)
  console.log(`| \`${flow}\` | ${cores} | ${show(oath.per_second)} | ${show(credo.per_second)} | ${faster} | ${pair(oath.p95_ms, credo.p95_ms)} | ${pair(oath.cpu_ms, credo.cpu_ms)} |${service ? ` ${pair(oath.postgres_ms, credo.postgres_ms)} | ${pair(oath.openbao_ms, credo.openbao_ms)} |` : ''}`)
console.log(`
One process of Bloodoath against ${serverCores.length} of Credo, on ${serverCores.length} cores. The first process answers after ${pair(idle.oath.start_ms, idle.credo.start_ms)} ms.

| Load | Processor cores in use, Bloodoath / Credo | Memory, Bloodoath / Credo (MB) | Peak memory, Bloodoath / Credo (MB) | p95, Bloodoath / Credo (ms) |
| --- | --: | --: | --: | --: |`)
for (const { state, oath, credo } of resources)
  console.log(`| ${state} | ${pair(oath.cores, credo.cores)} | ${pair(oath.memory_mb, credo.memory_mb)} | ${pair(oath.peak_mb, credo.peak_mb)} | ${'p95_ms' in oath && 'p95_ms' in credo ? pair(oath.p95_ms, credo.p95_ms) : ''} |`)
service?.stop()

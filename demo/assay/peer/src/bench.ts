// Compares Bloodoath with Credo, one operation after the other, and prints a table. `scripts/bench.sh` starts it.
//
//     node src/bench.ts TITER RESULTS.json [OPERATION...]
//
// The sides take turns, so that a warm or busy machine affects both. Every run is a process of its own on the same core.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { cpus, release } from 'node:os'

const [titer, results, ...chosen] = process.argv.slice(2)
if (!titer || !results) throw new Error('usage: node src/bench.ts TITER RESULTS.json [OPERATION...]')

const env = (name: string, otherwise: number) => Number(process.env[name] ?? otherwise)
const [rounds, warm, time, core] = [env('ROUNDS', 5), env('WARM_MS', 2000), env('RUN_MS', 3000), env('CORE', 2)]
const INPUTS = '../../titer/inputs.json'

type Run = { operation: string; count: number; elapsed_ns: number; cpu_ns: number; p50_ns: number; p95_ns: number; p99_ns: number; peak_kb: number }

const run = (command: string[]): Run =>
  JSON.parse(execFileSync('taskset', ['-c', `${core}`, ...command], { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } }))

const sides = {
  oath: (operation: string) => run([titer, operation, `${warm}`, `${time}`, INPUTS]),
  credo: (operation: string) => run([process.execPath, 'src/titer.ts', operation, `${warm}`, `${time}`, INPUTS]),
}

const median = (all: number[]) => all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)] ?? Number.NaN

/** What the runs of one side say together. The spread is that of the rate between rounds. */
const sum = (runs: Run[]) => {
  const rates = runs.map((one) => (one.count / one.elapsed_ns) * 1e9)
  return {
    per_second: median(rates),
    slowest: Math.min(...rates),
    fastest: Math.max(...rates),
    p50_us: median(runs.map((one) => one.p50_ns)) / 1000,
    p95_us: median(runs.map((one) => one.p95_ns)) / 1000,
    p99_us: median(runs.map((one) => one.p99_ns)) / 1000,
    cpu_us: median(runs.map((one) => one.cpu_ns / one.count)) / 1000,
    peak_mb: median(runs.map((one) => one.peak_kb)) / 1024,
    fewest: Math.min(...runs.map((one) => one.count)),
  }
}

type Sum = ReturnType<typeof sum>

/** No difference, if the rounds of the two sides overlap. */
const compare = (oath: Sum, credo: Sum) => {
  if (oath.slowest <= credo.fastest && credo.slowest <= oath.fastest) return 'no difference'
  const ratio = oath.per_second / credo.per_second
  return ratio > 1 ? `Bloodoath ${ratio.toFixed(1)}x` : `Credo ${(1 / ratio).toFixed(1)}x`
}

const show = (value: number) => (value >= 100 ? value.toFixed(0) : value.toPrecision(3))

const operations = chosen.length > 0 ? chosen : execFileSync(titer, ['list'], { encoding: 'utf8' }).trim().split('\n')
const rows: { operation: string; oath: Sum; credo: Sum; faster: string }[] = []
for (const operation of operations) {
  const runs: { oath: Run[]; credo: Run[] } = { oath: [], credo: [] }
  for (let round = 0; round < rounds; round++)
    for (const side of round % 2 === 0 ? (['oath', 'credo'] as const) : (['credo', 'oath'] as const)) runs[side].push(sides[side](operation))
  const [oath, credo] = [sum(runs.oath), sum(runs.credo)]
  rows.push({ operation, oath, credo, faster: compare(oath, credo) })
  console.error(`${operation}: ${rows.at(-1)?.faster}`)
}

const setup = { date: new Date().toISOString(), cpu: cpus()[core]?.model, core, kernel: release(), node: process.version, credo: '0.7.5', rounds, warm_ms: warm, run_ms: time }
writeFileSync(results, `${JSON.stringify({ setup, rows }, null, 2)}\n`)
console.log('| Operation | Faster | Bloodoath, per second | Credo, per second | Bloodoath p50 / p95 / p99 (µs) | Credo p50 / p95 / p99 (µs) | CPU per operation, Bloodoath / Credo (µs) | Peak memory, Bloodoath / Credo (MB) |')
console.log('|---|---|--:|--:|--:|--:|--:|--:|')
for (const { operation, oath, credo, faster } of rows) {
  const times = (one: Sum) => `${show(one.p50_us)} / ${show(one.p95_us)} / ${show(one.p99_us)}`
  console.log(
    `| \`${operation}\` | ${faster} | ${show(oath.per_second)} | ${show(credo.per_second)} | ${times(oath)} | ${times(credo)} | ${show(oath.cpu_us)} / ${show(credo.cpu_us)} | ${show(oath.peak_mb)} / ${show(credo.peak_mb)} |`
  )
}

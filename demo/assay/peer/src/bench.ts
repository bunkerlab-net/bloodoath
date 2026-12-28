// Compares Bloodoath with Credo, one operation after the other, and prints a table. `scripts/bench.sh` starts it.
//
//     node src/bench.ts TITER RESULTS.json [OPERATION...]
//
// The sides take turns, so that a warm or busy machine affects both. Every run is a process of its own on the same core.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { core } from './cores.ts'
import { compare, machine, median, rateOf, show } from './stats.ts'

const [titer, results, ...chosen] = process.argv.slice(2)
if (!titer || !results) throw new Error('usage: node src/bench.ts TITER RESULTS.json [OPERATION...]')

const env = (name: string, otherwise: number) => Number(process.env[name] ?? otherwise)
const [rounds, warm, time] = [env('ROUNDS', 5), env('WARM_MS', 2000), env('RUN_MS', 3000)]
const INPUTS = '../../titer/inputs.json'

type Run = { operation: string; count: number; elapsed_ns: number; cpu_ns: number; p50_ns: number; p95_ns: number; p99_ns: number; peak_kb: number }

/** A key takes seconds, and how many depends on luck. So these rounds are longer, and need no warm-up. */
const timesOf = (operation: string) => (operation === 'anoncreds-keys' ? [0, 20 * time] : [warm, time])

const measure = (program: string[], operation: string, place: string[]): Run =>
  JSON.parse(
    execFileSync('taskset', ['-c', `${core}`, ...program, operation, ...timesOf(operation).map(String), INPUTS, ...place], {
      encoding: 'utf8',
      env: { ...process.env, NODE_ENV: 'production' },
    })
  )

/** What creates something saves it, so both sides get a SQLite file, a new one for each run. */
const run = (program: string[], operation: string): Run => {
  if (!operation.endsWith('-create')) return measure(program, operation, [])
  const folder = mkdtempSync(join(tmpdir(), 'titer-'))
  try {
    return measure(program, operation, [join(folder, 'titer.db')])
  } finally {
    rmSync(folder, { recursive: true })
  }
}

const sides = {
  oath: (operation: string) => run([titer], operation),
  credo: (operation: string) => run([process.execPath, 'src/titer.ts'], operation),
}

/** What the runs of one side say together. The spread is that of the rate between rounds. */
const sum = (runs: Run[]) => {
  const rates = runs.map((one) => (one.count / one.elapsed_ns) * 1e9)
  return {
    ...rateOf(rates),
    p50_us: median(runs.map((one) => one.p50_ns)) / 1000,
    p95_us: median(runs.map((one) => one.p95_ns)) / 1000,
    p99_us: median(runs.map((one) => one.p99_ns)) / 1000,
    cpu_us: median(runs.map((one) => one.cpu_ns / one.count)) / 1000,
    peak_mb: median(runs.map((one) => one.peak_kb)) / 1024,
    fewest: Math.min(...runs.map((one) => one.count)),
  }
}

type Sum = ReturnType<typeof sum>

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

const setup = { ...machine(core), core, rounds, warm_ms: warm, run_ms: time }
writeFileSync(results, `${JSON.stringify({ setup, rows }, null, 2)}\n`)
const pair = (oath: number, credo: number) => `${show(oath)} / ${show(credo)}`
console.log(`
Measured on ${setup.date.slice(0, 10)} with a ${setup.cpu}, Linux ${setup.kernel} and Node ${setup.node}: on core ${core}, ${rounds} rounds with ${warm / 1000} seconds of
warm-up and ${time / 1000} seconds of measuring.

| Operation | Bloodoath, per second | Credo, per second | Faster | p95, Bloodoath / Credo (µs) | Peak memory, Bloodoath / Credo (MB) |
| --- | --: | --: | --- | --: | --: |`)
for (const { operation, oath, credo, faster } of rows)
  console.log(`| \`${operation}\` | ${show(oath.per_second)} | ${show(credo.per_second)} | ${faster} | ${pair(oath.p95_us, credo.p95_us)} | ${pair(oath.peak_mb, credo.peak_mb)} |`)

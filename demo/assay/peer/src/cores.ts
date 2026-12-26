// Chooses processor cores for the benchmarks, so that both sides get the same ones and nothing else runs there.
//
//     node src/cores.ts       shows the choice as JSON
import { readFileSync } from 'node:fs'

/** `0-3,8` as numbers. */
const listed = (text: string) =>
  text.trim().split(',').flatMap((part) => {
    const [first = 0, last = first] = part.split('-').map(Number)
    return Array.from({ length: last - first + 1 }, (_, at) => first + at)
  })
const about = (cpu: number, what: string) => {
  try {
    return readFileSync(`/sys/devices/system/cpu/cpu${cpu}/${what}`, 'utf8').trim()
  } catch {
    // Virtual machines often don't say.
    return ''
  }
}

/** The cores that this process may use. */
const allowed = listed(/^Cpus_allowed_list:\s*(\S+)/m.exec(readFileSync('/proc/self/status', 'utf8'))?.[1] ?? '0')

/** One thread of each, and the fastest kind first. */
function kinds() {
  const kinds = new Map<number, number[]>()
  const taken = new Set<number>()
  for (const cpu of allowed) {
    if (taken.has(cpu)) continue
    for (const one of listed(about(cpu, 'topology/thread_siblings_list') || `${cpu}`)) taken.add(one)
    const speed = Number(about(cpu, 'cpufreq/cpuinfo_max_freq'))
    kinds.set(speed, [...(kinds.get(speed) ?? []), cpu])
  }
  return [...kinds].toSorted(([a], [b]) => b - a).map(([, cpus]) => cpus)
}

const MOST = 4

function choose() {
  const all = kinds()
  const fast = all[0] ?? [0]
  // Laptops mix fast and slow cores. The servers get equal ones, if there are enough of one kind for the load as well.
  const pool = all.find((cpus) => cpus.length >= 2 * MOST) ?? all.flat()
  const count = Math.max(1, Math.min(MOST, Math.floor(pool.length / 2)))
  const servers = pool.slice(0, count)
  const load = pool.slice(count, 2 * count)
  // The first core also serves the interrupts of many devices.
  return { one: fast.at(-1) ?? 0, servers, load: load.length > 0 ? load : servers }
}

const given = (name: string) => (process.env[name] ? listed(process.env[name] ?? '') : undefined)
const chosen = choose()

/** For one operation at a time. */
export const core = given('CORE')?.[0] ?? chosen.one
/** For the servers. */
export const serverCores = given('SERVER_CORES') ?? chosen.servers
/** For whoever sends the requests. */
export const loadCores = given('LOAD_CORES') ?? chosen.load
const others = allowed.filter((cpu) => !serverCores.includes(cpu) && !loadCores.includes(cpu))
/** For PostgreSQL and OpenBao: what is left, or a place beside the load. */
export const serviceCores = given('SERVICE_CORES') ?? (others.length > 0 ? others : loadCores)

if (import.meta.main) console.log(JSON.stringify({ core, serverCores, loadCores, serviceCores }))

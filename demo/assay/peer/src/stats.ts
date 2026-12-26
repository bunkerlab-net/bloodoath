// How the benchmarks sum up their rounds.
import { cpus, release } from 'node:os'

export const median = (all: number[]) => all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)] ?? Number.NaN

type Rate = { per_second: number; slowest: number; fastest: number }

/** The rate of several rounds, with its spread. */
export const rateOf = (rates: number[]): Rate => ({ per_second: median(rates), slowest: Math.min(...rates), fastest: Math.max(...rates) })

/** No difference, if the rounds of the two sides overlap. */
export const compare = (oath: Rate, credo: Rate) => {
  if (oath.slowest <= credo.fastest && credo.slowest <= oath.fastest) return 'no difference'
  const ratio = oath.per_second / credo.per_second
  const times = Math.max(ratio, 1 / ratio)
  return `${ratio > 1 ? 'Bloodoath' : 'Credo'} ${times.toFixed(times < 1.05 ? 2 : 1)}x`
}

export const show = (value: number) => (value >= 100 ? value.toFixed(0) : value >= 0.01 ? value.toPrecision(3) : value.toFixed(3))

/** What the numbers were measured with. */
export const machine = (core = 0) => ({ date: new Date().toISOString(), cpu: cpus()[core]?.model ?? 'unknown processor', kernel: release(), node: process.version.slice(1), credo: '0.7.5' })

// PostgreSQL and OpenBao in Docker, for the flows of the benchmark. Both sides use the same two, one after the other.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import pg from 'pg'

const POSTGRES = process.env.POSTGRES_IMAGE ?? 'docker.io/postgres:19-alpine'
const OPENBAO = process.env.OPENBAO_IMAGE ?? 'docker.io/openbao/openbao:2.7.4'
const [POSTGRES_PORT, OPENBAO_PORT] = [4301, 4302]
/** They remove themselves after this many seconds, if this process is killed. */
const LIFE = '7200'
const START_MS = 60_000

const docker = (args: string[], input = '') => execFileSync('docker', args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim()

/** Asks again until it works. */
async function until<T>(what: string, ask: () => T | Promise<T>) {
  const end = performance.now() + START_MS
  while (true) {
    try {
      return await ask()
    } catch (error) {
      if (performance.now() > end) throw new Error(`${what} did not start`, { cause: error })
      await pause(200)
    }
  }
}

/** Processor time of a container so far, from its control group. */
const cpuOf = (container: string) => {
  const pid = docker(['inspect', '--format', '{{.State.Pid}}', container])
  const group = /^0::(.*)$/m.exec(readFileSync(`/proc/${pid}/cgroup`, 'utf8'))?.[1]
  return () => Number(/^usage_usec (\d+)/m.exec(readFileSync(`/sys/fs/cgroup${group}/cpu.stat`, 'utf8'))?.[1]) / 1000
}

export type Service = Awaited<ReturnType<typeof openService>>

/** Starts both on these cores. They use the network of this machine, so that no proxy of Docker is measured. */
export async function openService(cores: number[]) {
  const [password, root] = [randomBytes(16).toString('hex'), randomBytes(16).toString('hex')]
  const work = mkdtempSync(join(tmpdir(), 'service-'))
  const containers: string[] = []
  const run = (name: string, ...args: string[]) => {
    const container = `oath-bench-${name}-${process.pid}`
    docker(['run', '--detach', '--rm', '--name', container, '--network', 'host', '--cpuset-cpus', cores.join(','), ...args])
    containers.push(container)
    return container
  }
  const stop = () => {
    for (const container of containers.splice(0)) docker(['rm', '--force', '--volumes', container])
    rmSync(work, { recursive: true, force: true })
  }
  process.once('exit', stop)
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => process.exit(130))

  // Its defaults, so it waits for the disk at every commit.
  const postgres = run('postgres', '--env', `POSTGRES_PASSWORD=${password}`, '--entrypoint', 'timeout', POSTGRES, LIFE, 'docker-entrypoint.sh', 'postgres', '-c', `port=${POSTGRES_PORT}`, '-c', 'listen_addresses=127.0.0.1')
  const openbao = run('openbao', '--env', `BAO_DEV_ROOT_TOKEN_ID=${root}`, '--entrypoint', 'timeout', OPENBAO, LIFE, 'bao', 'server', '-dev', `-dev-listen-address=127.0.0.1:${OPENBAO_PORT}`)
  const bao = (...args: string[]) => ['exec', '--interactive', '--env', `BAO_ADDR=http://127.0.0.1:${OPENBAO_PORT}`, '--env', `BAO_TOKEN=${root}`, openbao, ...args]

  const urlOf = (database: string) => {
    const url = new URL(`postgres://127.0.0.1:${POSTGRES_PORT}/${database}?sslmode=disable`)
    url.username = 'postgres'
    url.password = password
    return url.href
  }
  const command = async (text: string, database = 'postgres') => {
    const client = new pg.Client({ connectionString: urlOf(database) })
    await client.connect()
    try {
      return await client.query(text)
    } finally {
      await client.end()
    }
  }
  const [{ server_version }] = (await until('PostgreSQL', () => command('SHOW server_version'))).rows
  await until('OpenBao', () => docker(bao('bao', 'status')))
  // The setup that the README of `spleen` tells people to do.
  const readme = readFileSync('../../../packages/spleen/README.md', 'utf8')
  docker(bao('sh', '-eu'), [...readme.matchAll(/^```sh\n(.*?)^```$/gms)].map(([, block]) => block).join('\n'))
  const role = docker(bao('bao', 'read', '-field=role_id', 'auth/approle/role/oath/role-id'))

  let made = 0
  const usage = [cpuOf(postgres), cpuOf(openbao)]
  return {
    versions: `PostgreSQL ${server_version.split(' ')[0]} and OpenBao ${OPENBAO.replace(/@.*/, '').split(':').at(-1)}`,
    /** Makes an empty database and returns the setting that names it. */
    database: async () => {
      const name = `flows_${made++}`
      await command(`CREATE DATABASE ${name}`)
      return {
        env: { PEER_DB: urlOf(name) },
        /** PostgreSQL does this by itself, but only after a minute. Until then it guesses, and can take the wrong index. */
        settle: () => command('ANALYZE', name),
        drop: () => command(`DROP DATABASE ${name} WITH (FORCE)`),
      }
    },
    /** The settings with which one server logs in to OpenBao. */
    login: () => {
      const file = join(work, `secret-${made++}`)
      writeFileSync(file, docker(bao('bao', 'write', '-f', '-wrap-ttl=15m', '-field=wrapping_token', 'auth/approle/role/oath/secret-id')), { mode: 0o600 })
      return { PEER_BAO: `http://127.0.0.1:${OPENBAO_PORT}`, PEER_BAO_ROLE: role, PEER_BAO_SECRET: file }
    },
    /** Processor time of PostgreSQL and of OpenBao so far. */
    cpu_ms: () => usage.map((one) => one()) as [number, number],
    stop,
  }
}

// Credo's own storage for SQLite and PostgreSQL, for the benchmark of whole flows. The other tests keep their records in memory.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DrizzleStorageModule } from '@credo-ts/drizzle-storage'
import { anoncredsBundle } from '@credo-ts/drizzle-storage/anoncreds'
import { coreBundle } from '@credo-ts/drizzle-storage/core'
import { didcommBundle } from '@credo-ts/drizzle-storage/didcomm'
import { openid4vcBundle } from '@credo-ts/drizzle-storage/openid4vc'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { drizzle as drizzlePostgres } from 'drizzle-orm/node-postgres'
import { migrate as migratePostgres } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

const bundles = [coreBundle, anoncredsBundle, didcommBundle, openid4vcBundle]
/** The settings of Credo's migrations, in their order. */
const migrations = (dialect: 'sqlite' | 'postgres') => {
  const folder = join(dirname(fileURLToPath(import.meta.resolve('@credo-ts/drizzle-storage'))), '..', 'migrations')
  return ['core', 'anoncreds', 'didcomm', 'openid4vc'].map((name) => ({ migrationsFolder: join(folder, name, dialect), migrationsTable: `credo_migrations__${name}` }))
}

/** Opens a PostgreSQL URL or a SQLite file, and applies Credo's migrations. */
export const openDatabase = (place: string) => (place.startsWith('postgres:') ? openPostgres(place) : openFile(place))

async function openPostgres(url: string) {
  const database = drizzlePostgres(new pg.Pool({ connectionString: url }))
  for (const one of migrations('postgres')) await migratePostgres(database, one)
  return new DrizzleStorageModule({ database, bundles })
}

/** Lets writers and readers work side by side, as Bloodoath does. */
async function openFile(file: string) {
  // Several processes can share the file, and wait for each other as long as Blood's SQLite does.
  const database = drizzle({ connection: { url: `file:${file}`, timeout: 5_000 } })
  await database.run(sql`PRAGMA journal_mode = WAL`)
  await database.run(sql`PRAGMA synchronous = NORMAL`)
  for (const one of migrations('sqlite')) await migrate(database, one)
  return new DrizzleStorageModule({ database, bundles })
}

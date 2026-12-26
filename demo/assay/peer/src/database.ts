// Credo's own storage for SQLite, for the benchmark of whole flows. The other tests keep their records in memory.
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

/** Opens a file, applies Credo's migrations, and lets writers and readers work side by side, as Bloodoath does. */
export async function openDatabase(file: string) {
  // Several processes can share the file, and wait for each other as long as Blood's SQLite does.
  const database = drizzle({ connection: { url: `file:${file}`, timeout: 5_000 } })
  await database.run(sql`PRAGMA journal_mode = WAL`)
  await database.run(sql`PRAGMA synchronous = NORMAL`)
  const migrations = join(dirname(fileURLToPath(import.meta.resolve('@credo-ts/drizzle-storage'))), '..', 'migrations')
  for (const name of ['core', 'anoncreds', 'didcomm', 'openid4vc'])
    await migrate(database, { migrationsFolder: join(migrations, name, 'sqlite'), migrationsTable: `credo_migrations__${name}` })
  return new DrizzleStorageModule({ database, bundles: [coreBundle, anoncredsBundle, didcommBundle, openid4vcBundle] })
}

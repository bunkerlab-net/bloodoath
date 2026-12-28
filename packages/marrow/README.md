# marrow

Storage. All state is in the database of the application, so any replica can serve any request. The same code and the
same migrations run on SQLite and PostgreSQL.

Functions declare `needs { sql.Db }` and take the tenant first. An id of another tenant finds nothing.

| Namespace | Keeps |
| --- | --- |
| `marrow.record` | The records of all packages, as Credo's `StorageService` does |
| `marrow.once` | Values that may be used once: challenges, nonces, codes, ids of messages |
| `marrow.cache` | What can be fetched again. It replaces Credo's cache in memory |
| `marrow.outbox` | Work that follows a change: messages to send, webhooks, long jobs |
| `marrow.event` | What Credo's `EventEmitter` tells its listeners |
| `marrow.pickup` | Messages that a mediator holds for their receiver |
| `marrow.lease` | Jobs that one replica at a time may do |
| `marrow.tails` | Tails files of revocation registries |
| `marrow.tenant` | The list of tenants, and which tenant has a key |
| `marrow.sweep` | Removes what has expired |

## Records

An application defines a type for its records, or stores any JSON in a `GenericRecord`:

```blood
@derive(std.Json)
pub struct Visit { pub guest: str }

impl marrow.record.Kept for Visit {
    fn kind() -> str { "Visit" }
    fn tags(x: Self) -> Vec<(str, str)> { [("guest", x.guest.clone())] }
    fn uniques(_x: Self) -> Vec<(str, str)> { [] }
}

let red = marrow.record.Tag { name: "color", value: "red" }
let made = marrow.record.create(tenant, plasma.new_id()?, marrow.record.GenericRecord { content, tags: [red] })?
let found = marrow.record.search<marrow.record.GenericRecord>(tenant, marrow.record.Query.tag("color", "red"), marrow.record.Page {})?
```

- `kind` is the name of Credo's record class, and tags have Credo's names.
- `uniques` are values that no other record of the tenant and kind may have. The database checks them, so two
  replicas can't both store a thread id or a nonce.
- `create` fails with `UniqueViolation`, and `change` with `NotFound`.
- To change a record without waiting for anything, use `change`. If the work in between calls OpenBao or
  another server, read with `find`, do the work, and store with `save`. It fails with `marrow.Conflict` if somebody
  else was faster. Then start again from the new state.
- `Query.Not` also matches records without the tag.

## Transactions

Each function is atomic by itself. A change, its events and its outgoing messages belong in one transaction:

```blood
sql.tx_write(|mut tx: sql.Tx| -> () {
    provide { sql.InTx(tx.id()) } {
        let _ = marrow.record.create(tenant, id, record.clone())?
        marrow.event.emit(tenant, "CredentialStateChanged", id, body)?
        let _ = marrow.outbox.put(tenant, "didcomm", message, 0)?
    }
})?
```

- Use `sql.tx_write` for anything that writes. With `sql.tx`, two SQLite writers can fail each other.
- Never call another server inside a transaction. It holds locks and a connection.
- If any failure ends the whole transaction, use `marrow.Joined(tx.id())` in place of `sql.InTx(tx.id())`. It needs no
  savepoint for each change, which saves two statements. If a failure is caught inside and the transaction goes on, it
  has to be `sql.InTx`.
- `outbox.is_due` says whether `take` can find anything. It only reads, so ask it before calling `take` for several kinds.
- The compiler can't expand such a block inside a generic function. Put it into a function without type parameters.
- `once.take` inside a transaction comes back if that transaction fails. If a failure must use up the value, take it
  before.
- Never read a value and then write a decision that depends on it, unless a lock, a version or a condition protects it.

## Errands

`outbox.take` gives an errand to one worker for a time. The worker calls `finish`, `fail_errand` or `abandon`. If it
dies, another worker gets the errand when the time is over. An errand that fails is repeated after 1, 5, 25, 125 and
625 seconds. After the sixth attempt its row stays, and `count_lost` counts it for 7 days, until `sweep` deletes it. A
receiver may get a message twice, so it must remember ids with `once.put`.

`outbox.put` can name a `receiver`. Of the errands with the same receiver, one is at work at a time, in the order in
which they became due. The next one waits until it is done or lost, also between two attempts. So any number of workers
can take errands, and a slow receiver delays only itself. A unique index on `holds` makes sure of it. `outbox.load` says how much
waits for a receiver.

One message can still arrive late. When its last attempt takes longer than its time, `sweep` gives it up and the next one goes
out. The slow attempt may reach the receiver after that.

A tenant with many slow receivers could still keep every worker busy. `take` with `most` passes over a tenant that has so many
errands at work. One that waits for its next attempt does not count.

## The schema in PostgreSQL

The tables are in the schema `oath`, unless the application names another one. The migration creates it if there is none.
`Schema.on_path` lets a connection find the tables, so call it for the settings of the pool:

```blood
let schema = marrow.Schema.standard()   // or marrow.Schema.new("credentials"), which is .None for a name that can't be used
let settings = sql.pg.PoolConfig.from_pg(pg.Config.from_url(url)?)
schema.on_path(mut settings)
let _ = marrow.migrate_postgres(settings, schema)?
let pool = sql.pg.Pool.open(settings)?
```

- The schema comes last in the `search_path`. So tables that the application creates without naming a schema go where they
  went before, usually to `public`.
- Settings that name a `search_path` already stay as they are, and then the schema must be on it.
- PgBouncer refuses the `options` that `on_path` sets. Set the path for the role instead:
  `ALTER ROLE app SET search_path = "$user", public, oath`. Leave out `"$user"` if the role is called like the schema, or
  the application's own tables go there too. `on_path` does the same.
- If the connection would find the tables elsewhere or nowhere, the migration fails with `marrow.NotOnPath` and changes
  nothing. An older installation has them in `public`. Name that schema, or move each table with
  `ALTER TABLE oath_record SET SCHEMA oath`.

SQLite has no schemas, and ignores the name.

## Rights in PostgreSQL

Bloodoath never needs a superuser, `CREATEDB`, `CREATEROLE` or an extension. Somebody else creates the database.

| Who | Needs |
| --- | --- |
| The role that migrates, the first time | `CONNECT` and `CREATE` on the database, to create the schema. It then owns the schema and the tables |
| The same role later | Nothing more. Keep using it, because only the owner of a table can change it |
| A role that only runs the application | `CONNECT` on the database, `USAGE` on the schema, and `SELECT`, `INSERT`, `UPDATE` and `DELETE` on its tables |

One role for everything is the simplest:

```sql
GRANT CONNECT, CREATE ON DATABASE app TO app;
```

Without `CREATE` on the database, let an administrator create the schema:

```sql
CREATE SCHEMA oath AUTHORIZATION app;
```

With two roles, the one that migrates runs this once after its first migration. The last line is for tables of later releases:

```sql
GRANT USAGE ON SCHEMA oath TO runner;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA oath TO runner;
ALTER DEFAULT PRIVILEGES IN SCHEMA oath GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO runner;
```

`runner` can call the migration too. It does nothing if none is pending, and fails otherwise. A test runs all of this with
roles that have only these rights.

## Migrations

`marrow.migrate_postgres(settings, schema)` applies them on PostgreSQL, and `marrow.migrate()` on the SQLite file that is
provided. One replica migrates and the others wait, however long that takes. So don't call them under `Tourniquet`, which limits how
long a database may take to answer.

The application has migrations of its own in the same database. So all tables here start with `oath_`, and
`oath_migration` remembers which of these migrations ran. `sql.migrate` is free for the application.

To add one, append it to `migrations()` in `src/schema.blood`. Each statement ends with a semicolon at the end of a line,
and no other line ends with one. Never change a migration that was released: `migrate` compares checksums and fails.
During a rolling update the old replicas still run on the new schema, so add first, and remove in a later release.

- One text for both databases: `TEXT`, `BIGINT` and `BOOLEAN`.
- Times are milliseconds since 1970 by the database's clock.
- Every foreign key has an index that starts with its columns. A test checks this.

**Blood's SQLite reads the whole table for a join or a subquery with `IN`**, whatever the indexes are. So a statement that runs
for each request reads one table by its key there, as `record.find_unique` does. PostgreSQL has no such problem once it has
statistics, which it collects by itself.

Opening a SQLite file reads the whole log of recent changes, and so does the first statement after a change by another
connection. So a server keeps one connection open in a `marrow.Ventricle`, and gives each request `marrow.Ventricle.Db`:

```blood
let ventricle = marrow.Ventricle.new()
defer ventricle.release()
scope {
    let running = fork { ventricle.run(path) }
    defer { ventricle.close(); running.join_ok() }
    // In each worker: provide { marrow.Ventricle.Db(ventricle) } { .. }
}
```

Blood's SQLite supports a correlated subquery only on one column of the outer table, and no `WITH RECURSIVE`. Use
`IN (SELECT ...)`.

## What is not here

- Credo's events for each stored record (`RecordSavedEvent` and others). Packages emit their own events, such as
  `ProofStateChanged`.
- Encryption. Records are stored as they come. Private keys never come here, because `spleen` keeps them in OpenBao.

## Tests

`blood test packages/marrow` uses SQLite only and says so. `scripts/test-marrow.sh` runs every test on both, and fails if
PostgreSQL was not used. `POSTGRES_IMAGE` chooses the version.

**Models.** `outbox_model_tests.blood`, `lease_model_tests.blood` and `once_model_tests.blood` describe what several workers,
jobs or calls can do at the same time. `verify` visits every state that they can reach. Then the real functions do each step
from each of these states, on both databases, and must arrive where the model does. Whoever changes one of these functions
changes its model first. Each model also has mistakes built in, and a test that it notices them.

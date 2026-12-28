# ventricle

One SQLite connection that stays open, for a server with one replica.

Opening a SQLite file reads the whole log of recent changes, and so does the first statement after a change by another
connection. So a server keeps one connection open in a `Ventricle`, and gives each request `Ventricle.Db`, which is an
`sql.Db`:

```blood
let store = ventricle.Ventricle.new()
defer store.release()
scope {
    let running = fork { store.run(path) }
    defer { store.close(); running.join_ok() }
    // In each worker: provide { ventricle.Ventricle.Db(store) } { .. }
}
```

| Function | Does |
| --- | --- |
| `Ventricle.new()`, `release()` | Makes it, and frees it |
| `run(path)` | Serves the file until `close()`. It opens the file when it is first needed, and again after it failed |
| `close()` | Lets `run` return |
| `Ventricle.Db(store)` | The layer of `sql.Db` for one request or task. A transaction that is left open is rolled back |
| `create_private_file(path)` | Creates a file that only its owner can read |

With PostgreSQL nobody needs this package: use `sql.pg.Pooled(pool)`.

# ventricle

One SQLite file that stays open, for a server with one replica.

Opening a SQLite file reads the whole log of recent changes. Blood lets the tasks of a `fork` share `sql.sqlite.Open`, but not
the workers of an HTTP server. So a server opens its file once and starts tasks that share it, and its workers hand them
whole requests:

```blood
ventricle.create_private_files(path)?
let v = ventricle.Ventricle.new<Request, Reply>(users)
defer v.release()
provide { sql.sqlite.Open(path) } {
    scope {
        let serving = fork { while v.next() is .Some(job) { v.answer(job.place, fulfil(job.what)) } }
        defer { v.close(); serving.join_ok() }
        // In each worker: v.ask(request)
    }
}
```

Start one task for each user of the store. With fewer, a request that waits for another one can wait forever.
`demo/heart/src/store.blood` shows how to start any number of them.

| Function | Does |
| --- | --- |
| `Ventricle.new(most)`, `release()` | Makes it for so many jobs at a time, and frees it |
| `ask(what)` | Has a task do this and waits for the result. `None` after `close()` |
| `next()` | The next job for a task. `None` after `close()` |
| `answer(place, result)` | Gives back the result of a job. A task must answer each job that it takes |
| `close()` | Lets the tasks end after the jobs that they have |
| `create_private_files(path)` | Creates the files of the database so that only their owner can read them |

With PostgreSQL nobody needs this package: use `sql.pg.Pooled(pool)`.

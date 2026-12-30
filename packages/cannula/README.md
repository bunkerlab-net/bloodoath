# cannula

Every outbound HTTP and WebSocket call of Bloodoath goes through this package.

```blood
provide { tls.Unaudited, cannula.Cannula.Live(cannula.Config {}) } {
    let answer = cannula.Cannula.send(cannula.Request.get("https://issuer.example/jwks"))?
}
```

## Functions

- `Cannula.Live(config)`: the layer that uses the network. It fails with `BadConfig`. It needs a layer for `tls.Tls`, which the application chooses.
- `Cannula.send(request)`: one request and its whole answer.
- `Cannula.open(request)`, `transmit`, `receive`, `close`: a WebSocket. One task owns a `Socket`, and must close it.
- `Request.get`, `post`, `with_header`, `from_administrator`, `within`, `at_most`, `without_redirects`.
- `Cannula.Budgeted()`: a layer over another `Cannula`, which also gives `Budget`. After `Budget.begin(ms)`, all calls together have this time, until `Budget.end()`. Then each fails at once with `Unreachable`.
- `Response.is_ok`, `header`, `text`.
- `Fault.name`: a short name for logs and metrics.

A `Fault` can name the host, but never a path, a query, a header or a body.

## Rules

- A call cannot reach a private, loopback, link-local, multicast or other special address. The connection goes to the address that was checked, so a second answer of the name server changes nothing.
- Two things allow such an address: `from_administrator()` on the request, and a host in `Config.private_hosts`.
- Only a `GET` without a body follows redirects, at most 3, only to `http` and `https`, and never from `https` to `http`. At another origin, only harmless headers stay, and the mark of the administrator is gone. A WebSocket follows none. With `without_redirects()` the redirect itself is the answer, and a caller that goes on by itself has to keep these rules.
- A URL with the origin of `Config.public_url` is dialed at `Config.self_url`. The `Host` header and the name on the TLS certificate stay those of the public URL.
- A call that failed is not repeated.

## Limits

| Limit | Default | For one call |
| --- | --- | --- |
| Look up, connect and TLS handshake | 5 s | |
| Whole call with its redirects, or one message of a WebSocket that is sent | 15 s | `within` lowers it |
| All calls of one request or errand | None | `Budget.begin` sets it |
| Body of an answer, or one message of a WebSocket | 2 MiB | `at_most` lowers or raises it |

The head of an answer may be 64 KiB.

A layer keeps the `Cannula` that it was provided with. So `Cannula.Budgeted()` has to be outside of the layers whose calls it should count, such as the resolvers of DIDs. It holds the time of one piece of work, so threads can't share it.

## Tests of other packages

`Cannula.Canned([..])` answers each `send` and `open` with the next `Reply`, and `Recorded.calls()` and `Recorded.sent()` tell what it was asked. It touches no network, but it needs `std.sys.Net`, `Poll`, `Clock` and `Random`, because closing a `Socket` does. `provide { std.sys.Host, cannula.Cannula.Canned([..]) }` is enough.

## Not supported

- Connection reuse: each call opens a new connection, so each `https` call pays a handshake.
- HTTP/2, proxies, client certificates and compressed answers. A server that compresses although nobody asked is refused.
- Redirects of other methods.
- WebSocket subprotocols, extensions and pings of our own.
- Sending and receiving on one `Socket` at the same time.

## Known weaknesses

- The system's resolver cannot be interrupted. A slow name server can make a call last longer than its limit, by as long as the resolver waits. The call then fails and sends nothing.
- Pings are answered only while somebody waits in `receive`.
- Anybody whose URL the application fetches can name its public URL, and so reach `self_url` with any path. The application must not trust a request because it comes from itself.
- A public address that leads to a private service, such as a NAT of the network, looks public.
- The secrets in request headers are copied while the request is built. The copies of the whole request and answer are wiped, but not every passing one. The caller owns `Response.body` and wipes it.
- It speaks TLS 1.3 only. `tls.Unaudited` is Blood's own TLS, which is pre-alpha and unaudited.

# Iris

Iris is the Oath demo in Blood and WebAssembly. Use test data only.

Register with a passkey. In **Wallet**, choose **Get a credential** to open
Faber College. Choose a credential, create an offer and open it in your wallet.
After accepting, inspect the credential. Choose **Show proof to Acme** to
make a request. In the wallet, check the details before you share them.
Acme lists each check under **Requests**. Faber lists approvals, status
changes and revocation actions under **Offers**.

## Build and test

From the workspace root, run:

```sh
scripts/build-iris.sh
scripts/heavy.sh blood test demo/iris --engine vm
scripts/test-iris.sh
```

The browser test uses Node with built-in WebSocket support and headless
Chromium. Set `CHROMIUM` to the browser path if needed. It creates a new
profile and virtual authenticator and writes screenshots to `.tmp/iris/`.
By default, the test supplies example API responses and measures scroll
and hover work with 30 credentials. To use real accounts, passkeys, DIDs,
issuance, verification and two DIDComm wallets instead, set `IRIS_URL` to
a local test Compose instance. This mode creates accounts and sends every
request to the demo. The test covers a request for one claim, a revoked
degree, approval, a transaction code, a transcript that needs a degree
and messages in both directions over DIDComm v1 and v2.

Set `IRIS_WIDTH` to a single width and `IRIS_INPUT` to `keys` or `pointer`
to run one case. Keyboard cases also request reduced motion.
In a disposable local Compose project, set `IRIS_COMPOSE` to its project
name to create a demo administrator and exercise the People page.

The VM runs the state tests without compiling `ui`'s desktop host. On Linux
with desktop headers installed, clang can reject its inline assembly.

## Interfaces

- `draw` reads `Model` and declares the page. `on` handles a `Msg` and
  returns the next `ui.Cmds`. The browser never owns the forms or selects
  a credential.
- `open_surface`, `step_surface`, `edit_surface`, `close_surface` and the
  `read_surface_*` exports in `src/frame.blood` implement the `ui.web` ABI.
- `Outbox.ask` queues a browser operation. `take_request` writes the next
  JSON request into a caller buffer. `give_reply` accepts a JSON `Reply`
  with the matching ID, status and body. Only `web/bridge.js` calls them.

## Limits

Use a secure browser context (HTTPS or localhost) with WebAuthn JSON support.
Paste links rather than scanning with a camera. New offer and request links
up to 858 UTF-8 bytes fit the QR symbols. For longer links use **Copy link**.
The encoder uses byte mode, correction level L and mask 0. The module
layout and correction examples follow the [QR tables][tables] and
[division example][example].

The host exposes controls in the visible area. Use Page Down and Page Up
for long lists and documents. The demo shows only the delivery methods
and queries available in the server catalogue. Credo's `demo` and
`demo-openid` are command-line examples without TypeScript test cases.

[tables]: https://www.thonky.com/qr-code-tutorial/error-correction-table
[example]: https://www.thonky.com/qr-code-tutorial/error-correction-coding

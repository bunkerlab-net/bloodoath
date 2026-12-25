// Carries requests of the Blood view to the browser, and the replies back. It loads before host.js, which is
// Blood's own and unchanged. src/bridge.blood is the other end.
//
// The host calls step_surface inside of the browser's event. Taking the requests right after it keeps them inside
// of a click, without which the browser refuses to ask for a passkey.

const text = new TextDecoder()
const bytes = new TextEncoder()

const kinds = {
  // { method, path, body? }: only this server, and always JSON.
  async fetch({ method, path, body }) {
    const url = new URL(path, location.origin)
    if (url.origin !== location.origin) throw new DOMException('another server', 'SecurityError')
    const init = { method, headers: { Accept: 'application/json' } }
    if (body !== undefined) {
      init.body = JSON.stringify(body)
      init.headers['Content-Type'] = 'application/json'
    }
    const reply = await fetch(url, init)
    return { status: reply.status, body: await reply.text() }
  },
  // The options are the JSON forms of WebAuthn Level 3.
  async passkey_create(options) {
    const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(options)
    return { status: 200, body: JSON.stringify((await navigator.credentials.create({ publicKey })).toJSON()) }
  },
  async passkey_get(options) {
    const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(options)
    return { status: 200, body: JSON.stringify((await navigator.credentials.get({ publicKey })).toJSON()) }
  },
  // { text }
  async copy({ text }) {
    await navigator.clipboard.writeText(text)
    return { status: 200, body: '' }
  },
  // { url }
  async open({ url }) {
    window.open(url, '_blank', 'noopener')
    return { status: 200, body: '' }
  },
}

async function answer({ id, kind, options }) {
  try {
    return { id, ...(await kinds[kind](options)) }
  } catch (error) {
    return { id, status: 0, body: error.name }
  }
}

const instantiate = WebAssembly.instantiate
WebAssembly.instantiate = async (source, imports) => {
  const { module, instance } = await instantiate(source, imports)
  const wasm = instance.exports
  let size = 64 * 1024
  let buffer = wasm.blood_alloc(size, 16) >>> 0

  function take(handle) {
    let length = wasm.take_request(handle, buffer, size) >>> 0
    if (length > size) {
      wasm.blood_free(buffer, size)
      size = length
      buffer = wasm.blood_alloc(size, 16) >>> 0
      length = wasm.take_request(handle, buffer, size) >>> 0
    }
    return length && JSON.parse(text.decode(new Uint8Array(wasm.memory.buffer, buffer, length)))
  }

  function give(handle, reply) {
    const data = bytes.encode(JSON.stringify(reply))
    const at = wasm.blood_alloc(data.length, 16) >>> 0
    new Uint8Array(wasm.memory.buffer, at, data.length).set(data)
    wasm.give_reply(handle, at, data.length)
    wasm.blood_free(at, data.length)
  }

  function step_surface(handle, ...rest) {
    const done = wasm.step_surface(handle, ...rest)
    for (let request; (request = take(handle)); ) answer(request).then(reply => give(handle, reply))
    return done
  }

  return { module, instance: { exports: { ...wasm, step_surface } } }
}

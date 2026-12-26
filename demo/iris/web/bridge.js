// Carries requests of the Blood view to the browser, and the replies back. It loads before host.js, which is
// Blood's own and unchanged. src/bridge.blood is the other end.
//
// The host calls step_surface inside of the browser's event. Taking the requests right after it keeps them inside
// of a click, without which the browser refuses to ask for a passkey.

import { RUN, STRIDE } from './abi.js'

const text = new TextDecoder()
const bytes = new TextEncoder()

const kinds = {
  // { method, path, body? }: only this server, and always JSON.
  async fetch({ method, path, body, poll }) {
    if (poll && document.hidden) return { status: 0, body: 'Hidden' }
    const url = new URL(path, location.origin)
    if (url.origin !== location.origin) throw new DOMException('another server', 'SecurityError')
    const init = { method, headers: { Accept: 'application/json' } }
    if (body !== undefined) {
      init.body = JSON.stringify(body)
      init.headers['Content-Type'] = 'application/json'
    }
    const reply = await fetch(url, { ...init, signal: AbortSignal.timeout(60000) })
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
  // Keep enrollment codes out of the address bar, history and outgoing URLs.
  async enrollment() {
    const code = new URLSearchParams(location.hash.slice(1)).get('enroll') || ''
    if (code) history.replaceState(null, '', location.pathname + location.search)
    return { status: 200, body: code }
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

  // ui.web mirrors controls, but its static labels live only on canvas.
  // Mirror the non-button lines from the same two planes the host reads.
  let runs = 0, count = 0
  function read_surface_runs(handle, at, size) {
    runs = at
    count = wasm.read_surface_runs(handle, at, size)
    return count
  }
  function read_surface_text(handle, at, size) {
    const n = wasm.read_surface_text(handle, at, size)
    const view = new DataView(wasm.memory.buffer)
    const lines = []
    for (let i = 0; i < count; ++i) {
      const p = runs + i * STRIDE.run
      if (view.getUint8(p + RUN.align) & 3) continue
      const start = view.getUint32(p + RUN.byteOff, true)
      const length = view.getUint32(p + RUN.byteLen, true)
      if (start + length <= n) {
        const line = text.decode(new Uint8Array(view.buffer, at + start, length))
        // The switch has its own accessible state. Only static check
        // results need a spoken equivalent of their printed mark.
        if (line !== '✓' && line !== '○') lines.push(line.replace(/^✓  /, 'Passed: ').replace(/^✕  /, 'Failed: '))
      }
    }
    const reading = document.getElementById('reading')
    const copy = lines.join('\n')
    if (reading.textContent !== copy) reading.textContent = copy
    return n
  }
  return { module, instance: { exports: { ...wasm, step_surface, read_surface_runs, read_surface_text } } }
}

// ui.web scrolls on wheel and page keys. Translate a finger swipe to the
// same event without treating it as a press on the control underneath.
const surface = document.getElementById('surface')
let touch
surface.addEventListener('touchstart', e => {
  touch = e.touches.length === 1 ? e.touches[0] : null
})
surface.addEventListener('touchmove', e => {
  if (!touch || e.touches.length !== 1) return
  const next = e.touches[0]
  surface.dispatchEvent(new WheelEvent('wheel', {
    clientX: next.clientX, clientY: next.clientY, deltaY: touch.clientY - next.clientY,
  }))
  touch = next
})
window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#enroll=')) location.reload()
})

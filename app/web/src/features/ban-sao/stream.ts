// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Client of the live screen's server push (spec 10, Decisions 11 and 12): an SSE parser and a reconnecting reader.
// It reads a fetch body because EventSource cannot send the Bearer token that /api needs.

export const DELAYS = [1000, 2000, 4000, 8000, 16000, 30000]
const WATCHDOG = 45000 // three missed 15 s pings: the connection is dead without saying so
const MIN_LIFE = 5000 // a stream that ends sooner than this is not a healthy connection

// Complete events of `text` (blank-line separated, LF or CRLF) and the unfinished tail to prepend to the next chunk.
// A block with no data line (a `: ping` comment) yields nothing; no `event:` means `message`; JSON data is parsed.
export function parseSse(text) {
  const events = []
  const parts = text.split(/\r?\n\r?\n/)
  const rest = parts.pop()
  for (const block of parts) {
    let event = 'message'
    const data = []
    for (const line of block.split(/\r?\n/)) {
      if (line === '' || line.startsWith(':')) continue
      const i = line.indexOf(':')
      const field = i < 0 ? line : line.slice(0, i)
      const value = i < 0 ? '' : line.slice(i + 1).replace(/^ /, '')
      if (field === 'event') event = value
      else if (field === 'data') data.push(value)
    }
    if (!data.length) continue
    const raw = data.join('\n')
    let parsed = raw
    try { parsed = JSON.parse(raw) } catch { /* plain text stays text */ }
    events.push({ event, data: parsed })
  }
  return { events, rest }
}

const nap = (ms, signal) => new Promise((resolve) => {
  const timer = setTimeout(done, ms)
  signal?.addEventListener('abort', done, { once: true })
  function done() { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve() }
})

// Opens the stream again and again until `signal` aborts. open(signal) resolves a ReadableStream of bytes (or throws).
// onState(state, message): 'connecting' | 'live' (after `chao`) | 'retrying' | 'busy' (503, the server's message) |
// 'denied' (403, the server's message; ends for good). A stream the server ends cleanly after `chao`, having lived at least 5 s, reconnects at once and
// says nothing; a shorter one backs off like a failure. Otherwise the wait grows along `delays` and restarts at the first step after a connection that delivered
// `chao`. `sleep` is injectable for tests.
export async function connect({ open, onEvent, onState = () => {}, signal, delays = DELAYS, sleep = nap, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let step = 0
  let quiet = false // the last stream ended cleanly, or the server said busy: reconnect without a state flash
  while (!signal?.aborted) {
    if (!quiet) onState('connecting')
    quiet = false
    let greeted = false
    const born = now()
    let state = 'retrying'
    let message
    try {
      const body = await open(signal)
      const reader = body.getReader()
      const decoder = new TextDecoder()
      let tail = ''
      let dog
      let stalled = false
      const arm = () => { clearTimer(dog); dog = setTimer(() => { stalled = true; reader.cancel().catch(() => {}) }, WATCHDOG) }
      try {
        for (;;) {
          arm()
          const { done, value } = await reader.read()
          if (done) break
          const { events, rest } = parseSse(tail + decoder.decode(value, { stream: true }))
          tail = rest
          for (const e of events) {
            if (signal?.aborted) return
            if (e.event === 'chao') { greeted = true; onState('live') }
            onEvent(e)
          }
        }
      } finally { clearTimer(dog) }
      state = !stalled && greeted && now() - born >= MIN_LIFE ? 'clean' : 'retrying'
    } catch (e) {
      if (e?.status === 403) { if (!signal?.aborted) onState('denied', e.message); return }
      if (e?.status === 503) { state = 'busy'; message = e.message }
    }
    if (signal?.aborted) return
    if (state === 'clean') { step = 0; quiet = true; continue }
    if (greeted && now() - born >= MIN_LIFE) step = 0
    onState(state, message)
    quiet = state === 'busy' // keep the busy message through the wait and the retry
    await sleep(delays[Math.min(step, delays.length - 1)], signal)
    step++
  }
}

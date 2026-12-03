// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSse, connect, type ConnectState } from '../stream.ts'

test('parseSse: split chunks keep the tail, CRLF, comments, multi-line data, plain text', () => {
  let { events, rest } = parseSse('event: gui\ndata: {"a":1}\n\nevent: dong')
  assert.deepEqual(events, [{ event: 'gui', data: { a: 1 } }])
  ;({ events, rest } = parseSse(`${rest}-bo\r\ndata: {"version":2}\r\n\r\n`))
  assert.deepEqual(events, [{ event: 'dong-bo', data: { version: 2 } }])
  assert.equal(rest, '')
  ;({ events } = parseSse(': ping\n\ndata: a\ndata: b\n\n'))
  assert.deepEqual(events, [{ event: 'message', data: 'a\nb' }])
  assert.equal(parseSse('data: x\r').rest, 'data: x\r')
})

const body = (...chunks: string[]) => new ReadableStream<Uint8Array>({ start(c) { for (const x of chunks) c.enqueue(new TextEncoder().encode(x)); c.close() } })
const slow = () => { let t = 0; return () => (t += 6000) } // every read of the clock is 6 s later: each stream lived long enough
const CHAO = 'event: chao\ndata: {"version":1}\n\n'

test('connect: events and states, backoff grows, resets after chao, stops on abort', async () => {
  const waits: number[] = []
  const states: ConnectState[] = []
  const got: string[] = []
  const ctl = new AbortController()
  let n = 0
  const plan = [() => { throw new Error('x') }, () => { throw new Error('x') }, () => body('event: gui\ndata: {"quyTrinh":"a"}\n\n'), () => body(CHAO.slice(0, 10), CHAO.slice(10)), () => { throw new Error('x') }]
  await connect({
    open: async () => plan[n++](), onEvent: (e) => got.push(e.event), onState: (s) => states.push(s), signal: ctl.signal, delays: [1, 2, 4], now: slow(),
    sleep: async (ms) => { waits.push(ms); if (waits.length === 5) ctl.abort() },
  })
  assert.deepEqual(waits, [1, 2, 4, 1, 2]) // grows along the delays; a connection that said chao starts again at the first step
  assert.deepEqual(got, ['gui', 'chao'])
  assert.equal(states.filter((s) => s === 'live').length, 1)
  assert.equal(states.at(-1), 'retrying')
})

const err = (status: number, message: string) => Object.assign(new Error(message), { status })

test('connect: 403 stops for good with the server message', async () => {
  let calls = 0
  const states: Array<[ConnectState, string?]> = []
  await connect({ open: async () => { calls++; throw err(403, 'Không được') }, onEvent() {}, onState: (...a) => states.push(a), delays: [1], sleep: async () => assert.fail('no wait') })
  assert.equal(calls, 1)
  assert.deepEqual(states.at(-1), ['denied', 'Không được'])
})

test('connect: 503 reports the message and retries with the backoff', async () => {
  const states: Array<[ConnectState, string?]> = []
  const waits: number[] = []
  const ctl = new AbortController()
  await connect({
    open: async () => { throw err(503, 'Quá đông') }, onEvent() {}, onState: (...a) => states.push(a), signal: ctl.signal, delays: [1, 2],
    sleep: async (ms) => { waits.push(ms); if (waits.length === 3) ctl.abort() },
  })
  assert.deepEqual(waits, [1, 2, 2])
  assert.ok(states.some(([s, m]) => s === 'busy' && m === 'Quá đông'))
})

test('connect: a clean end after chao reconnects at once and shows no flash', async () => {
  const states: ConnectState[] = []
  const ctl = new AbortController()
  let n = 0
  await connect({
    open: async () => { if (++n === 3) ctl.abort(); return body(CHAO) }, onEvent() {}, onState: (s) => states.push(s), signal: ctl.signal, now: slow(),
    sleep: async () => assert.fail('no wait after a clean end'),
  })
  assert.equal(n, 3)
  assert.deepEqual(states.filter((s) => s !== 'live'), ['connecting']) // only the first connect says so
})

test('connect: a clean end within 5 s backs off instead of looping tightly', async () => {
  const waits: number[] = []
  const ctl = new AbortController()
  await connect({
    open: async () => body(CHAO), onEvent() {}, signal: ctl.signal, delays: [1, 2, 4], now: () => 0,
    sleep: async (ms) => { waits.push(ms); if (waits.length === 3) ctl.abort() },
  })
  assert.deepEqual(waits, [1, 2, 4])
})

test('connect: while a 503 is in backoff the busy state is kept, not replaced by connecting', async () => {
  const states: ConnectState[] = []
  const ctl = new AbortController()
  let waits = 0
  await connect({
    open: async () => { throw err(503, 'Quá đông') }, onEvent() {}, onState: (...a) => states.push(a[0]), signal: ctl.signal, delays: [1],
    sleep: async () => { if (++waits === 3) ctl.abort() },
  })
  assert.deepEqual(states, ['connecting', 'busy', 'busy', 'busy'])
})

test('connect: abort during the backoff stops', async () => {
  const ctl = new AbortController()
  let calls = 0
  await connect({ open: async () => { calls++; throw new Error('x') }, onEvent() {}, signal: ctl.signal, delays: [60000], sleep: (ms, signal) => new Promise((r) => { signal!.addEventListener('abort', r); setTimeout(() => ctl.abort(), 5) }) })
  assert.equal(calls, 1)
})

test('connect: a stream that goes silent is cancelled by the watchdog and retried', async () => {
  const states: ConnectState[] = []
  const ctl = new AbortController()
  let opens = 0
  await connect({
    open: async () => {
      if (++opens === 2) return body(CHAO)
      let release: () => void
      return { getReader: () => ({ read: () => new Promise((r) => { release = () => r({ done: true }) }), cancel: async () => release() }) }
    },
    onEvent() {}, onState: (s) => states.push(s), signal: ctl.signal,
    setTimer: (f) => { setTimeout(f, 0); return 1 }, clearTimer() {},
    sleep: async () => { if (opens === 2) ctl.abort() },
  })
  assert.ok(opens >= 2)
  assert.ok(states.includes('retrying'))
})

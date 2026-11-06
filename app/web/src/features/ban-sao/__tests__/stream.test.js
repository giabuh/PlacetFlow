// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSse, connect } from '../stream.js'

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

const body = (...chunks) => new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(new TextEncoder().encode(x)); c.close() } })
const CHAO = 'event: chao\ndata: {"version":1}\n\n'

test('connect: events and states, backoff grows, resets after chao, stops on abort', async () => {
  const waits = []
  const states = []
  const got = []
  const ctl = new AbortController()
  let n = 0
  const plan = [() => { throw new Error('x') }, () => { throw new Error('x') }, () => body('event: gui\ndata: {"quyTrinh":"a"}\n\n'), () => body(CHAO.slice(0, 10), CHAO.slice(10)), () => { throw new Error('x') }]
  await connect({
    open: async () => plan[n++](), onEvent: (e) => got.push(e.event), onState: (s) => states.push(s), signal: ctl.signal, delays: [1, 2, 4],
    sleep: async (ms) => { waits.push(ms); if (waits.length === 5) ctl.abort() },
  })
  assert.deepEqual(waits, [1, 2, 4, 1, 2]) // grows along the delays; a connection that said chao starts again at the first step
  assert.deepEqual(got, ['gui', 'chao'])
  assert.equal(states.filter((s) => s === 'live').length, 1)
  assert.equal(states.at(-1), 'retrying')
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLive, publishSynced } from '../live.ts'
import type { LiveEvent } from '../types.ts'

test('publish reaches every subscriber, adds at, drops extras and unknown loai', () => {
  const live = createLive()
  const a: LiveEvent[] = []
  const b: LiveEvent[] = []
  live.subscribe('u1', (e) => a.push(e))
  live.subscribe('u2', (e) => b.push(e))
  live.publish({ loai: 'quyet-dinh', quyTrinh: 'mua-sam', buoc: 's1', ketQua: 'duyet', version: 3, title: 'secret', id: 7, bad: { x: 1 } })
  live.publish({ loai: 'other', quyTrinh: 'x' })
  assert.equal(a.length, 1)
  assert.deepEqual(b[0], a[0])
  const { at, ...rest } = a[0]
  assert.ok(!Number.isNaN(Date.parse(at)))
  assert.deepEqual(rest, { loai: 'quyet-dinh', quyTrinh: 'mua-sam', buoc: 's1', ketQua: 'duyet', version: 3 })
  live.publish({ loai: 'dong-bo', version: '4' as unknown as number, quyTrinh: 5 as unknown as string })
  assert.deepEqual(Object.keys(a[1]).sort(), ['at', 'loai', 'version'])
})

test('a throwing subscriber does not stop the others or the caller', () => {
  const live = createLive()
  const got: LiveEvent[] = []
  live.subscribe('u1', () => { throw new Error('boom') })
  live.subscribe('u2', (e) => got.push(e))
  assert.doesNotThrow(() => live.publish({ loai: 'gui', quyTrinh: 'p' }))
  assert.equal(got.length, 1)
})

test('caps: 50 in total, 3 per user; unsubscribe frees the slot', () => {
  const live = createLive()
  const offs = [1, 2, 3].map(() => live.subscribe('u', () => {}))
  assert.equal(live.subscribe('u', () => {}), null)
  offs[0]!()
  assert.equal(live.size(), 2)
  assert.equal(typeof live.subscribe('u', () => {}), 'function')
  const full = createLive()
  for (let i = 0; i < 50; i++) assert.ok(full.subscribe(`user${i}`, () => {}))
  assert.equal(full.subscribe('another', () => {}), null)
  assert.equal(full.size(), 50)
})

test('unsubscribe twice is harmless; one unsubscribed during a publish is not called', () => {
  const live = createLive()
  const calls: string[] = []
  let offB: (() => boolean) | null
  live.subscribe('a', () => { calls.push('a'); offB!() })
  offB = live.subscribe('b', () => calls.push('b'))
  live.publish({ loai: 'gui' })
  assert.deepEqual(calls, ['a'])
  offB!()
  assert.equal(live.size(), 1)
  const got: LiveEvent[] = []
  live.subscribe('c', (e) => got.push(e))
  live.publish({ loai: 'dong-bo', version: NaN, quyTrinh: '', buoc: 'ok' })
  assert.deepEqual(Object.keys(got[0]).sort(), ['at', 'buoc', 'loai'])
  live.publish({ loai: 'dong-bo', version: Infinity })
  assert.deepEqual(Object.keys(got[1]).sort(), ['at', 'loai'])
})

test('onSynced publishes dong-bo only when the sync inserted or closed something', () => {
  const live = createLive()
  const got: LiveEvent[] = []
  live.subscribe('u', (e) => got.push(e))
  const on = publishSynced(live)
  on({ inserted: 0, closed: 0, version: 5 })
  on(undefined)
  assert.equal(got.length, 0)
  on({ inserted: 2, closed: 0, version: 6 })
  on({ inserted: 0, closed: 1, version: 7 })
  assert.deepEqual(got.map((e) => [e.loai, e.version]), [['dong-bo', 6], ['dong-bo', 7]])
})

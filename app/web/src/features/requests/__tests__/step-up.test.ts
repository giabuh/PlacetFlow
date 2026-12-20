// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { savePending, takePending, tokenFresh } from '../step-up.ts'

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) } }
const entry = { taskId: 7, sub: 'u1', decision: 'duyet', comment: 'ok', values: { decision: 'duyet' } }

test('a pending decision comes back once, for its own task, within 5 minutes', () => {
  const s = memory()
  savePending(s, entry, 1000)
  assert.deepEqual(takePending(s, '7', 1000 + 299_000, 'u1')!.values, { decision: 'duyet' })
  assert.equal(takePending(s, '7', 1000 + 299_000, 'u1'), null)
})

test('a pending decision preserves optional phuongAnChon across passkey step-up', () => {
  const s = memory()
  savePending(s, { ...entry, phuongAnChon: 'B' }, 1000)
  const resumed = takePending(s, '7', 2000, 'u1')
  assert.equal(resumed?.phuongAnChon, 'B')
  savePending(s, entry, 1000)
  const plain = takePending(s, '7', 2000, 'u1')
  assert.equal(plain?.phuongAnChon, undefined)
})

test('another user never takes the entry, and it is gone afterwards', () => {
  const s = memory()
  savePending(s, entry, 1000)
  assert.equal(takePending(s, '7', 2000, 'u2'), null)
  assert.equal(takePending(s, '7', 2000, 'u1'), null)
})

test('a stale or foreign entry is dropped', () => {
  const s = memory()
  savePending(s, entry, 1000)
  assert.equal(takePending(s, '8', 2000), null)
  assert.equal(takePending(s, '7', 2000), null)
  savePending(s, entry, 1000)
  assert.equal(takePending(s, '7', 1000 + 301_000), null)
})

test('a broken store or entry never throws', () => {
  const bad = { getItem() { throw new Error('x') }, setItem() { throw new Error('x') }, removeItem() {} }
  assert.equal(savePending(bad, entry), false)
  assert.equal(takePending(bad, 7), null)
  const junk = memory(); junk.setItem('placetflow-passkey-pending', '{oops')
  assert.equal(takePending(junk, 7), null)
})

test('tokenFresh needs the passkey acr and an auth_time within 240 s', () => {
  const now = 1_000_000_000
  assert.equal(tokenFresh({ acr: 'passkey', auth_time: now / 1000 - 240 }, now), true)
  assert.equal(tokenFresh({ acr: 'passkey', auth_time: now / 1000 - 241 }, now), false)
  assert.equal(tokenFresh({ acr: 'pw', auth_time: now / 1000 }, now), false)
  assert.equal(tokenFresh({ acr: 'passkey' }, now), false)
  assert.equal(tokenFresh(undefined, now), false)
})

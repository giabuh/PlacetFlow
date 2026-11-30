// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MEMORY_KEY, readMemory, writeMemory, forgetMemory, verifyQuery, nextMemory, shownAnchor } from '../anchor-memory.ts'

const h = '3f9a1c2e'.repeat(4)
const now = new Date('2026-11-05T07:20:00Z')
const fake = (initial?: string) => {
  const map = new Map<string, string>(initial === undefined ? [] : [[MEMORY_KEY, initial]])
  return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, String(v)), removeItem: (k: string) => map.delete(k) }
}
const throwing = () => ({ getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } })
const mem = { seq: 150, hash: h, at: '2026-11-05T07:20:00.000Z' }

test('verifyQuery copies the paper anchor as it came and adds the remembered one', () => {
  assert.equal(verifyQuery('?moc=128.' + h + '&fbclid=x', null), '?moc=128.' + h)
  assert.equal(verifyQuery('', null), '')
  assert.equal(verifyQuery('?moc=', mem), '?moc=&nho=150.' + h)
  assert.equal(verifyQuery('', mem), '?nho=150.' + h)
  assert.equal(verifyQuery('?moc=a&moc=b', null), '?moc=a&moc=b')
})

test('nextMemory keeps the highest ledger head and never moves on a mismatch', () => {
  const dau = { seq: 5, hash: h }
  assert.deepEqual(nextMemory(null, { status: 'hop-le', dau_so: dau }, now), { seq: 5, hash: h, at: now.toISOString() })
  assert.equal(nextMemory({ ...mem, seq: 9 }, { status: 'hop-le', dau_so: dau }, now), null)
  assert.equal(nextMemory(null, { status: 'khong-xac-minh', dau_so: dau }, now), null)
  assert.deepEqual(nextMemory(null, { status: 'khong-ton-tai', dau_so: dau }, now), { seq: 5, hash: h, at: now.toISOString() })
  assert.equal(nextMemory(null, { status: 'khong-ton-tai' }, now), null)
  assert.equal(nextMemory(null, { status: 'hop-le', dau_so: { seq: -1, hash: h } }, now), null)
  assert.equal(nextMemory(null, { status: 'hop-le', dau_so: { seq: 5, hash: 'XX' } }, now), null)
})

test('readMemory refuses anything that is not a well-formed memory', () => {
  assert.equal(readMemory(fake()), null)
  for (const bad of ['{', JSON.stringify({ ...mem, seq: -1 }), JSON.stringify({ ...mem, seq: 1.5 }), JSON.stringify({ ...mem, hash: h.toUpperCase() }), JSON.stringify({ ...mem, at: 'x' }), 'null']) {
    assert.equal(readMemory(fake(bad)), null, bad)
  }
  assert.equal(readMemory(throwing()), null)
  assert.equal(readMemory(null), null)
})

test('writeMemory and forgetMemory round-trip and swallow storage errors', () => {
  const s = fake()
  writeMemory(s, mem)
  assert.deepEqual(readMemory(s), mem)
  forgetMemory(s)
  assert.equal(s.map.has(MEMORY_KEY), false)
  assert.doesNotThrow(() => writeMemory(throwing(), mem))
  assert.doesNotThrow(() => forgetMemory(throwing()))
  assert.doesNotThrow(() => writeMemory(null, mem))
})

test('shownAnchor shows the whole anchor of a well-formed one and names a malformed one', () => {
  assert.equal(shownAnchor('128.' + h), '#128 · ' + h)
  assert.equal(shownAnchor('x'), 'mốc trên đường dẫn không đúng định dạng')
  assert.equal(shownAnchor(null), 'mốc trên đường dẫn không đúng định dạng')
})

// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The one-time-code card store: read once, five minutes, only by its owner, five per person.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createThe } from '../the.ts'

test('a card is read once', () => {
  const the = createThe()
  const ma = the.dat('u1', { loai: 'gui' })
  assert.match(ma, /^[0-9a-f]{8}$/)
  assert.deepEqual(the.lay('u1', ma), { loai: 'gui' })
  assert.equal(the.lay('u1', ma), null)
})

test('a card expires after 5 minutes', () => {
  let t = 1000
  const the = createThe({ now: () => t })
  const ma = the.dat('u1', { x: 1 })
  t += 300_001
  assert.equal(the.lay('u1', ma), null)
})

test('another person cannot read my card', () => {
  const the = createThe()
  const ma = the.dat('u1', { x: 1 })
  assert.equal(the.lay('u2', ma), null)
  assert.deepEqual(the.lay('u1', ma), { x: 1 })
})

test('a sixth card drops the oldest', () => {
  const the = createThe()
  const mas = Array.from({ length: 6 }, (_, i) => the.dat('u1', { i }))
  assert.equal(the.lay('u1', mas[0]), null)
  assert.deepEqual(the.lay('u1', mas[5]), { i: 5 })
})

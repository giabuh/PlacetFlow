// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ANCHOR_RE, EMPTY_ANCHOR, formatAnchor, parseAnchor } from '../anchors.ts'

const h = 'ab'.repeat(16)

test('formatAnchor keeps the sequence number and the first 32 hex characters of the hash', () => {
  assert.equal(formatAnchor({ seq: 128, hash: '3f9a1c2e'.repeat(8) }), '128.' + '3f9a1c2e'.repeat(4))
  assert.equal(formatAnchor(EMPTY_ANCHOR), '0.' + '0'.repeat(32))
  assert.deepEqual(EMPTY_ANCHOR, { seq: 0, hash: '0'.repeat(64) })
})

test('parseAnchor reads a well-formed anchor', () => {
  assert.deepEqual(parseAnchor('128.' + h), { seq: 128, hash: h })
  assert.deepEqual(parseAnchor('0.' + '0'.repeat(32)), { seq: 0, hash: '0'.repeat(32) })
  assert.equal(ANCHOR_RE.test('128.' + h), true)
})

test('parseAnchor round-trips what formatAnchor wrote', () => {
  const anchor = formatAnchor({ seq: 999999, hash: '0123456789abcdef'.repeat(4) })
  assert.deepEqual(parseAnchor(anchor), { seq: 999999, hash: '0123456789abcdef'.repeat(2) })
})

test('parseAnchor returns null for anything that is not an anchor', () => {
  const bad = [
    '0128.' + h,                   // leading zero
    '128.' + h.toUpperCase(),      // upper-case hex
    '128.' + h.slice(1),           // 31 hex characters
    '128.' + h + 'a',              // 33 hex characters
    '-1.' + h,                     // negative
    '9007199254740993.' + h,       // above Number.MAX_SAFE_INTEGER
    '',
    undefined,
    null,
    128,
    ['1.' + h],                    // a repeated query parameter arrives as an array
    ' 128.' + h,                   // surrounding whitespace
    '128.' + h + '\n',
  ]
  for (const text of bad) assert.equal(parseAnchor(text), null, JSON.stringify(text))
})

test('parseAnchor accepts the largest safe integer and refuses the next one', () => {
  assert.deepEqual(parseAnchor(`${Number.MAX_SAFE_INTEGER}.` + h), { seq: Number.MAX_SAFE_INTEGER, hash: h })
  assert.equal(parseAnchor(`${Number.MAX_SAFE_INTEGER + 2}.` + h), null)
})

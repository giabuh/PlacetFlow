// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { keyColumn, fieldFitsKey, columnFitsKey } from '../model/lookup-key.ts'

test('model/lookup-key.js is a byte-identical copy of server/canvas/lookup-key.ts', () => {
  const web = readFileSync(new URL('../model/lookup-key.ts', import.meta.url), 'utf8')
  const server = readFileSync(new URL('../../../../../server/canvas/lookup-key.ts', import.meta.url), 'utf8')
  assert.equal(web, server)
})

const unitKey = { id: 'don_vi', kieu: 'text' }
test('keyColumn is thu_tu 1, else the first column', () => {
  assert.equal(keyColumn({ b: { kieu: 'text', thu_tu: 2 }, a: { kieu: 'text', thu_tu: 1 } }).id, 'a')
  assert.equal(keyColumn({ b: { kieu: 'text' } }).id, 'b')
  assert.equal(keyColumn({}), null)
})
test('a start field keys a column of the same kind, and a meaning only the column it belongs to', () => {
  assert.ok(fieldFitsKey({ type: 'string' }, unitKey))
  assert.ok(fieldFitsKey({ type: 'enum' }, unitKey))
  assert.ok(fieldFitsKey({ type: 'string', meaning: 'unit' }, unitKey))
  assert.ok(fieldFitsKey({ type: 'string', meaning: 'vendor' }, { id: 'mst', kieu: 'text' }))
  assert.ok(!fieldFitsKey({ type: 'string', meaning: 'vendor' }, unitKey))
  assert.ok(!fieldFitsKey({ type: 'string', meaning: 'unit' }, { id: 'mst', kieu: 'text' }))
  assert.ok(!fieldFitsKey({ type: 'string', meaning: 'category' }, unitKey))
  assert.ok(!fieldFitsKey({ type: 'long', meaning: 'amount' }, unitKey))
  assert.ok(!fieldFitsKey({ type: 'long' }, unitKey))
  assert.ok(!fieldFitsKey({ type: 'file' }, unitKey))
  assert.ok(fieldFitsKey({ type: 'long' }, { id: 'so', kieu: 'number' }))
  assert.ok(!fieldFitsKey({ type: 'string', meaning: 'unit' }, { id: 'ma_cb', kieu: 'text' }))
})
test('an earlier lookup column keys only the same column of the same kind', () => {
  assert.ok(columnFitsKey({ id: 'don_vi', kieu: 'text' }, unitKey))
  assert.ok(!columnFitsKey({ id: 'bo_mon', kieu: 'text' }, unitKey))
  assert.ok(!columnFitsKey({ id: 'don_vi', kieu: 'number' }, unitKey))
})

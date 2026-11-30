// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { keyIdOf, parseTrustedKeys, rawPublic, signIndex, verifyIndex } from '../signing.ts'

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' })
const raw = rawPublic(publicKey)
const id = keyIdOf(raw)
const keys = parseTrustedKeys(` ,${id}:${raw.toString('base64')},`)
const bytes = Buffer.from('{"schema":1}')

test('sign/verify round trip', () => {
  assert.deepEqual(verifyIndex(bytes, signIndex(bytes, pem, id), keys), { keyId: id })
})
test('a flipped byte fails', () => {
  const line = signIndex(bytes, pem, id)
  const flipped = Buffer.from(bytes); flipped[3] ^= 1
  assert.throws(() => verifyIndex(flipped, line, keys), /Chữ ký/)
})
test('unknown key id, malformed line, wrong signature', () => {
  const line = signIndex(bytes, pem, id)
  assert.throws(() => verifyIndex(bytes, line.replace(id, '0'.repeat(16)), keys), /chưa được tin cậy/)
  for (const bad of ['', 'abc', `${id}`, `${id} !!!`, `${id} ${line.split(' ')[1]} x`]) assert.throws(() => verifyIndex(bytes, bad, keys), /Dòng chữ ký/)
  assert.throws(() => verifyIndex(bytes, `${id} ${Buffer.alloc(64).toString('base64')}`, keys), /Chữ ký/)
  assert.throws(() => verifyIndex(bytes, `${id} AAAA`, keys), /Chữ ký/)
})
test('parseTrustedKeys names the bad entry', () => {
  assert.equal(parseTrustedKeys('').size, 0)
  assert.equal(parseTrustedKeys(undefined).size, 0)
  const ok = `${id}:${raw.toString('base64')}`
  assert.throws(() => parseTrustedKeys(`${ok},zz:abc`), /mục 2/)
  assert.throws(() => parseTrustedKeys(`${id}:${Buffer.alloc(31).toString('base64')}`), /32 byte/)
  assert.throws(() => parseTrustedKeys(`${'0'.repeat(16)}:${raw.toString('base64')}`), /không khớp/)
  assert.throws(() => parseTrustedKeys(`${id}:@@@`), /base64/)
})

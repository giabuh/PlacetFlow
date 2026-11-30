// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { loadKey, signLine, sha256Hex } from '../src/worker/sign.ts'
import { parseTrustedKeys, verifyIndex, keyIdOf, rawPublic } from '../../app/server/plugins/signing.ts'

const pem = (): string => generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }) as string

test('a line signed by the hub passes the core verifyIndex with the key the hub reports', async () => {
  const key = await loadKey(pem())
  const text = '{"schema":1,"name":"Kho thử"}\n'
  const line = await signLine(text, key)
  const keys = parseTrustedKeys(`${key.keyId}:${key.publicKey}`)
  assert.deepEqual(verifyIndex(Buffer.from(text, 'utf8'), line, keys), { keyId: key.keyId })
})

test('keyId matches the core rule (first 16 hex of sha256 of the raw public key)', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const key = await loadKey(privateKey.export({ type: 'pkcs8', format: 'pem' }) as string)
  assert.equal(key.keyId, keyIdOf(rawPublic(publicKey)))
})

test('a changed byte fails verification', async () => {
  const key = await loadKey(pem())
  const line = await signLine('abc', key)
  assert.throws(() => verifyIndex(Buffer.from('abd'), line, parseTrustedKeys(`${key.keyId}:${key.publicKey}`)), /không hợp lệ/)
})

test('sha256Hex of a Vietnamese text equals the Node digest of its UTF-8 bytes', async () => {
  const { createHash } = await import('node:crypto')
  assert.equal(await sha256Hex('Mua sắm'), createHash('sha256').update('Mua sắm', 'utf8').digest('hex'))
})

// SPDX-License-Identifier: Apache-2.0
// Ed25519 signatures over catalog index bytes. Key id = first 16 hex chars of sha256(raw 32-byte public key).
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import type { KeyObject } from 'node:crypto'

const KEY_ID = /^[0-9a-f]{16}$/
const B64 = /^[A-Za-z0-9+/]+={0,2}$/

export const rawPublic = (k: KeyObject): Buffer => Buffer.from((k.type === 'public' ? k : createPublicKey(k)).export({ format: 'jwk' }).x!, 'base64url')
export const keyIdOf = (raw: Buffer | Uint8Array): string => createHash('sha256').update(raw).digest('hex').slice(0, 16)
export const publicKeyFromRaw = (raw: Buffer): KeyObject => createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') }, format: 'jwk' })

export function parseTrustedKeys(envValue: string | undefined): Map<string, KeyObject> {
  const keys = new Map<string, KeyObject>()
  String(envValue ?? '').split(',').forEach((entry, i) => {
    entry = entry.trim()
    if (!entry) return
    const fail = (why: string): never => { throw new Error(`PLUGIN_TRUSTED_KEYS mục ${i + 1}: ${why}`) }
    const [id, b64, ...rest] = entry.split(':')
    if (rest.length || !KEY_ID.test(id ?? '')) fail('cần dạng <keyId>:<khoá công khai base64>, keyId gồm 16 ký tự hex')
    if (!B64.test(b64 ?? '')) fail('khoá công khai không phải base64')
    const raw = Buffer.from(b64, 'base64')
    if (raw.length !== 32) fail('khoá công khai phải dài đúng 32 byte')
    if (keyIdOf(raw) !== id) fail('keyId không khớp khoá công khai')
    keys.set(id, publicKeyFromRaw(raw))
  })
  return keys
}

export function signIndex(bytes: Buffer | Uint8Array, privateKeyPem: string | Buffer, keyId: string): string {
  const sig = sign(null, bytes, createPrivateKey(privateKeyPem))
  return `${keyId} ${sig.toString('base64')}`
}

export function verifyIndex(bytes: Buffer | Uint8Array, sigLine: string | undefined, keys: Map<string, KeyObject>): { keyId: string } {
  const m = /^([0-9a-f]{16}) ([A-Za-z0-9+/]+={0,2})$/.exec(String(sigLine ?? '').trim())
  if (!m) throw new Error('Dòng chữ ký không đúng dạng "<keyId> <chữ ký base64>"')
  const key = keys.get(m[1])
  if (!key) throw new Error('Danh mục được ký bằng khoá chưa được tin cậy')
  const sig = Buffer.from(m[2], 'base64')
  if (sig.length !== 64 || !verify(null, bytes, key, sig)) throw new Error('Chữ ký danh mục không hợp lệ')
  return { keyId: m[1] }
}

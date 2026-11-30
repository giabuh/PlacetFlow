// SPDX-License-Identifier: Apache-2.0
// Ed25519 signatures with WebCrypto (workerd and Node), in the core's format: keyId = first 16 hex of sha256(raw public key),
// line = "<keyId> <base64 signature of the exact UTF-8 bytes>".
import type { SigningKey } from './types.ts'

const enc = new TextEncoder()
const toB64 = (bytes: ArrayBuffer | Uint8Array): string => btoa(String.fromCharCode(...new Uint8Array(bytes as ArrayBuffer)))
const fromB64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const fromB64url = (s: string): Uint8Array<ArrayBuffer> => fromB64(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4))
const hex = (buf: ArrayBuffer): string => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

export const sha256Hex = async (text: string): Promise<string> => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)))

export async function loadKey(pem: string): Promise<SigningKey> {
  const der = fromB64(String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''))
  const priv = await crypto.subtle.importKey('pkcs8', der, { name: 'Ed25519' }, true, ['sign'])
  const raw = fromB64url((await crypto.subtle.exportKey('jwk', priv)).x!)
  const keyId = hex(await crypto.subtle.digest('SHA-256', raw)).slice(0, 16)
  return { priv, keyId, publicKey: toB64(raw) }
}

export async function signLine(text: string, key: SigningKey): Promise<string> {
  const sig = await crypto.subtle.sign({ name: 'Ed25519' }, key.priv, enc.encode(text))
  return `${key.keyId} ${toB64(sig)}`
}

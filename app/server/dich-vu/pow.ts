// SPDX-License-Identifier: Apache-2.0
// Proof-of-work for taking a number without an account (spec section 10). The page gets a signed challenge when it
// loads and looks for a nonce while the person types; nothing is shown. No store: the challenge carries its expiry and a
// signature, and the key lives for one run of the BFF (after a restart a page is told to fetch a new challenge).
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export type Pow = { issue(): { challenge: string; bits: number }; verify(challenge: unknown, nonce: unknown): boolean }

const zeroBits = (h: Buffer, bits: number): boolean => {
  let n = bits
  for (const b of h) {
    if (n >= 8) { if (b !== 0) return false; n -= 8 } else return n === 0 || (b >> (8 - n)) === 0
  }
  return true
}
const digest = (challenge: string, nonce: string): Buffer => createHash('sha256').update(`${challenge}:${nonce}`).digest()

export function createPow({ bits = Number(process.env.THU_BITS) || 16, ttlMs = 10 * 60_000, now = Date.now, secret = randomBytes(32) }: { bits?: number; ttlMs?: number; now?: () => number; secret?: Buffer } = {}): Pow {
  // shortcut: solved challenges are remembered in this process only, move to SQL when the BFF runs more than one replica.
  const used = new Map<string, number>()
  const sign = (body: string): string => createHmac('sha256', secret).update(body).digest('base64url')
  return {
    issue() {
      const body = `${now() + ttlMs}.${randomBytes(12).toString('base64url')}`
      return { challenge: `${body}.${sign(body)}`, bits }
    },
    verify(challenge, nonce) {
      if (typeof challenge !== 'string' || typeof nonce !== 'string' || challenge.length > 200 || nonce.length > 32) return false
      const cut = challenge.lastIndexOf('.')
      if (cut < 0) return false
      const body = challenge.slice(0, cut), sig = Buffer.from(challenge.slice(cut + 1)), want = Buffer.from(sign(body))
      if (sig.length !== want.length || !timingSafeEqual(sig, want)) return false
      const exp = Number(body.split('.')[0]), t = now()
      if (!(exp > t) || !zeroBits(digest(challenge, nonce), bits)) return false
      for (const [c, e] of used) if (e <= t) used.delete(c)
      if (used.has(challenge)) return false
      used.set(challenge, exp)
      return true
    },
  }
}

// The search the page runs with Web Crypto: the first counter whose SHA-256 of "<challenge>:<counter>" starts with that many zero bits.
export function solve(challenge: string, bits: number): string {
  for (let i = 0; ; i++) if (zeroBits(digest(challenge, String(i)), bits)) return String(i)
}

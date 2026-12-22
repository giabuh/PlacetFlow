// SPDX-License-Identifier: Apache-2.0
import { randomBytes, randomInt, createHash, timingSafeEqual, scrypt } from 'node:crypto'
import type { ShareOptions } from './guest.ts'
import { HttpError } from '../../errors.ts'

export const freshToken = () => randomBytes(32).toString('base64url')
export const digest = (token: string) => createHash('sha256').update(token).digest('hex')
let running = 0
async function derive(secret: string, salt: string) {
  if (running >= 3) throw new HttpError(429, 'Máy chủ đang bận. Vui lòng thử lại.')
  running++
  try {
    return await new Promise<Buffer>((resolve,reject) =>
      scrypt(secret, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
        (err, key) => err ? reject(err) : resolve(key)))
  } finally { running-- }
}
export async function makeVerifier(options: ShareOptions) {
  const secret = options.mode === 'otp' ? randomInt(10000000, 100000000).toString()
    : options.mode === 'link' ? freshToken() : undefined
  const input = secret ?? options.password
  if (!input) return { verifier: null }
  const salt = freshToken()
  return { secret, verifier: salt + '.' + (await derive(input, salt)).toString('hex') }
}
export async function matchesVerifier(secret: string, verifier: string) {
  const [salt, key] = verifier.split('.')
  if (!salt || !key || !/^[a-f0-9]{64}$/.test(key)) return false
  return timingSafeEqual(await derive(secret,salt), Buffer.from(key,'hex'))
}

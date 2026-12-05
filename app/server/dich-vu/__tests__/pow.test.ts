// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPow, solve } from '../pow.ts'

test('a solved challenge is accepted once, and only while it lives', () => {
  let t = 1_000_000
  const pow = createPow({ bits: 8, ttlMs: 60_000, now: () => t })
  const { challenge, bits } = pow.issue()
  assert.equal(bits, 8)
  const nonce = solve(challenge, bits)
  assert.equal(pow.verify(challenge, nonce), true)
  assert.equal(pow.verify(challenge, nonce), false, 'a solved challenge buys one request')
  const late = pow.issue(); const lateNonce = solve(late.challenge, 8)
  t += 60_001
  assert.equal(pow.verify(late.challenge, lateNonce), false, 'expired')
})

test('a wrong nonce, a forged challenge and junk are refused', () => {
  const pow = createPow({ bits: 12 })
  const { challenge } = pow.issue()
  assert.equal(pow.verify(challenge, '-1'), false, 'a nonce that is no counter')
  const hard = createPow({ bits: 12 }); let c = hard.issue().challenge
  // solve() returns the first counter that works, so every smaller counter is surely wrong
  while (solve(c, 12) === '0') c = hard.issue().challenge
  assert.equal(hard.verify(c, '0'), false)
  const other = createPow({ bits: 12 }).issue()
  assert.equal(pow.verify(other.challenge, solve(other.challenge, 12)), false, 'signed by another key')
  const [exp, rand, sig] = challenge.split('.')
  assert.equal(pow.verify(`${Number(exp) + 999_999}.${rand}.${sig}`, '0'), false, 'a changed expiry breaks the signature')
  for (const junk of [undefined, null, 1, {}, '', 'a.b', 'x'.repeat(500)]) assert.equal(pow.verify(junk, '0'), false)
  assert.equal(pow.verify(challenge, 'x'.repeat(100)), false)
})

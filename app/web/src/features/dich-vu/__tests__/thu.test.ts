// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPow, solve } from '../../../../../server/dich-vu/pow.ts'
import { coThu, giaiThu } from '../thu.ts'

test('the page finds the nonce the server accepts', async () => {
  const pow = createPow({ bits: 8 })
  const { challenge, bits } = pow.issue()
  const nonce = await giaiThu(challenge, bits, { moiLuot: 50 })
  assert.equal(nonce, solve(challenge, bits))
  assert.equal(pow.verify(challenge, nonce), true)
})

test('a search that is called off stops', async () => {
  const c = new AbortController()
  c.abort()
  await assert.rejects(giaiThu('1.a.b', 30, { signal: c.signal }), { name: 'AbortError' })
})

test('this runtime has Web Crypto', () => assert.equal(coThu(), true))

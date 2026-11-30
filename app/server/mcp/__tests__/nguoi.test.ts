// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The person a tool acts as: exchanged once, kept until shortly before the token expires.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createNguoi } from '../nguoi.ts'

test('the person is exchanged once and kept until 30 s before the token expires', async () => {
  let clock = 0
  const calls = []
  const nguoi = createNguoi({ now: () => clock, tokenFor: async (sub) => (calls.push(sub), { access_token: `t${calls.length}`, expires_in: 300 }),
    verifyUser: async (h) => ({ username: 'u1', h }) })
  const a = await nguoi('u1')
  assert.deepEqual(a, { user: { username: 'u1', h: 'Bearer t1' }, authorization: 'Bearer t1' })
  clock = 269_999
  assert.equal(await nguoi('u1'), a)
  assert.equal(calls.length, 1)
  clock = 270_000
  assert.equal((await nguoi('u1')).authorization, 'Bearer t2')
  await nguoi('u2')
  assert.deepEqual(calls, ['u1', 'u1', 'u2'])
})

test('a failed exchange rejects and is not cached', async () => {
  let fail = true
  const nguoi = createNguoi({ tokenFor: async () => { if (fail) throw new Error('keycloak down'); return { access_token: 't', expires_in: 300 } },
    verifyUser: async () => ({ username: 'u1' }) })
  await assert.rejects(nguoi('u1'), /keycloak down/)
  fail = false
  assert.equal((await nguoi('u1')).authorization, 'Bearer t')
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gitlabUser } from '../chat.ts'
import { buildApp } from '../../index.ts'
import type { AuthUser } from '../../infra/platform.ts'

const base = { id: 'a3f1c2d4-5b6e-4f70-8a9b-0c1d2e3f4a5b', username: 'canbo.ctsv', firstName: 'Hoa', lastName: 'Phạm', email: 'canbo.ctsv@placetflow.local' }

test('gitlabUser gives a stable numeric id from the Keycloak user id', () => {
  const u = gitlabUser(base)
  assert.equal(u.id, 0xa3f1c2d45b6e4)
  assert.ok(Number.isSafeInteger(u.id))
  assert.equal(gitlabUser({ ...base, username: 'other' }).id, u.id)
  assert.notEqual(gitlabUser({ ...base, id: 'b3f1c2d4-5b6e-4f70-8a9b-0c1d2e3f4a5b' }).id, u.id)
})

test('gitlabUser makes a valid Mattermost username', () => {
  assert.equal(gitlabUser(base).username, 'canbo.ctsv')
  assert.equal(gitlabUser({ ...base, username: '2280600001' }).username, 'u2280600001')
  assert.equal(gitlabUser({ ...base, username: 'admin' }).username, 'uadmin')
  assert.equal(gitlabUser({ ...base, username: 'Ten.Dai+X' }).username, 'ten.dai-x')
  assert.equal(gitlabUser({ ...base, username: 'a'.repeat(40) }).username.length, 22)
})

test('gitlabUser puts the family name first and fills a missing email', () => {
  const u = gitlabUser({ ...base, firstName: 'Văn An', lastName: 'Nguyễn', email: undefined })
  assert.equal(u.name, 'Nguyễn Văn An')
  assert.equal(u.email, 'canbo.ctsv@users.invalid')
  assert.equal(gitlabUser({ ...base, firstName: undefined, lastName: undefined, name: 'Ai đó' }).name, 'Ai đó')
})

test('gitlabUser refuses a token without a Keycloak user id', () => {
  assert.throws(() => gitlabUser({ ...base, id: undefined }))
})

test('GET /api/chat/user answers for the signed-in user only', async () => {
  const app = await buildApp({ logger: false, bffToken: async () => 'svc', gw: async () => [] as never, verifyUser: async (h) => {
    if (h !== 'Bearer ok') throw Object.assign(new Error('no'), { status: 401 })
    return { ...base, roles: [] } as unknown as AuthUser
  } })
  const ok = await app.inject({ url: '/api/chat/user', headers: { authorization: 'Bearer ok' } })
  assert.equal(ok.statusCode, 200)
  assert.deepEqual(ok.json(), gitlabUser(base))
  const no = await app.inject({ url: '/api/chat/user' })
  assert.equal(no.statusCode, 401)
  await app.close()
})

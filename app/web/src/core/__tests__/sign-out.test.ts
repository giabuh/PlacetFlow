// SPDX-License-Identifier: Apache-2.0
// Where the next person starts after somebody signed out.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { signOutTo } from '../sign-out.ts'

const DOOR = 'https://co-quan.test/'
async function leave(answer: () => Promise<{ ok: boolean }>, refreshToken?: string) {
  const asked: { url: string; body: string }[] = [], went: string[] = []
  const before = globalThis.fetch
  globalThis.fetch = ((url: string, init: RequestInit) => { asked.push({ url, body: String(init.body) }); return answer() }) as unknown as typeof fetch
  try {
    await signOutTo({ refreshToken, clientId: 'web', createLogoutUrl: () => 'https://co-quan.test/auth/logout', logout: async (o) => { went.push(`keycloak ${o?.redirectUri}`) } }, DOOR, (url) => { went.push(url) })
  } finally { globalThis.fetch = before }
  return { asked, went }
}

test('signing out ends the session and opens the front door, without asking Keycloak whether it likes the address', async () => {
  const { asked, went } = await leave(async () => ({ ok: true }), 'mau-1')
  assert.deepEqual(asked, [{ url: 'https://co-quan.test/auth/logout', body: 'client_id=web&refresh_token=mau-1' }])
  assert.deepEqual(went, [DOOR])
})

test('a session that did not end that way is ended by Keycloak itself, which also comes back to the front door', async () => {
  for (const answer of [async () => ({ ok: false }), async () => { throw new TypeError('no network') }]) assert.deepEqual((await leave(answer, 'mau-1')).went, [`keycloak ${DOOR}`])
  assert.deepEqual(await leave(async () => ({ ok: true })), { asked: [], went: [`keycloak ${DOOR}`] })
})

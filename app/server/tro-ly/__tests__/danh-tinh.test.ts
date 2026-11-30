// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDanhTinh, candidates, sameId } from '../danh-tinh.ts'

const KC = { id: '07156ad2-27bf-44b8-be4c-9740eff6e6ec', username: 'nv.mkt' }
const AUTH = String(parseInt('07156ad227bf4', 16))

function harness({ mmUser, kcUsers = [KC], expiresIn = 300 }: { mmUser?: Record<string, unknown>; kcUsers?: Array<{ id: string; username: string }>; expiresIn?: number } = {}) {
  const calls = { mm: 0, idp: [] as string[], exchange: 0 }
  let t = 0
  const mm = async (method: string, path: string) => { calls.mm++; return path === '/users/m1' ? (mmUser ?? { id: 'm1', username: 'nv.mkt', auth_service: 'gitlab', auth_data: AUTH }) : null }
  const idp = async <T = unknown>(path: string) => { calls.idp.push(path); const name = new URLSearchParams(path.split('?')[1]).get('username'); return { status: 200, body: kcUsers.filter((u) => u.username === name) as T } }
  const exchange = async (id: string) => { calls.exchange++; return { access_token: `tok-${id}-${calls.exchange}`, expires_in: expiresIn } }
  const verifyUser = async (h: string | undefined) => ({ username: 'nv.mkt', roles: ['nhan-vien'], token: h!.slice(7) })
  const dt = createDanhTinh({ mm, idp, exchange, verifyUser, now: () => t })
  return { dt, calls, advance: (ms: number) => { t += ms } }
}

test('the Keycloak names a Mattermost name may come from', () => {
  assert.deepEqual(candidates('nv.mkt'), ['nv.mkt'])
  assert.deepEqual(candidates('uadmin'), ['uadmin', 'admin'])
})

test('the SSO id must match the Keycloak id', () => {
  assert.equal(sameId(KC.id, AUTH), true)
  assert.equal(sameId(KC.id, '123'), false)
  assert.equal(sameId('not-a-uuid', AUTH), false)
})

test('a company account gets its own token, kept until near expiry', async () => {
  const { dt, calls, advance } = harness()
  const u = await dt.nguoi('m1')
  assert.equal(u!.token, `tok-${KC.id}-1`)
  assert.deepEqual(calls.idp, ['/users?username=nv.mkt&exact=true'])
  await dt.nguoi('m1')
  assert.equal(calls.exchange, 1, 'cached')
  advance(271_000)
  assert.equal((await dt.nguoi('m1'))!.token, `tok-${KC.id}-2`, 'renewed 30 s before expiry')
})

test('a same-named Keycloak account with another id is not taken', async () => {
  const { dt, calls } = harness({ kcUsers: [{ id: '11111111-2222-3333-4444-555555555555', username: 'nv.mkt' }] })
  assert.equal(await dt.nguoi('m1'), null)
  assert.equal(calls.exchange, 0)
})

test('an account not signed in through the company SSO, a bot, or an unknown user is not linked', async () => {
  for (const mmUser of [{ id: 'm1', username: 'nv.mkt', auth_service: '', auth_data: AUTH },
    { id: 'm1', username: 'nv.mkt', auth_service: 'gitlab', auth_data: AUTH, is_bot: true }]) {
    const { dt } = harness({ mmUser })
    assert.equal(await dt.nguoi('m1'), null)
  }
  const { dt } = harness()
  assert.equal(await dt.nguoi('m9'), null)
})

test('the chat name of an unlinked person is known for the log', async () => {
  const { dt } = harness({ mmUser: { id: 'm1', username: 'khach', auth_service: '' } })
  await dt.nguoi('m1')
  assert.equal(dt.ten('m1'), 'khach')
})

test('a person is looked up again after 10 minutes', async () => {
  const { dt, calls, advance } = harness({ expiresIn: 3600 })
  await dt.nguoi('m1'); advance(9 * 60_000); await dt.nguoi('m1')
  assert.equal(calls.mm, 1)
  advance(2 * 60_000); await dt.nguoi('m1')
  assert.equal(calls.mm, 2)
})

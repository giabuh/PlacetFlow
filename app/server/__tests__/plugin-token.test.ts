// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import type { FastifyInstance } from 'fastify'
import { classifyAzp, authKind } from '../infra/platform.ts'
import type { AuthUser } from '../infra/platform.ts'
import { buildApp } from '../index.ts'
import { HttpError } from '../errors.ts'

test('plugin clients are told apart by azp', () => {
  assert.equal(classifyAzp({ azp: 'plugin-mst-check' }), 'plugin')
  assert.equal(classifyAzp({ azp: 'placetflow-web' }), 'user')
  assert.equal(classifyAzp({ azp: 'pluginX' }), 'user')
  assert.equal(classifyAzp({ azp: 'plugin' }), 'user')
  assert.equal(classifyAzp({ azp: 'Plugin-x' }), 'user')
  assert.equal(classifyAzp({ azp: 'xplugin-a' }), 'user')
  assert.equal(classifyAzp({}), 'user')
})

test('only /api/plugin/ takes plugin tokens', () => {
  assert.equal(authKind('/api/plugin/jobs/acquire'), 'plugin')
  assert.equal(authKind('/api/plugin/jobs?x=1'), 'plugin')
  assert.equal(authKind('/api/pluginx'), 'user')
  assert.equal(authKind('/api/plugin'), 'user')
  assert.equal(authKind('/api/admin/plugins'), 'user')
  assert.equal(authKind('/assets/x.js'), null)
})

// The stubs mimic the real verifiers' decision on a token kind; the hook must pick the right one per path.
async function fixture(t: TestContext) {
  const calls: string[] = []
  const kindOf = (h: string | undefined) => (h === 'Bearer plugin' ? 'plugin' : h === 'Bearer user' ? 'user' : null)
  const app = await buildApp({ logger: false, bffToken: async () => 'svc',
    verifyUser: async (h) => { calls.push('user'); const k = kindOf(h); if (!k) throw new HttpError(401, 'Chưa đăng nhập'); if (k === 'plugin') throw new HttpError(403, 'Tài khoản của tiện ích không được gọi API này'); return { username: 'u', roles: [], token: 'x' } as unknown as AuthUser },
    verifyPlugin: async (h) => { calls.push('plugin'); const k = kindOf(h); if (!k) throw new HttpError(401, 'Chưa đăng nhập'); if (k === 'user') throw new HttpError(403, 'Chỉ tiện ích mới được gọi API này'); return { pluginId: 'p', clientId: 'plugin-p', token: 'x' } } })
  t.after(() => app.close())
  return { app, calls }
}
const get = (app: FastifyInstance, url: string, token?: string) => app.inject({ method: 'GET', url, headers: token ? { authorization: `Bearer ${token}` } : {} })

test('a plugin token on a user route is 403 with the Vietnamese message', async (t) => {
  const { app } = await fixture(t)
  const res = await get(app, '/api/me', 'plugin')
  assert.equal(res.statusCode, 403)
  assert.equal(res.json().message, 'Tài khoản của tiện ích không được gọi API này')
})

test('a user token on /api/plugin/ is 403, no token is 401', async (t) => {
  const { app, calls } = await fixture(t)
  const res = await get(app, '/api/plugin/jobs/acquire', 'user')
  assert.equal(res.statusCode, 403)
  assert.equal(res.json().message, 'Chỉ tiện ích mới được gọi API này')
  assert.equal((await get(app, '/api/plugin/jobs/acquire')).statusCode, 401)
  assert.equal((await get(app, '/api/me')).statusCode, 401)
  assert.deepEqual([...new Set(calls)].sort(), ['plugin', 'user'])
})

test('/api/pluginx and query or encoded variants are not fooled', async (t) => {
  const { app, calls } = await fixture(t)
  assert.equal((await get(app, '/api/pluginx', 'plugin')).statusCode, 403)
  assert.equal((await get(app, '/api/plugin?x=/api/plugin/', 'plugin')).statusCode, 403)
  assert.equal((await get(app, '/api/%70lugin/x', 'plugin')).statusCode, 403)
  assert.equal((await get(app, '/api/me?next=/api/plugin/x', 'plugin')).statusCode, 403)
  assert.deepEqual([...new Set(calls)], ['user'])
})

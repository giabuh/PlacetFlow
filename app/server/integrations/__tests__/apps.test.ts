// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { FastifyInstance } from 'fastify'
import { APPS, ICONS, appsFor, appRoutes, chatRunning, clearChatPing } from '../apps.ts'
import { buildApp } from '../../index.ts'
import type { AuthUser } from '../../infra/platform.ts'
import type { AppEntry, AppIcon, AppsResponse, PortalApp } from '../types.ts'

const list: AppEntry[] = [
  { id: 'all', name: 'A', description: 'a', url: '#/', roles: ['*'] },
  { id: 'chat', name: 'C', description: 'c', url: '/chat/', external: true, needs: 'chat', roles: ['*'] },
  { id: 'lead', name: 'L', description: 'l', url: '/l/', external: true, roles: ['ban-giam-doc'] },
]

test('appsFor keeps the apps of the viewer roles and hides chat while it is off', () => {
  assert.deepEqual(appsFor(list, ['sinh-vien'], { chat: false }).map((a) => a.id), ['all'])
  assert.deepEqual(appsFor(list, ['ban-giam-doc'], { chat: true }).map((a) => a.id), ['all', 'chat', 'lead'])
  assert.deepEqual(appsFor(list, [], { chat: true })[1], { id: 'chat', name: 'C', description: 'c', url: '/chat/', icon: 'app', external: true })
  assert.equal(appsFor([{ ...list[0], icon: 'chat' }], [], {})[0].icon, 'chat')
})

test('the AI tile shows only while the door is on', () => {
  const mcp: AppEntry[] = [{ id: 'mcp', name: 'M', description: 'm', url: '#/ket-noi-ai', needs: 'mcp', roles: ['*'] }]
  assert.deepEqual(appsFor(mcp, ['nhan-vien'], { chat: false, mcp: false }), [])
  assert.deepEqual(appsFor(mcp, ['nhan-vien'], { chat: false, mcp: true }).map((a) => a.id), ['mcp'])
  assert.ok(APPS.some((a) => a.id === 'mcp' && a.needs === 'mcp'))
})

test('apps.json entries are complete and use the gateway paths', () => {
  for (const a of APPS) {
    for (const k of ['id', 'name', 'description', 'url'] as const) assert.ok(a[k], `${a.id ?? '?'} lacks ${k}`)
    assert.ok(Array.isArray(a.roles) && a.roles.length)
    assert.match(a.url, /^(#\/|\/)/, `${a.id} must stay behind the gateway`)
    assert.ok(ICONS.includes(a.icon as AppIcon), `${a.id} has an icon the web app draws`)
  }
  assert.equal(new Set(APPS.map((a) => a.id)).size, APPS.length)
})

test('chatRunning needs the bot token and a ping answer, and caches it', async () => {
  clearChatPing()
  assert.equal(await chatRunning({}, () => assert.fail('no ping without a token')), false)
  let calls = 0
  const env = { MATTERMOST_BOT_TOKEN: 't', MATTERMOST_URL: 'http://mm/chat' }
  const ok = async (url: string) => { calls++; assert.equal(url, 'http://mm/chat/api/v4/system/ping'); return { ok: true } }
  assert.equal(await chatRunning(env, ok), true)
  assert.equal(await chatRunning(env, ok), true)
  assert.equal(calls, 1)
  clearChatPing()
  assert.equal(await chatRunning(env, async () => { throw new Error('down') }), false)
  clearChatPing()
})

test('GET /api/apps answers the signed-in viewer', async () => {
  const app = await buildApp({ logger: false, bffToken: async () => 'svc', gw: async () => [] as never, isChatRunning: async () => false,
    verifyUser: async () => ({ username: 'x', roles: ['sinh-vien'] }) as AuthUser })
  const res = await app.inject({ url: '/api/apps', headers: { authorization: 'Bearer x' } })
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.json().apps.map((a: PortalApp) => a.id), ['placetflow', 'tai-khoan'])
  await app.close()
  const routes: Record<string, (req: { user: { roles: string[] } }) => Promise<AppsResponse>> = {}
  appRoutes({ get: (path: string, h: (req: { user: { roles: string[] } }) => Promise<AppsResponse>) => { routes[path] = h } } as unknown as Pick<FastifyInstance, 'get'>, { deps: { isChatRunning: async () => false, mcpEnabled: () => true } })
  assert.ok((await routes['/api/apps']({ user: { roles: ['sinh-vien'] } })).apps.some((a) => a.id === 'mcp'))
})

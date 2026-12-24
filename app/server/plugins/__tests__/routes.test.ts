// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import type { AuthUser, GwOptions, IdpResponse } from '../../infra/platform.ts'
import type { PluginInstallResponse, PluginManifest, PluginPreviewResponse, PluginRow, PluginsListResponse, PluginToggleResponse, PluginUsedProcess } from '../types.ts'

const GOOD = JSON.parse(readFileSync(new URL('./fixtures/mst-check.json', import.meta.url), 'utf8')) as PluginManifest
const withVersion = (version: string): PluginManifest => ({ ...GOOD, version })
const ADMIN = { username: 'quan.tri', roles: ['quan-tri-he-thong'], token: 'u' } as AuthUser
const NOT_ADMIN = { username: 'nv', roles: ['nhan-vien'], token: 'u' } as AuthUser

type HarnessOpts = {
  user?: AuthUser
  rows?: PluginRow[]
  used?: Record<string, PluginUsedProcess[]>
  ensure?: (id: string) => Promise<{ clientId: string; secret: string | null; created: boolean }>
  regenerate?: (id: string) => Promise<{ clientId: string; secret: string }>
  core?: string
}

// api.plugin and api.plugin_run in a Map; `used` is what deployedUsing answers for a topic.
async function harness(t: TestContext, { user = ADMIN, rows = [], used = {}, ensure, regenerate, core }: HarnessOpts = {}) {
  const table = new Map(rows.map((r) => [r.id, r]))
  const writes: Array<{ path: string; method: string }> = []
  const ensured: string[] = []
  const gw = async <T = unknown>(_t: string, path: string, opts: GwOptions = {}): Promise<T> => {
    if (opts.method && opts.method !== 'GET') writes.push({ path, method: opts.method })
    if (path.startsWith('/data/plugin_catalog')) return [] as T
    if (path.startsWith('/data/plugin_run')) return [{ id: 1, plugin_id: 'mst-check', outcome: 'done' }] as T
    if (path.startsWith('/data/plugin?on_conflict')) {
      const row = { ...opts.body as PluginRow }
      table.set(row.id, row)
      return [row] as T
    }
    if (path.startsWith('/data/plugin?id=eq.')) {
      const id = decodeURIComponent(path.split('eq.')[1])
      if (opts.method === 'PATCH') { const r = table.get(id); if (!r) return [] as T; Object.assign(r, opts.body); return [r] as T }
      return table.has(id) ? [table.get(id)] as T : [] as T
    }
    if (path.startsWith('/data/plugin?')) return [...table.values()] as T
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const clients = {
    ensure: ensure ?? (async (id: string) => { ensured.push(id); return { clientId: 'plugin-' + id, secret: 's', created: true } }),
    regenerate: regenerate ?? (async (id: string) => ({ clientId: 'plugin-' + id, secret: 'new' })),
  }
  const deployedUsing = async (topic: string) => used[topic] ?? []
  const logger = { level: 'silent' }
  const app = await buildApp({ logger, gw, idp: async <T = unknown>() => ({ status: 200, body: [] as T }) as IdpResponse<T>, bffToken: async () => 'service', verifyUser: async () => user, clients, deployedUsing, ...(core ? { coreVersion: () => core } : {}) })
  t.after(() => app.close())
  const call = (url: string, payload?: Record<string, unknown>, method: 'GET' | 'POST' | 'DELETE' = 'POST') => app.inject({ method, url, headers: { authorization: 'Bearer t' }, ...(payload === undefined ? {} : { payload }) })
  return { call, table, writes, ensured, app }
}
const row = (version = '1.0.0', enabled = true): PluginRow => ({ id: 'mst-check', version, manifest: withVersion(version), enabled })

test('every plugin route needs the system administrator role', async (t) => {
  const { call, writes } = await harness(t, { user: NOT_ADMIN, rows: [row()] })
  for (const [method, url] of [['POST', '/api/admin/plugins/preview'], ['POST', '/api/admin/plugins'], ['POST', '/api/admin/plugins/mst-check/enable'],
    ['POST', '/api/admin/plugins/mst-check/disable'], ['POST', '/api/admin/plugins/mst-check/secret'], ['GET', '/api/admin/plugins']] as ['GET' | 'POST', string][]) {
    const res = await call(url, { manifest: GOOD }, method)
    assert.equal(res.statusCode, 403, url)
  }
  assert.deepEqual(writes, [])
})

test('preview reports problems and writes nothing', async (t) => {
  const { call, writes } = await harness(t)
  const res = await call('/api/admin/plugins/preview', { manifest: { ...GOOD, version: 'x' } })
  assert.equal(res.statusCode, 200)
  assert.ok(res.json<PluginPreviewResponse>().problems.length)
  assert.equal(res.json<PluginPreviewResponse>().upgrade, null)
  assert.deepEqual(writes, [])
})

test('installing a new plugin saves it enabled and returns the secret once', async (t) => {
  const { call, table, ensured } = await harness(t)
  const res = await call('/api/admin/plugins', { manifest: GOOD })
  assert.equal(res.statusCode, 200)
  assert.equal(res.json<PluginInstallResponse>().clientId, 'plugin-mst-check')
  assert.equal(res.json<PluginInstallResponse>().secret, 's')
  assert.equal(res.json<PluginInstallResponse>().message, undefined)
  assert.equal(table.get('mst-check')!.enabled, true)
  assert.equal(table.get('mst-check')!.installed_by, 'quan.tri')
  assert.deepEqual(ensured, ['mst-check'])
})

test('a new install whose client already existed tells the admin to generate a secret', async (t) => {
  const { call } = await harness(t, { ensure: async (id) => ({ clientId: 'plugin-' + id, secret: null, created: false }) })
  const res = await call('/api/admin/plugins', { manifest: GOOD })
  assert.equal(res.statusCode, 200)
  assert.equal(res.json<PluginInstallResponse>().secret, null)
  assert.match(res.json<PluginInstallResponse>().message!, /khóa/)
})

test('reinstalling the same major replaces the manifest and keeps enabled state without a new secret', async (t) => {
  const { call, table } = await harness(t, { rows: [row('1.0.0', false)], ensure: async (id) => ({ clientId: 'plugin-' + id, secret: null, created: false }) })
  const res = await call('/api/admin/plugins', { manifest: withVersion('1.1.0') })
  assert.equal(res.statusCode, 200)
  assert.equal(res.json<PluginInstallResponse>().secret, null)
  assert.equal(res.json<PluginInstallResponse>().message, undefined)
  assert.equal(table.get('mst-check')!.version, '1.1.0')
  assert.equal(table.get('mst-check')!.enabled, false)
})

test('a new major is refused while a deployed process uses the old one', async (t) => {
  const used = { 'plugin.mst-check.v1': [{ key: 'kiem-tra', name: 'Kiểm tra' }] }
  const { call, table, ensured } = await harness(t, { rows: [row()], used })
  const res = await call('/api/admin/plugins', { manifest: withVersion('2.0.0') })
  assert.equal(res.statusCode, 409)
  assert.deepEqual(res.json<{ usedBy: PluginUsedProcess[] }>().usedBy, [{ key: 'kiem-tra', name: 'Kiểm tra' }])
  assert.equal(table.get('mst-check')!.version, '1.0.0')
  assert.deepEqual(ensured, [])
})

test('a new major goes through when no process uses the old one', async (t) => {
  const { call, table } = await harness(t, { rows: [row()] })
  assert.equal((await call('/api/admin/plugins', { manifest: withVersion('2.0.0') })).statusCode, 200)
  assert.equal(table.get('mst-check')!.version, '2.0.0')
})

test('a bad manifest is a 400 with its problems and nothing is saved', async (t) => {
  const { call, table, ensured } = await harness(t)
  const res = await call('/api/admin/plugins', { manifest: { ...GOOD, license: '' } })
  assert.equal(res.statusCode, 400)
  assert.ok(res.json<{ problems: string[] }>().problems.length)
  assert.equal(res.json<{ message: string; problems: string[] }>().message, res.json<{ problems: string[] }>().problems[0])
  assert.equal(table.size, 0)
  assert.deepEqual(ensured, [])
})

test('an oversize body is refused', async (t) => {
  const { call } = await harness(t)
  const res = await call('/api/admin/plugins', { manifest: { ...GOOD, description: 'x'.repeat(200 * 1024) } })
  assert.equal(res.statusCode, 413)
})

test('a Keycloak client that is not locked down is refused and nothing is saved', async (t) => {
  const msg = 'Client plugin-mst-check trong Keycloak đang cho phép đăng nhập hoặc không phải client dịch vụ'
  const { call, table } = await harness(t, { ensure: async () => { throw new Error(msg) } })
  const res = await call('/api/admin/plugins', { manifest: GOOD })
  assert.equal(res.statusCode, 409)
  assert.equal(res.json<{ message: string }>().message, msg)
  assert.equal(table.size, 0)
})

test('a Keycloak failure is not reported as success and nothing is saved', async (t) => {
  const { call, table } = await harness(t, { ensure: async () => { throw new Error('keycloak create client: HTTP 500') } })
  const res = await call('/api/admin/plugins', { manifest: GOOD })
  assert.equal(res.statusCode, 500)
  assert.equal(res.json<PluginInstallResponse>().secret, undefined)
  assert.equal(table.size, 0)
})

test('disable answers the processes that use the plugin; an unknown id is 404', async (t) => {
  const used = { 'plugin.mst-check.v1': [{ key: 'kiem-tra', name: 'Kiểm tra' }] }
  const { call, table } = await harness(t, { rows: [row()], used })
  const res = await call('/api/admin/plugins/mst-check/disable')
  assert.equal(res.statusCode, 200)
  assert.equal(res.json<PluginToggleResponse>().plugin.enabled, false)
  assert.deepEqual(res.json<PluginToggleResponse>().usedBy, [{ key: 'kiem-tra', name: 'Kiểm tra' }])
  assert.equal(table.get('mst-check')!.enabled, false)
  assert.equal((await call('/api/admin/plugins/mst-check/enable')).json<PluginToggleResponse>().plugin.enabled, true)
  assert.equal((await call('/api/admin/plugins/nope/disable')).statusCode, 404)
  assert.equal((await call('/api/admin/plugins/nope/secret')).statusCode, 404)
})

test('regenerating returns the new secret; a Keycloak failure is an error', async (t) => {
  const a = await harness(t, { rows: [row()] })
  const { run, ...made } = (await a.call('/api/admin/plugins/mst-check/secret')).json()
  assert.deepEqual(made, { clientId: 'plugin-mst-check', secret: 'new' })
  assert.doesNotMatch(JSON.stringify(run), /"new"|=new/, 'the command holds a place for the key, never the key')
  const b = await harness(t, { rows: [row()], regenerate: async () => { throw new Error('keycloak client secret: HTTP 500') } })
  assert.equal((await b.call('/api/admin/plugins/mst-check/secret')).statusCode, 500)
})

test('the list carries the processes using each plugin and its recent runs', async (t) => {
  const used = { 'plugin.mst-check.v1': [{ key: 'kiem-tra', name: 'Kiểm tra' }] }
  const { call } = await harness(t, { rows: [row()], used })
  const res = await call('/api/admin/plugins', undefined, 'GET')
  assert.equal(res.statusCode, 200)
  assert.equal(res.json<PluginsListResponse>()[0].id, 'mst-check')
  assert.deepEqual(res.json<PluginsListResponse>()[0].usedBy, [{ key: 'kiem-tra', name: 'Kiểm tra' }])
  assert.equal(res.json<PluginsListResponse>()[0].runs[0].outcome, 'done')
})

test('a plugin that needs a newer core is refused and not saved', async (t) => {
  const { call, table, ensured } = await harness(t, { core: '0.1.0' })
  const res = await call('/api/admin/plugins', { manifest: { ...GOOD, minCore: '0.2.0' } })
  assert.equal(res.statusCode, 400)
  assert.equal(res.json<{ message: string }>().message, 'Tiện ích cần PlacetFlow từ 0.2.0')
  assert.equal(table.size + ensured.length, 0)
  assert.equal((await call('/api/admin/plugins', { manifest: { ...GOOD, minCore: '0.1.0' } })).statusCode, 200)
  const pv = await call('/api/admin/plugins/preview', { manifest: { ...GOOD, minCore: '9.0.0' } })
  assert.ok(pv.json<PluginPreviewResponse>().problems.includes('Tiện ích cần PlacetFlow từ 9.0.0'))
})

test('GET /api/version answers the core version to a signed-in user', async (t) => {
  const { call } = await harness(t, { user: NOT_ADMIN })
  const res = await call('/api/version', undefined, 'GET')
  assert.equal(res.statusCode, 200)
  assert.match(res.json<{ version: string }>().version, /^\d+\.\d+\.\d+/)
})

test('a deployment pins the multi-operation contract even across minor upgrades', async (t) => {
  const manifest: PluginManifest = JSON.parse(readFileSync(new URL('./fixtures/training-tools.json', import.meta.url), 'utf8'))
  const rows = [{ id: manifest.id, version: manifest.version, manifest, enabled: true }]
  const used = { 'plugin.training-tools.v1': [{ key: 'placement', name: 'Xếp lớp' }] }
  const { call, table, ensured } = await harness(t, { rows, used })
  const reply = await call('/api/admin/plugins', { manifest: { ...manifest, version: '1.1.0' } })
  assert.equal(reply.statusCode, 409)
  assert.deepEqual(reply.json<{ usedBy: PluginUsedProcess[] }>().usedBy, used['plugin.training-tools.v1'])
  assert.equal(table.get(manifest.id)?.version, '1.0.0')
  assert.deepEqual(ensured, [])
})

test('the list says whether the service of a plugin has asked for work lately; a new install tells how to run it', async (t) => {
  const { observed } = await import('../readiness.ts')
  const { call, app } = await harness(t, { rows: [row()] })
  const connected = async () => (await call('/api/admin/plugins', undefined, 'GET')).json<PluginsListResponse>()[0].connected
  assert.equal(await connected(), false)
  observed(app, row(), undefined)
  assert.equal(await connected(), true)
  const res = await call('/api/admin/plugins', { manifest: { ...GOOD, id: 'khac' } })
  assert.ok(res.json<PluginInstallResponse>().run)
})

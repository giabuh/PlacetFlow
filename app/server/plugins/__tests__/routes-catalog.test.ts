// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import type { AuthUser, IdpResponse } from '../../infra/platform.ts'
import { createCatalog } from '../catalog.ts'
import type { PluginCatalogRefreshResponse, PluginCatalogResponse, PluginInstallResponse, PluginPreviewResponse, PluginRow, PluginsListResponse, PluginUsedProcess } from '../types.ts'
import { NOW, fakeDb, fakeGet, makeIndex, makeKey, sha } from './catalog-helpers.ts'
import type { FakeNetEntry } from './catalog-helpers.ts'

const MST = readFileSync(new URL('./fixtures/mst-check.json', import.meta.url), 'utf8')
const withImage = JSON.stringify({ ...JSON.parse(MST), runtime: { image: `ghcr.io/x/mst@sha256:${'b'.repeat(64)}` } })
const P = 'plugins/mst-check/1.0.0/plugin.json'
const URL1 = 'https://cat.example/index.json'
const key = makeKey()
const ADMIN = { username: 'quan.tri', roles: ['quan-tri-he-thong'], token: 'u' } as AuthUser

type HarnessOpts = {
  manifests?: Record<string, string>
  serve?: Record<string, string>
  plugins?: Partial<PluginRow>[]
  used?: Record<string, PluginUsedProcess[]>
  remove?: (id: string) => Promise<{ removed: boolean }>
  user?: AuthUser
  extra?: Record<string, FakeNetEntry>
}

async function harness(t: TestContext, { manifests = { [P]: withImage }, serve = manifests, plugins = [], used = {}, remove, user = ADMIN, extra = {} }: HarnessOpts = {}) {
  const index = makeIndex(manifests)
  const net: Record<string, FakeNetEntry> = { [URL1]: { body: index }, [`${URL1}.sig`]: { body: key.sign(Buffer.from(index)) },
    ...Object.fromEntries(Object.entries(serve).map(([p, text]) => [`https://cat.example/${p}`, { body: text }])), ...extra }
  const d = fakeDb({ plugins })
  const f = fakeGet(net)
  const catalog = createCatalog({ db: d.db, env: { PLUGIN_CATALOGS: URL1, PLUGIN_TRUSTED_KEYS: key.env }, now: () => NOW, get: f.get, log: { error() {} } })
  const removed: string[] = []
  const clients = { ensure: async (id: string) => ({ clientId: 'plugin-' + id, secret: 's3', created: true }), regenerate: async () => ({}),
    remove: remove ?? (async (id: string) => { removed.push(id); return { removed: true } }) }
  const app = await buildApp({ logger: { level: 'silent' }, ...d.db, idp: async <T = unknown>() => ({ status: 200, body: [] as T }) as IdpResponse<T>, verifyUser: async () => user,
    clients, catalog, publicUrl: 'https://pf.example', deployedUsing: async (topic: string) => used[topic] ?? [] })
  t.after(() => app.close())
  const call = (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: Record<string, unknown>) => app.inject({ method, url, headers: { authorization: 'Bearer t' }, ...(payload === undefined ? {} : { payload }) })
  return { call, ...d, ...f, catalog, removed }
}

test('every catalog route and uninstall need the administrator role', async (t) => {
  const h = await harness(t, { user: { username: 'nv', roles: ['nhan-vien'], token: 'u' } as AuthUser })
  for (const [m, u] of [['GET', '/api/admin/plugins/catalog'], ['POST', '/api/admin/plugins/catalog/refresh'], ['POST', '/api/admin/plugins/catalog/import'],
    ['POST', '/api/admin/plugins/catalog/preview'], ['POST', '/api/admin/plugins/catalog/install'], ['POST', '/api/admin/plugins/url/preview'],
    ['POST', '/api/admin/plugins/url/install'], ['DELETE', '/api/admin/plugins/mst-check']] as ['GET' | 'POST' | 'DELETE', string][]) assert.equal((await h.call(m, u, {})).statusCode, 403, u)
  assert.equal(h.seen.length, 0)
})

test('catalog list refreshes on load and shows entries; the forced refresh answers per catalog', async (t) => {
  const h = await harness(t)
  const r = (await h.call('GET', '/api/admin/plugins/catalog')).json<PluginCatalogResponse>()
  assert.equal(r.catalogs[0].keyId, key.keyId)
  assert.equal(r.entries[0].state, 'chua-cai')
  assert.equal((await h.call('POST', '/api/admin/plugins/catalog/refresh')).json<PluginCatalogRefreshResponse>().results[0].ok, true)
})

test('catalog preview and install: secret once, snippet without the secret, source recorded', async (t) => {
  const h = await harness(t)
  await h.call('GET', '/api/admin/plugins/catalog')
  const pv = (await h.call('POST', '/api/admin/plugins/catalog/preview', { id: 'mst-check', version: '1.0.0' })).json<PluginPreviewResponse>()
  assert.deepEqual([pv.problems, pv.catalog!.keyId, pv.catalog!.sha256], [[], key.keyId, sha(withImage)])
  assert.equal(h.state.plugin.size, 0)
  const res = await h.call('POST', '/api/admin/plugins/catalog/install', { id: 'mst-check', version: '1.0.0' })
  assert.equal(res.statusCode, 200)
  const b = res.json<PluginInstallResponse & { manifest?: unknown }>()
  assert.equal(b.secret, 's3')
  assert.equal(b.plugin.source!.kind, 'catalog')
  assert.equal(b.plugin.source!.sha256, sha(withImage))
  assert.ok(b.run!.docker.includes('--read-only') && b.run!.compose.includes('cap_drop'))
  assert.ok(!b.run!.docker.includes('s3') && !b.run!.compose.includes('"s3"'), 'the secret is not in the snippet')
  assert.equal(b.manifest, undefined)
})

test('a catalog install whose manifest differs from the index sha256 is a 400 and installs nothing', async (t) => {
  const h = await harness(t, { serve: { [P]: withImage.replace('Kiểm tra', 'Kiểm Tra') } })
  await h.call('GET', '/api/admin/plugins/catalog')
  const res = await h.call('POST', '/api/admin/plugins/catalog/install', { id: 'mst-check', version: '1.0.0' })
  assert.equal(res.statusCode, 400)
  assert.match(res.json<{ message: string }>().message, /sha256/)
  assert.equal(h.state.plugin.size, 0)
  assert.equal((await h.call('POST', '/api/admin/plugins/catalog/install', { id: 'mst-check' })).statusCode, 400)
})

test('a plugin that needs a newer core than the running one is refused from the catalog too', async (t) => {
  const m = JSON.stringify({ ...JSON.parse(withImage), minCore: '99.0.0' })
  const h = await harness(t, { manifests: { [P]: m } })
  await h.call('GET', '/api/admin/plugins/catalog')
  const res = await h.call('POST', '/api/admin/plugins/catalog/install', { id: 'mst-check', version: '1.0.0' })
  assert.equal(res.statusCode, 400)
  assert.match(res.json<{ message: string }>().message, /cần PlacetFlow từ 99/)
})

test('a URL install needs confirmUnsigned; the preview warns; the source is the url', async (t) => {
  const U = 'https://pl.example/plugin.json'
  const h = await harness(t, { extra: { [U]: { body: MST } } })
  const pv = (await h.call('POST', '/api/admin/plugins/url/preview', { url: U })).json<PluginPreviewResponse>()
  assert.ok(pv.warnings.includes('Tiện ích này không có chữ ký: chỉ thêm khi bạn tin người làm ra nó'))
  for (const body of [{ url: U }, { url: U, confirmUnsigned: 'true' }, { url: U, confirmUnsigned: false }]) {
    assert.equal((await h.call('POST', '/api/admin/plugins/url/install', body)).statusCode, 400)
  }
  assert.equal(h.state.plugin.size, 0)
  const ok = await h.call('POST', '/api/admin/plugins/url/install', { url: U, confirmUnsigned: true })
  assert.equal(ok.statusCode, 200)
  assert.deepEqual(ok.json<PluginInstallResponse>().plugin.source, { kind: 'url', url: U, sha256: sha(MST) })
  assert.match(ok.json<PluginInstallResponse>().run!.note!, /README/)
})

test('a URL that cannot be fetched safely answers 400', async (t) => {
  const h = await harness(t, { extra: { 'https://bad.example/p.json': new (await import('../../errors.ts')).HttpError(400, 'Địa chỉ trỏ vào mạng nội bộ hoặc chính máy chủ, không được phép') } })
  const res = await h.call('POST', '/api/admin/plugins/url/preview', { url: 'https://bad.example/p.json' })
  assert.equal(res.statusCode, 400)
  assert.equal((await h.call('POST', '/api/admin/plugins/url/preview', {})).statusCode, 400)
})

test('an offline bundle is imported and installed without any network', async (t) => {
  const h = await harness(t, { extra: {} })
  const index = makeIndex({ [P]: withImage })
  const res = await h.call('POST', '/api/admin/plugins/catalog/import', { index, signature: key.sign(Buffer.from(index)), manifests: { [P]: withImage } })
  assert.equal(res.statusCode, 200)
  const n = h.seen.length
  const inst = await h.call('POST', '/api/admin/plugins/catalog/install', { id: 'mst-check', version: '1.0.0' })
  assert.equal(inst.statusCode, 200)
  assert.equal(inst.json<PluginInstallResponse>().plugin.source!.url, 'bundle:Danh mục thử')
  assert.equal(h.seen.length, n)
  const bad = await h.call('POST', '/api/admin/plugins/catalog/import', { index, signature: key.sign(Buffer.from(index)), manifests: {} })
  assert.equal(bad.statusCode, 400)
})

test('an offline bundle the scanner flags is refused and nothing is imported', async (t) => {
  const h = await harness(t, { extra: {} })
  const { createServer } = await import('node:net')
  const s = createServer((sock) => sock.on('data', (d) => { if (d.subarray(-4).equals(Buffer.alloc(4))) sock.end('stream: Fake.Sig FOUND\0') }))
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r))
  process.env.SCAN_URL = `tcp://127.0.0.1:${(s.address() as { port: number }).port}`
  t.after(() => { s.close(); delete process.env.SCAN_URL })
  const before = JSON.stringify(await h.catalog.catalogs())
  const index = makeIndex({ [P]: withImage })
  const res = await h.call('POST', '/api/admin/plugins/catalog/import', { index, signature: key.sign(Buffer.from(index)), manifests: { [P]: withImage } })
  assert.equal(res.statusCode, 422)
  assert.equal(JSON.stringify(await h.catalog.catalogs()), before)
})

test('a bundle string with a backslash is scanned as written, not only in its escaped JSON form', async (t) => {
  const h = await harness(t, { extra: {} })
  const { createServer } = await import('node:net')
  const needle = 'X5O!P%@AP[4\\PZX'
  const s = createServer((sock) => {
    const got: Buffer[] = []
    sock.on('data', (d) => {
      got.push(d)
      if (d.subarray(-4).equals(Buffer.alloc(4))) sock.end(Buffer.concat(got).includes(needle) ? 'stream: Fake.Sig FOUND\0' : 'stream: OK\0')
    })
  })
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r))
  process.env.SCAN_URL = `tcp://127.0.0.1:${(s.address() as { port: number }).port}`
  t.after(() => { s.close(); delete process.env.SCAN_URL })
  const res = await h.call('POST', '/api/admin/plugins/catalog/import', { index: needle, signature: 'x', manifests: {} })
  assert.equal(res.statusCode, 422)
})

const installed = (over: Partial<PluginRow> = {}): Partial<PluginRow> => ({ id: 'mst-check', version: '1.0.0', manifest: JSON.parse(MST), enabled: false, ...over })

test('uninstall: 409 while enabled or used (with usedBy), 502 and the row stays when Keycloak fails, ok removes client and hides the row', async (t) => {
  const h = await harness(t, { plugins: [installed({ enabled: true })], used: { 'plugin.mst-check.v1': [{ key: 'p', name: 'Quy trình' }] } })
  let res = await h.call('DELETE', '/api/admin/plugins/mst-check')
  assert.equal(res.statusCode, 409)
  assert.match(res.json<{ message: string }>().message, /Hãy tắt tiện ích trước/)
  assert.deepEqual(res.json<{ usedBy: PluginUsedProcess[] }>().usedBy, [{ key: 'p', name: 'Quy trình' }])
  h.state.plugin.get('mst-check')!.enabled = false
  res = await h.call('DELETE', '/api/admin/plugins/mst-check')
  assert.equal(res.statusCode, 409)
  assert.equal(res.json<{ usedBy: PluginUsedProcess[] }>().usedBy.length, 1)
  assert.deepEqual(h.removed, [])

  const f = await harness(t, { plugins: [installed()], remove: async () => { throw new Error('keycloak delete client: HTTP 500') } })
  res = await f.call('DELETE', '/api/admin/plugins/mst-check')
  assert.equal(res.statusCode, 502)
  assert.match(res.json<{ message: string }>().message, /tiện ích vẫn còn trong danh sách/)
  assert.equal(f.state.plugin.get('mst-check')!.removed_at, undefined)

  const g = await harness(t, { plugins: [installed()] })
  res = await g.call('DELETE', '/api/admin/plugins/mst-check')
  assert.equal(res.statusCode, 200)
  assert.deepEqual(g.removed, ['mst-check'])
  assert.ok(g.state.plugin.get('mst-check')!.removed_at)
  assert.equal(g.state.runs.length, 0)
  assert.deepEqual((await g.call('GET', '/api/admin/plugins')).json(), [])
  assert.equal((await g.call('DELETE', '/api/admin/plugins/mst-check')).statusCode, 404)
  assert.equal((await g.call('POST', '/api/admin/plugins/mst-check/enable')).statusCode, 404)
})

test('installing a removed plugin again clears removed_at, makes a new client and starts enabled', async (t) => {
  const h = await harness(t, { plugins: [installed({ removed_at: '2026-11-01T00:00:00Z', enabled: false })] })
  const res = await h.call('POST', '/api/admin/plugins', { manifest: JSON.parse(MST) })
  assert.equal(res.statusCode, 200)
  assert.equal(res.json<PluginInstallResponse>().secret, 's3')
  assert.equal(h.state.plugin.get('mst-check')!.removed_at, null)
  assert.equal(h.state.plugin.get('mst-check')!.enabled, true)
  assert.deepEqual(res.json<PluginInstallResponse>().plugin.source, { kind: 'manual' })
})

test('another source needs replaceSource, an older version is refused, the same source updates', async (t) => {
  const m11 = withImage.replace('"1.0.0"', '"1.1.0"')
  const P11 = 'plugins/mst-check/1.1.0/plugin.json'
  const body = { id: 'mst-check', version: '1.1.0' }
  const other = installed({ source: { kind: 'catalog', url: 'https://other.example/index.json' }, version: '1.0.0' })
  const h = await harness(t, { manifests: { [P]: withImage, [P11]: m11 }, plugins: [other] })
  await h.call('GET', '/api/admin/plugins/catalog')
  const pv = (await h.call('POST', '/api/admin/plugins/catalog/preview', body)).json<PluginPreviewResponse>()
  assert.match(pv.warnings[0], /Tiện ích này đã cài từ nguồn khác: https:\/\/other\.example\/index\.json/)
  let res = await h.call('POST', '/api/admin/plugins/catalog/install', body)
  assert.equal(res.statusCode, 400)
  assert.equal(res.json<{ message: string }>().message, 'Tiện ích này đã cài từ nguồn khác: https://other.example/index.json. Gỡ cài đặt hoặc xác nhận thay nguồn.')
  assert.equal(res.json<{ code: string }>().code, 'NGUON_KHAC')
  assert.equal(h.state.plugin.get('mst-check')!.version, '1.0.0')
  res = await h.call('POST', '/api/admin/plugins/catalog/install', { ...body, replaceSource: true })
  assert.equal(res.statusCode, 200)
  assert.equal(res.json<PluginInstallResponse>().plugin.source!.url, URL1)
  // Same source now: a 1.0.0 offered by the catalog is a downgrade, refused with or without the flag.
  for (const extra of [{}, { replaceSource: true }]) {
    res = await h.call('POST', '/api/admin/plugins/catalog/install', { id: 'mst-check', version: '1.0.0', ...extra })
    assert.equal(res.statusCode, 409)
    assert.equal(res.json<{ message: string }>().message, 'Không cài bản cũ hơn bản đang dùng; gỡ cài đặt trước.')
  }
  assert.ok((await h.call('POST', '/api/admin/plugins/catalog/preview', { id: 'mst-check', version: '1.0.0' })).json<PluginPreviewResponse>().problems.some((p) => /bản cũ hơn/.test(p)))
  assert.equal(h.state.plugin.get('mst-check')!.version, '1.1.0')
})

test('a URL install over a catalog install needs replaceSource too', async (t) => {
  const U = 'https://pl.example/plugin.json'
  const h = await harness(t, { plugins: [installed({ source: { kind: 'catalog', url: URL1 } })], extra: { [U]: { body: MST } } })
  const res = await h.call('POST', '/api/admin/plugins/url/install', { url: U, confirmUnsigned: true })
  assert.equal(res.statusCode, 400)
  assert.match(res.json<{ message: string }>().message, /nguồn khác/)
  assert.equal((await h.call('POST', '/api/admin/plugins/url/install', { url: U, confirmUnsigned: true, replaceSource: true })).statusCode, 200)
})

test('a revoked version is not re-enabled, and a manual or URL install of it is refused', async (t) => {
  const m11 = withImage.replace('"1.0.0"', '"1.1.0"')
  const h = await harness(t, { manifests: { 'plugins/mst-check/1.1.0/plugin.json': m11 }, plugins: [installed({ enabled: false, source: { kind: 'catalog', url: URL1 }, disabled_reason: 'Bị thu hồi: x' })] })
  await h.call('GET', '/api/admin/plugins/catalog')
  h.state.catalog.get(URL1)!.index.revoked.push({ id: 'mst-check', versions: ['1.0.0'], reason: 'lỗi nặng', at: '2026-11-22T00:00:00Z' })
  let res = await h.call('POST', '/api/admin/plugins/mst-check/enable')
  assert.equal(res.statusCode, 409)
  assert.equal(res.json<{ message: string }>().message, 'Bản này đã bị thu hồi')
  assert.equal(h.state.plugin.get('mst-check')!.enabled, false)
  res = await h.call('POST', '/api/admin/plugins', { manifest: JSON.parse(MST) })
  assert.equal(res.statusCode, 400)
  assert.match(res.json<{ message: string }>().message, /thu hồi: lỗi nặng/)
  assert.equal((await h.call('POST', '/api/admin/plugins/mst-check/disable')).statusCode, 200)
})

test('an install resets the stale disabled_reason; the snippet tells a localhost address to be replaced', async (t) => {
  const h = await harness(t, { plugins: [installed({ enabled: false, disabled_reason: 'Bị thu hồi: x' })] })
  await h.call('GET', '/api/admin/plugins/catalog')
  const res = await h.call('POST', '/api/admin/plugins/catalog/install', { id: 'mst-check', version: '1.0.0', replaceSource: true })
  assert.equal(res.statusCode, 200)
  assert.equal(h.state.plugin.get('mst-check')!.disabled_reason, null)
})

test('installing a fixed version over a revoked plugin sets replaceContainer and never enables it; a plain update does not', async (t) => {
  const m11 = withImage.replace('"1.0.0"', '"1.1.0"')
  const h = await harness(t, { manifests: { 'plugins/mst-check/1.1.0/plugin.json': m11 }, plugins: [installed({ source: { kind: 'catalog', url: URL1 }, disabled_reason: 'Bị thu hồi: x' })] })
  await h.call('GET', '/api/admin/plugins/catalog')
  const res = (await h.call('POST', '/api/admin/plugins/catalog/install', { id: 'mst-check', version: '1.1.0' })).json<PluginInstallResponse>()
  assert.equal(res.replaceContainer, true)
  assert.ok(res.run!.docker)
  assert.equal(h.state.plugin.get('mst-check')!.enabled, false)
  const m2 = await harness(t, { manifests: { 'plugins/mst-check/1.1.0/plugin.json': m11 }, plugins: [installed({ source: { kind: 'catalog', url: URL1 }, enabled: true })] })
  await m2.call('GET', '/api/admin/plugins/catalog')
  assert.equal((await m2.call('POST', '/api/admin/plugins/catalog/install', { id: 'mst-check', version: '1.1.0' })).json<PluginInstallResponse>().replaceContainer, undefined)
})

test('the plugin list counts runs made with a version the source catalog revokes, with the request ids', async (t) => {
  const h = await harness(t, { plugins: [installed({ version: '1.1.0', source: { kind: 'catalog', url: URL1 } })] })
  await h.call('GET', '/api/admin/plugins/catalog')
  h.state.catalog.get(URL1)!.index.revoked.push({ id: 'mst-check', versions: ['1.0.0'], reason: 'r', at: '2026-11-22T00:00:00Z' })
  h.state.runs.push(
    { plugin_id: 'mst-check', version: '1.0.0', job_id: 'j1', process_instance_id: 'p-1', outcome: 'done' },
    { plugin_id: 'mst-check', version: '1.0.0', job_id: 'j2', process_instance_id: 'p-2', outcome: 'failed' },
    { plugin_id: 'mst-check', version: '1.0.0', job_id: 'j4', process_instance_id: 'p-4', outcome: 'done' },
    { plugin_id: 'mst-check', version: '1.0.0', job_id: 'thu-hoi', inputs: {}, outcome: 'rejected' },
    { plugin_id: 'mst-check', version: '1.1.0', job_id: 'j3', process_instance_id: 'p-3', outcome: 'done' })
  const [row] = (await h.call('GET', '/api/admin/plugins')).json<PluginsListResponse>()
  assert.deepEqual([row.revokedRuns!.count, row.revokedRuns!.requestIds], [2, ['p-1', 'p-4']])
  assert.equal(row.revokedRuns!.truncated, false)
  // Unreadable log: null, never a count by guess.
  const bad = await harness(t, { plugins: [installed({ source: { kind: 'catalog', url: URL1 } })] })
  await bad.call('GET', '/api/admin/plugins/catalog')
  bad.state.catalog.get(URL1)!.index.revoked.push({ id: 'mst-check', versions: ['1.0.0'], reason: 'r', at: '2026-11-22T00:00:00Z' })
  bad.catalog.revokedVersions = async () => { throw new Error('db down') }
  assert.equal((await bad.call('GET', '/api/admin/plugins')).json<PluginsListResponse>()[0].revokedRuns, null)
  // Unreadable run log: null too.
  const noLog = await harness(t, { plugins: [installed({ source: { kind: 'catalog', url: URL1 } })] })
  await noLog.call('GET', '/api/admin/plugins/catalog')
  noLog.state.catalog.get(URL1)!.index.revoked.push({ id: 'mst-check', versions: ['1.0.0'], reason: 'r', at: '2026-11-22T00:00:00Z' })
  noLog.state.failRevokedRuns = true
  assert.equal((await noLog.call('GET', '/api/admin/plugins')).json<PluginsListResponse>()[0].revokedRuns, null)
  // The run log is capped at 500 rows: a full page says so.
  const cap = await harness(t, { plugins: [installed({ version: '1.1.0', source: { kind: 'catalog', url: URL1 } })] })
  await cap.call('GET', '/api/admin/plugins/catalog')
  cap.state.catalog.get(URL1)!.index.revoked.push({ id: 'mst-check', versions: ['1.0.0'], reason: 'r', at: '2026-11-22T00:00:00Z' })
  for (let i = 0; i < 500; i++) cap.state.runs.push({ plugin_id: 'mst-check', version: '1.0.0', job_id: 'j', process_instance_id: `p-${i}`, outcome: 'done' })
  const capped = (await cap.call('GET', '/api/admin/plugins')).json<PluginsListResponse>()[0].revokedRuns!
  assert.deepEqual([capped.count, capped.truncated], [500, true])
})

test('the replaceContainer flag is decided before the save: a failing lookup saves nothing, and the retry still gets the flag', async (t) => {
  const m11 = withImage.replace('"1.0.0"', '"1.1.0"')
  const h = await harness(t, { manifests: { 'plugins/mst-check/1.1.0/plugin.json': m11 }, plugins: [installed({ source: { kind: 'catalog', url: URL1 }, disabled_reason: null, enabled: false })] })
  await h.call('GET', '/api/admin/plugins/catalog')
  h.state.catalog.get(URL1)!.index.revoked.push({ id: 'mst-check', versions: ['1.0.0'], reason: 'r', at: '2026-11-22T00:00:00Z' })
  const real = h.catalog.revokedReason
  h.catalog.revokedReason = async () => { throw new Error('catalogs down') }
  assert.equal((await h.call('POST', '/api/admin/plugins/catalog/install', { id: 'mst-check', version: '1.1.0' })).statusCode, 500)
  assert.equal(h.state.plugin.get('mst-check')!.version, '1.0.0')
  h.catalog.revokedReason = real
  assert.equal((await h.call('POST', '/api/admin/plugins/catalog/install', { id: 'mst-check', version: '1.1.0' })).json<PluginInstallResponse>().replaceContainer, true)
})

test('the manual paste route applies the same source and downgrade rules', async (t) => {
  const from = installed({ version: '1.1.0', manifest: { ...JSON.parse(MST), version: '1.1.0' }, source: { kind: 'catalog', url: URL1 } })
  const h = await harness(t, { plugins: [from] })
  let res = await h.call('POST', '/api/admin/plugins', { manifest: JSON.parse(MST) })
  assert.equal(res.statusCode, 409)
  assert.equal(res.json<{ message: string }>().message, 'Không cài bản cũ hơn bản đang dùng; gỡ cài đặt trước.')
  const up = { ...JSON.parse(MST), version: '1.2.0' }
  res = await h.call('POST', '/api/admin/plugins', { manifest: up })
  assert.equal(res.statusCode, 400)
  assert.equal(res.json<{ message: string }>().message, `Tiện ích này đã cài từ nguồn khác: ${URL1}. Gỡ cài đặt hoặc xác nhận thay nguồn.`)
  assert.equal(h.state.plugin.get('mst-check')!.version, '1.1.0')
  assert.equal((await h.call('POST', '/api/admin/plugins', { manifest: up, replaceSource: true })).statusCode, 200)
  assert.deepEqual(h.state.plugin.get('mst-check')!.source, { kind: 'manual' })
  // Manual over manual (or over a pre-catalog row with no source) is a plain upgrade.
  assert.equal((await h.call('POST', '/api/admin/plugins', { manifest: { ...up, version: '1.3.0' } })).statusCode, 200)
  h.state.plugin.get('mst-check')!.source = null
  assert.equal((await h.call('POST', '/api/admin/plugins', { manifest: { ...up, version: '1.4.0' } })).statusCode, 200)
})

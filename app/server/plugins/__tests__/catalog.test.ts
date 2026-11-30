// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { readFileSync } from 'node:fs'
import { HttpError } from '../../errors.ts'
import { MAX_BUNDLE, createCatalog, guardedGet } from '../catalog.ts'
import type { CatalogRevocation, GuardedLookupFn, GuardedRequestFn, GuardedRequestHandle, PluginCatalogService, PluginManifest, PluginRow, PluginSource } from '../types.ts'
import { NOW, fakeDb, fakeGet, makeIndex, makeKey, sha } from './catalog-helpers.ts'
import type { FakeNetEntry, FakeNetMap } from './catalog-helpers.ts'

const MST = readFileSync(new URL('./fixtures/mst-check.json', import.meta.url), 'utf8')
const P = 'plugins/mst-check/1.0.0/plugin.json'
const URL1 = 'https://cat.example/index.json'
const key = makeKey()
const signed = (indexText: string, k = key): Record<string, FakeNetEntry> => ({ [URL1]: { body: indexText, etag: 'e1' }, [`${URL1}.sig`]: { body: k.sign(Buffer.from(indexText)) } })
const FROM: PluginSource = { kind: 'catalog', url: URL1 }
const setup = ({ plugins, net, env = {} }: { plugins?: Partial<PluginRow>[]; net?: FakeNetMap; env?: NodeJS.ProcessEnv } = {}) => {
  const d = fakeDb({ plugins })
  const f = fakeGet(net)
  const log = { error() {} }
  const cat = createCatalog({ db: d.db, env: { PLUGIN_CATALOGS: URL1, PLUGIN_TRUSTED_KEYS: key.env, ...env }, now: () => NOW, get: f.get, log })
  return { ...d, ...f, cat }
}
const rejects = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e: Error) => (e instanceof HttpError || /./.test(e.message)) && re.test(e.message))
const refreshErr = async (cat: PluginCatalogService) => (await cat.refresh(URL1)).error!

test('a good signed index is stored and listed with its states', async () => {
  const s = setup({ net: signed(makeIndex({ [P]: MST })) })
  assert.deepEqual(await s.cat.refresh(URL1), { url: URL1, ok: true })
  assert.equal(s.state.catalog.get(URL1)!.key_id, key.keyId)
  const [e] = await s.cat.entries()
  assert.equal(e.state, 'chua-cai')
  assert.equal((await s.cat.catalogs())[0].error, null)
})

test('entries: the installed version revoked by its own catalog shows bi-thu-hoi though the index no longer lists it; another catalog never applies', async () => {
  const m2 = MST.replace('"1.0.0"', '"1.1.0"')
  const idx = makeIndex({ 'plugins/mst-check/1.1.0/plugin.json': m2 }, { revoked: [{ id: 'mst-check', versions: ['1.0.0'], reason: 'lộ dữ liệu', at: '2026-11-22T00:00:00Z' }] })
  const own = setup({ net: signed(idx), plugins: [{ id: 'mst-check', version: '1.0.0', manifest: JSON.parse(MST), enabled: false, source: FROM }] })
  await own.cat.refresh(URL1)
  const list = await own.cat.entries()
  assert.deepEqual(list.map((e) => [e.version, e.state]).sort(), [['1.0.0', 'bi-thu-hoi'], ['1.1.0', 'co-ban-moi']])
  assert.equal(list.find((e) => e.version === '1.0.0')!.reason, 'lộ dữ liệu')
  assert.deepEqual(await own.cat.revokedVersions('mst-check', URL1), ['1.0.0'])
  assert.deepEqual(await own.cat.revokedVersions('mst-check', 'bundle:x'), [])
  const other = setup({ net: signed(idx), plugins: [{ id: 'mst-check', version: '1.0.0', manifest: JSON.parse(MST), enabled: false, source: { kind: 'catalog', url: 'https://other.example/index.json' } }] })
  await other.cat.refresh(URL1)
  assert.deepEqual((await other.cat.entries()).map((e) => e.state), ['nguon-khac'])
})

test('an expired index still labels the installed revoked version and blocks enabling it, but offers nothing to install', async () => {
  const m2 = MST.replace('"1.0.0"', '"1.1.0"')
  const idx = makeIndex({ 'plugins/mst-check/1.1.0/plugin.json': m2 }, { revoked: [{ id: 'mst-check', versions: ['1.0.0'], reason: 'lộ', at: '2026-11-22T00:00:00Z' }] })
  const s = setup({ net: signed(idx), plugins: [{ id: 'mst-check', version: '1.0.0', manifest: JSON.parse(MST), enabled: false, source: FROM }] })
  await s.cat.refresh(URL1)
  s.state.catalog.get(URL1)!.index.expires = '2026-01-01T00:00:00Z'
  assert.deepEqual((await s.cat.entries()).map((e) => [e.version, e.state]), [['1.0.0', 'bi-thu-hoi']])
  assert.equal(await s.cat.revokedReason('mst-check', '1.0.0', URL1), 'lộ')
})

test('entries: installed same version, newer version, revoked version', async () => {
  const m2 = MST.replace('"1.0.0"', '"1.1.0"')
  // A revoked version is not listed as an entry by a valid index, so its state shows on an older index copy that still lists it.
  const idx = makeIndex({ [P]: MST })
  const s = setup({ net: signed(idx), plugins: [{ id: 'mst-check', version: '1.0.0', manifest: JSON.parse(MST), enabled: false, source: FROM }] })
  await s.cat.refresh(URL1)
  assert.equal((await s.cat.entries())[0].state, 'da-cai')
  s.state.catalog.get(URL1)!.index.revoked.push({ id: 'mst-check', versions: ['1.0.0'], reason: 'lỗi', at: '2026-11-22T00:00:00Z' })
  const hit = (await s.cat.entries())[0]
  assert.deepEqual([hit.state, hit.reason], ['bi-thu-hoi', 'lỗi'])
  const idx2 = makeIndex({ [P]: MST, 'plugins/mst-check/1.1.0/plugin.json': m2 }, { generatedAt: '2026-11-22T01:00:00Z' })
  const s2 = setup({ net: signed(idx2), plugins: [{ id: 'mst-check', version: '1.0.0', manifest: JSON.parse(MST), enabled: false, source: FROM }] })
  await s2.cat.refresh(URL1)
  assert.equal((await s2.cat.entries()).find((e) => e.version === '1.1.0')!.state, 'co-ban-moi')
})

test('an expired index is refused', async () => {
  const s = setup({ net: signed(makeIndex({ [P]: MST }, { generatedAt: '2026-10-01T00:00:00Z', expires: '2026-11-01T00:00:00Z' })) })
  assert.match(await refreshErr(s.cat), /hết hạn/)
  assert.equal(s.state.catalog.size, 0)
})

test('an index older than the stored one is refused and the stored one kept', async () => {
  const s = setup({ net: signed(makeIndex({ [P]: MST }, { generatedAt: '2026-11-22T00:00:00Z' })) })
  await s.cat.refresh(URL1)
  const older = signed(makeIndex({ [P]: MST }, { generatedAt: '2026-11-10T00:00:00Z' }))
  const s2 = createCatalog({ db: s.db, env: { PLUGIN_CATALOGS: URL1, PLUGIN_TRUSTED_KEYS: key.env }, now: () => NOW, get: fakeGet({ ...older, [URL1]: { body: (older[URL1] as { body: string }).body } }).get, log: { error() {} } })
  assert.match((await s2.refresh(URL1)).error!, /cũ hơn/)
  assert.equal(s.state.catalog.get(URL1)!.generated_at, '2026-11-22T00:00:00Z')
  assert.match(s.state.catalog.get(URL1)!.error!, /cũ hơn/)
})

test('304 keeps the stored copy and sends If-None-Match', async () => {
  const s = setup({ net: signed(makeIndex({ [P]: MST })) })
  await s.cat.refresh(URL1)
  const f = fakeGet((url, o) => (url === URL1 && o.etag === 'e1' ? { status: 304 } : null))
  const cat = createCatalog({ db: s.db, env: { PLUGIN_CATALOGS: URL1, PLUGIN_TRUSTED_KEYS: key.env }, now: () => NOW, get: f.get, log: { error() {} } })
  assert.equal((await cat.refresh(URL1)).ok, true)
  assert.equal(f.seen[0].etag, 'e1')
  assert.equal(f.seen.length, 1)
  assert.equal((await cat.entries()).length, 1)
})

test('an unknown key and a tampered byte are refused', async () => {
  const other = makeKey()
  const idx = makeIndex({ [P]: MST })
  assert.match(await refreshErr(setup({ net: signed(idx, other) }).cat), /chưa được tin cậy/)
  const net = signed(idx)
  net[URL1] = { body: idx.replace('Danh mục thử', 'Danh mục thủ') }
  const s = setup({ net })
  assert.match(await refreshErr(s.cat), /Chữ ký danh mục không hợp lệ/)
  assert.equal(s.state.catalog.size, 0)
  assert.match(await refreshErr(setup({ net: signed(idx), env: { PLUGIN_TRUSTED_KEYS: '' } }).cat), /PLUGIN_TRUSTED_KEYS/)
})

test('a failed refresh keeps the last good copy and records the error', async () => {
  const s = setup({ net: signed(makeIndex({ [P]: MST })) })
  await s.cat.refresh(URL1)
  const cat = createCatalog({ db: s.db, env: { PLUGIN_CATALOGS: URL1, PLUGIN_TRUSTED_KEYS: key.env }, now: () => NOW, get: async () => { throw new HttpError(400, 'Máy chủ trả mã 500') }, log: { error() {} } })
  assert.equal((await cat.refresh(URL1)).ok, false)
  assert.equal((await cat.entries()).length, 1)
  assert.equal((await cat.catalogs())[0].error, 'Máy chủ trả mã 500')
})

test('page-load refresh is throttled to once per 10 minutes, forced refresh is not', async () => {
  const s = setup({ net: signed(makeIndex({ [P]: MST })) })
  await s.cat.refreshAll()
  const n = s.seen.length
  await s.cat.refreshAll()
  assert.equal(s.seen.length, n)
  await s.cat.refreshAll({ force: true })
  assert.ok(s.seen.length > n)
})

test('revocation of an enabled installed version disables it with the reason and logs a rejected run; others are untouched', async () => {
  const idx = makeIndex({ 'plugins/mst-check/1.1.0/plugin.json': MST.replace('"1.0.0"', '"1.1.0"') }, { revoked: [{ id: 'mst-check', versions: ['1.0.0'], reason: 'lộ dữ liệu', at: '2026-11-22T00:00:00Z' }] })
  const s = setup({ net: signed(idx), plugins: [
    { id: 'mst-check', version: '1.0.0', manifest: JSON.parse(MST), enabled: true, source: FROM },
    { id: 'other', version: '1.0.0', manifest: {} as PluginManifest, enabled: true },
    { id: 'mst-check2', version: '1.0.0', manifest: {} as PluginManifest, enabled: false }] })
  await s.cat.refresh(URL1)
  assert.equal(s.state.plugin.get('mst-check')!.enabled, false)
  assert.equal(s.state.plugin.get('mst-check')!.disabled_reason, 'Bị thu hồi: lộ dữ liệu')
  assert.equal(s.state.plugin.get('other')!.enabled, true)
  assert.deepEqual(s.state.runs.map((r) => [r.plugin_id, r.outcome, r.message]), [['mst-check', 'rejected', 'Bị thu hồi: lộ dữ liệu']])
})

test('a catalog taken out of PLUGIN_CATALOGS is hidden but its stored copy stays, so re-adding it keeps the rollback baseline', async () => {
  const s = setup({ net: signed(makeIndex({ [P]: MST })) })
  await s.cat.refresh(URL1)
  const cat = createCatalog({ db: s.db, env: { PLUGIN_CATALOGS: '', PLUGIN_TRUSTED_KEYS: key.env }, now: () => NOW, get: s.get, log: { error() {} } })
  assert.deepEqual(await cat.entries(), [])
  await cat.refreshAll({ force: true })
  assert.equal(s.state.catalog.size, 1)
  assert.ok(!s.state.calls.some((c) => c.startsWith('DELETE')))
  const back = signed(makeIndex({ [P]: MST }, { generatedAt: '2026-11-10T00:00:00Z' }))
  const again = createCatalog({ db: s.db, env: { PLUGIN_CATALOGS: URL1, PLUGIN_TRUSTED_KEYS: key.env }, now: () => NOW, get: fakeGet(back).get, log: { error() {} } })
  assert.match((await again.refresh(URL1)).error!, /cũ hơn/)
})

test('an installed id is updated only from its own source: other source, older version', async () => {
  const m2 = MST.replace('"1.0.0"', '"1.1.0"')
  const idx = makeIndex({ [P]: MST, 'plugins/mst-check/1.1.0/plugin.json': m2 })
  const states = async (source: PluginSource, version = '1.1.0') => {
    const s = setup({ net: signed(idx), plugins: [{ id: 'mst-check', version, manifest: {} as PluginManifest, enabled: false, source }] })
    await s.cat.refresh(URL1)
    return Object.fromEntries((await s.cat.entries()).map((e) => [e.version, [e.state, e.installedSource]]))
  }
  assert.deepEqual(await states(FROM), { '1.0.0': ['cu-hon', URL1], '1.1.0': ['da-cai', URL1] })
  assert.deepEqual(await states({ kind: 'catalog', url: 'https://other.example/index.json' }), { '1.0.0': ['nguon-khac', 'https://other.example/index.json'], '1.1.0': ['nguon-khac', 'https://other.example/index.json'] })
  assert.equal((await states({ kind: 'manual' }))['1.1.0'][0], 'nguon-khac')
  assert.equal((await states(FROM, '1.0.0'))['1.1.0'][0], 'co-ban-moi')
})

test('a stored copy whose key left PLUGIN_TRUSTED_KEYS is listed with an error, never used, and never confirmed by 304', async () => {
  const s = setup({ net: signed(makeIndex({ [P]: MST })) })
  await s.cat.refresh(URL1)
  const other = makeKey()
  const f = fakeGet((url, o) => (url === URL1 ? (o.etag ? { status: 304 } : { body: 'x' }) : null))
  const cat = createCatalog({ db: s.db, env: { PLUGIN_CATALOGS: URL1, PLUGIN_TRUSTED_KEYS: other.env }, now: () => NOW, get: f.get, log: { error() {} } })
  assert.deepEqual(await cat.entries(), [])
  await assert.rejects(cat.manifestFor('mst-check', '1.0.0'), /Không tìm thấy/)
  assert.match((await cat.catalogs())[0].error!, /không còn trong PLUGIN_TRUSTED_KEYS/)
  assert.equal((await cat.refresh(URL1)).ok, false)
  assert.equal(f.seen[0].etag, null, 'no If-None-Match for an untrusted copy')
  assert.equal(await cat.revokedReason('mst-check', '1.0.0'), null)
})

test('revocation reaches only plugins installed from that catalog; revokedReason scopes by source', async () => {
  const idx = makeIndex({ 'plugins/mst-check/1.1.0/plugin.json': MST.replace('"1.0.0"', '"1.1.0"') }, { revoked: [{ id: 'mst-check', versions: ['1.0.0'], reason: 'r', at: '2026-11-22T00:00:00Z' }] })
  for (const source of [{ kind: 'manual' }, { kind: 'url', url: 'https://x.example/p.json' }, { kind: 'catalog', url: 'https://other.example/index.json' }] as PluginSource[]) {
    const s = setup({ net: signed(idx), plugins: [{ id: 'mst-check', version: '1.0.0', manifest: {} as PluginManifest, enabled: true, source }] })
    await s.cat.refresh(URL1)
    assert.equal(s.state.plugin.get('mst-check')!.enabled, true, source.kind)
  }
  const s = setup({ net: signed(idx) })
  await s.cat.refresh(URL1)
  assert.equal(await s.cat.revokedReason('mst-check', '1.0.0'), 'r')
  assert.equal(await s.cat.revokedReason('mst-check', '1.0.0', URL1), 'r')
  assert.equal(await s.cat.revokedReason('mst-check', '1.0.0', 'bundle:x'), null)
  assert.equal(await s.cat.revokedReason('mst-check', '1.1.0'), null)
})

test('an index dated more than 24 h ahead is refused; a bundle name is replaced only by the same key', async () => {
  assert.match(await refreshErr(setup({ net: signed(makeIndex({ [P]: MST }, { generatedAt: '2026-11-25T00:00:00Z', expires: '2027-11-25T00:00:00Z' })) }).cat), /tương lai/)
  const s = setup({ net: {} })
  await s.cat.importBundle(bundleOf({ [P]: MST }))
  await s.cat.importBundle(bundleOf({ [P]: MST }, {}, { generatedAt: '2026-11-22T01:00:00Z' }))
  const k2 = makeKey()
  const cat2 = createCatalog({ db: s.db, env: { PLUGIN_TRUSTED_KEYS: `${key.env},${k2.env}` }, now: () => NOW, get: s.get, log: { error() {} } })
  const index = makeIndex({ [P]: MST }, { generatedAt: '2026-11-22T02:00:00Z' })
  await rejects(cat2.importBundle({ index, signature: k2.sign(Buffer.from(index)), manifests: { [P]: MST } }), /khoá ký khác/)
})

test('concurrent refreshes of one catalog share one fetch', async () => {
  const s = setup({ net: signed(makeIndex({ [P]: MST })) })
  await Promise.all([s.cat.refresh(URL1), s.cat.refresh(URL1), s.cat.refresh(URL1)])
  assert.equal(s.seen.filter((x) => x.url === URL1).length, 1)
})

test('manifestFor: fetches the manifest relative to the index, holds it to sha256, refuses a revoked version', async () => {
  const idx = makeIndex({ [P]: MST })
  const net = { ...signed(idx), 'https://cat.example/plugins/mst-check/1.0.0/plugin.json': { body: MST } }
  const s = setup({ net })
  await s.cat.refresh(URL1)
  const m = await s.cat.manifestFor('mst-check', '1.0.0')
  assert.equal((m.json as { id: string }).id, 'mst-check')
  assert.equal(m.source.kind, 'catalog')
  assert.equal(m.source.sha256, sha(MST))
  await rejects(s.cat.manifestFor('mst-check', '9.9.9'), /Không tìm thấy/)
  const bad = setup({ net: { ...net, 'https://cat.example/plugins/mst-check/1.0.0/plugin.json': { body: MST.replace('Kiểm tra', 'Kiểm Tra') } } })
  await bad.cat.refresh(URL1)
  await rejects(bad.cat.manifestFor('mst-check', '1.0.0'), /sha256 của bản kê khai không khớp/)
  const rev = setup({ net: signed(idx) })
  await rev.cat.refresh(URL1)
  rev.state.catalog.get(URL1)!.index.revoked.push({ id: 'mst-check', versions: ['1.0.0'], reason: 'x', at: '2026-11-22T00:00:00Z' })
  await rejects(rev.cat.manifestFor('mst-check', '1.0.0'), /thu hồi/)
})

test('manifest references that escape the index directory or the origin are never fetched', async () => {
  for (const ref of ['../x.json', '%2e%2e/x.json', ' a/x.json', 'a\tb/x.json', '/etc/x.json', 'http://evil.example/x.json']) {
    const idx = makeIndex({ [P]: MST }).replace(P, ref)
    const s = setup({ net: signed(idx) })
    const r = await s.cat.refresh(URL1)
    if (!r.ok) continue // refused by the index validator already
    await rejects(s.cat.manifestFor('mst-check', '1.0.0'), /không hợp lệ/)
    assert.equal(s.seen.filter((x) => !x.url.startsWith(URL1)).length, 0, ref)
  }
})

// ---- offline bundle
const bundleOf = (manifests: Record<string, string>, over: Record<string, unknown> = {}, idxOpts?: { generatedAt?: string; expires?: string; revoked?: CatalogRevocation[]; name?: string }) => {
  const index = makeIndex(manifests, idxOpts)
  return { index, signature: key.sign(Buffer.from(index)), manifests, ...over }
}

test('a bundle is verified, stored under bundle:<name>, and installs from its own manifests', async () => {
  const s = setup({ net: {} })
  const r = await s.cat.importBundle(bundleOf({ [P]: MST }))
  assert.equal(r.url, 'bundle:Danh mục thử')
  assert.equal(r.keyId, key.keyId)
  assert.equal((await s.cat.entries()).length, 1)
  assert.equal((await s.cat.manifestFor('mst-check', '1.0.0')).source.url, 'bundle:Danh mục thử')
  assert.equal(s.seen.length, 0)
})

test('a bundle with a missing manifest, a wrong sha256, a bad signature, over 4 MB or malformed is refused', async () => {
  const s = setup({ net: {} })
  await rejects(s.cat.importBundle(bundleOf({ [P]: MST }, { manifests: {} })), /thiếu bản kê khai/)
  await rejects(s.cat.importBundle(bundleOf({ [P]: MST }, { manifests: { [P]: MST + ' ' } })), /sha256/)
  await rejects(s.cat.importBundle(bundleOf({ [P]: MST }, { signature: makeKey().sign(Buffer.from('x')) })), /chưa được tin cậy/)
  await rejects(s.cat.importBundle(bundleOf({ [P]: MST }, { manifests: { [P]: MST, big: 'x'.repeat(MAX_BUNDLE) } })), /4 MB/)
  await rejects(s.cat.importBundle({ index: 1 }), /index, signature và manifests/)
  await rejects(s.cat.importBundle(bundleOf({ [P]: MST }, {}, { generatedAt: '2025-10-01T00:00:00Z', expires: '2026-01-01T00:00:00Z' })), /hết hạn/)
  assert.equal(s.state.catalog.size, 0)
})

test('importing a bundle applies its revocations', async () => {
  const s = setup({ net: {}, plugins: [{ id: 'mst-check', version: '1.0.0', manifest: JSON.parse(MST), enabled: true, source: { kind: 'catalog', url: 'bundle:Danh mục thử' } }] })
  await s.cat.importBundle(bundleOf({ 'plugins/mst-check/1.1.0/plugin.json': MST.replace('"1.0.0"', '"1.1.0"') }, {}, { revoked: [{ id: 'mst-check', versions: ['1.0.0'], reason: 'r', at: '2026-11-22T00:00:00Z' }] }))
  assert.equal(s.state.plugin.get('mst-check')!.enabled, false)
})

// ---- guarded fetch
function server(status: number, body = '', headers: { etag?: string } = {}) {
  const seen: Array<{ url: string; opts: { method: string; headers: Record<string, string>; lookup: unknown; signal: AbortSignal } }> = []
  const request: GuardedRequestFn = (url, opts, cb) => {
    seen.push({ url: String(url), opts })
    const req = new EventEmitter() as EventEmitter & GuardedRequestHandle
    req.destroy = () => {}
    req.end = () => setImmediate(() => cb(Object.assign(Readable.from([Buffer.from(body)]), { statusCode: status, headers })))
    return req
  }
  return { seen, request }
}
const refused = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e) => e instanceof HttpError && re.test(e.message))

test('guardedGet: https only, http only for a listed host, private literal addresses refused', async () => {
  const ok = server(200, 'hi', { etag: '"a"' })
  const r = await guardedGet('https://a.example/x', { max: 100, request: ok.request })
  assert.equal(r.body!.toString(), 'hi')
  assert.equal(r.etag, '"a"')
  assert.equal(typeof ok.seen[0].opts.lookup, 'function')
  await refused(guardedGet('http://a.example/x', { max: 100, request: ok.request }), /HTTPS/)
  await refused(guardedGet('http://a.example/x', { max: 100, request: ok.request, httpHosts: ['b.example'] }), /HTTPS/)
  assert.equal((await guardedGet('http://mirror.lan/x', { max: 100, request: ok.request, httpHosts: ['mirror.lan'] })).body!.toString(), 'hi')
  for (const u of ['https://127.0.0.1/x', 'https://10.0.0.5/x', 'https://[::1]/x', 'https://169.254.169.254/x']) await refused(guardedGet(u, { max: 100, request: ok.request }), /mạng nội bộ/)
  await refused(guardedGet('không phải link', { max: 100 }), /không hợp lệ/)
})

test('guardedGet: a name that resolves to a private address is refused at connect time', async () => {
  const lookup: GuardedLookupFn = (host, o, cb) => cb(null, [{ address: '10.1.2.3', family: 4 }])
  const request: GuardedRequestFn = (url, opts, cb) => {
    const req = new EventEmitter() as EventEmitter & GuardedRequestHandle
    req.destroy = () => {}
    req.end = () => (opts.lookup as (h: string, o: Record<string, unknown>, cb: (err: unknown) => void) => void)('a.example', {}, (err) => setImmediate(() => req.emit('error', err)))
    return req
  }
  await refused(guardedGet('https://a.example/x', { max: 100, request, lookup }), /mạng nội bộ/)
})

test('guardedGet: redirect, other statuses, oversize and timeout are refused; 304 only with an etag', async () => {
  await refused(guardedGet('https://a.example/x', { max: 100, request: server(302).request }), /chuyển hướng/)
  await refused(guardedGet('https://a.example/x', { max: 100, request: server(500).request }), /mã 500/)
  await refused(guardedGet('https://a.example/x', { max: 10, request: server(200, 'x'.repeat(11)).request }), /lớn hơn/)
  await refused(guardedGet('https://a.example/x', { max: 100, request: server(304).request }), /chuyển hướng/)
  assert.equal((await guardedGet('https://a.example/x', { max: 100, etag: 'e', request: server(304).request })).status, 304)
  const slow: GuardedRequestFn = () => { const req = new EventEmitter() as EventEmitter & GuardedRequestHandle; req.destroy = () => {}; req.end = () => setImmediate(() => req.emit('error', Object.assign(new Error('t'), { name: 'TimeoutError' }))); return req }
  await refused(guardedGet('https://a.example/x', { max: 100, request: slow }), /10 giây/)
})

test('guardedGet: a listed host may use http on the LAN ranges only; loopback, link-local and metadata stay blocked for it', async () => {
  const via = (address: string): GuardedLookupFn => (host, o, cb) => cb(null, [{ address, family: address.includes(':') ? 6 : 4 }])
  const get = (url: string, address: string, httpHosts = ['mirror.lan']) => guardedGet(url, { max: 100, httpHosts, lookup: via(address), request: lookupRequest })
  // The fake request resolves the name through the lookup the way a socket would.
  function lookupRequest(url: URL, opts: { lookup: unknown }, cb: Parameters<GuardedRequestFn>[2]): GuardedRequestHandle {
    const req = new EventEmitter() as EventEmitter & GuardedRequestHandle
    req.destroy = () => {}
    req.end = () => (opts.lookup as (h: string, o: Record<string, unknown>, cb: (err: unknown) => void) => void)(new URL(url).hostname, {}, (err) => (err ? setImmediate(() => req.emit('error', err)) : setImmediate(() => cb(Object.assign(Readable.from([Buffer.from('ok')]), { statusCode: 200, headers: {} })))))
    return req
  }
  for (const ip of ['10.1.2.3', '172.20.0.5', '192.168.1.9', 'fd00::5']) assert.equal((await get('http://mirror.lan/x', ip)).body!.toString(), 'ok', ip)
  assert.equal((await get('https://mirror.lan/x', '192.168.1.9')).body!.toString(), 'ok')
  assert.equal((await get('https://mirror.lan/x', '93.184.216.34')).body!.toString(), 'ok')
  for (const ip of ['127.0.0.1', '169.254.169.254', '0.0.0.0', 'fe80::1', '::1', '224.0.0.1', '100.64.0.1', '::ffff:127.0.0.1', 'fd00:ec2::254']) await refused(get('http://mirror.lan/x', ip), /mạng nội bộ/)
  await refused(get('https://other.example/x', '10.1.2.3'), /mạng nội bộ/)
  await refused(get('http://other.example/x', '93.184.216.34'), /HTTPS/)
  await refused(guardedGet('http://[fd00:ec2::254]/x', { max: 100, httpHosts: ['[fd00:ec2::254]', 'fd00:ec2::254'] }), /mạng nội bộ/)
  await refused(guardedGet('http://127.0.0.1/x', { max: 100, httpHosts: ['127.0.0.1'] }), /mạng nội bộ/)
  await refused(guardedGet('http://169.254.169.254/x', { max: 100, httpHosts: ['169.254.169.254'] }), /mạng nội bộ/)
  assert.ok((await guardedGet('http://192.168.1.5/x', { max: 100, httpHosts: ['192.168.1.5'], request: server(200, 'ok').request })).body)
})

test('a bundle name signed by another key replaces the stored one only when the stored key is no longer trusted (rotation)', async () => {
  const s = setup({ net: {} })
  await s.cat.importBundle(bundleOf({ [P]: MST }))
  const k2 = makeKey()
  const index = makeIndex({ [P]: MST }, { generatedAt: '2026-11-22T02:00:00Z' })
  const rotated = createCatalog({ db: s.db, env: { PLUGIN_TRUSTED_KEYS: k2.env }, now: () => NOW, get: s.get, log: { error() {} } })
  const r = await rotated.importBundle({ index, signature: k2.sign(Buffer.from(index)), manifests: { [P]: MST } })
  assert.equal(r.keyId, k2.keyId)
  assert.equal(s.state.catalog.get('bundle:Danh mục thử')!.key_id, k2.keyId)
})

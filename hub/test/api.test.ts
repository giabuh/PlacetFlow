// SPDX-License-Identifier: Apache-2.0
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import { parseIndex } from '../../app/server/plugins/catalog-index.ts'
import { parseTrustedKeys, verifyIndex } from '../../app/server/plugins/signing.ts'
import type { CatalogIndex } from '../../app/server/plugins/types.ts'
import { makeEnv, login, call, mstText, repoPackFiles } from './helpers.ts'
import * as q from '../src/worker/db.ts'
import type { HubEnv, ItemSummary, MyEntry, PackDetailResponse, PluginDetailResponse, ReviewQueueResponse, TrustResponse, UploadCheckResponse, UploadResponse } from '../src/worker/types.ts'

type ErrBody = { message: string; problems?: string[] }

async function approvedPlugin() {
  const env = await makeEnv()
  const author = await login(env, 1, 'tacgia'), boss = await login(env, 9, 'duytri')
  const up = await call<UploadResponse>(env, 'POST', '/api/upload', { cookie: author, body: { kind: 'plugin', manifest: mstText, tags: ['kiem-tra-du-lieu'] } })
  assert.equal(up.status, 201)
  const ok = await call(env, 'POST', `/api/review/${up.json.id}/approve`, { cookie: boss, body: {} })
  assert.equal(ok.status, 200)
  return { env, author, boss, id: up.json.id }
}
const verifyWithHubKey = async (env: HubEnv) => {
  const trust = (await call<TrustResponse>(env, 'GET', '/api/trust')).json
  const idx = await call(env, 'GET', '/catalog/index.json'), sig = await call(env, 'GET', '/catalog/index.json.sig')
  verifyIndex(Buffer.from(idx.text, 'utf8'), sig.text, parseTrustedKeys(`${trust.keyId}:${trust.publicKey}`))
  return { idx, index: JSON.parse(idx.text) as CatalogIndex }
}
const packBody = (over: Record<string, unknown> = {}) => ({ kind: 'pack', slug: 'doanh-nghiep-thuong-mai', version: '1.0.0', tags: ['ke-toan'], files: repoPackFiles(), ...over })
async function approvedPack(over?: Record<string, unknown>) {
  const env = await makeEnv()
  const author = await login(env, 1, 'tacgia'), boss = await login(env, 9, 'duytri')
  const up = await call<UploadResponse>(env, 'POST', '/api/upload', { cookie: author, body: packBody(over) })
  assert.equal(up.status, 201, up.text)
  assert.equal((await call(env, 'POST', `/api/review/${up.json.id}/approve`, { cookie: boss, body: {} })).status, 200)
  return { env, author, boss, id: up.json.id }
}

test('1: check, upload, and a duplicate version is refused', async () => {
  const env = await makeEnv(), author = await login(env, 1, 'tacgia')
  const body = { kind: 'plugin', manifest: mstText, tags: ['kiem-tra-du-lieu'] }
  const chk = await call<UploadCheckResponse>(env, 'POST', '/api/upload/check', { cookie: author, body })
  assert.equal(chk.json.ok, true)
  assert.equal(chk.json.warnings.length, 1)
  assert.equal((await call(env, 'POST', '/api/upload', { cookie: author, body })).status, 201)
  const again = await call<ErrBody>(env, 'POST', '/api/upload', { cookie: author, body })
  assert.equal(again.status, 400)
  assert.match(again.json.message, /đã có/)
})

test('2: another user cannot upload under a taken name', async () => {
  const env = await makeEnv(), a = await login(env, 1, 'tacgia'), b = await login(env, 2, 'nguoikhac')
  await call(env, 'POST', '/api/upload', { cookie: a, body: { kind: 'plugin', manifest: mstText, tags: ['khac'] } })
  const m = mstText.replace('"1.0.0"', '"1.0.1"')
  const r = await call<ErrBody>(env, 'POST', '/api/upload', { cookie: b, body: { kind: 'plugin', manifest: m, tags: ['khac'] } })
  assert.equal(r.status, 400)
  assert.match(r.json.message, /thuộc về người khác/)
})

test('3: review is for maintainers, upload needs a session', async () => {
  const env = await makeEnv(), a = await login(env, 1, 'tacgia')
  assert.equal((await call(env, 'GET', '/api/review', { cookie: a })).status, 403)
  assert.equal((await call(env, 'POST', '/api/upload', { body: { kind: 'plugin', manifest: mstText, tags: ['khac'] } })).status, 401)
})

test('4: an approved plugin is served in a catalog the core parses and verifies, byte for byte', async () => {
  const { env } = await approvedPlugin()
  const { idx, index } = await verifyWithHubKey(env)
  assert.deepEqual(parseIndex(Buffer.from(idx.text, 'utf8')).problems, [])
  const man = await call(env, 'GET', '/catalog/' + index.plugins[0].manifest)
  assert.equal(man.text, mstText)
  const again = await call(env, 'GET', '/catalog/index.json', { headers: { 'if-none-match': idx.headers.get('etag')! } })
  assert.equal(again.status, 304)
})

test('5: search finds the plugin without marks, and the kind filter excludes it', async () => {
  const { env } = await approvedPlugin()
  const hit = await call<ItemSummary[]>(env, 'GET', '/api/items?q=ma so thue')
  assert.equal(hit.json.length, 1)
  assert.deepEqual([hit.json[0].kind, hit.json[0].slug, hit.json[0].author], ['plugin', 'mst-check', 'tacgia'])
  assert.equal((await call<ItemSummary[]>(env, 'GET', '/api/items?q=ma so thue&kind=pack')).json.length, 0)
})

test('6: a pack shows its graphs and downloads as a zip equal to the upload', async () => {
  const { env } = await approvedPack()
  const d = await call<PackDetailResponse>(env, 'GET', '/api/items/pack/doanh-nghiep-thuong-mai')
  assert.equal(d.json.graphs!.length, 3)
  const dl = await call(env, 'GET', '/api/packs/doanh-nghiep-thuong-mai/1.0.0/download')
  assert.equal(dl.status, 200)
  assert.equal(dl.headers.get('content-type'), 'application/zip')
  const zip = unzipSync(dl.raw), sent = repoPackFiles()
  for (const f of sent) assert.equal(Buffer.from(zip[f.name]).toString('utf8'), f.content)
  assert.deepEqual(Object.keys(zip).sort(), [...sent.map((f) => f.name), 'nhan-vien.csv'].sort())
})

test('7: a pack that needs a hub plugin links to it both ways', async () => {
  const { env, author, boss } = await approvedPlugin()
  const files = repoPackFiles().map((f) => f.name === 'goi.json' ? { name: f.name, content: JSON.stringify({ ...JSON.parse(f.content), plugins: [{ id: 'mst-check', minVersion: '1.0.0' }] }) } : f)
  const up = await call<UploadResponse>(env, 'POST', '/api/upload', { cookie: author, body: packBody({ files }) })
  assert.equal(up.status, 201, up.text)
  await call(env, 'POST', `/api/review/${up.json.id}/approve`, { cookie: boss, body: {} })
  const pack = (await call<PackDetailResponse>(env, 'GET', '/api/items/pack/doanh-nghiep-thuong-mai')).json
  assert.equal(pack.needs[0].onHub, true)
  assert.deepEqual((await call<PluginDetailResponse>(env, 'GET', '/api/items/plugin/mst-check')).json.usedBy.map((x) => x.slug), ['doanh-nghiep-thuong-mai'])
})

test('8: revoking moves the plugin to revoked, re-signs and moves generatedAt forward', async () => {
  const { env, boss, id } = await approvedPlugin()
  const before = (await verifyWithHubKey(env)).index.generatedAt
  const r = await call(env, 'POST', `/api/review/${id}/revoke`, { cookie: boss, body: { reason: 'Lộ khoá bí mật của plugin' } })
  assert.equal(r.status, 200)
  const { index } = await verifyWithHubKey(env)
  assert.equal(index.plugins.length, 0)
  assert.deepEqual(index.revoked.map((x) => [x.id, x.versions]), [['mst-check', ['1.0.0']]])
  assert.ok(Date.parse(index.generatedAt) > Date.parse(before))
})

test('9: a revoked pack answers 410 with the reason and leaves search', async () => {
  const { env, boss, id } = await approvedPack()
  assert.equal((await call(env, 'POST', `/api/review/${id}/revoke`, { cookie: boss, body: { reason: 'Có dữ liệu cá nhân' } })).status, 200)
  const dl = await call<ErrBody>(env, 'GET', '/api/packs/doanh-nghiep-thuong-mai/1.0.0/download')
  assert.equal(dl.status, 410)
  assert.equal(dl.json.message, 'Gói đã bị thu hồi: Có dữ liệu cá nhân')
  assert.equal((await call<ItemSummary[]>(env, 'GET', '/api/items')).json.length, 0)
})

test('10: reject needs a reason and the uploader sees it', async () => {
  const env = await makeEnv(), a = await login(env, 1, 'tacgia'), boss = await login(env, 9, 'duytri')
  const up = await call<UploadResponse>(env, 'POST', '/api/upload', { cookie: a, body: { kind: 'plugin', manifest: mstText, tags: ['khac'] } })
  assert.equal((await call(env, 'POST', `/api/review/${up.json.id}/reject`, { cookie: boss, body: {} })).status, 400)
  assert.equal((await call(env, 'POST', `/api/review/${up.json.id}/reject`, { cookie: boss, body: { reason: 'Thiếu mô tả rõ ràng' } })).status, 200)
  const mine = (await call<MyEntry[]>(env, 'GET', '/api/me/entries', { cookie: a })).json
  assert.deepEqual([mine[0].status, mine[0].reason], ['rejected', 'Thiếu mô tả rõ ràng'])
})

test('11: a cross-origin POST is refused', async () => {
  const env = await makeEnv(), a = await login(env, 1, 'tacgia')
  const r = await call(env, 'POST', '/api/upload', { cookie: a, headers: { origin: 'https://evil.test' }, body: { kind: 'plugin', manifest: mstText, tags: ['khac'] } })
  assert.equal(r.status, 403)
})

test('12: the 21st upload within 24 hours answers 429', async () => {
  const env = await makeEnv(), a = await login(env, 1, 'tacgia')
  for (let i = 0; i < 20; i++) await q.insertEntry(env.DB, { id: 'x' + i, kind: 'pack', slug: 'goi-' + i, version: '1.0.0', title: 't', search: 't', content: '[]', sha256: 'x', uploader_id: 1 })
  const r = await call<ErrBody>(env, 'POST', '/api/upload', { cookie: a, body: { kind: 'plugin', manifest: mstText, tags: ['khac'] } })
  assert.equal(r.status, 429)
  assert.match(r.json.message, /20 lần/)
})

test('13: a signing failure leaves the entry pending and the catalog untouched', async () => {
  const env = await makeEnv()
  const author = await login(env, 1, 'tacgia'), boss = await login(env, 9, 'duytri')
  const up = await call<UploadResponse>(env, 'POST', '/api/upload', { cookie: author, body: { kind: 'plugin', manifest: mstText, tags: ['khac'] } })
  const bad = { ...env, HUB_KEY_ID: '0000000000000000' }
  const orig = console.error; console.error = () => {} // the route logs the expected failure
  const r = await call<ErrBody>(bad, 'POST', `/api/review/${up.json.id}/approve`, { cookie: boss, body: {} }).finally(() => { console.error = orig })
  assert.equal(r.status, 500)
  assert.match(r.json.message, /Không ký được danh mục/)
  assert.equal((await call(env, 'GET', '/catalog/index.json')).status, 404)
  const q2 = await call<ReviewQueueResponse>(env, 'GET', '/api/review', { cookie: boss })
  assert.ok(q2.json.pending.some((e) => e.id === up.json.id))
})

// Carry-overs.
test('14: the entry insert is atomic with name ownership', async () => {
  const env = await makeEnv(), a = await login(env, 1, 'tacgia'); await login(env, 2, 'nguoikhac')
  await call(env, 'POST', '/api/upload', { cookie: a, body: { kind: 'plugin', manifest: mstText, tags: ['khac'] } })
  const [, ins] = await q.insertEntry(env.DB, { id: 'z', kind: 'plugin', slug: 'mst-check', version: '9.9.9', title: 't', search: 't', content: '{}', sha256: 'x', uploader_id: 2 })
  assert.equal(ins.meta.changes, 0)
  assert.equal(await q.getEntry(env.DB, 'z'), null)
})

test('15: a decision only acts on the stated status and answers 409 otherwise', async () => {
  const { env, boss, id } = await approvedPlugin()
  const again = await call<ErrBody>(env, 'POST', `/api/review/${id}/approve`, { cookie: boss, body: {} })
  assert.equal(again.status, 409)
  assert.equal(again.json.message, 'Mục đã được xử lý')
  assert.equal((await call(env, 'POST', `/api/review/${id}/reject`, { cookie: boss, body: { reason: 'Không hợp lệ nữa' } })).status, 409)
  const env2 = await makeEnv(), a = await login(env2, 1, 'tacgia'), b2 = await login(env2, 9, 'duytri')
  const up = await call<UploadResponse>(env2, 'POST', '/api/upload', { cookie: a, body: { kind: 'plugin', manifest: mstText, tags: ['khac'] } })
  assert.equal((await call(env2, 'POST', `/api/review/${up.json.id}/revoke`, { cookie: b2, body: { reason: 'Chưa duyệt mà thu hồi' } })).status, 409)
  // the UPDATE itself is guarded: a stale decision changes nothing and writes no log row
  const stale = q.decideStatements(env2.DB, { id: up.json.id, status: 'revoked', reason: 'x', actorId: 9, at: 't', action: 'revoke' })
  const res = await env2.DB.batch(stale)
  assert.equal(res[0].meta.changes, 0)
  assert.equal((await env2.DB.prepare('SELECT COUNT(*) AS n FROM log').first<{ n: number }>())!.n, 0)
})

test('16: a plugin whose slug or version differs from the manifest is refused', async () => {
  const env = await makeEnv(), a = await login(env, 1, 'tacgia')
  const r = await call<ErrBody>(env, 'POST', '/api/upload', { cookie: a, body: { kind: 'plugin', slug: 'khac-ten', manifest: mstText, tags: ['khac'] } })
  assert.equal(r.status, 400)
  assert.match(r.json.message, /id và version/)
  const long = JSON.stringify({ ...JSON.parse(mstText), id: 'a'.repeat(30) })
  assert.equal((await call(env, 'POST', '/api/upload', { cookie: a, body: { kind: 'plugin', manifest: long, tags: ['khac'] } })).status, 400)
})

test('17: an offline bundle over 4 MB is refused, a normal one is served as a download', async () => {
  const { env } = await approvedPlugin()
  const ok = await call(env, 'GET', '/catalog/bundle.json')
  assert.equal(ok.status, 200)
  assert.match(ok.headers.get('content-disposition')!, /placetflow-hub-bundle\.json/)
  await env.DB.prepare("UPDATE entries SET content = ? WHERE kind = 'plugin'").bind(' '.repeat(4 * 1024 * 1024)).run()
  const big = await call<ErrBody>(env, 'GET', '/catalog/bundle.json')
  assert.equal(big.status, 500)
  assert.equal(big.json.message, 'Gói ngoại tuyến vượt quá 4 MB')
})

test('18: resign writes a log row and a newer catalog; unknown kind is 400', async () => {
  const { env, boss, author } = await approvedPlugin()
  const before = (await verifyWithHubKey(env)).index.generatedAt
  assert.equal((await call(env, 'POST', '/api/review/resign', { cookie: boss, body: {} })).status, 200)
  assert.ok(Date.parse((await verifyWithHubKey(env)).index.generatedAt) > Date.parse(before))
  const r = await call<ErrBody>(env, 'POST', '/api/upload/check', { cookie: author, body: { kind: 'khac' } })
  assert.equal(r.status, 400)
  assert.equal(r.json.message, 'Hãy chọn tiện ích hoặc gói mẫu')
})

test('19: an approve that loses the race to a reject publishes nothing and answers 409', async () => {
  const env = await makeEnv(), a = await login(env, 1, 'tacgia'), boss = await login(env, 9, 'duytri')
  const up = await call<UploadResponse>(env, 'POST', '/api/upload', { cookie: a, body: { kind: 'plugin', manifest: mstText, tags: ['khac'] } })
  let raced = false
  const racing: HubEnv = { ...env, DB: { prepare: (s: string) => env.DB.prepare(s), batch: async (l: D1PreparedStatement[]) => {
    if (!raced) { raced = true; await env.DB.prepare("UPDATE entries SET status = 'rejected', reason = 'x', decided_at = 't' WHERE id = ?").bind(up.json.id).run() }
    return env.DB.batch(l)
  } } as unknown as D1Database }
  const r = await call(racing, 'POST', `/api/review/${up.json.id}/approve`, { cookie: boss, body: {} })
  assert.equal(r.status, 409)
  assert.equal((await q.getEntry(env.DB, up.json.id))!.status, 'rejected')
  assert.equal((await call(env, 'GET', '/catalog/index.json')).status, 404) // nothing was ever published
  const ok = await call(env, 'POST', '/api/review/resign', { cookie: boss, body: {} })
  assert.equal(ok.status, 200)
  assert.equal((await verifyWithHubKey(env)).index.plugins.length, 0)
})

test('20: a pack with a bad slug or version is refused', async () => {
  const env = await makeEnv(), a = await login(env, 1, 'tacgia')
  assert.equal((await call(env, 'POST', '/api/upload', { cookie: a, body: packBody({ slug: 'Sai Ten' }) })).status, 400)
  assert.equal((await call(env, 'POST', '/api/upload', { cookie: a, body: packBody({ version: '1.0' }) })).status, 400)
})

test('21: the review list gives the 50 latest decided by decision time, and /api/items carries the author', async () => {
  const { env, boss } = await approvedPlugin()
  const r = (await call<ReviewQueueResponse>(env, 'GET', '/api/review', { cookie: boss })).json
  assert.equal(r.decided.length, 1)
  assert.equal((await call<ItemSummary[]>(env, 'GET', '/api/items')).json[0].author, 'tacgia')
  assert.equal((await call<PluginDetailResponse>(env, 'GET', '/api/items/plugin/mst-check')).json.author, 'tacgia')
})

test('22: uploader can withdraw own pending or rejected entry and release its slug; approved and others are refused', async () => {
  const env = await makeEnv()
  const a = await login(env, 1, 'tacgia'), b = await login(env, 2, 'nguoikhac'), boss = await login(env, 9, 'duytri')
  const up = await call<UploadResponse>(env, 'POST', '/api/upload', { cookie: a, body: packBody({ slug: 'goi-nham', version: '1.0.0' }) })
  assert.equal(up.status, 201)

  // Unauthenticated, cross-origin, missing, or wrong owner are refused
  assert.equal((await call(env, 'DELETE', `/api/me/entries/${up.json.id}`)).status, 401)
  assert.equal((await call(env, 'DELETE', `/api/me/entries/${up.json.id}`, { cookie: a, headers: { origin: 'https://evil.test' } })).status, 403)
  assert.equal((await call(env, 'DELETE', `/api/me/entries/${up.json.id}`, { cookie: b })).status, 403)
  assert.equal((await call(env, 'DELETE', '/api/me/entries/khong-ton-tai', { cookie: a })).status, 404)

  // Owner withdraws pending entry -> removed and slug released for re-upload
  const del = await call(env, 'DELETE', `/api/me/entries/${up.json.id}`, { cookie: a })
  assert.equal(del.status, 200)
  assert.equal((await call<MyEntry[]>(env, 'GET', '/api/me/entries', { cookie: a })).json.length, 0)
  assert.equal(await q.ownerOf(env.DB, 'pack', 'goi-nham'), null)

  // Re-upload same slug & version, reject it, then owner deletes rejected entry
  const up2 = await call<UploadResponse>(env, 'POST', '/api/upload', { cookie: a, body: packBody({ slug: 'goi-nham', version: '1.0.0' }) })
  assert.equal(up2.status, 201)
  assert.equal((await call(env, 'POST', `/api/review/${up2.json.id}/reject`, { cookie: boss, body: { reason: 'Thiếu hướng dẫn sử dụng' } })).status, 200)
  assert.equal((await call(env, 'DELETE', `/api/me/entries/${up2.json.id}`, { cookie: a })).status, 200)

  // Approved entry cannot be self-deleted
  const { env: env2, author, id } = await approvedPlugin()
  const nope = await call<ErrBody>(env2, 'DELETE', `/api/me/entries/${id}`, { cookie: author })
  assert.equal(nope.status, 409)
  assert.match(nope.json.message, /không thể tự xóa/)
})

test('discovery classifies approved resources from their validated payload, including a multi-workflow pack', async () => {
  const multi = await approvedPack()
  const listed = (await call<ItemSummary[]>(multi.env,'GET','/api/items?resource=application')).json
  assert.equal(listed[0].resource,'application')
  const {env,author,boss} = await approvedPlugin()
  const fields = [{name:'Ngày',type:'date',required:true},{name:'Đội',type:'text',required:true}]
  for (const variant of [
    {kind:'register',fields}, {kind:'automation',fields,inspection:{due:0,team:1}},
    {kind:'component',layout:{columns:2,density:'normal',notes:[]}}, {kind:'theme',palette:'teal'},
  ]) {
    const item = {format:'placetflow-resource/1',title:'Mẫu cộng đồng',version:'1.0.0',id:'sample-'+variant.kind,...variant}
    const files = [{name:'resource.json',content:JSON.stringify(item)}]
    const up = await call<UploadResponse>(env,'POST','/api/upload',{cookie:author,body:packBody({slug:item.id,files})})
    assert.equal(up.status,201,up.text)
    const route = '/api/items?resource='+variant.kind
    assert.deepEqual((await call(env,'GET',route)).json,[])
    assert.equal((await call(env,'POST','/api/review/'+up.json.id+'/approve',{cookie:boss,body:{}})).status,200)
    const rows = (await call<ItemSummary[]>(env,'GET',route)).json
    assert.deepEqual(rows.map(r => r.slug),[item.id])
    const detail = await call<PackDetailResponse>(env,'GET','/api/items/pack/'+item.id)
    assert.deepEqual(detail.json.graphs,[])
    assert.equal(detail.json.resource,variant.kind)
    const download = await call(env,'GET','/api/packs/'+item.id+'/1.0.0/download')
    assert.deepEqual(JSON.parse(Buffer.from(unzipSync(download.raw)['resource.json']).toString()),item)
  }
  assert.equal((await call<ItemSummary[]>(env,'GET','/api/items?resource=node')).json[0].slug,'mst-check')
})

test('a template is found by the name of a process inside it, and by words that do not stand side by side', async () => {
  const { env } = await approvedPack()
  for (const find of ['nghi phep', 'Đơn xin nghỉ phép', 'xin phep']) assert.deepEqual((await call<ItemSummary[]>(env, 'GET', '/api/items?q=' + encodeURIComponent(find))).json.map((r) => r.slug), ['doanh-nghiep-thuong-mai'], find)
  assert.equal((await call<ItemSummary[]>(env, 'GET', '/api/items?q=' + encodeURIComponent('nghỉ phép tàu vũ trụ'))).json.length, 0)
  // The pack has no description of its own: the list says what is inside.
  assert.match((await call<ItemSummary[]>(env, 'GET', '/api/items')).json[0].description, /^Gồm 3 quy trình: .*nghỉ phép/i)
})

test('the list says what can be installed today and shows it first', async () => {
  const { env, author, boss } = await approvedPlugin()
  const add = async (body: unknown) => {
    const up = await call<UploadResponse>(env, 'POST', '/api/upload', { cookie: author, body })
    assert.equal(up.status, 201, up.text)
    assert.equal((await call(env, 'POST', `/api/review/${up.json.id}/approve`, { cookie: boss, body: {} })).status, 200)
  }
  const plugin = (over: Record<string, unknown>) => ({ kind: 'plugin', manifest: JSON.stringify({ ...JSON.parse(mstText), ...over }), tags: ['khac'] })
  const needing = (id: string) => repoPackFiles().map((f) => f.name === 'goi.json' ? { name: f.name, content: JSON.stringify({ ...JSON.parse(f.content), plugins: [{ id, minVersion: '1.0.0' }] }) } : f)
  await add(plugin({ id: 'co-anh', title: 'Y có ảnh', runtime: { image: 'ghcr.io/vi-du/anh@sha256:' + 'a'.repeat(64) } }))
  await add(plugin({ id: 'co-nguon', title: 'Z có mã nguồn', repository: 'https://example.org/ma' }))
  await add(packBody({ slug: 'thieu-ban-chay', files: needing('mst-check') }))
  await add(packBody({ slug: 'du-tien-ich', files: needing('co-anh') }))
  await add(packBody({ slug: 'khong-can', files: repoPackFiles() }))
  const rows = (await call<ItemSummary[]>(env, 'GET', '/api/items')).json
  assert.deepEqual(rows.filter((r) => r.ready).map((r) => r.slug).sort(), ['co-anh', 'co-nguon', 'du-tien-ich', 'khong-can'])
  assert.deepEqual(rows.slice(4).map((r) => r.slug).sort(), ['mst-check', 'thieu-ban-chay'])
  // The same answer when only packs are asked for, and on the page of the pack.
  assert.equal((await call<ItemSummary[]>(env, 'GET', '/api/items?kind=pack')).json.find((r) => r.slug === 'du-tien-ich')!.ready, true)
  const need = async (slug: string) => (await call<PackDetailResponse>(env, 'GET', '/api/items/pack/' + slug)).json.needs.map((n) => [n.onHub, n.ready])
  assert.deepEqual(await need('thieu-ban-chay'), [[true, false]])
  assert.deepEqual(await need('du-tien-ich'), [[true, true]])
})

test('a maintainer may fill a new hub: the daily limit is for everybody else', async () => {
  const env = await makeEnv(), boss = await login(env, 9, 'duytri')
  for (let i = 0; i < 20; i++) await q.insertEntry(env.DB, { id: 'x' + i, kind: 'pack', slug: 'goi-' + i, version: '1.0.0', title: 't', search: 't', content: '[]', sha256: 'x', uploader_id: 9 })
  assert.equal((await call(env, 'POST', '/api/upload', { cookie: boss, body: { kind: 'plugin', manifest: mstText, tags: ['khac'] } })).status, 201)
})

// SPDX-License-Identifier: Apache-2.0
// Spec 10 (C3): the digital twin routes through the real app with a fake gateway; the stream on a real listening server.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import type { AddressInfo } from 'node:net'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { createLive } from '../live.ts'
import { HttpError } from '../../errors.ts'
import { vnToday } from '../dates.ts'
process.env.BFF_CLIENT_SECRET ??= 'test-secret'

type MockUser = { username: string; roles: string[]; token: string; exp?: number }
type RpcParam = { phan?: string; sau?: number; gioiHan?: number; [key: string]: unknown }

const BOSS: MockUser = { username: 'giam.doc', roles: ['ban-giam-doc'], token: 'user' }
const bpmn = (managers: string) => `<?xml version="1.0" encoding="UTF-8"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="x" isExecutable="true"><dataObject id="quanLyNhom" name="quanLyNhom" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${managers}</flowable:value></extensionElements></dataObject><startEvent id="s"/></process></definitions>`
const XML: Record<string, string> = { 'mua-sam:1:1': bpmn('qt-mua'), 'cong-tac:1:1': bpmn('qt-ct') }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const down = (code: string) => Object.assign(new HttpError(502, 'x'), { detail: `POST /data/rpc/f -> 400 {"code":"${code}"}` })

type HarnessOpts = {
  user?: MockUser
  live?: ReturnType<typeof createLive>
  liveTiming?: Record<string, unknown>
  rpc?: (fn: string, p: RpcParam | undefined) => unknown
  cases?: (body: Record<string, unknown>) => unknown
}

async function harness(t: TestContext, { user = BOSS, live = createLive(), liveTiming, rpc, cases }: HarnessOpts = {}) {
  const state: {
    user: MockUser
    seen: Array<{ token: string; path: string; p: RpcParam | undefined }>
    rpc: HarnessOpts['rpc']
    stateDelay?: number
    node?: unknown
    err?: unknown
  } = { user, seen: [], rpc }
  const gw = async (token: string, path: string, opts: GwOptions = {}) => {
    state.seen.push({ token, path, p: (opts.body as { p?: RpcParam } | undefined)?.p })
    const fn = path.replace('/data/rpc/', '')
    if (opts.raw) return XML[decodeURIComponent(path.split('/process-definitions/')[1].split('/')[0])]
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 2, data: [{ id: 'mua-sam:1:1', key: 'mua-sam', name: 'Mua sắm' }, { id: 'cong-tac:1:1', key: 'cong-tac', name: 'Công tác' }] }
    if (cases && path === '/workflow/query/historic-process-instances') return cases(opts.body as Record<string, unknown>)
    if (fn === 'ekg_state') { await wait(state.stateDelay ?? 0); return { version: 7, syncedAt: '2026-11-07T01:00:00Z' } }
    if (state.rpc) return state.rpc(fn, (opts.body as { p?: RpcParam } | undefined)?.p)
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', live, liveTiming: liveTiming ?? { heartbeatMs: 50, maxMs: 400 },
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async (header: string | undefined) => { if (!header) throw new HttpError(401, 'Chưa đăng nhập'); return state.user as AuthUser } } as AppDeps)
  t.after(() => app.close())
  const call = (url: string) => app.inject({ method: 'GET', url, headers: { authorization: 'Bearer test' } })
  return { state, app, call, live }
}

test('anyone but ban-giam-doc and quan-tri-quy-trinh gets 403 on every route', async (t) => {
  for (const roles of [['nhan-vien'], ['quan-tri-he-thong']]) {
    const { call, state } = await harness(t, { user: { username: 'a', roles, token: 'user' } })
    for (const url of ['khung', 'hom-nay', 'tim?q=abc', 'nut?key=Unit:a', 'xuat?dang=jsonld', 'truc-tiep']) {
      const res = await call(`/api/ban-sao/${url}`)
      assert.equal(res.statusCode, 403, url)
      assert.equal(res.json().message, 'Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này')
    }
    assert.deepEqual(state.seen, [])
  }
})

test('the wall screen: per application what runs and ended today, today\'s counts and events, only of what an administrator manages', async (t) => {
  const now = Date.now() // read once: two cases of the same minute stay in their order
  const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
  const today = (fn: string): unknown => {
    if (fn.startsWith('/data/hop_den?')) return [{ at: at(2), quy_trinh: 'mua-sam', quyet_dinh: 'duyet', step: 'Trưởng phòng duyệt' }, { at: at(9), quy_trinh: 'cong-tac', quyet_dinh: 'tu-choi', step: 'Duyệt' }]
    return undefined
  }
  const one = async (user: MockUser) => {
    const { call, state } = await harness(t, { user, rpc: today, cases: (b) => (b.finished === false ? { total: b.processDefinitionKey === 'mua-sam' ? 12 : 3, data: [{ startTime: at(5) }] }
      : b.finishedAfter ? { data: [{ startTime: at(90), endActivityId: 'end-approved' }, { startTime: at(80), deleteReason: 'rut-lai' }, { startTime: at(70), deleteReason: 'loi' }] }
        : { data: [{ startTime: at(5) }, { startTime: at(6), deleteReason: 'loi' }] }) })
    const res = await call('/api/ban-sao/hom-nay')
    assert.equal(res.statusCode, 200, res.body)
    assert.match(state.seen.find((s) => s.path.startsWith('/data/hop_den?'))!.path, /select=at,quy_trinh,quyet_dinh,step:noi_dung->>step&/, 'no title and no person')
    return res.json()
  }
  const boss = await one(BOSS)
  assert.deepEqual(boss.ungDung, [{ key: 'mua-sam', name: 'Mua sắm', dangChay: 12, xong: 1 }, { key: 'cong-tac', name: 'Công tác', dangChay: 3, xong: 1 }])
  assert.deepEqual(boss.dem, { gui: 2, duyet: 1, tuChoi: 1, boSung: 0 })
  assert.deepEqual(boss.suKien.map((e: { ungDung: string; buoc: string | null; ketQua: string | null }) => [e.ungDung, e.buoc, e.ketQua]),
    [['Mua sắm', 'Trưởng phòng duyệt', 'duyet'], ['Mua sắm', null, null], ['Công tác', null, null], ['Công tác', 'Duyệt', 'tu-choi']])
  const admin = await one({ username: 'qt', roles: ['quan-tri-quy-trinh', 'qt-mua'], token: 'user' })
  assert.deepEqual([admin.ungDung.map((a: { key: string }) => a.key), admin.dem, admin.suKien.length], [['mua-sam'], { gui: 1, duyet: 1, tuChoi: 0, boSung: 0 }, 2])
})

test('graph reads use the user token, never the service token', async (t) => {
  const { call, state } = await harness(t, { rpc: (fn) => ({ khung: { nodes: [], edges: [], limited: false }, tim: [], nut: { key: 'a', kind: 'Unit', label: 'A', props: {}, source: { kind: 'view' }, tu: 't', links: [], total: 0 }, xuat: { rows: [], sau: null } }[fn.replace('ekg_ban_sao_', '')]) })
  for (const url of ['khung', 'tim?q=ab', 'nut?key=a', 'xuat?dang=jsonld', 'xuat?dang=ngsi']) assert.equal((await call(`/api/ban-sao/${url}`)).statusCode, 200, url)
  assert.ok(state.seen.length >= 5)
  assert.ok(state.seen.every((s) => s.token === 'user'))
})

test('khung returns the shape with the date; a bad date is 400', async (t) => {
  const { call, state } = await harness(t, { rpc: () => ({ nodes: [{ key: 'a' }], edges: [], limited: true }) })
  assert.deepEqual((await call('/api/ban-sao/khung')).json(), { ngay: null, nodes: [{ key: 'a' }], edges: [], limited: true })
  assert.deepEqual(state.seen.at(-1)!.p, {})
  const today = vnToday()
  assert.equal((await call(`/api/ban-sao/khung?ngay=${today}`)).json().ngay, today)
  assert.deepEqual(state.seen.at(-1)!.p, { ngay: today })
  for (const ngay of ['2026-02-30', '1999-12-31', '2999-01-01', 'abc']) {
    const res = await call(`/api/ban-sao/khung?ngay=${ngay}`)
    assert.equal(res.statusCode, 400, ngay)
    assert.equal(res.json().message, 'Thiếu hoặc sai thông tin')
  }
})

test('tim checks q and loai; q reaches the SQL trimmed and in NFC', async (t) => {
  const { call, state } = await harness(t, { rpc: () => [{ key: 'Unit:mkt', kind: 'Unit', label: 'Phòng Marketing' }] })
  for (const q of ['', 'a', ' a ', 'a'.repeat(101)]) assert.equal((await call(`/api/ban-sao/tim?q=${encodeURIComponent(q)}`)).statusCode, 400, q)
  assert.equal((await call('/api/ban-sao/tim')).statusCode, 400)
  assert.equal((await call('/api/ban-sao/tim?q=abc&loai=Nope')).statusCode, 400)
  assert.equal((await call('/api/ban-sao/tim?q=abc&loai=toString')).statusCode, 400)
  const res = await call(`/api/ban-sao/tim?q=${encodeURIComponent('  Mua sắm'.normalize('NFD'))}&loai=Unit`)
  assert.equal(res.statusCode, 200)
  assert.equal(res.json().items.length, 1)
  assert.deepEqual(state.seen.at(-1)!.p, { q: 'Mua sắm', loai: 'Unit' })
})

test('nut: key length, 404 on null, public props only, links total', async (t) => {
  const node = { key: 'Person:kc:1', kind: 'Person', label: 'An', props: { username: 'an', name: 'An' }, source: { kind: 'keycloak', ref: 'kc/1' }, tu: '2026-01-01',
    links: [{ canh: 'memberOf', huong: 'ra', key: 'Unit:a', kind: 'Unit', label: 'A' }], total: 61 }
  const { call, state } = await harness(t, { rpc: () => state.node })
  state.node = node
  assert.equal((await call('/api/ban-sao/nut')).statusCode, 400)
  assert.equal((await call(`/api/ban-sao/nut?key=${'k'.repeat(301)}`)).statusCode, 400)
  assert.equal((await call('/api/ban-sao/nut?key=a&ngay=2026-02-30')).statusCode, 400)
  const res = await call(`/api/ban-sao/nut?key=${encodeURIComponent(node.key)}`)
  assert.equal(res.statusCode, 200)
  const body = res.json()
  assert.equal(body.limited, true)
  assert.equal(body.total, 61)
  assert.deepEqual(body.nguon, undefined)
  assert.deepEqual(body.node.nguon, { kind: 'keycloak', ref: 'kc/1' })
  assert.equal(body.node.props.username, undefined)
  state.node = null
  const missing = await call('/api/ban-sao/nut?key=zzz')
  assert.equal(missing.statusCode, 404)
  assert.equal(missing.json().message, 'Không tìm thấy mục này trong bản sao số')
})

test('SQL 22023 is 400; any other gateway failure is 502', async (t) => {
  const { call, state } = await harness(t, { rpc: () => { throw state.err } })
  state.err = down('22023')
  const bad = await call('/api/ban-sao/khung')
  assert.equal(bad.statusCode, 400)
  assert.equal(bad.json().message, 'Thiếu hoặc sai thông tin')
  state.err = down('42501')
  const fail = await call('/api/ban-sao/khung')
  assert.equal(fail.statusCode, 502)
  assert.equal(fail.json().message, 'Chưa đọc được bản sao số, hãy thử lại sau')
  assert.equal((await call('/api/ban-sao/xuat?dang=jsonld')).statusCode, 502)
})

test('export: dang is required, pages stop at the caps and say limited, with type and file name', async (t) => {
  const { call, state } = await harness(t, { rpc: (fn, p) => {
    const n = p!.phan === 'nut'
    const start = p!.sau ?? 0
    const rows = Array.from({ length: p!.gioiHan! }, (_, i) => n
      ? { id: start + i + 1, key: `Unit:u${start + i + 1}`, kind: 'Unit', label: `U${start + i + 1}`, props: {}, source: { kind: 'view' }, tu: '2026-01-01' }
      : { id: start + i + 1, src: 'Unit:u1', dst: 'Unit:u2', kind: 'subOrganizationOf', props: {}, tu: '2026-01-01' })
    return { rows, sau: start + rows.length }
  } })
  const bad = await call('/api/ban-sao/xuat')
  assert.equal(bad.statusCode, 400)
  assert.equal((await call('/api/ban-sao/xuat?dang=csv')).statusCode, 400)
  const res = await call('/api/ban-sao/xuat?dang=jsonld')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.headers['content-type'], 'application/ld+json; charset=utf-8')
  assert.equal(res.headers['content-disposition'], `attachment; filename="ban-sao-${vnToday()}.jsonld"`)
  const calls = state.seen.filter((s) => s.path.endsWith('ekg_ban_sao_xuat'))
  const main = calls.filter((c) => c.p!.gioiHan! > 1)
  assert.equal(main.filter((c) => c.p!.phan === 'nut').reduce((a, c) => a + c.p!.gioiHan!, 0), 5000)
  assert.equal(main.filter((c) => c.p!.phan === 'canh').reduce((a, c) => a + c.p!.gioiHan!, 0), 20000)
  assert.ok(calls.every((c) => c.p!.gioiHan! <= 5000))
  assert.equal(main.filter((c) => c.p!.phan === 'nut').length, 1) // 5000 nodes = one page
  assert.equal(main.filter((c) => c.p!.phan === 'canh').length, 4) // 20000 edges = four pages
  assert.match(res.body, /limited/)
  assert.match(res.body, /^\{\n  "@context":/)
  assert.ok(res.body.endsWith('\n'))
  assert.doesNotThrow(() => JSON.parse(res.body))
  const ngsi = await call('/api/ban-sao/xuat?dang=ngsi&ngay=2026-01-05')
  assert.equal(ngsi.statusCode, 200)
  assert.equal(ngsi.headers['content-disposition'], 'attachment; filename="ban-sao-2026-01-05.ngsi.jsonld"')
  assert.match(ngsi.body, /^\[\n  \{/)
  assert.ok(ngsi.body.endsWith('\n'))
  assert.doesNotThrow(() => JSON.parse(ngsi.body))
})

test('export at exactly the cap is not limited', async (t) => {
  const { call } = await harness(t, { rpc: (fn, p) => {
    const total = p!.phan === 'nut' ? 5000 : 20000
    const start = p!.sau ?? 0
    const rows = Array.from({ length: Math.min(p!.gioiHan!, total - start) }, (_, i) => p!.phan === 'nut'
      ? { id: start + i + 1, key: `Unit:u${start + i + 1}`, kind: 'Unit', label: `U${start + i + 1}`, props: {}, source: { kind: 'view' }, tu: 't' }
      : { id: start + i + 1, src: 'Unit:u1', dst: 'Unit:u2', kind: 'subOrganizationOf', props: {}, tu: 't' })
    return { rows, sau: rows.length ? start + rows.length : null }
  } })
  const res = await call('/api/ban-sao/xuat?dang=jsonld')
  assert.equal(res.statusCode, 200, res.body)
  assert.doesNotMatch(res.body, /"placetflow:limited":\s*true/)
})

test('export ends when the SQL has no more rows, and is rate limited to 6 a minute', async (t) => {
  const { call, state } = await harness(t, { rpc: (fn, p) => ({ rows: p!.phan === 'nut' ? [{ id: 1, key: 'Unit:a', kind: 'Unit', label: 'A', props: {}, source: { kind: 'view' }, tu: 't' }] : [], sau: null }) })
  for (let i = 0; i < 6; i++) assert.equal((await call('/api/ban-sao/xuat?dang=jsonld')).statusCode, 200)
  assert.equal(state.seen.filter((s) => s.path.endsWith('xuat')).length, 12)
  assert.equal((await call('/api/ban-sao/xuat?dang=jsonld')).statusCode, 429)
})

test('the export limit is per user: refused calls of an employee do not use up a leader\'s exports', async (t) => {
  const { call, state } = await harness(t, { user: { username: 'nv', roles: ['nhan-vien'], token: 'user' }, rpc: () => ({ rows: [], sau: null }) })
  for (let i = 0; i < 6; i++) assert.equal((await call('/api/ban-sao/xuat?dang=jsonld')).statusCode, 403)
  state.user = BOSS
  assert.equal((await call('/api/ban-sao/xuat?dang=jsonld')).statusCode, 200)
})

// --- the live stream, on a real listening server ---
async function listen(t: TestContext, opts: HarnessOpts) {
  const h = await harness(t, opts) as Awaited<ReturnType<typeof harness>> & { base: string }
  await h.app.listen({ port: 0, host: '127.0.0.1' })
  h.base = `http://127.0.0.1:${(h.app.server.address() as AddressInfo).port}`
  return h
}
const reader = (res: Response) => {
  const r = res.body!.getReader()
  const dec = new TextDecoder()
  let text = ''
  return { r, text: () => text, until: async (re: RegExp) => { while (!re.test(text)) { const { value, done } = await r.read(); if (done) return false; text += dec.decode(value) } return true } }
}

test('stream: chao first, then a published event, then heartbeats; the abort frees the slot', async (t) => {
  const live = createLive()
  const h = await listen(t, { live })
  const ac = new AbortController()
  const res = await fetch(`${h.base}/api/ban-sao/truc-tiep`, { headers: { authorization: 'Bearer x' }, signal: ac.signal })
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type')!, /^text\/event-stream; charset=utf-8/)
  assert.equal(res.headers.get('x-accel-buffering'), 'no')
  const s = reader(res)
  assert.ok(await s.until(/event: chao\ndata: \{"version":7,"syncedAt":"2026-11-07T01:00:00Z"\}\n\n/))
  assert.equal(live.size(), 1)
  live.publish({ loai: 'gui', quyTrinh: 'mua-sam' })
  assert.ok(await s.until(/event: gui\ndata: \{"loai":"gui","at":"[^"]+","quyTrinh":"mua-sam"\}\n\n/))
  assert.ok(await s.until(/: ping\n\n/))
  assert.ok(h.state.seen.some((x) => x.token === 'service' && x.path.endsWith('ekg_state')))
  ac.abort()
  await s.r.cancel().catch(() => {})
  for (let i = 0; i < 40 && live.size() > 0; i++) await new Promise((r) => setTimeout(r, 25))
  assert.equal(live.size(), 0)
})

test('stream: ends at maxMs, and at token expiry when that is sooner', async (t) => {
  const live = createLive()
  const h = await listen(t, { live })
  const timed = async (user: MockUser) => {
    h.state.user = user
    const t0 = Date.now()
    const s = reader(await fetch(`${h.base}/api/ban-sao/truc-tiep`, { headers: { authorization: 'Bearer x' } }))
    assert.equal(await s.until(/never-matches/), false)
    return Date.now() - t0
  }
  assert.ok(await timed(BOSS) >= 350)
  assert.equal(live.size(), 0)
  assert.ok(await timed({ ...BOSS, exp: Date.now() / 1000 + 0.1 }) < 330)
  assert.equal(live.size(), 0)
})

test('stream: a full hub answers 503 before the stream opens', async (t) => {
  const live = createLive({ max: 50, perUser: 1 })
  const off = live.subscribe('giam.doc', () => {})
  const h = await listen(t, { live })
  const res = await fetch(`${h.base}/api/ban-sao/truc-tiep`, { headers: { authorization: 'Bearer x' } })
  assert.equal(res.status, 503)
  assert.equal((await res.json() as { message: string }).message, 'Màn hình trực tiếp đang có quá nhiều người xem, hãy thử lại sau')
  off!()
})

test('stream: aborted connects during the state read leave no slot behind', async (t) => {
  const live = createLive()
  const h = await listen(t, { live, liveTiming: { heartbeatMs: 50, maxMs: 5000 } })
  h.state.stateDelay = 150
  for (let i = 0; i < 3; i++) {
    const ac = new AbortController()
    const p = fetch(`${h.base}/api/ban-sao/truc-tiep`, { headers: { authorization: 'Bearer x' }, signal: ac.signal }).catch(() => null)
    await wait(40)
    ac.abort()
    await p
  }
  await wait(400)
  assert.equal(live.size(), 0)
  h.state.stateDelay = 0
  const ac = new AbortController()
  const res = await fetch(`${h.base}/api/ban-sao/truc-tiep`, { headers: { authorization: 'Bearer x' }, signal: ac.signal })
  assert.equal(res.status, 200)
  ac.abort()
  await res.body!.cancel().catch(() => {})
})

test('stream: a leader hears every process, an administrator only their own; dong-bo reaches both', async (t) => {
  const live = createLive()
  const h = await listen(t, { live })
  const open = async (user: MockUser) => {
    h.state.user = user
    const res = await fetch(`${h.base}/api/ban-sao/truc-tiep`, { headers: { authorization: 'Bearer x' } })
    const s = reader(res)
    assert.ok(await s.until(/event: chao/))
    return s
  }
  const boss = await open(BOSS)
  const admin = await open({ username: 'qt.mua', roles: ['quan-tri-quy-trinh', 'qt-mua'], token: 'user' })
  live.publish({ loai: 'gui', quyTrinh: 'cong-tac' })
  live.publish({ loai: 'gui', quyTrinh: 'mua-sam' })
  live.publish({ loai: 'gui' }) // no process key: an administrator fails closed
  live.publish({ loai: 'dong-bo', version: 9 })
  for (const s of [boss, admin]) assert.ok(await s.until(/event: dong-bo/))
  assert.match(boss.text(), /"quyTrinh":"cong-tac"/)
  assert.match(boss.text(), /"quyTrinh":"mua-sam"/)
  assert.match(admin.text(), /"quyTrinh":"mua-sam"/)
  assert.doesNotMatch(admin.text(), /cong-tac/)
  assert.equal((admin.text().match(/event: gui/g) ?? []).length, 1)
  assert.equal((boss.text().match(/event: gui/g) ?? []).length, 3)
  await boss.r.cancel().catch(() => {})
  await admin.r.cancel().catch(() => {})
})

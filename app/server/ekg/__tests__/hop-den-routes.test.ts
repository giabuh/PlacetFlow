// SPDX-License-Identifier: Apache-2.0
// Spec 3 (C4): who reads a sealed decision, its check, the seals on the tracking page, and time travel; fake gateway.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import { graphToPackage } from '../../canvas/write.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { CanvasGraph } from '../../canvas/types.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import { canCuUrl } from '../hop-den-routes.ts'
import { vnToday } from '../dates.ts'

type MockUser = { username: string; roles: string[]; token: string }

const bpmn = (managers: string) => `<?xml version="1.0" encoding="UTF-8"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="x" isExecutable="true">${managers ? `<dataObject id="quanLyNhom" name="quanLyNhom" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${managers}</flowable:value></extensionElements></dataObject>` : ''}<startEvent id="s"/></process></definitions>`
type SealRow = { seq: number; at: string; process_instance_id: string; task_id: string; quy_trinh: string; quyet_dinh: string; nguoi: string; title: string | null; level: string | null; amount?: number; why?: string; name: string | null; gioiHan?: unknown }
const ROWS: SealRow[] = [
  { seq: 5, at: 'a', process_instance_id: 'p5', task_id: 't5', quy_trinh: 'mua-sam', quyet_dinh: 'duyet', nguoi: 'tp.mkt', title: 'Mua', level: 'high', name: 'Trưởng phòng' },
  { seq: 4, at: 'b', process_instance_id: 'p4', task_id: 't4', quy_trinh: 'cong-tac', quyet_dinh: 'tu-choi', nguoi: 'tp.kho', title: null, level: null, name: null },
]
const GOOD = { seq: 5, at: 'a', bam_khop: true, so_khop: true, chuoi_khop: true, dau_so: { seq: 9, hash: 'h' } }

type HarnessState = {
  user: MockUser
  paths: Array<{ token: string; path: string; body: unknown }>
  rows: SealRow[]
  kiem: unknown
  xml: Record<string, string>
  seals?: unknown[]
  suggestions?: unknown[]
  detail?: unknown[] | undefined
  gwError?: boolean
  // What the engine still remembers: the definition each case ran on, the step each task was.
  cases: Record<string, string>
  steps: Record<string, string>
  engineDown?: boolean
  engineFor?: number // answers this many reads of its history, then fails
  sqlError?: boolean
}

async function harness(t: TestContext, user: MockUser) {
  const state: HarnessState = { user, paths: [], rows: ROWS, kiem: GOOD, xml: { 'mua-sam:1:1': bpmn('qt-mua'), 'cong-tac:1:1': bpmn('qt-ct') },
    cases: { p5: 'mua-sam:1:1', p4: 'cong-tac:1:1' }, steps: { t5: 'approval1', t4: 'approval1' } }
  const gw = async (token: string, path: string, opts: GwOptions = {}) => {
    state.paths.push({ token, path, body: opts.body })
    if (opts.raw) return state.xml[decodeURIComponent(path.split('/process-definitions/')[1].split('/')[0])]
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 2, data: [{ id: 'mua-sam:1:1', key: 'mua-sam', name: 'Mua sắm' }, { id: 'cong-tac:1:1', key: 'cong-tac', name: 'Công tác' }] }
    if (path.includes('historic-') && (state.engineDown || (state.engineFor !== undefined && state.engineFor-- <= 0))) throw new HttpError(502, 'down')
    if (path === '/workflow/query/historic-process-instances') return { data: (opts.body as { processInstanceIds: string[] }).processInstanceIds.filter((id) => state.cases[id]).map((id) => ({ id, processDefinitionId: state.cases[id] })) }
    if (path.startsWith('/workflow/history/historic-task-instances?taskId=')) { const id = path.split('=')[1]!; return { data: state.steps[id] ? [{ id, taskDefinitionKey: state.steps[id], processInstanceId: 'p5' }] : [] } }
    if (path.startsWith('/data/hop_den?select=seq,at,quyet_dinh')) return state.seals ?? []
    if (path.startsWith('/data/hop_den?select=quyet_dinh,muc:')) return state.suggestions ?? [{ quyet_dinh: 'duyet', muc: 'ok' }, { quyet_dinh: 'duyet', muc: 'chan' },
      { quyet_dinh: 'bo-sung', muc: 'chan' }, { quyet_dinh: 'tu-choi', muc: 'chan' }, { quyet_dinh: 'duyet', muc: null }].map((r) => ({ ...r, process_instance_id: 'p4', task_id: 't4' }))
    if (path.startsWith('/data/hop_den?select=nguoi,')) return state.rows.map(({ nguoi, name }) => ({ nguoi, name }))
    if (path.startsWith('/data/hop_den?select=seq,')) {
      const q = new URLSearchParams(path.split('?')[1]), before = q.get('seq')?.slice(3)
      return state.rows.filter((r) => !before || r.seq < Number(before)).slice(0, Number(q.get('limit')))
    }
    if (path.startsWith('/data/hop_den?select=*')) return state.detail === undefined ? [{ ...ROWS[0], noi_dung: { request: { title: 'Mua' }, decider: { name: 'Trưởng phòng' }, step: 'Duyệt' } }] : state.detail
    if (path === '/data/rpc/kiem_hop_den') return typeof state.kiem === 'function' ? (state.kiem as (p: unknown) => unknown)((opts.body as { p: unknown }).p) : state.kiem
    if (path === '/data/rpc/ekg_tai_ngay') { if (state.gwError) throw Object.assign(new HttpError(403, 'Nền tảng từ chối yêu cầu'), { detail: 'POST /data/rpc/ekg_tai_ngay -> 403 {}' }); if (state.sqlError) throw Object.assign(new HttpError(502, 'x'), { detail: 'POST -> 400 {"code":"22023"}' }); return { ngay: (opts.body as { p: { ngay: string } }).p.ngay } }
    if (path.startsWith('/data/cau_hinh?')) return []
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async () => state.user as AuthUser } as AppDeps)
  t.after(() => app.close())
  const call = (url: string) => app.inject({ method: 'GET', url, headers: { authorization: 'Bearer test' } })
  return { state, call }
}
const U = (username: string, roles: string[]): MockUser => ({ username, roles, token: 'user' })
const listPath = (state: HarnessState) => state.paths.find((p) => p.path.startsWith('/data/hop_den?select=seq,'))!.path

test('a record of a process that is in use no more is never called by its key, in the list and on its page', async (t) => {
  const { state, call } = await harness(t, U('gd', ['ban-giam-doc']))
  state.rows = [{ ...ROWS[0]!, quy_trinh: 'muon-xe' }]
  state.detail = [{ ...ROWS[0], quy_trinh: 'muon-xe', noi_dung: { decider: { name: 'Trưởng phòng' } } }]
  assert.equal((await call('/api/hop-den')).json().items[0].process, 'Quy trình không còn dùng')
  assert.equal((await call('/api/hop-den/5')).json().process, 'Quy trình không còn dùng')
})

test('a leader reads every record; the list is newest first with the body fields as arrow selects', async (t) => {
  const { state, call } = await harness(t, U('gd', ['ban-giam-doc']))
  state.rows = state.rows.map((r, i) => (i ? r : { ...r, level: 'cao', amount: 18_500_000, why: 'Ngân sách 88% sau khoản này' }))
  const res = await call('/api/hop-den')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().items[0], { seq: 5, at: 'a', processInstanceId: 'p5', process: 'Mua sắm', title: 'Mua', decision: 'duyet', by: { username: 'tp.mkt', name: 'Trưởng phòng' }, level: 'cao', amount: 18_500_000, why: 'Ngân sách 88% sau khoản này', hienThi: null })
  assert.deepEqual([res.json().items[1].amount, res.json().items[1].why], [null, null])
  assert.deepEqual(res.json().items[1].by, { username: 'tp.kho', name: 'tp.kho' })
  assert.equal(res.json().next, null)
  const path = listPath(state)
  assert.ok(path.includes('title:noi_dung->request->>title,level:noi_dung->impact->>level,amount:noi_dung->request->amount,why:noi_dung->impact->goiY->chips->0->>nhan,hienThi:noi_dung->>hienThi,name:noi_dung->decider->>name'))
  assert.ok(!path.includes('or=') && path.includes('order=seq.desc&limit=31'))
})

test('a decider reads only their own; an admin reads the processes they manage; a requester reads none', async (t) => {
  const d = await harness(t, U('tp.mkt', ['tp-mkt']))
  await d.call('/api/hop-den')
  assert.ok(listPath(d.state).endsWith('&or=(nguoi.eq.%22tp.mkt%22)'))
  const a = await harness(t, U('qt', ['quan-tri-quy-trinh', 'qt-mua']))
  const ar = await a.call('/api/hop-den?cursor=7'); assert.equal(ar.statusCode, 200, ar.body)
  assert.ok(listPath(a.state).endsWith('&seq=lt.7&or=(nguoi.eq.%22qt%22,quy_trinh.in.(%22mua-sam%22))'))
  const r = await harness(t, U('nv', ['nhan-vien']))
  r.state.rows = []
  assert.deepEqual((await r.call('/api/hop-den')).json(), { items: [], next: null })
  assert.ok(listPath(r.state).endsWith('&or=(nguoi.eq.%22nv%22)'))
})

test('a page holds 30 records and names the cursor of the next', async (t) => {
  const { state, call } = await harness(t, U('gd', ['ban-giam-doc']))
  state.rows = Array.from({ length: 31 }, (_, i) => ({ ...ROWS[0], seq: 100 - i }))
  const res = (await call('/api/hop-den')).json()
  assert.equal(res.items.length, 30)
  assert.equal(res.next, 71)
  assert.equal((await call('/api/hop-den?cursor=abc')).statusCode, 400)
})

test('the list is narrowed on the server by decision, decider and Vietnamese day, inside what the viewer may read', async (t) => {
  const { state, call } = await harness(t, U('tp.mkt', ['tp-mkt']))
  assert.equal((await call('/api/hop-den?quyet-dinh=duyet&nguoi=a%2Cb&tu=2026-12-01&den=2026-12-02')).statusCode, 200)
  assert.ok(listPath(state).endsWith('&quyet_dinh=eq.duyet&nguoi=eq.a%2Cb&at=gte.2026-12-01T00%3A00%3A00%2B07%3A00&at=lt.2026-12-03T00%3A00%3A00%2B07%3A00&or=(nguoi.eq.%22tp.mkt%22)'), listPath(state))
  for (const bad of ['quyet-dinh=xoa', 'tu=2026-02-30', 'den=x', `q=${'a'.repeat(101)}`]) assert.equal((await call('/api/hop-den?' + bad)).statusCode, 400, bad)
})

test('words are found without accents in any older record, by title, process or decider, a page at a time', async (t) => {
  const { state, call } = await harness(t, U('gd', ['ban-giam-doc']))
  state.rows = Array.from({ length: 1200 }, (_, i) => ({ ...ROWS[0], seq: 2000 - i, title: i === 1100 ? 'Mua máy chiếu Đà Nẵng' : 'Văn phòng phẩm', name: 'Trần Bình' }))
  const found = (await call('/api/hop-den?q=' + encodeURIComponent('may  chieu da nang'))).json()
  assert.deepEqual([found.items.map((i: { seq: number }) => i.seq), found.next], [[900], null])
  const first = (await call('/api/hop-den?q=tran%20binh')).json()
  assert.deepEqual([first.items.length, first.next], [30, 1971])
  assert.equal((await call('/api/hop-den?q=mua%20sam&cursor=1971')).json().items[0].seq, 1970)
  assert.deepEqual((await call('/api/hop-den?q=zzzz')).json(), { items: [], next: null })
  // Very long logs answer in parts: nothing yet, and where to go on.
  state.rows = Array.from({ length: 5001 }, (_, i) => ({ ...ROWS[0], seq: 6000 - i }))
  assert.deepEqual((await call('/api/hop-den?q=zzzz')).json(), { items: [], next: 1001 })
})

test('a search never confirms a title the decider\'s step hid', async (t) => {
  const { state, call } = await harness(t, U('tp.mkt', ['tp-mkt']))
  state.rows = [{ ...ROWS[0], title: 'SECRET-title', amount: 5, why: 'SECRET-why', level: 'cao', gioiHan: { title: false, thietBi: [] } }]
  assert.deepEqual((await call('/api/hop-den?q=secret')).json(), { items: [], next: null })
  const { title, amount, why } = (await call('/api/hop-den?q=mua')).json().items[0]
  assert.deepEqual([title, amount, why], [null, null, null])
})

test('the deciders to choose from are those of the records the viewer may read, by name', async (t) => {
  const { state, call } = await harness(t, U('qt', ['quan-tri-quy-trinh', 'qt-mua']))
  assert.deepEqual((await call('/api/hop-den/nguoi')).json(), { nguoi: [{ username: 'tp.kho', name: 'tp.kho' }, { username: 'tp.mkt', name: 'Trưởng phòng' }] })
  assert.ok(state.paths.find((p) => p.path.startsWith('/data/hop_den?select=nguoi,'))!.path.endsWith('&or=(nguoi.eq.%22qt%22,quy_trinh.in.(%22mua-sam%22))'))
})

test('the record comes with its check; one the viewer may not read, an unknown or a non-numeric seq is 404', async (t) => {
  const { state, call } = await harness(t, U('tp.mkt', ['tp-mkt']))
  const res = await call('/api/hop-den/5')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().check, { bamKhop: true, soKhop: true, chuoiKhop: true, dauSo: { seq: 9, hash: 'h' } })
  assert.equal(res.json().step, 'Duyệt')
  assert.equal(res.json().title, 'Mua')
  assert.match(res.json().qr, /^data:image\/png;base64,/)
  assert.equal(canCuUrl(7, 'http://h:9080/'), 'http://h:9080/#/hop-den/7')
  assert.ok(state.paths.find((p) => p.path.startsWith('/data/hop_den?select=*'))!.path.endsWith('&or=(nguoi.eq.%22tp.mkt%22)'))
  state.detail = []
  for (const seq of ['5', '1x']) {
    const no = await call(`/api/hop-den/${seq}`)
    assert.equal(no.statusCode, 404)
    assert.equal(no.json().message, 'Không tìm thấy hồ sơ quyết định này')
  }
  state.detail = undefined
  state.kiem = null
  assert.equal((await call('/api/hop-den/5')).statusCode, 404)
})

test('a username cannot widen the filter: every value is quoted and URL-encoded', async (t) => {
  const { state, call } = await harness(t, U('a",b)%+', ['x']))
  await call('/api/hop-den')
  assert.ok(listPath(state).endsWith('&or=(nguoi.eq.%22a%5C%22%2Cb%29%25%2B%22)'), listPath(state))
})

test('a process admin reads the record of a process they manage, not of another', async (t) => {
  const { state, call } = await harness(t, U('qt', ['quan-tri-quy-trinh', 'qt-mua']))
  state.detail = [{ ...ROWS[0], noi_dung: {} }]
  assert.equal((await call('/api/hop-den/5')).statusCode, 200)
  // The filter keeps mua-sam only: the other process's record is not returned by the data layer.
  assert.ok(state.paths.find((p) => p.path.startsWith('/data/hop_den?select=*'))!.path.includes('quy_trinh.in.(%22mua-sam%22)'))
  state.detail = []
  assert.equal((await call('/api/hop-den/4')).statusCode, 404)
})

test('the tracking page lists the seals with ok = all three checks, and no body', async (t) => {
  const { state, call } = await harness(t, U('gd', ['ban-giam-doc']))
  state.seals = [{ seq: 5, at: 'a', quyet_dinh: 'duyet' }, { seq: 6, at: 'b', quyet_dinh: 'tu-choi' }]
  state.kiem = ({ seq }: { seq: number }) => ({ ...GOOD, seq, chuoi_khop: seq === 5 })
  const { sealsOf } = await import('../hop-den-routes.ts')
  const gw = async (token: string, path: string, opts?: GwOptions) => (path.startsWith('/data/hop_den') ? state.seals : (state.kiem as (p: unknown) => unknown)((opts!.body as { p: unknown }).p))
  assert.deepEqual(await sealsOf(gw, 's', 'p1'), [{ seq: 5, at: 'a', decision: 'duyet', ok: true }, { seq: 6, at: 'b', decision: 'tu-choi', ok: false }])
})

test('time travel is for leaders and process admins only', async (t) => {
  for (const roles of [['nhan-vien'], ['quan-tri-he-thong']]) {
    const { state, call } = await harness(t, U('u', roles))
    const res = await call('/api/theo-ngay?ngay=2026-06-01')
    assert.equal(res.statusCode, 403)
    assert.equal(state.paths.length, 0)
  }
  const { call } = await harness(t, U('qt', ['quan-tri-quy-trinh']))
  assert.equal((await call('/api/theo-ngay?ngay=2026-06-01')).statusCode, 200)
})

test('time travel asks twice with the user token; a bad, future or rejected date is 400', async (t) => {
  const { state, call } = await harness(t, U('gd', ['ban-giam-doc']))
  const res = await call('/api/theo-ngay?ngay=2026-06-01')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), { ngay: { ngay: '2026-06-01' }, homNay: { ngay: vnToday() } })
  assert.deepEqual(state.paths.map((p) => p.token), ['user', 'user'])
  state.paths.length = 0
  for (const q of ['', '?ngay=2026-6-1', '?ngay=2026-02-30', '?ngay=2026-13-01', '?ngay=2026-01-32', '?ngay=2026-00-10', '?ngay=1999-12-31', '?ngay=2999-01-01']) {
    const bad = await call(`/api/theo-ngay${q}`)
    assert.equal(bad.statusCode, 400, q)
    assert.equal(bad.json().message, 'Ngày không hợp lệ')
  }
  assert.deepEqual(state.paths, [])
  state.sqlError = true
  assert.equal((await call('/api/theo-ngay?ngay=2026-06-01')).statusCode, 400)
})

test('time travel: a platform failure other than bad input is the house 502, not the raw 403', async (t) => {
  const { state, call } = await harness(t, U('gd', ['ban-giam-doc']))
  state.gwError = true
  const res = await call('/api/theo-ngay?ngay=2026-06-01')
  assert.equal(res.statusCode, 502)
  assert.equal(res.json().message, 'Chưa đọc được tổ chức theo ngày, hãy thử lại sau')
})

test('how often reviewers followed the suggestion, over the records the viewer may read', async (t) => {
  const { state, call } = await harness(t, U('tp.kho', ['tp-kho']))
  const res = await call('/api/hop-den/theo-goi-y')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), { coGoiY: 4, theo: 2 })
  const path = state.paths.find((p) => p.path.startsWith('/data/hop_den?select=quyet_dinh,muc:'))!.path
  assert.ok(path.includes('muc:noi_dung->impact->goiY->>muc') && path.includes('or=(nguoi.eq.'))
})

test('a minimal body (no impact, no graph) still reads, and the detail exposes xacThuc and thietBi', async (t) => {
  const xacThuc = { acr: 'passkey', authTime: 1, sid: 's' }
  const thietBi = { anh: { kind: 'photo', sha256: ['ab'] } }
  const { state, call } = await harness(t, U('gd', ['ban-giam-doc']))
  state.detail = [{ ...ROWS[0], noi_dung: { v: 1, request: { pid: 'p5', key: 'k', title: 'Mua' }, decider: { username: 'tp.mkt', name: 'Trưởng phòng' }, step: 'Duyệt', xacThuc, thietBi } }]
  const res = await call('/api/hop-den/5')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual([res.json().xacThuc, res.json().thietBi, res.json().title, res.json().step], [xacThuc, thietBi, 'Mua', 'Duyệt'])
})

test('a restricted decider reads their record without what their step hid; leaders and managers read it whole', async (t) => {
  const noi_dung = { v: 1, request: { pid: 'p5', key: 'k', title: 'SECRET-title', amount: 9, unit: 'SECRET-unit' }, decider: { username: 'tp.mkt', name: 'Trưởng phòng' }, step: 'Duyệt', decidedAt: 'd', yKien: 'lời của mình', ngoaiLe: 'cần gấp', quyTac: { dat: false, lyDo: ['SECRET-rule'] },
    graph: { version: 1 }, impact: { level: 'cao', factors: [{ text: 'SECRET-factor' }], goiY: { muc: 'chan' } }, quyChe: ['SECRET-clause'], loi: 'SECRET-loi', xacThuc: { authTime: 1 },
    thietBi: { viTri: { kind: 'location', value: 'SECRET-place' }, maVach: { kind: 'scan', value: 'seen' } }, gioiHan: { title: false, thietBi: ['maVach'] } }
  const limited = { ...ROWS[0], title: 'SECRET-title', gioiHan: noi_dung.gioiHan }
  const own = await harness(t, U('tp.mkt', ['tp-mkt']))
  own.state.rows = [limited]
  own.state.detail = [{ ...ROWS[0], noi_dung }]
  const list = await own.call('/api/hop-den')
  assert.deepEqual([list.json().items[0].title, list.json().items[0].level, list.json().items[0].decision], [null, null, 'duyet'])
  assert.match(listPath(own.state), /gioiHan:noi_dung->gioiHan/)
  const res = await own.call('/api/hop-den/5')
  assert.equal(res.statusCode, 200, res.body)
  assert.doesNotMatch(res.body, /SECRET|"cao"|"chan"/)
  assert.deepEqual(res.json().body, { v: 1, request: { pid: 'p5', key: 'k' }, decider: noi_dung.decider, step: 'Duyệt', xacThuc: noi_dung.xacThuc, decidedAt: 'd', yKien: 'lời của mình', ngoaiLe: 'cần gấp', thietBi: { maVach: noi_dung.thietBi.maVach }, gioiHan: noi_dung.gioiHan })
  assert.deepEqual([res.json().title, res.json().thietBi], [null, { maVach: noi_dung.thietBi.maVach }])
  // A title the step may read stays.
  own.state.detail = [{ ...ROWS[0], noi_dung: { ...noi_dung, gioiHan: { title: true, thietBi: [] } } }]
  assert.equal((await own.call('/api/hop-den/5')).json().title, 'SECRET-title')
  for (const user of [U('gd', ['ban-giam-doc']), U('tp.mkt', ['quan-tri-quy-trinh', 'qt-mua'])]) {
    const h = await harness(t, user)
    h.state.rows = [limited]
    h.state.detail = [{ ...ROWS[0], noi_dung }]
    assert.equal((await h.call('/api/hop-den')).json().items[0].title, 'SECRET-title')
    assert.deepEqual((await h.call('/api/hop-den/5')).json().body, noi_dung)
  }
})

test('a suggestion the decider never saw is not counted for them', async (t) => {
  const { state, call } = await harness(t, U('tp.mkt', ['tp-mkt']))
  state.suggestions = [{ quyet_dinh: 'duyet', quy_trinh: 'mua-sam', muc: 'ok', gioiHan: { title: true, thietBi: [] } }, { quyet_dinh: 'duyet', quy_trinh: 'mua-sam', muc: 'ok', gioiHan: null, process_instance_id: 'p5', task_id: 't5' }]
  assert.deepEqual((await call('/api/hop-den/theo-goi-y')).json(), { coGoiY: 1, theo: 1 })
})

// A record sealed before the mark existed: only the engine's history tells which step of which definition it was decided on.
const ruled = (reads: string[]) => {
  const g = JSON.parse(readFileSync(new URL('../../canvas/__tests__/fixtures/minimal.json', import.meta.url), 'utf8')) as CanvasGraph
  ;(g.nodes.find((n) => n.id === 'approval1')!.props as { reads?: string[] }).reads = reads
  return graphToPackage(g, { sources: SOURCES }).bpmn
}
const OLD = { v: 1, request: { pid: 'p5', key: 'k', title: 'SECRET-title' }, decider: { name: 'Trưởng phòng' }, step: 'Duyệt', impact: { level: 'cao', goiY: { muc: 'ok' } }, thietBi: { viTri: { kind: 'location', value: 'SECRET-place' }, anh: { kind: 'photo', value: 'seen' } } }

test('an unmarked record follows the rules of the definition its case ran on, not of the newest one', async (t) => {
  const { state, call } = await harness(t, U('tp.mkt', ['tp-mkt']))
  state.cases.p5 = 'mua-sam:0:0'
  state.xml['mua-sam:0:0'] = ruled(['anh'])
  state.rows = [{ ...ROWS[0], title: 'SECRET-title' }]
  state.detail = [{ ...ROWS[0], noi_dung: OLD }]
  const item = (await call('/api/hop-den')).json().items[0]
  assert.deepEqual([item.title, item.level, item.decision], [null, null, 'duyet'])
  assert.match(listPath(state), /task_id/)
  const res = await call('/api/hop-den/5')
  assert.equal(res.statusCode, 200, res.body)
  assert.doesNotMatch(res.body, /SECRET|"cao"/)
  assert.deepEqual(res.json().thietBi, { anh: OLD.thietBi.anh })
  state.suggestions = [{ quyet_dinh: 'duyet', quy_trinh: 'mua-sam', muc: 'ok', process_instance_id: 'p5', task_id: 't5' }, { quyet_dinh: 'duyet', quy_trinh: 'cong-tac', muc: 'ok', process_instance_id: 'p4', task_id: 't4' }]
  assert.deepEqual((await call('/api/hop-den/theo-goi-y')).json(), { coGoiY: 1, theo: 1 })
  // Another step of that definition has no rule: its decider saw everything.
  state.steps.t5 = 'approval9'
  assert.equal((await call('/api/hop-den/5')).json().title, 'SECRET-title')
  // Leaders read it whole, whatever the rules; only the address of the case is asked for.
  const gd = await harness(t, U('gd', ['ban-giam-doc']))
  gd.state.detail = [{ ...ROWS[0], noi_dung: OLD }]
  await gd.call('/api/hop-den')
  assert.ok(!gd.state.paths.some((p) => p.path.includes('historic-')))
  assert.deepEqual((await gd.call('/api/hop-den/5')).json().body, OLD)
})

test('a history that stops half way hides what was not checked yet', async (t) => {
  const { state, call } = await harness(t, U('tp.mkt', ['tp-mkt']))
  state.xml['mua-sam:1:1'] = ruled([])
  const many = Array.from({ length: 150 }, (_, i) => ({ quyet_dinh: 'duyet', quy_trinh: 'mua-sam', muc: 'ok', process_instance_id: 'c' + i, task_id: 'v' + i }))
  state.cases = Object.fromEntries(many.map((r) => [r.process_instance_id, 'mua-sam:1:1']))
  state.suggestions = many
  state.engineFor = 1
  assert.deepEqual((await call('/api/hop-den/theo-goi-y')).json(), { coGoiY: 0, theo: 0 })
})

test('an unmarked record hides its details when the rules cannot be known', async (t) => {
  for (const lose of [
    (s: HarnessState) => { s.engineDown = true },
    (s: HarnessState) => { s.cases = {} },
    (s: HarnessState) => { s.xml['mua-sam:0:0'] = ruled(['title']); s.cases.p5 = 'mua-sam:0:0'; s.steps = {} },
    (s: HarnessState) => { s.cases.p5 = 'mua-sam:9:9' },
  ]) {
    const { state, call } = await harness(t, U('tp.mkt', ['tp-mkt']))
    state.rows = [{ ...ROWS[0], title: 'SECRET-title' }]
    state.detail = [{ ...ROWS[0], noi_dung: OLD }]
    state.suggestions = [{ quyet_dinh: 'duyet', quy_trinh: 'mua-sam', muc: 'ok', process_instance_id: 'p5', task_id: 't5' }]
    lose(state)
    const list = await call('/api/hop-den'), one = await call('/api/hop-den/5')
    assert.deepEqual([list.statusCode, one.statusCode], [200, 200], lose.toString())
    assert.doesNotMatch(list.body + one.body, /SECRET/, lose.toString())
    assert.equal(one.json().step, 'Duyệt')
    assert.deepEqual((await call('/api/hop-den/theo-goi-y')).json(), { coGoiY: 0, theo: 0 })
  }
})

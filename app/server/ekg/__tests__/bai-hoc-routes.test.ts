// SPDX-License-Identifier: Apache-2.0
// Spec 5 (C3) through the real app with a fake gateway: who sees what, the item shape, and the 409 cases of "luat".
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import type { BaiHocListResponse, Lesson, LessonSourceRow, LessonStartField, LessonStateRow } from '../types.ts'

const bpmn = (objects: Record<string, string>, body = '') => `<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="p">` +
  Object.entries(objects).map(([id, v]) => `<dataObject id="${id}"><extensionElements><flowable:value>${v}</flowable:value></extensionElements></dataObject>`).join('') + `${body}</process></definitions>`
// A review step of a fixed group: who holds the group reads the process's lessons (Vướng mắc).
const review = (group: string) => `<userTask id="r" flowable:candidateGroups="${group}"><extensionElements><flowable:formProperty id="decision" type="enum"/></extensionElements></userTask>`
const MUA = bpmn({ quanLyNhom: 'ban-giam-doc', screeningRule: 'muaSamDk', fieldMeanings: 'soTien=amount, donVi=unit, loaiChi=category' })
const DEFS = [
  { id: 'mua-sam:3:9', key: 'mua-sam', name: 'Mua sắm', version: 3, xml: MUA },
  { id: 'mua-sam:2:5', key: 'mua-sam', name: 'Mua sắm', version: 2, xml: MUA, old: true },
  { id: 'tam-ung:1:2', key: 'tam-ung', name: 'Tạm ứng', version: 1, xml: bpmn({ quanLyNhom: 'nhom-khac' }, review('tp-ktoan')) },
  { id: 'xac-nhan-lien-thong:1:3', key: 'xac-nhan-lien-thong', name: 'Xác nhận', version: 1, xml: bpmn({}) },
]
const dmn = (rows: string) => `<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"><decision id="muaSamDk"><decisionTable hitPolicy="COLLECT">` +
  '<input><inputExpression><text>loaiChi</text></inputExpression></input><input><inputExpression><text>soTien</text></inputExpression></input><output name="reason"/>' +
  `${rows}</decisionTable></decision></definitions>`
const ROW = '<rule><inputEntry><text>== &quot;thiet-bi&quot;</text></inputEntry><inputEntry><text>&gt;= 21000000</text></inputEntry><outputEntry><text>&quot;Thiết bị cần báo giá&quot;</text></outputEntry></rule>'

const REASON = 'Thiết bị cần báo giá'
const req = (key: string, extra: Partial<LessonSourceRow> = {}): LessonSourceRow => ({ key, unit: 'tc', unit_label: 'Phòng Tài chính', category: 'thiet-bi', amount: 25_000_000, at: '2026-05-01', reasons: [{ decision: 'tu-choi', reason: REASON }], ...extra })
const ROWS: LessonSourceRow[] = [req('Request:1'), req('Request:2'), req('Request:3'), req('Request:4', { amount: 26_000_000, reasons: [] }), req('Request:5', { amount: 30_000_000, reasons: [] })]

type SavedBaiHoc = {
  quy_trinh: string
  khoa: string
  an?: boolean
  luat?: LessonStateRow['luat']
  phien_ban?: number
  nguoi: string
}

type HarnessState = {
  rows: LessonSourceRow[]
  none?: string // the process without any reason
  states: Array<LessonStateRow & { quy_trinh: string }>
  dmn: string
  saved: SavedBaiHoc[]
  links: Array<{ type: string; group: string }>
  dmnFound: boolean
  down: boolean
  optional?: string
  nguon?: { tu: string; quy_trinh: string }
}

async function harness(t: TestContext, { deXuatBaiHoc }: { deXuatBaiHoc?: AppDeps['deXuatBaiHoc'] } = {}) {
  const state: HarnessState = { rows: ROWS, states: [], dmn: dmn(''), saved: [], links: [], dmnFound: true, down: false }
  const gw = async (_token: string, path: string, opts: GwOptions = {}) => {
    if (state.down && path.startsWith('/data/rpc/ekg_bai_hoc_nguon')) throw Object.assign(new HttpError(502, 'Nền tảng từ chối yêu cầu'), { detail: 'POST -> 500' })
    let m: RegExpExecArray | null
    if (path.startsWith('/workflow/repository/process-definitions?latest=true')) return { data: DEFS.filter((d) => !d.old) }
    m = /^\/workflow\/repository\/process-definitions\?key=([^&]*)&latest=true$/.exec(path)
    if (m) return { data: DEFS.filter((d) => !d.old && d.key === decodeURIComponent(m![1])) }
    m = /^\/workflow\/repository\/process-definitions\/([^/?]+)\/resourcedata$/.exec(path)
    if (m) return DEFS.find((d) => d.id === decodeURIComponent(m![1]))!.xml
    m = /^\/workflow\/repository\/process-definitions\/([^/?]+)\/identitylinks$/.exec(path)
    if (m) return state.links
    m = /^\/workflow\/repository\/process-definitions\/([^/?]+)$/.exec(path)
    if (m) return DEFS.find((d) => d.id === decodeURIComponent(m[1])) ?? Promise.reject(Object.assign(new HttpError(404, 'Nền tảng từ chối yêu cầu'), { detail: 'GET -> 404' }))
    if (path.startsWith('/workflow/form/form-data?processDefinitionId=')) {
      return { formProperties: [{ id: 'soTien', name: 'Số tiền', type: 'long', required: state.optional !== 'soTien' }, { id: 'loaiChi', name: 'Loại chi', type: 'enum', required: state.optional !== 'loaiChi', enumValues: [{ id: 'thiet-bi', name: 'Thiết bị' }, { id: 'khac', name: 'Khác' }] }] }
    }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?key=muaSamDk&latest=true')) return { data: state.dmnFound ? [{ deploymentId: 'd1', resourceName: 'mua-sam.dmn' }] : [] }
    if (path === '/workflow-dmn/dmn-repository/deployments/d1/resourcedata/mua-sam.dmn') return state.dmn
    if (path === '/data/rpc/ekg_bai_hoc_nguon') { state.nguon = (opts.body as { p: { tu: string; quy_trinh: string } }).p; return state.nguon.quy_trinh === state.none ? [] : state.rows }
    if (path.startsWith('/data/bai_hoc?quy_trinh=eq.')) return state.states.filter((s) => path.endsWith(s.quy_trinh))
    if (path === '/data/rpc/bai_hoc_luu') {
      const p = (opts.body as { p: SavedBaiHoc }).p
      state.saved.push(p)
      const old = state.states.find((s) => s.khoa === p.khoa)
      const row = { quy_trinh: p.quy_trinh, khoa: p.khoa, an: p.an ?? old?.an ?? false, luat: p.luat ?? old?.luat ?? null, phien_ban: p.phien_ban ?? old?.phien_ban ?? null, nguoi: p.nguoi, at: '2026-11-06T00:00:00Z' }
      state.states = [...state.states.filter((s) => s.khoa !== p.khoa), row]
      return row
    }
    if (path === '/workflow/query/historic-process-instances') return { data: ((opts.body as { processInstanceIds: string[] }).processInstanceIds).map((id) => ({ id, processDefinitionId: 'mua-sam:3:9', startTime: '2026-05-01T00:00:00Z', endTime: id === 'p2' ? '2026-05-02T00:00:00Z' : null, endActivityId: 'end-rejected',
      variables: [{ name: 'title', value: 'Mua máy ' + id }] })) }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const users: Record<string, string[]> = { admin: ['quan-tri-quy-trinh', 'ban-giam-doc'], lonely: ['quan-tri-quy-trinh'], staff: ['nv-mkt'], reviewer: ['tp-ktoan', 'nhan-vien'], both: ['quan-tri-quy-trinh', 'ban-giam-doc', 'tp-ktoan'] }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', ...((deXuatBaiHoc && { deXuatBaiHoc }) as { deXuatBaiHoc?: AppDeps['deXuatBaiHoc'] }),
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async (header: string | undefined) => {
      const who = /^Bearer (\w+)$/.exec(header ?? '')?.[1]
      if (!users[who!]) throw new HttpError(401, 'Chưa đăng nhập')
      return { username: `u.${who}`, roles: users[who!], token: who! } as AuthUser
    } } as AppDeps)
  t.after(() => app.close())
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown, as = 'admin') => app.inject({ method, url, headers: { authorization: `Bearer ${as}` }, ...((payload && { payload }) as { payload?: string | object }) })
  return { state, call, app }
}

const GOOD = { quyTrinh: 'mua-sam', ma: 'thiet bi can bao gia', version: 3, text: REASON, category: 'thiet-bi', min: 21_000_000 }

test('the lessons page is for administrators who manage the process and reviewers of it', async (t) => {
  const { call } = await harness(t)
  const res = await call('GET', '/api/bai-hoc', null, 'staff')
  assert.equal(res.statusCode, 403)
  assert.equal(res.json().message, 'Chỉ quản trị quy trình được dùng chức năng này')
  assert.deepEqual((await call('GET', '/api/bai-hoc', null, 'lonely')).json(), { processes: [], quyTrinh: null, quanTri: false, fields: null, reasonsTable: false, items: [] })
  for (const key of ['tam-ung', 'khong-co', 'xac-nhan-lien-thong']) {
    const no = await call('GET', `/api/bai-hoc?quyTrinh=${key}`)
    assert.equal(no.statusCode, 404, key)
    assert.equal(no.json().message, 'Không tìm thấy quy trình này')
  }
  assert.equal((await call('GET', '/api/bai-hoc?quyTrinh=')).statusCode, 400)
  // A reviewer reads the lessons of the processes they review, and may not act on them.
  const read = await call('GET', '/api/bai-hoc', null, 'reviewer')
  assert.equal(read.statusCode, 200, read.body)
  assert.deepEqual([read.json().processes, read.json().quyTrinh, read.json().quanTri], [[{ key: 'tam-ung', name: 'Tạm ứng' }], 'tam-ung', false])
  assert.equal((await call('GET', '/api/bai-hoc?quyTrinh=mua-sam', null, 'reviewer')).statusCode, 404)
  assert.equal((await call('POST', '/api/bai-hoc/an', { quyTrinh: 'tam-ung', ma: 'x', an: true }, 'reviewer')).statusCode, 403)
})

test('the page opens at the first process that has a reason to show', async (t) => {
  const { state, call } = await harness(t)
  const open = async () => (await call('GET', '/api/bai-hoc', null, 'both')).json()
  const [first, second] = (await open()).processes.map((p: { key: string }) => p.key)
  assert.equal((await open()).quyTrinh, first)
  state.none = first
  assert.equal((await open()).quyTrinh, second)
  state.rows = []
  assert.equal((await open()).quyTrinh, first, 'none has one')
  assert.equal((await call('GET', `/api/bai-hoc?quyTrinh=${second}`, null, 'both')).json().quyTrinh, second)
})

test('the page lists managed processes and the full item', async (t) => {
  const { state, call } = await harness(t)
  const res = await call('GET', '/api/bai-hoc')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(body.processes, [{ key: 'mua-sam', name: 'Mua sắm' }])
  assert.equal(body.quyTrinh, 'mua-sam')
  assert.equal(body.quanTri, true)
  assert.deepEqual(body.fields, { category: 'loaiChi', amount: 'soTien' })
  assert.equal(body.reasonsTable, true)
  assert.match(state.nguon!.tu, /^\d{4}-\d{2}-\d{2}$/)
  assert.equal(state.nguon!.quy_trinh, 'mua-sam')
  assert.deepEqual(body.items, [{
    ma: 'thiet bi can bao gia', text: REASON, count: 3, requests: 3, tuChoi: 3, boSung: 0,
    units: [{ code: 'tc', label: 'Phòng Tài chính', count: 3 }], categories: [{ id: 'thiet-bi', label: 'Thiết bị', count: 3 }],
    first: '2026-05-01', last: '2026-05-01', hidden: false, rule: null,
    proposal: { category: { field: 'loaiChi', id: 'thiet-bi', label: 'Thiết bị' }, amount: { field: 'soTien', min: 25_000_000 }, text: REASON, matched: 5, hits: 3 },
  }])
})

test('the cases behind a reason: those the reader may open, the newest first, and how many there are in all', async (t) => {
  const { state, call, app } = await harness(t)
  state.rows = [req('Request:pi:p1', { at: '2026-04-01' }), req('Request:pi:p2', { at: '2026-05-01' }), req('Request:pi:p3', { at: '2026-03-01' }), req('Request:import:7')]
  const asked: string[][] = []
  app.caseLinks = async (_user, ids) => { asked.push(ids); return { cases: new Map([['p1', '#/ung-dung/mua-sam/ho-so/p1'], ['p2', '#/de-nghi/p2']]), tasks: new Set() } }
  const url = (ma: string, key = 'mua-sam') => `/api/bai-hoc/ho-so?quyTrinh=${key}&ma=${encodeURIComponent(ma)}`
  const res = await call('GET', url(GOOD.ma))
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(asked, [['p2', 'p1', 'p3']], 'a request from the old ledger has no page')
  assert.deepEqual(res.json(), { total: 4, rows: [
    { id: 'p2', title: 'Mua máy p2', at: '2026-05-01T00:00:00Z', state: 'Từ chối', href: '#/de-nghi/p2' },
    { id: 'p1', title: 'Mua máy p1', at: '2026-05-01T00:00:00Z', state: 'Đang xử lý', href: '#/ung-dung/mua-sam/ho-so/p1' }] })
  app.caseLinks = async () => ({ cases: new Map(), tasks: new Set() })
  assert.deepEqual((await call('GET', url(GOOD.ma))).json(), { total: 4, rows: [] })
  assert.equal((await call('GET', url('khong co'))).statusCode, 404)
  assert.equal((await call('GET', url(GOOD.ma), null, 'reviewer')).statusCode, 404, 'not a process they review')
  assert.equal((await call('GET', url(GOOD.ma), null, 'staff')).statusCode, 403)
  assert.equal((await call('GET', '/api/bai-hoc/ho-so?quyTrinh=mua-sam')).statusCode, 400)
})

test('a platform failure reads as 502', async (t) => {
  const { state, call } = await harness(t)
  state.down = true
  assert.equal((await call('GET', '/api/bai-hoc')).statusCode, 502)
})

test('an: hides and shows a lesson, 404 for an unknown key, 400 for a bad body', async (t) => {
  const { state, call } = await harness(t)
  const res = await call('POST', '/api/bai-hoc/an', { quyTrinh: 'mua-sam', ma: 'thiet bi can bao gia', an: true })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().item.hidden, true)
  assert.deepEqual(state.saved, [{ quy_trinh: 'mua-sam', khoa: 'thiet bi can bao gia', nguoi: 'u.admin', an: true }])
  assert.equal((await call('POST', '/api/bai-hoc/an', { ...GOOD, an: false })).json().item.hidden, false)
  const none = await call('POST', '/api/bai-hoc/an', { quyTrinh: 'mua-sam', ma: 'khac', an: true })
  assert.equal(none.statusCode, 404)
  assert.equal(none.json().message, 'Không tìm thấy bài học này')
  assert.equal((await call('POST', '/api/bai-hoc/an', { quyTrinh: 'tam-ung', ma: 'x', an: true })).statusCode, 404)
  assert.equal((await call('POST', '/api/bai-hoc/an', {}, 'staff')).statusCode, 403)
  for (const body of [null, {}, { quyTrinh: 'mua-sam', ma: 'x', an: 'yes' }, { quyTrinh: 'mua-sam', ma: '', an: true }, { quyTrinh: 5, ma: 'x', an: true }]) {
    const bad = await call('POST', '/api/bai-hoc/an', body)
    assert.equal(bad.statusCode, 400, JSON.stringify(body))
    assert.equal(bad.json().message, 'Thiếu hoặc sai thông tin')
  }
})

test('luat: 409 for a wrong version and for a DMN without the row, 200 with it', async (t) => {
  const { state, call } = await harness(t)
  const wrong = await call('POST', '/api/bai-hoc/luat', { ...GOOD, version: 2 })
  assert.equal(wrong.statusCode, 409)
  assert.equal(wrong.json().message, 'Phiên bản đang chạy chưa có luật này')
  assert.equal((await call('POST', '/api/bai-hoc/luat', GOOD)).statusCode, 409)
  state.dmn = dmn(ROW.replace('21000000', '22000000'))
  assert.equal((await call('POST', '/api/bai-hoc/luat', GOOD)).statusCode, 409)
  state.dmnFound = false
  assert.equal((await call('POST', '/api/bai-hoc/luat', GOOD)).statusCode, 409)
  assert.deepEqual(state.saved, [] as SavedBaiHoc[])
  state.dmnFound = true
  state.dmn = dmn(ROW)
  const ok = await call('POST', '/api/bai-hoc/luat', GOOD)
  assert.equal(ok.statusCode, 200, ok.body)
  assert.deepEqual(ok.json().item.rule, { text: REASON, category: 'thiet-bi', min: 21_000_000, version: 3, by: 'u.admin', at: '2026-11-06T00:00:00Z' })
  assert.equal(ok.json().item.proposal, null)
  assert.deepEqual(state.saved[0].luat, { text: REASON, category: 'thiet-bi', min: 21_000_000, field_category: 'loaiChi', field_amount: 'soTien' })
  assert.equal(state.saved[0].phien_ban, 3)
  assert.equal((await call('POST', '/api/bai-hoc/luat', { ...GOOD, ma: 'khac' })).statusCode, 404)
})

test('luat: malformed bodies are 400, a non-admin 403', async (t) => {
  const { call } = await harness(t)
  assert.equal((await call('POST', '/api/bai-hoc/luat', GOOD, 'staff')).statusCode, 403)
  for (const patch of [{ version: '3' }, { text: '' }, { text: '"{}"' }, { category: '' }, { min: 0 }, { min: 1.5 }, { min: '21' }, { quyTrinh: undefined }]) {
    const bad = await call('POST', '/api/bai-hoc/luat', { ...GOOD, ...patch })
    assert.equal(bad.statusCode, 400, JSON.stringify(patch))
    assert.equal(bad.json().message, 'Thiếu hoặc sai thông tin')
  }
  assert.equal((await call('POST', '/api/bai-hoc/luat', null)).statusCode, 400)
})

test('canh-bao: for anyone who may start the process; no key, unit, amount or person', async (t) => {
  const { state, call } = await harness(t)
  state.links = [{ type: 'candidate', group: 'nv-mkt' }]
  const res = await call('GET', '/api/bai-hoc/canh-bao?processId=mua-sam:3:9', null, 'staff')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), { fields: { category: 'loaiChi', amount: 'soTien' }, items: [{ text: REASON, count: 3, categories: ['thiet-bi'] }] })
  assert.doesNotMatch(res.body, /Request:|tc|25000000|u\.admin|Phòng/)
  state.states = [{ quy_trinh: 'mua-sam', khoa: 'thiet bi can bao gia', an: true, luat: null, phien_ban: null, nguoi: 'x', at: '2026-06-01T00:00:00Z' }]
  assert.deepEqual((await call('GET', '/api/bai-hoc/canh-bao?processId=mua-sam:3:9', null, 'staff')).json().items, [])
  state.links = [{ type: 'candidate', group: 'khac' }]
  assert.equal((await call('GET', '/api/bai-hoc/canh-bao?processId=mua-sam:3:9', null, 'staff')).statusCode, 403)
  assert.equal((await call('GET', '/api/bai-hoc/canh-bao?processId=xac-nhan-lien-thong:1:3', null, 'staff')).statusCode, 403)
  for (const q of ['', '?processId=', `?processId=${'a'.repeat(201)}`]) assert.equal((await call('GET', `/api/bai-hoc/canh-bao${q}`, null, 'staff')).statusCode, 400, q)
})

const OLD = { quy_trinh: 'mua-sam', khoa: 'thiet bi can bao gia', an: false, luat: { text: REASON, category: 'thiet-bi', min: 21_000_000 }, phien_ban: 4, nguoi: 'u.a', at: '2026-06-01T00:00:00Z' }
const NCC = [req('Request:1', { reasons: [{ decision: 'tu-choi', reason: REASON }] }), req('Request:2', { reasons: [{ decision: 'tu-choi', reason: `${REASON} NCC` }] }),
  req('Request:3', { reasons: [{ decision: 'tu-choi', reason: `${REASON} NCC` }] })]

test('one state row per lesson: hiding after a label change keeps the rule, and the rule after hiding keeps the hiding', async (t) => {
  const { state, call } = await harness(t)
  state.rows = NCC
  state.states = [OLD]
  const hide = await call('POST', '/api/bai-hoc/an', { quyTrinh: 'mua-sam', ma: 'thiet bi can bao gia ncc', an: true })
  assert.equal(hide.statusCode, 200, hide.body)
  assert.equal(hide.json().item.ma, 'thiet bi can bao gia ncc')
  assert.equal(state.saved[0].khoa, 'thiet bi can bao gia')
  assert.equal(hide.json().item.hidden, true)
  assert.equal(hide.json().item.rule.version, 4)
  state.links = []
  const warn = await call('GET', '/api/bai-hoc/canh-bao?processId=mua-sam:3:9', null, 'staff')
  assert.deepEqual(warn.json().items, [])
  // reverse: hidden under the old key, the rule recorded later
  state.states = [{ ...OLD, luat: null, phien_ban: null, an: true }]
  state.saved = []
  state.dmn = dmn(ROW.replace('21000000', '25000000'))
  const ok = await call('POST', '/api/bai-hoc/luat', { ...GOOD, ma: 'thiet bi can bao gia ncc', min: 25_000_000 })
  assert.equal(ok.statusCode, 200, ok.body)
  assert.equal(state.saved[0].khoa, 'thiet bi can bao gia')
  assert.equal(ok.json().item.hidden, true)
  assert.equal(ok.json().item.rule.min, 25_000_000)
})

test('a lesson with a very long reason can still be hidden', async (t) => {
  const { state, call } = await harness(t)
  const long = `Thiết bị cần báo giá ${'rất kỹ '.repeat(60)}`
  state.rows = [1, 2, 3].map((i) => req(`Request:${i}`, { reasons: [{ decision: 'tu-choi', reason: long }] }))
  const list = (await call('GET', '/api/bai-hoc')).json().items
  assert.equal(list[0].ma.length, 300)
  const res = await call('POST', '/api/bai-hoc/an', { quyTrinh: 'mua-sam', ma: list[0].ma, an: true })
  assert.equal(res.statusCode, 200, res.body)
  state.links = []
  assert.deepEqual((await call('GET', '/api/bai-hoc/canh-bao?processId=mua-sam:3:9', null, 'staff')).json().items, [])
})

test('a proposal needs both fields to be required fields of the start form', async (t) => {
  const { state, call } = await harness(t)
  assert.ok((await call('GET', '/api/bai-hoc')).json().items[0].proposal)
  for (const optional of ['loaiChi', 'soTien']) {
    state.optional = optional
    const body = (await call('GET', '/api/bai-hoc')).json()
    assert.equal(body.fields, null)
    assert.equal(body.items[0].proposal, null)
  }
})

test('canh-bao refuses an old definition id', async (t) => {
  const { state, call } = await harness(t)
  state.links = []
  const res = await call('GET', '/api/bai-hoc/canh-bao?processId=mua-sam:2:5', null, 'staff')
  assert.equal(res.statusCode, 409)
  assert.match(res.json().message, /vừa được cập nhật/)
})

test('canh-bao: an unknown definition id is 404, not a platform failure', async (t) => {
  const { state, call } = await harness(t)
  state.links = [{ type: 'candidate', group: 'nv-mkt' }]
  assert.equal((await call('GET', '/api/bai-hoc/canh-bao?processId=khong-co:1:x', null, 'staff')).statusCode, 404)
})

test('with two state rows a write goes to the newest, so hiding and the rule both survive', async (t) => {
  const { state, call } = await harness(t)
  state.rows = NCC
  const NEW = { ...OLD, khoa: 'thiet bi can bao gia ncc', luat: null, phien_ban: null, an: true, at: '2026-07-01T00:00:00Z' }
  state.states = [{ ...OLD, luat: null, phien_ban: null, an: false }, NEW]
  state.dmn = dmn(ROW)
  const ok = await call('POST', '/api/bai-hoc/luat', { ...GOOD, ma: 'thiet bi can bao gia ncc' })
  assert.equal(ok.statusCode, 200, ok.body)
  assert.equal(state.saved[0].khoa, 'thiet bi can bao gia ncc')
  assert.equal(ok.json().item.hidden, true)
  assert.equal(ok.json().item.rule.version, 3)
  // reverse: the newer row has the rule; hiding keeps it
  state.saved = []
  state.states = [{ ...OLD, luat: null, phien_ban: null, an: false }, { ...NEW, an: false, luat: OLD.luat, phien_ban: 4 }]
  const hide = await call('POST', '/api/bai-hoc/an', { quyTrinh: 'mua-sam', ma: 'thiet bi can bao gia ncc', an: true })
  assert.equal(state.saved[0].khoa, 'thiet bi can bao gia ncc')
  assert.equal(hide.json().item.hidden, true)
  assert.equal(hide.json().item.rule.version, 4)
})

// K5: the change a lesson asks for is proposed for a process the administrator manages, with the form it may touch; nothing is written.
test('de-xuat: the proposal gets the lesson and the writable start form; others 403 or 404; nothing is saved', async (t) => {
  const asked: Array<{ processName: string; lesson: Lesson; fields: LessonStartField[] }> = []
  const deXuatBaiHoc = { deXuat: async (x: { processName: string; lesson: Lesson; fields: LessonStartField[] }) => (asked.push(x), { loai: 'sua_muc' as const, muc: 'soTien', ten: 'Số tiền', batBuoc: false, goiY: 'Ghi đủ VAT', lyDo: 'x', boi: 'ai' as const }) } as AppDeps['deXuatBaiHoc']
  const { state, call } = await harness(t, { deXuatBaiHoc })
  const res = await call('POST', '/api/bai-hoc/de-xuat', { quyTrinh: 'mua-sam', ma: GOOD.ma })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), { deXuat: { loai: 'sua_muc', muc: 'soTien', ten: 'Số tiền', batBuoc: false, goiY: 'Ghi đủ VAT', lyDo: 'x', boi: 'ai' }, version: 3 })
  assert.equal(asked[0].processName, 'Mua sắm')
  assert.equal(asked[0].lesson.text, REASON)
  assert.deepEqual(asked[0].fields.map((f) => f.id), ['soTien', 'loaiChi'])
  assert.deepEqual(state.saved, [] as SavedBaiHoc[])
  assert.equal((await call('POST', '/api/bai-hoc/de-xuat', { quyTrinh: 'mua-sam', ma: 'khong co' })).statusCode, 404)
  assert.equal((await call('POST', '/api/bai-hoc/de-xuat', { quyTrinh: 'tam-ung', ma: GOOD.ma })).statusCode, 404)
  assert.equal((await call('POST', '/api/bai-hoc/de-xuat', { quyTrinh: 'mua-sam' })).statusCode, 400)
  assert.equal((await call('POST', '/api/bai-hoc/de-xuat', { quyTrinh: 'mua-sam', ma: GOOD.ma }, 'staff')).statusCode, 403)
})

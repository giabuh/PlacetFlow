// SPDX-License-Identifier: Apache-2.0
// The panel's route (reviewers and staff of an expense request only), the admin's "sync now", the inbox level and the batch
// approval that leaves Cao and above to be read one by one, through the real app with a fake gateway.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'

const VARS: Record<string, unknown> = { initiator: 'nv.mkt', title: 'Mua bản quyền', soTien: 45_000_000, donVi: 'mkt', fieldMeanings: 'soTien=amount, donVi=unit', aiVerdict: 'hop-le' }
const list = (o: Record<string, unknown>) => Object.entries(o).map(([name, value]) => ({ name, value }))
const BUDGET = { key: 'Budget:mkt:2026', label: 'Ngân sách Phòng Marketing 2026', props: { unit: 'mkt', year: 2026, limit: 600_000_000, headThreshold: 50_000_000 } }
const SLICE: {
  budget: typeof BUDGET
  nextBudget: null
  unit: null
  submitter: null
  vendor: null
  category: null
  peers: Array<Record<string, unknown>>
  vendorRecords: unknown[]
  contacts: unknown[]
  state: { version: number }
} = { budget: BUDGET, nextBudget: null, unit: null, submitter: null, vendor: null, category: null, peers: [], vendorRecords: [], contacts: [], state: { version: 1 } }
// 500.000.000 đ approved in March: approving 45.000.000 đ more uses 90% of the budget.
const HIGH = { ...SLICE, peers: [{ key: 'Request:import:T-1', label: 'Khoản cũ', props: { unit: 'mkt', year: 2026, process: 'mua-sam', category: null, vendor: null,
  submitter: 'nv.mkt', status: 'approved', sentBack: false, reasons: [], amount: 500_000_000, submittedAt: '2026-03-01', decidedAt: '2026-03-01' } }] }

type SealRecord = {
  token: string
  body: { p: { process_instance_id: string; task_id: string; quy_trinh: string; quyet_dinh: string; nguoi: string; noi_dung: { impact: { level: string } | null; hienThi?: string; tinhToan?: { level: string }; troLy?: { viec: string; cau: string; kenh?: string } } } }
  order: number
}

type HarnessOver = {
  user?: { username: string; roles: string[]; token: string }
  review?: boolean
  vars?: Record<string, unknown>
  slice?: typeof SLICE
  version?: number
  sealDown?: boolean
  reject?: boolean
  stateDown?: boolean
  sliceDown?: boolean
  tokenDownAfterComplete?: boolean
  ekgSync?: { run: () => Promise<Record<string, unknown>>; touch: () => void; start: () => void }
  logger?: boolean | Record<string, unknown>
  narrate?: () => Promise<{ text: string; by: string }>
  more?: string[] // tasks beside t1, the same request again
  task?: { id: string; name: string; taskDefinitionKey: string; processInstanceId: string; processDefinitionId: string; assignee: string | null }
}

async function harness(t: TestContext, over: HarnessOver = {}) {
  const state: {
    user: { username: string; roles: string[]; token: string }
    review: boolean
    vars: Record<string, unknown>
    slice: typeof SLICE
    version: number
    touches: number
    seals: SealRecord[]
    order: string[]
    completes?: unknown[]
    sealDown?: boolean
    reject?: boolean
    stateDown?: boolean
    sliceDown?: boolean
    tokenDownAfterComplete?: boolean
    ekgSync?: HarnessOver['ekgSync']
    logger?: HarnessOver['logger']
    task: { id: string; name: string; taskDefinitionKey: string; processInstanceId: string; processDefinitionId: string; assignee: string | null }
  } = { user: { username: 'tp.mkt', roles: ['tp-mkt'], token: 'user' }, review: true, vars: VARS, slice: SLICE, version: 1, touches: 0, seals: [], order: [],
    task: { id: 't1', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'p1', processDefinitionId: 'mua-sam:1:5', assignee: null }, ...over }
  const gw = async (_token: string, asked: string, opts: GwOptions = {}): Promise<unknown> => {
    const twin = over.more?.find((id) => new RegExp(`\\b${id}\\b`).test(asked))
    const path = twin ? asked.replace(twin, 't1') : asked
    if (opts.raw) return '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="p"/></definitions>'
    if (path === '/data/rpc/ghi_hop_den') {
      state.seals.push({ token: _token, body: opts.body as SealRecord['body'], order: state.order.length })
      if (state.sealDown) throw new HttpError(502, 'Nền tảng từ chối yêu cầu')
      return { seq: 1 }
    }
    if (path === '/workflow/runtime/tasks/t1') {
      if (opts.method) { state.order.push('complete'); (state.completes ??= []).push(opts.body); if (state.reject) throw Object.assign(new Error('x'), { detail: 'POST -> 409' }) }
      return opts.method ? null : { ...state.task, id: twin ?? state.task.id }
    }
    if (path === '/workflow/runtime/tasks/t1/identitylinks') return [{ type: 'candidate', group: 'tp-mkt' }]
    if (path.startsWith('/workflow/form/form-data?taskId=')) {
      return { formProperties: state.review ? [{ id: 'decision', name: 'Quyết định', type: 'enum', writable: true, required: true, enumValues: [{ id: 'duyet' }, { id: 'tu-choi' }] }, { id: 'comment', name: 'Ý kiến', type: 'string', writable: true }]
        : [{ id: 'title', name: 'Tiêu đề', type: 'string', writable: true }] }
    }
    if (path === '/workflow/runtime/process-instances/p1/variables') return list(state.vars)
    if (path === '/workflow/history/historic-process-instances/p1') return { id: 'p1', startTime: '2026-10-31T20:00:00.000Z' }
    if (path === '/data/rpc/ekg_state') {
      state.order.push('state')
      if (state.stateDown) throw new HttpError(502, 'Nền tảng từ chối yêu cầu')
    }
    if (path === '/data/rpc/ekg_state') return { version: state.version, syncedAt: '2026-11-01T01:00:00Z', error: null, errorAt: null }
    if (path === '/data/rpc/ekg_slice') {
      if (state.sliceDown) throw new HttpError(502, 'Nền tảng từ chối yêu cầu')
      return state.slice
    }
    if (path === '/workflow/query/tasks') return { data: (opts.body as { assignee?: unknown }).assignee ? [] : [{ ...state.task, variables: list(state.vars) }] }
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 1, data: [{ id: 'mua-sam:1:5', key: 'mua-sam', name: 'Mua sắm' }] }
    if (path.startsWith('/data/cau_hinh?')) return []
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const ekgSync = state.ekgSync ?? { run: async () => ({}), touch: () => { state.touches++ }, start() {} }
  const app = await buildApp({ logger: state.logger ?? false, gw, bffToken: async () => { if (state.tokenDownAfterComplete && state.order.includes('complete')) throw new Error('keycloak down'); return 'service' }, ekgSync,
    verifyUser: async (header: string | undefined) => { if (!header) throw new HttpError(401, 'Chưa đăng nhập'); return state.user },
    narrateImpact: over.narrate ?? (async () => ({ text: 'Tóm tắt', by: 'template' })) } as unknown as AppDeps)
  t.after(() => app.close())
  const call = (method: 'GET' | 'POST', url: string, payload?: object) => app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...(payload && { payload }) })
  return { state, call }
}

test('a reviewer or staff member of an expense request gets its impact; the submitter\'s step and other processes get none', async (t) => {
  const { state, call } = await harness(t)
  const res = await call('GET', '/api/tasks/t1/impact')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().level, 'trung-binh')
  assert.deepEqual(res.json().summary, { text: 'Tóm tắt', by: 'template' })
  assert.equal(res.json().syncedAt, '2026-11-01T01:00:00Z')
  const quiet = await call('GET', '/api/tasks/t1/impact?gon=1')
  assert.equal(quiet.json().summary, null, 'gon=1: the figures without the AI summary')
  assert.equal(quiet.json().level, 'trung-binh')
  state.review = false
  assert.equal((await call('GET', '/api/tasks/t1/impact')).statusCode, 200, 'a staff step: candidate groups, no decision, no assignee')
  state.task = { ...state.task, taskDefinitionKey: 'supplement', assignee: 'nv.mkt' }
  assert.equal((await call('GET', '/api/tasks/t1/impact')).statusCode, 404)
  state.review = true
  state.task = { ...state.task, taskDefinitionKey: 'tpReview', assignee: null }
  state.vars = { initiator: 'sv1', title: 'Đi xe buýt' }
  const other = await call('GET', '/api/tasks/t1/impact')
  assert.equal(other.statusCode, 404)
  assert.match(other.json().message, /không có số tiền và đơn vị chịu chi/)
  state.user = { ...state.user, roles: ['khac'] }
  assert.equal((await call('GET', '/api/tasks/t1/impact')).statusCode, 403)
})

test('an expense request whose amount or unit is invalid answers 422, not the 404 of a process without an amount', async (t) => {
  const { state, call } = await harness(t)
  for (const vars of [{ ...VARS, soTien: 0 }, { ...VARS, soTien: 'abc' }, { ...VARS, donVi: '' }]) {
    state.vars = vars
    const res = await call('GET', '/api/tasks/t1/impact')
    assert.equal(res.statusCode, 422, JSON.stringify(vars))
    assert.equal(res.json().message, 'Hồ sơ này chưa có số tiền hoặc đơn vị chịu chi hợp lệ')
  }
})

test('a graph that cannot be read answers 503 with a plain message', async (t) => {
  const { call } = await harness(t, { sliceDown: true })
  const res = await call('GET', '/api/tasks/t1/impact')
  assert.equal(res.statusCode, 503)
  assert.equal(res.json().message, 'Chưa tính được tác động, hãy thử lại sau')
})

test('the inbox shows each expense task\'s level; batch approval leaves Cao and above, or a failed level, to be read', async (t) => {
  const { state, call } = await harness(t)
  assert.equal((await call('GET', '/api/tasks')).json()[0].impactLevel, 'trung-binh')
  assert.equal((await call('GET', '/api/tasks')).json()[0].impactFailed, false)
  state.version = 2
  state.slice = HIGH
  const high = await call('POST', '/api/tasks/batch', { ids: ['t1'] })
  assert.equal(high.statusCode, 200, high.body)
  assert.deepEqual(high.json(), { done: [], skipped: [{ id: 't1', message: 'Mức tác động Cao, hãy xem từng hồ sơ' }] })
  state.version = 3
  state.sliceDown = true
  const failed = (await call('GET', '/api/tasks')).json()[0]
  assert.equal(failed.impactLevel, null, 'the inbox still opens')
  assert.equal(failed.impactFailed, true, 'the inbox tells a failed level from no amount')
  assert.equal((await call('POST', '/api/tasks/batch', { ids: ['t1'] })).json().skipped[0].message, 'Chưa tính được mức tác động, hãy xem từng hồ sơ')
  state.version = 4
  state.sliceDown = false
  state.slice = SLICE
  assert.deepEqual((await call('POST', '/api/tasks/batch', { ids: ['t1'] })).json().done, ['t1'])
  assert.equal(state.touches, 1, 'a decision updates the graph')
  state.vars = { ...VARS, soTien: '' }
  const nofacts = await call('POST', '/api/tasks/batch', { ids: ['t1'] })
  assert.deepEqual(nofacts.json().done, [], 'no amount: not approved in bulk')
  assert.equal(nofacts.json().skipped[0].message, 'Chưa tính được mức tác động, hãy xem từng hồ sơ')
})

test('only a system administrator runs a sync now; a failure says so without internals', async (t) => {
  let runs = 0
  const ekgSync = { run: async () => { if (++runs > 1) throw new Error('database down'); return { nodes: 3, edges: 2, inserted: 5, closed: 0, version: 2, at: '2026-11-01T01:00:00Z' } }, touch() {}, start() {} }
  const { state, call } = await harness(t, { ekgSync })
  assert.equal((await call('POST', '/api/admin/ekg/sync')).statusCode, 403)
  state.user = { ...state.user, roles: ['quan-tri-he-thong'] }
  const ok = await call('POST', '/api/admin/ekg/sync')
  assert.equal(ok.statusCode, 200, ok.body)
  assert.equal(ok.json().nodes, 3)
  const down = await call('POST', '/api/admin/ekg/sync')
  assert.equal(down.statusCode, 502)
  assert.doesNotMatch(down.body, /database down/)
})

test('a review decision seals the impact the reviewer saw: after Flowable accepts, with the service token; a failed seal never fails the decision', async (t) => {
  const { state, call } = await harness(t)
  const { dau } = (await call('GET', '/api/tasks/t1/impact')).json()
  const res = await call('POST', '/api/tasks/t1', { values: { decision: 'duyet' }, daXem: { tacDong: dau } })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(state.seals.length, 1)
  const [{ token, body }] = state.seals
  assert.equal(token, 'service')
  assert.deepEqual(Object.keys(body.p), ['process_instance_id', 'task_id', 'quy_trinh', 'quyet_dinh', 'nguoi', 'noi_dung'])
  assert.deepEqual([body.p.process_instance_id, body.p.task_id, body.p.quy_trinh, body.p.quyet_dinh, body.p.nguoi], ['p1', 't1', 'mua-sam', 'duyet', 'tp.mkt'])
  assert.deepEqual([body.p.noi_dung.hienThi, body.p.noi_dung.impact!.level], ['da-hien', 'trung-binh'])
  assert.equal(state.order[state.seals[0].order - 1], 'complete', 'written after the Flowable complete')
  state.sealDown = true
  assert.equal((await call('POST', '/api/tasks/t1', { values: { decision: 'tu-choi', comment: 'Hết hạn mức' } })).statusCode, 200)
  assert.equal(state.seals.length, 2)
})

test('a decision made before the impact was on the screen is sealed as such; what the browser sends is a name, never figures', async (t) => {
  const { state, call } = await harness(t)
  const decide = async (daXem?: unknown) => (await call('POST', '/api/tasks/t1', { values: { decision: 'duyet' }, ...(daXem !== undefined && { daXem }) })).statusCode
  assert.equal(await decide({ tacDong: null }), 200)
  assert.equal(await decide({ tacDong: 'ffffffffffffffff' }), 200)
  assert.equal(await decide(), 200)
  assert.deepEqual(state.seals.map(({ body: { p } }) => [p.noi_dung.hienThi, p.noi_dung.impact, p.noi_dung.tinhToan!.level]),
    [['chua-hien', null, 'trung-binh'], ['khong-khop', null, 'trung-binh'], ['khong-ro', null, 'trung-binh']])
  assert.ok(state.completes!.every((b) => !JSON.stringify(b).includes('tacDong')), 'never in the workflow')
  for (const bad of [null, 'x', {}, { tacDong: 'thap' }, { tacDong: { level: 'thap' } }, { tacDong: 1 }]) assert.equal(await decide(bad), 400, JSON.stringify(bad))
  assert.equal(state.seals.length, 3)
})

test('the impact answers while the model still writes; its sentence has its own route, read under the same rules', async (t) => {
  let write!: (r: { text: string; by: string }) => void
  const { state, call } = await harness(t, { narrate: () => new Promise((r) => { write = r }) })
  const res = (await call('GET', '/api/tasks/t1/impact')).json()
  assert.deepEqual([res.level, res.summary.by, res.dangViet], ['trung-binh', 'template', true])
  const later = call('GET', '/api/tasks/t1/impact/tom-tat')
  setTimeout(() => write({ text: 'Câu của AI', by: 'ai' }), 50)
  const words = await later
  assert.deepEqual(words.json(), { dau: res.dau, summary: { text: 'Câu của AI', by: 'ai' } })
  state.user = { ...state.user, roles: ['khac'] }
  assert.equal((await call('GET', '/api/tasks/t1/impact/tom-tat')).statusCode, 403)
})

test('a batch stops where the budget ends: each request fits alone, together they do not', async (t) => {
  // 45.000.000 đ each with 86.000.000 đ left: one fits, two do not, and the graph learns of the first only later.
  const { state, call } = await harness(t, { more: ['t2'], slice: { ...SLICE, budget: { ...BUDGET, props: { ...BUDGET.props, limit: 400_000_000 } }, peers: [{ ...HIGH.peers[0], props: { ...(HIGH.peers[0] as { props: object }).props, amount: 314_000_000 } }] } })
  const res = (await call('POST', '/api/tasks/batch', { ids: ['t1', 't2'] })).json()
  assert.deepEqual(res, { done: ['t1'], skipped: [{ id: 't2', message: 'Ngân sách không còn đủ sau các hồ sơ vừa duyệt, hãy xem từng hồ sơ' }] })
  assert.equal(state.seals.length, 1)
})

test('a batch counts what it has approved: the request that would make the budget "Cao" is read by itself', async (t) => {
  // 400.000.000 đ of 600.000.000 đ spent, 45.000.000 đ each: every one alone uses 74%, the fourth after three others 97%.
  const { state, call } = await harness(t, { more: ['t2', 't3', 't4'], slice: { ...SLICE, peers: [{ ...HIGH.peers[0], props: { ...(HIGH.peers[0] as { props: object }).props, amount: 400_000_000 } }] } })
  const res = (await call('POST', '/api/tasks/batch', { ids: ['t1', 't2', 't3', 't4'] })).json()
  assert.deepEqual(res, { done: ['t1', 't2', 't3'], skipped: [{ id: 't4', message: 'Mức tác động Cao sau các hồ sơ vừa duyệt, hãy xem từng hồ sơ' }] })
  assert.equal(state.seals.length, 3)
})

test('no seal when Flowable rejects, on a staff step, or for a non-expense request', async (t) => {
  const { state, call } = await harness(t, { reject: true })
  assert.equal((await call('POST', '/api/tasks/t1', { values: { decision: 'duyet' } })).statusCode, 409)
  state.reject = false
  state.review = false
  assert.equal((await call('POST', '/api/tasks/t1', { values: { title: 'x' } })).statusCode, 200)
  state.review = true
  state.vars = { initiator: 'sv1', title: 'Đi xe buýt' }
  assert.equal((await call('POST', '/api/tasks/t1', { values: { decision: 'duyet' } })).statusCode, 200)
  assert.equal(state.seals.length, 0)
})

test('batch approval seals each task it completes', async (t) => {
  const { state, call } = await harness(t)
  assert.deepEqual((await call('POST', '/api/tasks/batch', { ids: ['t1'] })).json().done, ['t1'])
  assert.equal(state.seals.length, 1)
  assert.equal(state.seals[0].body.p.quyet_dinh, 'duyet')
})

test('a decision the assistant prepared is marked in the black box only, never in the workflow; a bad mark is refused', async (t) => {
  const { state, call } = await harness(t)
  const troLy = { viec: 'duyet-nhanh', cau: 'duyệt giúp các hồ sơ hợp lệ dưới 5tr' }
  assert.deepEqual((await call('POST', '/api/tasks/batch', { ids: ['t1'], troLy })).json().done, ['t1'])
  assert.deepEqual(state.seals[0].body.p.noi_dung.troLy, troLy)
  assert.equal((await call('POST', '/api/tasks/t1', { values: { decision: 'tu-choi', comment: 'Từ chối: vượt ngân sách.' }, troLy: { viec: 'soan-y-kien', cau: 'từ chối vì vượt ngân sách' } })).statusCode, 200)
  assert.equal(state.seals[1].body.p.noi_dung.troLy!.viec, 'soan-y-kien')
  assert.ok(state.completes!.every((b) => !JSON.stringify(b).includes('troLy')))
  await call('POST', '/api/tasks/t1', { values: { decision: 'duyet' } })
  assert.equal(state.seals[2].body.p.noi_dung.troLy, undefined)
  const before = state.completes!.length
  for (const bad of [{ viec: 'xoa', cau: 'x' }, { viec: 'nhac', cau: 'x'.repeat(301) }, 'duyet-nhanh', { viec: 'nhac' }]) {
    assert.equal((await call('POST', '/api/tasks/batch', { ids: ['t1'], troLy: bad })).statusCode, 400)
    assert.equal((await call('POST', '/api/tasks/t1', { values: { decision: 'duyet' }, troLy: bad })).statusCode, 400)
  }
  assert.equal(state.completes!.length, before)
})

test('the mark accepts kenh mcp and refuses any other kenh', async (t) => {
  const { state, call } = await harness(t)
  const troLy = { viec: 'duyet-nhanh', cau: 'duyệt 1 hồ sơ qua MCP' }
  assert.deepEqual((await call('POST', '/api/tasks/batch', { ids: ['t1'], troLy: { ...troLy, kenh: 'mcp' } })).json().done, ['t1'])
  const before = state.completes!.length
  for (const kenh of ['x', 'web', 1, null, ['mcp']]) {
    const res = await call('POST', '/api/tasks/t1', { values: { decision: 'duyet' }, troLy: { ...troLy, kenh } })
    assert.equal(res.statusCode, 400)
    assert.equal(res.json().message, 'Dấu của trợ lý không hợp lệ')
  }
  assert.equal(state.completes!.length, before)
})

test('a decision confirmed through MCP is sealed with kenh mcp', async (t) => {
  const { state, call } = await harness(t)
  assert.equal((await call('POST', '/api/tasks/t1', { values: { decision: 'tu-choi', comment: 'Thiếu báo giá' }, troLy: { viec: 'soan-y-kien', cau: 'từ chối qua MCP', kenh: 'mcp' } })).statusCode, 200)
  assert.deepEqual(state.seals[0].body.p.noi_dung.troLy, { viec: 'soan-y-kien', cau: 'từ chối qua MCP', kenh: 'mcp' })
  assert.ok(state.completes!.every((b) => !JSON.stringify(b).includes('mcp')))
})

test('the seal is read before the Flowable complete; a seal write that fails logs an error and a token failure after the complete never fails the decision', async (t) => {
  const lines: Array<{ level: number; msg: string }> = []
  const { state, call } = await harness(t, { sealDown: true, tokenDownAfterComplete: true,
    logger: { level: 'error', stream: { write: (l: string) => lines.push(JSON.parse(l)) } } })
  const res = await call('POST', '/api/tasks/t1', { values: { decision: 'duyet' } })
  assert.equal(res.statusCode, 200, res.body)
  assert.ok(state.order.indexOf('state') < state.order.indexOf('complete'), state.order.join())
  assert.equal(state.touches, 1, 'the graph is still told')
  state.tokenDownAfterComplete = false
  state.order = []
  await call('POST', '/api/tasks/t1', { values: { decision: 'duyet' } })
  assert.ok(lines.some((l) => l.level === 50 && l.msg === 'decision black box not recorded'))
})

test('the requester\'s own supplement step never seals', async (t) => {
  const { state, call } = await harness(t, { review: false, user: { username: 'nv.mkt', roles: [], token: 'user' },
    task: { id: 't1', name: 'Bổ sung', taskDefinitionKey: 'supplement', processInstanceId: 'p1', processDefinitionId: 'mua-sam:1:5', assignee: 'nv.mkt' } })
  assert.equal((await call('POST', '/api/tasks/t1', { values: { title: 'x' } })).statusCode, 200)
  assert.equal(state.seals.length, 0)
})

test('end to end: the assistant prepares a quick approval from the live inbox, and the confirmation seals its mark', async (t) => {
  const { state, call } = await harness(t)
  const res = await call('POST', '/api/tro-ly/suy-luan', { cau: 'duyệt giúp các hồ sơ hợp lệ dưới 50 triệu', trang: 'hop-viec' })
  const out = res.body.trim().split('\n\n').map((b) => b.split('\n')).find((l) => l[0] === 'event: ket-qua')!
  const card = JSON.parse(out[1].slice(6)).hanhDong as { muc: Array<{ id: string; soTien: number }>; xacNhan: { url: string; body: Record<string, unknown>; truongId: string }; troLy: Record<string, unknown> }
  assert.deepEqual(card.muc.map((m) => [m.id, m.soTien]), [['t1', 45_000_000]])
  assert.equal(card.xacNhan.url, '/api/tasks/batch')
  assert.equal(state.seals.length, 0, 'nothing approved before the confirmation')
  const done = await call('POST', card.xacNhan.url, { ...card.xacNhan.body, [card.xacNhan.truongId]: card.muc.map((m) => m.id), troLy: card.troLy })
  assert.deepEqual(done.json().done, ['t1'])
  assert.deepEqual(state.seals[0].body.p.noi_dung.troLy, { viec: 'duyet-nhanh', cau: 'duyệt giúp các hồ sơ hợp lệ dưới 50 triệu' })
})

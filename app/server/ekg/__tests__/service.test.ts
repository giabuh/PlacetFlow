// SPDX-License-Identifier: Apache-2.0
// The impact of one task for one viewer: the slice is read once per graph version, the start date once per instance; the level
// checks that depend on who looks run on every call, so one reviewer never gets another's level; an inbox of tasks that are
// not expenses costs no call, and a failure is a flag, never an error.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createImpactService } from '../service.ts'
import type { GwOptions } from '../../infra/platform.ts'
import type { FlowableTask, GwFn, TaskImpactResponse } from '../types.ts'

const VARS = { initiator: 'nv.mkt', title: 'Mua bản quyền', soTien: 45_000_000, donVi: 'mkt', fieldMeanings: 'soTien=amount, donVi=unit' }
const list = (o: Record<string, unknown>) => Object.entries(o).map(([name, value]) => ({ name, value }))
const TASK = { id: 't1', processInstanceId: 'p1', processDefinitionId: 'mua-sam:1:5', assignee: null, variables: list(VARS) } as FlowableTask
const SLICE = { budget: { key: 'Budget:mkt:2026', label: 'Ngân sách Phòng Marketing 2026', props: { unit: 'mkt', year: 2026, limit: 600_000_000, headThreshold: 50_000_000 } },
  nextBudget: null, unit: null, submitter: null, vendor: null, category: null, peers: [], vendorRecords: [], contacts: [], state: { version: 1 } }
const REVIEWER = { username: 'tp.mkt' }

type HarnessOver = {
  stateDown?: boolean
  sliceDown?: boolean
  sliceVersion?: number
  nguonDown?: boolean
  nguon?: Array<Record<string, unknown>>
  dangKy?: Array<Record<string, unknown>>
  narrated?: number[]
  narrate?: () => Promise<{ text: string; by: 'ai' }>
  peers?: unknown[]
  canCu?: (svc: string, task: FlowableTask) => Promise<unknown>
  heldBy?: Parameters<typeof createImpactService>[0]['heldBy']
}

type SealBody = {
  v: number
  request: Record<string, unknown>
  decider: Record<string, unknown>
  step: string
  graph: { version?: number; syncedAt?: string | null; syncError?: boolean; nguonCu?: unknown[] } | null
  impact: { budget?: { approved: number }; factors: Array<Record<string, unknown>>; goiY: { muc: string; ketLuan: string; chips: Array<{ ma: string; muc: string; nhan: string }> } } | null
  hienThi?: string
  daGui?: boolean
  tinhToan?: SealBody['impact']
  loi?: string
  quyChe?: unknown
  quyCheLoi?: boolean
}

function harness(over: HarnessOver = {}) {
  const calls: string[] = []
  let version = 1
  const gw: GwFn = async (_token, path, opts?: GwOptions) => {
    calls.push(path)
    if (/^\/workflow\/history\/historic-process-instances\/p\d$/.test(path)) return { id: path.at(-2)! + path.at(-1)!, startTime: '2026-10-31T20:00:00.000Z' }
    if (path === '/data/rpc/ekg_state') {
      if (over.stateDown) throw new Error('database down')
    }
    if (path === '/data/rpc/ekg_state') return { version, syncedAt: '2026-11-01T01:00:00Z', error: null, errorAt: null }
    if (path === '/data/rpc/ekg_slice') {
      if (over.sliceDown) throw new Error('database down')
      if ((opts!.body as { p: { exclude: string } }).p.exclude === 'Request:pi:p1') assert.deepEqual((opts!.body as { p: unknown }).p, { exclude: 'Request:pi:p1', unit: 'mkt', year: 2026, vendorTaxCode: null, category: null, process: 'mua-sam', submitter: 'nv.mkt' })
      return { ...SLICE, peers: over.peers ?? [], state: { version: over.sliceVersion ?? version } }
    }
    if (path.startsWith('/data/nguon_ngoai?')) {
      if (over.nguonDown) throw new Error('database down')
      return over.nguon ?? []
    }
    if (path.startsWith('/data/ekg_nguon?')) return over.dangKy ?? []
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const service = createImpactService({ gw, bffToken: async () => 'service', narrate: over.narrate ?? (async (i) => { over.narrated?.push(1); return ({ text: `Mức ${i.level}`, by: 'template' }) }),
    log: { warn() {}, error() {} }, today: () => '2026-11-01', canCu: over.canCu, heldBy: over.heldBy })
  return { service, calls, bump: () => { version++ } }
}
const count = (calls: string[], prefix: string): number => calls.filter((p) => p.startsWith(prefix)).length

test('the impact of a task: level, summary, budget, factors, graph and the sync time', async () => {
  const { service } = harness()
  const res = await service.impactFor(REVIEWER, TASK, VARS) as TaskImpactResponse
  assert.deepEqual(Object.keys(res), ['dau', 'level', 'summary', 'budget', 'factors', 'graph', 'goiY', 'syncedAt', 'syncError'])
  assert.equal(typeof res.goiY.ketLuan, 'string')
  assert.ok(['ok', 'luu-y', 'chan', 'chua-kiem-tra'].includes(res.goiY.muc))
  assert.equal(res.level, 'trung-binh', '45.000.000 đ is within 90% of the head\'s threshold')
  assert.deepEqual(res.summary, { text: 'Mức trung-binh', by: 'template' })
  assert.equal(res.budget!.remaining, 555_000_000)
  assert.deepEqual([res.syncedAt, res.syncError], ['2026-11-01T01:00:00Z', false])
  assert.equal(res.graph.nodes[0].facts, '45.000.000 đ · 01/11/2026', 'started 20:00 UTC is the next day in Vietnam')
})

test('the slice is read once per graph version and the start date once per instance', async () => {
  const { service, calls, bump } = harness()
  await service.impactFor(REVIEWER, TASK, VARS)
  await service.impactFor(REVIEWER, TASK, VARS)
  assert.equal(count(calls, '/data/rpc/ekg_slice'), 1)
  assert.equal(count(calls, '/workflow/history/'), 1)
  bump()
  await service.impactFor(REVIEWER, TASK, VARS)
  assert.equal(count(calls, '/data/rpc/ekg_slice'), 2)
})

test('a slice read under another graph version than the one held is used once, not cached', async () => {
  const { service, calls } = harness({ sliceVersion: 0 })
  await service.impactFor(REVIEWER, TASK, VARS)
  await service.impactFor(REVIEWER, TASK, VARS)
  assert.equal(count(calls, '/data/rpc/ekg_slice'), 2)
})

test('an approval of a moment ago is told beside the budget of the next request until the graph counts it', async () => {
  const over: HarnessOver = {}
  const { service, bump } = harness(over)
  const other = { ...TASK, id: 't2', processInstanceId: 'p2' } as FlowableTask, amount = { ...VARS, soTien: 18_500_000 }
  const before = await service.impactFor(REVIEWER, TASK, VARS) as TaskImpactResponse
  await service.noteApproval(REVIEWER, other, amount)
  const next = await service.impactFor(REVIEWER, TASK, VARS) as TaskImpactResponse
  assert.deepEqual([before.budget!.justApproved, next.budget!.justApproved], [undefined, { count: 1, amount: 18_500_000 }])
  assert.notEqual(next.dau, before.dau, 'the page shows something else, and the decision log names it')
  assert.equal((await service.summaryFor(REVIEWER, TASK, VARS))!.dau, next.dau)
  assert.equal((await service.impactFor({ username: 'gd' }, TASK, VARS) as TaskImpactResponse).budget!.justApproved, undefined, 'somebody else approved it')
  assert.equal((await service.impactFor(REVIEWER, other, amount) as TaskImpactResponse).budget!.justApproved, undefined, 'not beside itself')
  const seen = (status: string) => { over.peers = [{ key: 'Request:pi:p2', label: 'Máy ảnh', props: { unit: 'mkt', year: 2026, process: 'x', category: null, vendor: null, submitter: 'nv.kho', status, sentBack: false, reasons: [], amount: 18_500_000, submittedAt: '2026-10-30', decidedAt: status === 'pending' ? null : '2026-11-01' } }]; bump() }
  seen('pending') // its paper is still being issued
  assert.deepEqual((await service.impactFor(REVIEWER, TASK, VARS) as TaskImpactResponse).budget!.justApproved, { count: 1, amount: 18_500_000 })
  seen('approved')
  const counted = (await service.impactFor(REVIEWER, TASK, VARS) as TaskImpactResponse).budget!
  assert.deepEqual([counted.approved, counted.justApproved], [18_500_000, undefined])
  await service.noteApproval(REVIEWER, other, { initiator: 'sv1' })
})

test('the page, its summary and the seal say alike who has the requests that wait; a list does not ask, and not knowing costs only that', async () => {
  const waiting = { key: 'Request:pi:p9', label: 'Mua 6 máy tính', props: { unit: 'mkt', year: 2026, process: 'x', category: null, vendor: null, submitter: 'nv.kho', status: 'pending', sentBack: false, reasons: [], amount: 700_000_000, submittedAt: '2026-10-30', decidedAt: null } }
  const asked: unknown[] = []
  const { service } = harness({ peers: [waiting], heldBy: async (_svc, user, cases) => { asked.push([user.username, cases]); return new Map([['Request:pi:p9', { who: 'Ban Giám đốc đang xem', opens: false }]]) } })
  await service.levelsFor(REVIEWER, [TASK])
  assert.deepEqual(asked, [])
  const res = await service.impactFor(REVIEWER, TASK, VARS) as TaskImpactResponse
  assert.match(res.factors.find((f) => f.code === 'budget.crowded')!.text, /“Mua 6 máy tính”: Ban Giám đốc đang xem, bạn không mở được\.$/)
  assert.equal((await service.summaryFor(REVIEWER, TASK, VARS))!.dau, res.dau)
  assert.equal((await service.sealFor(REVIEWER, TASK, VARS, {}, res.dau) as SealBody).hienThi, 'da-hien')
  assert.deepEqual(asked, [['tp.mkt', ['p9']]])
  const down = await harness({ peers: [waiting], heldBy: async () => { throw new Error('down') } }).service.impactFor(REVIEWER, TASK, VARS) as TaskImpactResponse
  assert.match(down.factors.find((f) => f.code === 'budget.crowded')!.text, /hay không\.$/)
})

test('who looks is checked on every call, also from the shared slice', async () => {
  const { service } = harness()
  assert.equal((await service.levelOf({ username: 'nv.mkt' }, TASK, VARS))!.level, 'nghiem-trong')
  assert.equal((await service.levelOf(REVIEWER, TASK, VARS))!.level, 'trung-binh')
})

test('inbox levels: nothing to do costs no call, the submitter\'s own step gets none, a failure is a flag', async () => {
  const { service, calls } = harness()
  const plain = { ...TASK, id: 't2', variables: list({ initiator: 'sv1', title: 'Đi xe buýt' }) }
  assert.equal((await service.levelsFor(REVIEWER, [plain])).size, 0)
  assert.equal(calls.length, 0)
  assert.equal(await service.levelOf(REVIEWER, plain, { initiator: 'sv1' }), null)
  const supplement = { ...TASK, id: 't3', assignee: 'nv.mkt' }
  assert.deepEqual([...await service.levelsFor(REVIEWER, [TASK, supplement, plain])], [['t1', { level: 'trung-binh', failed: false }]])
  assert.deepEqual((await service.levelOf(REVIEWER, TASK, VARS))!.budget, { key: 'mkt:2026', limit: 600_000_000, remaining: 555_000_000, amount: 45_000_000 }, 'what a batch adds up')
  assert.deepEqual((await service.levelsFor({ username: 'nv.mkt' }, [TASK])).get('t1'), { level: 'nghiem-trong', failed: false, why: 'Bạn tự duyệt đề nghị của mình' }, 'a high level says what makes it so')
  const noAmount = { ...TASK, id: 't4', variables: list({ ...VARS, soTien: '' }) }
  assert.deepEqual(await service.levelOf(REVIEWER, noAmount, { ...VARS, soTien: '' }), { level: null, failed: true }, 'unreadable facts are a failure, not "no data"')
  assert.deepEqual([...await service.levelsFor(REVIEWER, [noAmount])], [['t4', { level: null, failed: true }]])
  const down = harness({ sliceDown: true })
  assert.deepEqual([...await down.service.levelsFor(REVIEWER, [TASK])], [['t1', { level: null, failed: true }]])
  assert.deepEqual(await down.service.levelOf(REVIEWER, TASK, VARS), { level: null, failed: true })
  await assert.rejects(down.service.impactFor(REVIEWER, TASK, VARS), /database down/)
})

test('sealFor: the body of what the reviewer saw, without the narration; a graph that cannot be read is recorded as such', async () => {
  const narrated: number[] = []
  const mk = (over: HarnessOver) => harness(over)
  const { service } = mk({ narrated })
  const user = { username: 'tp.mkt', name: 'Trần Phương' }
  const { dau } = await service.impactFor(user, TASK, VARS) as TaskImpactResponse
  narrated.length = 0
  const body = await service.sealFor(user, { ...TASK, name: 'Trưởng phòng duyệt' }, VARS, {}, dau) as SealBody
  assert.deepEqual(Object.keys(body), ['v', 'request', 'decider', 'step', 'graph', 'hienThi', 'impact'])
  assert.equal(body.hienThi, 'da-hien')
  assert.deepEqual(body.request, { pid: 'p1', key: 'Request:pi:p1', title: 'Mua bản quyền', amount: 45_000_000, unit: 'mkt', category: null })
  assert.deepEqual(body.decider, { username: 'tp.mkt', name: 'Trần Phương' })
  assert.deepEqual(body.graph, { version: 1, syncedAt: '2026-11-01T01:00:00Z', syncError: false })
  assert.ok(body.impact!.factors.every((f) => Object.keys(f).every((k) => ['code', 'dimension', 'level', 'text', 'facts'].includes(k))))
  assert.ok(!JSON.stringify(body).includes('"summary"'))
  assert.deepEqual(Object.keys(body.impact!.goiY), ['muc', 'ketLuan', 'chips'], 'the suggestion the reviewer saw')
  assert.ok(body.impact!.goiY.chips.every((c) => Object.keys(c).join() === 'ma,muc,nhan'))
  assert.equal(narrated.length, 0)
  assert.equal(await service.sealFor(user, TASK, { initiator: 'sv1' }), null, 'not an expense process')
  const down = await mk({ sliceDown: true }).service.sealFor(user, { ...TASK, name: 'S' }, VARS) as SealBody
  const stateDown = await mk({ stateDown: true }).service.sealFor(user, { ...TASK, name: 'S' }, VARS) as SealBody
  assert.equal(stateDown.loi, 'Không đọc được số liệu tác động lúc quyết định')
  assert.deepEqual(down, { v: 1, request: { pid: 'p1' }, decider: user, step: 'S', graph: null, impact: null, loi: 'Không đọc được số liệu tác động lúc quyết định' })
})

const USER = { username: 'tp.mkt', name: 'Trần Phương' }
test('the seal says what was on the screen: these figures, older ones this server showed, none yet, or none it can vouch for', async () => {
  const over: HarnessOver = {}
  const { service, bump } = harness(over)
  const task = { ...TASK, name: 'S' }
  const seal = async (seen?: string | null) => await service.sealFor(USER, task, VARS, {}, seen) as SealBody

  const none = await seal(null)
  assert.deepEqual([none.hienThi, none.impact], ['chua-hien', null])
  assert.ok(none.tinhToan!.factors.length, 'what the server worked out is kept, apart from what was seen')
  const { dau } = await service.impactFor(USER, TASK, VARS) as TaskImpactResponse
  assert.deepEqual([(await seal('0123456789abcdef')).hienThi, (await seal('0123456789abcdef')).impact], ['khong-khop', null], 'a name this server never gave')
  assert.equal((await seal()).hienThi, 'khong-ro', 'decided away from the case page')
  const other = await service.sealFor({ username: 'gd', name: 'G' }, { ...task, id: 't9' }, { ...VARS, soTien: 1_000_000 }, {}, dau) as SealBody
  assert.equal(other.hienThi, 'khong-khop', 'figures shown to somebody else, on another case')

  // The graph moved after the page was read: the figures of the page are sealed, with the version they came from.
  over.peers = [{ key: 'Request:import:T-1', label: 'Khoản cũ', props: { unit: 'mkt', year: 2026, process: 'x', category: null, vendor: null, submitter: 'nv.kho',
    status: 'approved', sentBack: false, reasons: [], amount: 590_000_000, submittedAt: '2026-03-01', decidedAt: '2026-03-01' } }]
  bump()
  const late = await seal(dau)
  assert.equal(late.hienThi, 'da-hien')
  assert.deepEqual([late.graph!.version, late.impact!.budget!.approved], [1, 0])
  over.sliceDown = true
  bump()
  const down = await seal(dau)
  assert.deepEqual([down.hienThi, down.impact!.budget!.approved, down.loi], ['da-hien', 0, 'Không đọc được số liệu tác động lúc quyết định'])
})

test('"not on the page" is not sealed as such about figures this server sent to that person for that task', async () => {
  const over: HarnessOver = {}
  const { service, bump } = harness(over)
  const task = { ...TASK, name: 'S' }
  const seal = async (seen?: string | null, user = USER, at = task) => await service.sealFor(user, at, VARS, {}, seen) as SealBody
  await service.impactFor(USER, TASK, VARS, { tomTat: false })
  assert.deepEqual([(await seal(null)).hienThi, 'daGui' in await seal(null)], ['chua-hien', false], 'the short form is not the case page')

  await service.impactFor(USER, TASK, VARS)
  const denied = await seal(null)
  assert.deepEqual([denied.hienThi, denied.daGui, denied.impact], ['khong-khop', true, null])
  assert.ok(denied.tinhToan, 'the figures are kept')
  const silent = await seal()
  assert.deepEqual([silent.hienThi, silent.daGui], ['khong-ro', true])
  assert.equal((await seal('0123456789abcdef')).daGui, true)
  for (const other of [await seal(null, { username: 'gd', name: 'G' }), await seal(null, USER, { ...task, id: 't9' })])
    assert.deepEqual([other.hienThi, 'daGui' in other], ['chua-hien', false], 'sent to somebody else, or for another task')

  over.sliceDown = true
  bump()
  const down = await seal(null)
  assert.deepEqual([down.hienThi, down.daGui, down.loi], ['khong-khop', true, 'Không đọc được số liệu tác động lúc quyết định'])
})

test('figures come at once with the fixed sentence while a model words them; its sentence is asked for apart', async () => {
  let write!: (r: { text: string; by: 'ai' }) => void
  const over: HarnessOver = { narrate: () => new Promise((r) => { write = r }) }
  const { service } = harness(over)
  const res = await service.impactFor(USER, TASK, VARS) as TaskImpactResponse
  assert.equal(res.dangViet, true)
  assert.equal(res.summary!.by, 'template')
  const later = service.summaryFor(USER, TASK, VARS)
  while (!write) await new Promise((r) => setImmediate(r))
  await new Promise((r) => setImmediate(r))
  write({ text: 'Câu của AI', by: 'ai' })
  assert.deepEqual(await later, { dau: res.dau, summary: { text: 'Câu của AI', by: 'ai' } })
})
test('sealFor adds the clauses when canCu is given', async () => {
  const seal = await harness({ canCu: async () => [{ ref: 'Điều 4' }] }).service.sealFor(USER, { ...TASK, name: 'S' }, VARS) as SealBody
  assert.deepEqual(seal.quyChe, [{ ref: 'Điều 4' }])
  assert.equal('quyCheLoi' in seal, false)
})
test('sealFor records a failed clause read and keeps the impact', async () => {
  const seal = await harness({ canCu: async () => { throw new Error('down') } }).service.sealFor(USER, { ...TASK, name: 'S' }, VARS) as SealBody
  assert.equal(seal.quyChe, null)
  assert.equal(seal.quyCheLoi, true)
  assert.ok(seal.tinhToan)
})
test('sealFor keeps the clauses when the impact is unreadable', async () => {
  const seal = await harness({ sliceDown: true, canCu: async () => [] }).service.sealFor(USER, { ...TASK, name: 'S' }, VARS) as SealBody
  assert.equal(seal.impact, null)
  assert.deepEqual(seal.quyChe, [])
})
test('sealFor without canCu seals no quyChe field', async () => {
  const seal = await harness().service.sealFor(USER, { ...TASK, name: 'S' }, VARS) as SealBody
  assert.equal('quyChe' in seal, false)
})

const NGUON = [{ slug: 'ds_ncc', ten: 'Danh bạ NCC', phong_ban: 'QTVT', doc_luc: '2026-09-01T03:00:00Z', loi: null, loi_luc: null }]
const STALE = { nguon: NGUON, dangKy: [{ view: 'ngoai_ds_ncc' }] }

test('a stale registered source: its chip in the suggestion, its row in the seal, the tables read once per graph version', async () => {
  const { service, calls, bump } = harness(STALE)
  const res = await service.impactFor(REVIEWER, TASK, VARS) as TaskImpactResponse
  assert.equal(res.goiY.chips.at(-1)!.ma, 'nguon.cu')
  await service.impactFor(REVIEWER, TASK, VARS)
  assert.equal(count(calls, '/data/nguon_ngoai?'), 1)
  bump()
  await service.impactFor(REVIEWER, TASK, VARS)
  assert.equal(count(calls, '/data/nguon_ngoai?'), 2)
  const seal = await harness(STALE).service.sealFor(USER, { ...TASK, name: 'S' }, VARS) as SealBody
  assert.deepEqual(seal.graph!.nguonCu, [{ ten: 'Danh bạ NCC', phongBan: 'QTVT', ngay: 61, loiTu: null }])
  assert.ok(seal.tinhToan!.goiY.chips.some((c) => c.ma === 'nguon.cu'))
})

test('sources that cannot be read leave the suggestion as it was', async () => {
  const res = await harness({ ...STALE, nguonDown: true }).service.impactFor(REVIEWER, TASK, VARS) as TaskImpactResponse
  assert.ok(!res.goiY.chips.some((c) => c.ma === 'nguon.cu'))
})

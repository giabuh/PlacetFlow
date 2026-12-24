// SPDX-License-Identifier: Apache-2.0
// The canvas dry-run: walk rules, lazy single-table drafts, and equality with the old form's trySteps.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { canvasVariables, walkGraph, tryGraph, tryGraphs, sentenceOf, OUTPUT_WORDS } from '../try.ts'
import { labelsOf, valueNamer } from '../labels.ts'
import { wordsFrom } from '../../org/terms.ts'
import { variablesOf, OUTPUT_WORDS as WEB_OUTPUT_WORDS } from '../../../web/src/features/canvas/forms/table-vars.ts'
import { roleChoices } from '../../../web/src/features/canvas/model/managers.ts'
import { sentenceOf as webSentenceOf } from '../../../web/src/features/canvas/model/sentences.ts'
import { trySteps, DRAFT_FILE, draftXml } from '../../builder/try.ts'
import { build, packageFiles } from '../../builder/build.ts'
import { normalizeSpec } from '../../builder/spec-normalize.ts'
import { packageToGraph, graphToPackage, canonGraph } from '../codec.ts'
import { validateBpmn } from '../../workflow/validate.ts'
import { typed } from '../../sources/lookup.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { HttpError } from '../../errors.ts'
import type { GwOptions } from '../../infra/platform.ts'
import type { ProcessSpec } from '../../builder/types.ts'
import type { ApprovalNode, ApprovalTaskNode, BranchNode, CanvasBranchRow, CanvasCondition, CanvasDecision, CanvasEdge, CanvasField, CanvasGraph, CanvasLookup, CanvasNode, CanvasNodeTimer, CanvasOp, CanvasSources, CanvasTable, CanvasTryRunInput, CanvasTypedVar, NodeKind, StartNode } from '../types.ts'

const N = (id: string, kind: NodeKind, props: Record<string, unknown> = {}, timer: CanvasNodeTimer | null = null): CanvasNode => ({ id, kind, name: id, doc: '', props, parts: {}, timer } as CanvasNode)
const E = (source: string, port: string, target: string): CanvasEdge => ({ id: `${source}-${port}`, source, port, target, label: '' })
const G = (nodes: CanvasNode[], edges: CanvasEdge[], extra: Record<string, unknown> = {}): CanvasGraph => ({ lookups: [], tables: [], nodes, edges, ...extra } as unknown as CanvasGraph)
const END = N('end', 'end', { outcome: 'approved' })
const NO = N('no', 'end', { outcome: 'rejected' })
const noTable = async (): Promise<Record<string, unknown>[]> => { throw new Error('no table expected') }
const walk = (graph: CanvasGraph, run: CanvasTryRunInput = {}, variables: CanvasTypedVar[] = [], runTable: (table: CanvasTable, vars: CanvasTypedVar[]) => Promise<Record<string, unknown>[]> = noTable) => walkGraph(graph, { sources: SOURCES, ...run, variables }, runTable)
const stop = (node: string, message: string) => ({ node, message })

test('start to end: every visit is a path entry and the end gives the outcome', async () => {
  const r = await walk(G([N('start', 'start', { fields: [] }), NO], [E('start', 'out', 'no')]))
  assert.deepEqual(r, {
    path: [{ node: 'start', port: 'out', edge: 'start-out', why: '' }, { node: 'no', port: null, edge: null, why: '' }],
    reasons: [], outcome: 'rejected', stoppedAt: null,
  })
})

test('a lookup block reports each lookup found or not', async () => {
  const g = G([N('start', 'start'), N('l', 'lookup'), END], [E('start', 'out', 'l'), E('l', 'out', 'end')],
    { lookups: [{ order: 1, name: 'cb', view: 'can_bo' }, { order: 2, name: 'dm', view: 'dinh_muc_con_lai' }] })
  const r = await walk(g, {}, [typed('cb_found', true, 'boolean'), typed('dm_found', false, 'boolean')])
  assert.equal(r.path[1].why, 'Hồ sơ cán bộ: tìm thấy; Định mức ngân sách còn lại: không tìm thấy')
  assert.equal(r.outcome, 'approved')
})

test('a value table sets its first row typed, a later write replaces the earlier one, and no row says so', async () => {
  const value = { key: 'k1', role: 'value', outputs: [{ name: 'capDuyet', type: 'string' }, { name: 'soLan', label: 'Số lần', type: 'number' }] }
  const empty = { key: 'k2', role: 'value', outputs: [{ name: 'capDuyet', type: 'string' }] }
  const g = G([N('start', 'start'), N('a', 'rule', { table: 'k1' }), N('b', 'rule', { table: 'k1' }), N('c', 'rule', { table: 'k2' }), END],
    [E('start', 'out', 'a'), E('a', 'out', 'b'), E('b', 'out', 'c'), E('c', 'out', 'end')], { tables: [value, empty] })
  const seen: CanvasTypedVar[][] = []
  let n = 0
  const runTable = async (table: CanvasTable, vars: CanvasTypedVar[]) => {
    seen.push(structuredClone(vars))
    if (table.key === 'k2') return []
    n++
    return [{ capDuyet: `cap${n}`, soLan: String(n) }, { capDuyet: 'never', soLan: '9' }]
  }
  const r = await walk(g, { roles: [{ ma: 'cap1', ten: 'Ban Giám đốc' }] }, [typed('x', 'y', 'text')], runTable)
  assert.deepEqual(r.path.map((p) => p.why), ['', 'Cấp duyệt = Ban Giám đốc, Số lần = 1', 'Cấp duyệt = "cap2", Số lần = 2', 'Không điều kiện nào đúng', ''])
  assert.deepEqual(seen[0], [{ name: 'x', type: 'string', value: 'y' }])
  assert.deepEqual(seen[2], [{ name: 'x', type: 'string', value: 'y' }, { name: 'capDuyet', type: 'string', value: 'cap2' }, { name: 'soLan', type: 'long', value: 2 }])
})

test('a value-table output with values shows the value name in the step text', async () => {
  const value = { key: 'k1', role: 'value', outputs: [{ name: 'capDuyet', type: 'string', label: 'Cấp duyệt', values: [{ from: 'custom', code: 'truong-don-vi', label: 'Trưởng đơn vị của người gửi' }] }] }
  const g = G([N('start', 'start'), N('a', 'rule', { table: 'k1' }), END], [E('start', 'out', 'a'), E('a', 'out', 'end')], { tables: [value] })
  const r = await walk(g, {}, [], async () => [{ capDuyet: 'truong-don-vi' }])
  assert.equal(r.path[1].why, 'Cấp duyệt = Trưởng đơn vị của người gửi')
})

test('a reasons table appends its reasons', async () => {
  const t = { key: 'dk', role: 'reasons', outputs: [{ name: 'reason', type: 'string' }] }
  const g = G([N('start', 'start'), N('a', 'rule', { table: 'dk' }), N('b', 'rule', { table: 'dk' }), END],
    [E('start', 'out', 'a'), E('a', 'out', 'b'), E('b', 'out', 'end')], { tables: [t] })
  let first = true
  const runTable = async () => (first ? (first = false, [{ reason: 'Một' }, { reason: 'Hai' }]) : [])
  const r = await walk(g, {}, [], runTable)
  assert.deepEqual(r.reasons, ['Một', 'Hai'])
  assert.deepEqual(r.path.slice(1, 3).map((p) => p.why), ['2 lý do', 'Không có lý do nào'])
})

const BRANCH_FIELDS = [['soTien', 'Số tiền', 'long'], ['nguong', 'Ngưỡng', 'long'], ['loai', 'Loại', 'string'], ['ok', 'Đạt', 'string']].map(([id, name, type]) => ({ id, name, type }))
const branchGraph = (rows: CanvasBranchRow[], otherwise = true) => G([N('start', 'start', { fields: BRANCH_FIELDS }), N('gw', 'branch', { rows, otherwise }), END, NO],
  [E('start', 'out', 'gw'), ...rows.map((r) => E('gw', r.id, 'end')), ...(otherwise ? [E('gw', 'otherwise', 'no')] : [])])

test('a branch takes the first row whose every condition holds, and explains it', async () => {
  const g = branchGraph([
    { id: 'r1', when: [{ var: 'soTien', op: '>', value: 30000000 }], reason: '' },
    { id: 'r2', when: [{ var: 'soTien', op: '>', ref: 'nguong' }, { var: 'loai', op: '==', value: 'a' }, { var: 'ok', op: '==', value: true }], reason: '' },
  ])
  const vars = [typed('soTien', 25000000, 'number'), typed('nguong', 18000000, 'number'), typed('loai', 'a', 'text'), typed('ok', true, 'boolean')]
  const r = await walk(g, {}, vars)
  assert.deepEqual(r.path[1], { node: 'gw', port: 'r2', edge: 'gw-r2', why: 'Số tiền lớn hơn Ngưỡng (25.000.000) và Loại bằng a ("a") và Đạt là đúng (đúng)' })
})

test('a branch: strings only compare by == and !=, a missing variable is false, then otherwise', async () => {
  const g = branchGraph([
    { id: 'r1', when: [{ var: 'loai', op: '<', value: 'b' }], reason: '' },
    { id: 'r2', when: [{ var: 'missing', op: '!=', value: 'x' }], reason: '' },
    { id: 'r3', when: [{ var: 'loai', op: '!=', ref: 'missing' }], reason: '' },
  ])
  const r = await walk(g, {}, [typed('loai', 'a', 'text')])
  assert.deepEqual(r.path[1], { node: 'gw', port: 'otherwise', edge: 'gw-otherwise', why: 'Không điều kiện nào đúng' })
  assert.equal(r.outcome, 'rejected')
})

test('a branch with no matching row and no otherwise stops', async () => {
  const r = await walk(branchGraph([{ id: 'r1', when: [{ var: 'n', op: '<', value: 1 }], reason: '' }], false), {}, [typed('n', 5, 'number')])
  assert.deepEqual(r.stoppedAt, stop('gw', 'Không có trường hợp nào khớp với dữ liệu thử'))
  assert.equal(r.outcome, 'stopped')
  assert.equal(r.path.length, 1)
})

test('a hidden-table branch keeps the lookup guard the generated table has', async () => {
  const rows: CanvasBranchRow[] = [{ id: 'r1', when: [{ var: 'dm_con_lai', op: '<', ref: 'soTien' }], reason: 'Vượt' }]
  const g = { ...branchGraph(rows), lookups: [{ order: 1, name: 'dm', view: 'dinh_muc_con_lai' } as CanvasLookup] }
  const vars = [typed('dm_found', false, 'boolean'), typed('dm_con_lai', 0, 'number'), typed('soTien', 5, 'number')]
  assert.equal((await walk(g, {}, vars)).path[1].port, 'otherwise')
  vars[0] = typed('dm_found', true, 'boolean')
  assert.deepEqual((await walk(g, {}, vars)).path[1], { node: 'gw', port: 'r1', edge: 'gw-r1', why: 'Định mức ngân sách còn lại · Còn lại nhỏ hơn Số tiền (0)' })
})

const approval = (id: string, decisions: CanvasDecision[] = ['duyet', 'tu-choi', 'bo-sung']) => N(id, 'approval', { groups: ['g'], groupFrom: null, decisions, exceptionNote: false })
const decided = { key: 'k', role: 'value', outputs: [{ name: 'x', type: 'string' }] }

test('an approval takes the chosen decision, Duyệt by default, and sets decision', async () => {
  const g = G([N('start', 'start'), approval('a'), N('r', 'rule', { table: 'k' }), END, NO],
    [E('start', 'out', 'a'), E('a', 'duyet', 'r'), E('a', 'tu-choi', 'no'), E('r', 'out', 'end')], { tables: [decided] })
  let got: CanvasTypedVar[] | undefined
  const r = await walk(g, {}, [], async (_t, vars) => { got = vars; return [] })
  assert.deepEqual(r.path[1], { node: 'a', port: 'duyet', edge: 'a-duyet', why: 'Duyệt' })
  assert.deepEqual(got, [{ name: 'decision', type: 'string', value: 'duyet' }])
  const no = await walk(g, { choices: { a: 'tu-choi' } })
  assert.deepEqual(no.path[1], { node: 'a', port: 'tu-choi', edge: 'a-tu-choi', why: 'Từ chối' })
  assert.equal(no.outcome, 'rejected')
})

test('an approval task leaves by out and still sets decision', async () => {
  const g = G([N('start', 'start'), N('a', 'approvalTask', { groups: ['g'], groupFrom: null, decisions: ['duyet', 'tu-choi'], exceptionNote: false }),
    N('r', 'rule', { table: 'k' }), END], [E('start', 'out', 'a'), E('a', 'out', 'r'), E('r', 'out', 'end')], { tables: [decided] })
  let got: CanvasTypedVar[] | undefined
  const r = await walk(g, { choices: { a: 'tu-choi' } }, [], async (_t, vars) => { got = vars; return [] })
  assert.deepEqual(r.path[1], { node: 'a', port: 'out', edge: 'a-out', why: 'Từ chối' })
  assert.deepEqual(got, [{ name: 'decision', type: 'string', value: 'tu-choi' }])
})

test('a staff step sets its fields typed, and a missing required one stops the walk', async () => {
  const fields = [{ id: 'soTien', name: 'Số tiền', type: 'long', required: true }, { id: 'ghiChu', name: 'Ghi chú', type: 'string', required: false }]
  const g = G([N('start', 'start'), N('s', 'staff', { groups: ['g'], groupFrom: null, fields }), N('r', 'rule', { table: 'k' }), END],
    [E('start', 'out', 's'), E('s', 'out', 'r'), E('r', 'out', 'end')], { tables: [decided] })
  let got: CanvasTypedVar[] | undefined
  const r = await walk(g, { staffValues: { s: { soTien: '12' } } }, [], async (_t, vars) => { got = vars; return [] })
  assert.deepEqual(r.path[1], { node: 's', port: 'out', edge: 's-out', why: '' })
  assert.deepEqual(got, [{ name: 'soTien', type: 'long', value: 12 }])
  const missing = await walk(g, { staffValues: {} })
  assert.deepEqual(missing.stoppedAt, stop('s', 'Hãy điền "Số tiền" cho bước này'))
  assert.equal(missing.path.length, 1)
  const invalid = await walk(g, { staffValues: { s: { soTien: 'abc', ghiChu: { bad: 1 } } } })
  assert.deepEqual(invalid.stoppedAt, stop('s', 'Số tiền phải là số'), 'an invalid value keeps its own message')
  const optional = await walk(g, { staffValues: { s: { soTien: '1', ghiChu: { bad: 1 } } } }, [], async () => [])
  assert.equal(optional.stoppedAt, null, 'an optional field is never checked, so an invalid one does not stop the walk')
})

test('revise, screening and issue task leave by out with no why', async () => {
  const g = G([N('start', 'start'), N('v', 'revise', { fields: [] }), N('s', 'screening'), N('i', 'issueTask'), END],
    [E('start', 'out', 'v'), E('v', 'out', 's'), E('s', 'out', 'i'), E('i', 'out', 'end')])
  const r = await walk(g)
  assert.deepEqual(r.path.map((p) => [p.node, p.port, p.why]), [['start', 'out', ''], ['v', 'out', ''], ['s', 'out', ''], ['i', 'out', ''], ['end', null, '']])
})

test('an issue block is issued, or failed when asked', async () => {
  const g = G([N('start', 'start'), N('i', 'issue'), END, NO], [E('start', 'out', 'i'), E('i', 'issued', 'end'), E('i', 'failed', 'no')])
  assert.deepEqual((await walk(g)).path[1], { node: 'i', port: 'issued', edge: 'i-issued', why: 'Đã cấp' })
  const failed = await walk(g, { issueFails: true })
  assert.deepEqual(failed.path[1], { node: 'i', port: 'failed', edge: 'i-failed', why: 'Cấp lỗi' })
  assert.equal(failed.outcome, 'rejected')
})

test('the issue step warns that it needs an exception note while a rule table matches, and keeps the issued path', async () => {
  const t = { key: 'dk', role: 'reasons', outputs: [{ name: 'reason', type: 'string' }] }
  const g = G([N('start', 'start'), N('r', 'rule', { table: 'dk' }), N('i', 'issue'), END, NO],
    [E('start', 'out', 'r'), E('r', 'out', 'i'), E('i', 'issued', 'end'), E('i', 'failed', 'no')], { tables: [t] })
  const hit = await walk(g, {}, [], async () => [{ reason: 'Dưới 5 triệu' }])
  assert.equal(hit.outcome, 'approved')
  assert.equal(hit.path.find((p) => p.node === 'i')!.why,
    'Cần lý do duyệt ngoại lệ: Dưới 5 triệu')
  assert.equal((await walk(g, {}, [], async () => [])).outcome, 'approved')
})

test('a timed-out block takes its timer edge before anything else', async () => {
  const fields = [{ id: 'soTien', name: 'Số tiền', type: 'long', required: true }]
  const late = { id: 'late', source: 's', port: 'timer', target: 'no', label: '' }
  const g = G([N('start', 'start'), N('s', 'staff', { groups: ['g'], groupFrom: null, fields }, { id: 'sTimer', duration: 'PT1H', edge: 'late' }), END, NO],
    [E('start', 'out', 's'), E('s', 'out', 'end'), late])
  const r = await walk(g, { timeouts: ['s'] })
  assert.deepEqual(r.path[1], { node: 's', port: 'timer', edge: 'late', why: 'Hết giờ' })
  assert.equal(r.outcome, 'rejected')
})

test('a block reached a 4th time stops: bổ sung on an approval whose revise leads back', async () => {
  const g = G([N('start', 'start'), approval('a'), N('v', 'revise', { fields: [] }), END],
    [E('start', 'out', 'a'), E('a', 'duyet', 'end'), E('a', 'bo-sung', 'v'), E('v', 'out', 'a')])
  const r = await walk(g, { choices: { a: 'bo-sung' } })
  assert.equal(r.path.filter((p) => p.node === 'a').length, 3)
  assert.deepEqual(r.path.map((p) => p.node), ['start', 'a', 'v', 'a', 'v', 'a', 'v'])
  assert.deepEqual(r.stoppedAt, stop('a', 'Quy trình sẽ lặp lại ở bước này'))
  assert.equal(r.outcome, 'stopped')
})

test('a port with no edge stops', async () => {
  const g = G([N('start', 'start'), approval('a'), END], [E('start', 'out', 'a'), E('a', 'duyet', 'end')])
  const r = await walk(g, { choices: { a: 'tu-choi' } })
  assert.deepEqual(r.stoppedAt, stop('a', 'Cổng "Từ chối" của bước "a" chưa nối tới bước nào'))
  assert.equal(r.outcome, 'stopped')
})

test('an open out port stops with the step named', async () => {
  const g = G([N('start', 'start'), END], [])
  const r = await walk(g)
  assert.match(r.stoppedAt!.message, /^Bước ".*" chưa nối tới bước tiếp theo$/)
})

test('canvasVariables flattens the nested lookups, own properties and registered columns only', () => {
  const graph = G([N('start', 'start', { fields: [{ id: 'soTien', name: 'Số tiền', type: 'long', required: true }] })], [],
    { lookups: [{ order: 1, name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }, { order: 2, name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'cb_don_vi' }] })
  const columns = Object.assign(Object.create({ chuc_vu: 'kế thừa' }), { ho_ten: 'An', khong_co: 'x' })
  const r = canvasVariables(graph, SOURCES, { values: { soTien: '5' }, looked: { cb: { found: true, columns }, dm: { found: false } }, username: 'u1' })
  assert.deepEqual(r.errors, [])
  const byName = Object.fromEntries(r.variables.map((v) => [v.name, v.value]))
  assert.equal(byName.initiator, 'u1')
  assert.equal(byName.soTien, 5)
  assert.equal(byName.cb_found, true)
  assert.equal(byName.cb_ho_ten, 'An')
  assert.equal(byName.cb_chuc_vu, '', 'an inherited column is not read')
  assert.equal('cb_khong_co' in byName, false)
  assert.equal(byName.dm_found, false)
  assert.deepEqual(r.defaults, ['ma_cb', 'don_vi', 'bo_mon', 'chuc_vu', 'nhom_truong_don_vi'].map((column) => ({ lookup: 'cb', column })))
  const bad = canvasVariables(graph, SOURCES, { values: {}, looked: { cb: { columns: {} } }, username: 'u1' })
  assert.deepEqual(bad.errors.map((e) => e.field), ['values.soTien', 'looked.cb_found', 'looked.dm_found'])
})

test('the try-run sees what production sees: replaced personal values, derived variables and uuTien', () => {
  const personal = { mode: 'hash', kind: 'cccd', identity: true }
  const g = G([N('start', 'start', { fields: [{ id: 'cccd', name: 'Số căn cước công dân', type: 'string', required: true, personal }] }), N('quay', 'staff', { groups: ['quay'], dispatch: true }), END],
    [E('start', 'out', 'quay'), E('quay', 'out', 'end')])
  const r = canvasVariables(g, SOURCES, { values: { cccd: '079 075 001 234' }, username: 'u1' })
  assert.deepEqual(r.errors, [])
  const v = Object.fromEntries(r.variables.map((x) => [x.name, x.value]))
  assert.equal(v.cccd, '*********234')
  assert.equal(v.cccd_namSinh, 1975)
  assert.ok(typeof v.cccd_tuoi === 'number' && typeof v.cccd_bam === 'string')
  assert.equal(v.uuTien, 50)
  const bad = canvasVariables(g, SOURCES, { values: { cccd: '123' }, username: 'u1' })
  assert.deepEqual(bad.errors.map((e) => e.field), ['values.cccd'])
  const sampled = canvasVariables(g, SOURCES, { username: 'u1' })
  assert.deepEqual(sampled.errors, [], 'a sample value for a personal field is always well-formed')
})

// Lazy drafts, against the real package of a bundled process.
const ctx = { sources: SOURCES, templates: availableTemplates() }
const specs = new URL('../../../processes/specs/', import.meta.url)
const specOf = (name: string): ProcessSpec => normalizeSpec(JSON.parse(readFileSync(new URL(name, specs), 'utf8')))
function graphOf(spec: ProcessSpec) {
  const files = packageFiles(spec.key, build(spec, SOURCES))
  return canonGraph(packageToGraph({ bpmn: files[0].xml, dmns: files.slice(1) }, ctx).graph, { sources: SOURCES })
}

type FakeCall = [string, string, { method?: string; body?: { decisionKey: string }; form?: FormData }]
function fakeGw({ failOn = null, rows = () => [] }: { failOn?: { suffix: string; detail: string } | null; rows?: (key: string) => Record<string, unknown>[] } = {}) {
  const calls: FakeCall[] = []
  let deps = 0
  const gw = async (_svc: string, path: string, opts: GwOptions = {}) => {
    calls.push([opts.method ?? 'GET', path, opts as FakeCall[2]])
    if (path === '/workflow-dmn/dmn-repository/deployments' && opts.method === 'POST') return { id: `dep${++deps}` }
    if (path === '/workflow-dmn/dmn-rule/execute') {
      if (failOn && (opts.body as { decisionKey: string }).decisionKey.endsWith(failOn.suffix)) throw Object.assign(new Error('x'), { detail: failOn.detail })
      return { resultVariables: rows((opts.body as { decisionKey: string }).decisionKey).map((row) => Object.entries(row).map(([name, value]) => ({ name, value }))) }
    }
    if (opts.method === 'DELETE') return null
    throw new Error(`Unexpected ${path}`)
  }
  return { gw, calls }
}
const silent = { warn() {} }
const deployedNames = (calls: FakeCall[]) => calls.filter(([m, p]) => m === 'POST' && p.endsWith('/deployments')).map(([, , o]) => ([...o.form!.values()][0] as File).name)

function toTrinh() {
  const graph = graphOf(specOf('duyet-to-trinh.json'))
  const pkg = graphToPackage(graph, { sources: SOURCES })
  return { graph, pkg, context: validateBpmn(pkg.bpmn, SOURCES) }
}
const looks = (found: boolean) => ({ cb: { found, columns: {} }, dm: { found, columns: {} } })
const inputsOf = (graph: CanvasGraph) => canvasVariables(graph, SOURCES, { values: { title: 'T', hangMuc: 'thiet-bi', soTien: '5' }, looked: looks(true), username: 'u1' }).variables
const capRows = (cap: string) => (key: string) => (key.endsWith('_t2') ? [{ capDuyet: cap, lyDoChuyenCap: '' }] : [])

test('tryGraph deploys each reached table once, numbered by first reach, and deletes them all', async () => {
  const { graph, pkg, context } = toTrinh()
  const { gw, calls } = fakeGw({ rows: capRows('truong-phong') })
  const r = await tryGraph({ gw, svc: 's', log: silent }, { graph, pkg, context, variables: inputsOf(graph), run: { sources: SOURCES } })
  assert.equal(r.outcome, 'approved')
  const names = deployedNames(calls)
  assert.equal(names.length, 2)
  for (const n of names) assert.match(n, DRAFT_FILE)
  assert.match(names[0], /_t1\.dmn$/)
  assert.match(names[1], /_t2\.dmn$/)
  assert.equal(names[0].slice(0, 37), names[1].slice(0, 37), 'one random suffix per try')
  const xml = await ([...calls.find(([m, p]) => m === 'POST' && p.endsWith('/deployments'))![2].form!.values()][0] as File).text()
  assert.match(xml, /<decision id="nhap_[0-9a-f]{32}_t1"/)
  const executed = calls.filter(([, p]) => p.endsWith('/execute'))
  assert.ok(executed.length > names.length, 'a table reached again is executed again')
  assert.deepEqual(calls.filter(([m]) => m === 'DELETE').map(([, p]) => p).sort(), ['dep1', 'dep2'].map((d) => `/workflow-dmn/dmn-repository/deployments/${d}`))
})

test('a walk that reaches more than 9 tables stops with its error and deploys no tenth', async () => {
  const { graph: base, pkg: basePkg, context } = toTrinh()
  const proto = base.tables.find((t) => t.role === 'value')!
  const xml = basePkg.dmns[proto.file]
  const ids = Array.from({ length: 10 }, (_, i) => i + 1)
  const tables = ids.map((i) => ({ ...proto, key: `k${i}`, file: `f${i}.dmn` }))
  const dmns = Object.fromEntries(ids.map((i) => [`f${i}.dmn`, draftXml(xml, `k${i}`, proto.key)]))
  const g = G([N('start', 'start'), ...ids.map((i) => N(`r${i}`, 'rule', { table: `k${i}` })), END],
    [E('start', 'out', 'r1'), ...ids.slice(0, -1).map((i) => E(`r${i}`, 'out', `r${i + 1}`)), E('r10', 'out', 'end')], { tables })
  const { gw, calls } = fakeGw()
  await assert.rejects(tryGraph({ gw, svc: 's', log: silent }, { graph: g, pkg: { ...basePkg, dmns }, context, variables: [], run: { sources: SOURCES } }),
    (e) => (e as Error).message === 'a try reaches more than 9 tables')
  assert.equal(deployedNames(calls).length, 9)
  assert.equal(calls.filter(([m]) => m === 'DELETE').length, 9, 'the nine are still cleaned up')
})

test('a long loop of blocks stops within 3 visits each, so 3 x blocks + 1 path entries', async () => {
  const names = Array.from({ length: 12 }, (_, i) => `b${i}`)
  const g = G([N('start', 'start'), ...names.map((n) => N(n, 'revise', { fields: [] })), END],
    [E('start', 'out', 'b0'), ...names.map((n, i) => E(n, 'out', names[(i + 1) % names.length]))])
  const r = await walk(g)
  assert.equal(r.outcome, 'stopped')
  assert.ok(r.path.length <= 3 * names.length + 1, `path of ${r.path.length}`)
  assert.equal(r.path.length, 3 * names.length + 1)
  assert.equal(r.stoppedAt!.node, 'b0')
})

test('tryGraph deploys only the tables the walk reaches', async () => {
  const { graph, pkg, context } = toTrinh()
  // Skip the first rule block: the reasons table is then only reached at a recheck, after Trưởng phòng approves.
  const g = structuredClone(graph)
  g.edges.find((e) => e.id === 'toRule')!.target = 'route'
  const { gw, calls } = fakeGw({ rows: (key) => (key.endsWith('_t1') ? [{ capDuyet: 'truong-phong', lyDoChuyenCap: '' }] : []) })
  const r = await tryGraph({ gw, svc: 's', log: silent }, { graph: g, pkg, context, variables: inputsOf(g), run: { sources: SOURCES, choices: { tpReview: 'tu-choi' } } })
  assert.equal(r.outcome, 'rejected')
  const names = deployedNames(calls)
  assert.equal(names.length, 1)
  assert.match(names[0], /_t1\.dmn$/)
  const xml = await ([...calls.find(([m, p]) => m === 'POST' && p.endsWith('/deployments'))![2].form!.values()][0] as File).text()
  assert.match(xml, /capDuyet/)
  assert.doesNotMatch(xml, /<output[^>]+name="reason"/)
  assert.equal(calls.filter(([m]) => m === 'DELETE').length, 1)
})

test('tryGraph: a failure on the second table still deletes the first, and a removed draft reads as 409', async () => {
  const { graph, pkg, context } = toTrinh()
  const warned: unknown[] = []
  const { gw, calls } = fakeGw({ failOn: { suffix: '_t2', detail: 'POST /workflow-dmn/dmn-rule/execute -> 400 {"exception":"No decision found for key: nhap_x."}' } })
  await assert.rejects(tryGraph({ gw, svc: 's', log: { warn: (o) => warned.push(o.id) } }, { graph, pkg, context, variables: inputsOf(graph), run: { sources: SOURCES } }),
    (e) => (e as HttpError).status === 409 && (e as HttpError).message === 'Bản chạy thử vừa bị dọn, hãy chạy thử lại')
  assert.deepEqual(calls.filter(([m]) => m === 'DELETE').map(([, p]) => p).sort(), ['dep1', 'dep2'].map((d) => `/workflow-dmn/dmn-repository/deployments/${d}`))
  const other = fakeGw({ failOn: { suffix: '_t2', detail: 'boom' } })
  await assert.rejects(tryGraph({ gw: other.gw, svc: 's', log: silent }, { graph, pkg, context, variables: inputsOf(graph), run: { sources: SOURCES } }), (e) => (e as Error).message === 'x')
  assert.equal(other.calls.filter(([m]) => m === 'DELETE').length, 2)
  assert.deepEqual(warned, [])
})

test('tryGraph logs a failed delete and still answers', async () => {
  const { graph, pkg, context } = toTrinh()
  const base = fakeGw({ rows: capRows('truong-phong') })
  const gw = async (svc: string, path: string, opts: GwOptions = {}) => {
    if (opts.method === 'DELETE' && path.endsWith('dep1')) throw Object.assign(new Error('gone'), { detail: 'd' })
    return base.gw(svc, path, opts)
  }
  const warned: unknown[][] = []
  const r = await tryGraph({ gw, svc: 's', log: { warn: (o, msg) => warned.push([o.id, o.detail, msg]) } }, { graph, pkg, context, variables: inputsOf(graph), run: { sources: SOURCES } })
  assert.equal(r.outcome, 'approved')
  assert.deepEqual(warned, [['dep1', 'd', 'draft table left behind, startup cleanup removes it']])
})

test('choices per visit: visit i takes arr[min(i, len-1)], a string is the same every visit', async () => {
  const g = G([N('start', 'start'), approval('a'), N('v', 'revise', { fields: [] }), END],
    [E('start', 'out', 'a'), E('a', 'duyet', 'end'), E('a', 'bo-sung', 'v'), E('v', 'out', 'a')])
  const nodes = async (choices: CanvasTryRunInput['choices']) => (await walk(g, { choices })).path.map((p) => p.node)
  assert.deepEqual(await nodes({ a: ['bo-sung', 'duyet'] }), ['start', 'a', 'v', 'a', 'end'])
  assert.deepEqual(await nodes({ a: ['bo-sung', 'bo-sung', 'duyet'] }), ['start', 'a', 'v', 'a', 'v', 'a', 'end'])
  assert.deepEqual(await nodes({ a: ['duyet'] }), ['start', 'a', 'end'])
  const last = await walk(g, { choices: { a: ['bo-sung'] } })
  assert.equal(last.outcome, 'stopped', 'the last entry repeats until the visit guard')
  assert.equal((await walk(g, { choices: { a: 'bo-sung' } })).outcome, 'stopped')
})

test('tryGraphs: one draft per table across runs, answers in run order, all deleted even when a later run fails', async () => {
  const { graph, pkg, context } = toTrinh()
  const run = (choices: CanvasTryRunInput['choices']) => ({ variables: inputsOf(graph), run: { sources: SOURCES, choices } })
  const { gw, calls } = fakeGw({ rows: capRows('truong-phong') })
  const rs = await tryGraphs({ gw, svc: 's', log: silent }, { graph, pkg, context, runs: [run({}), run({ tpReview: 'tu-choi' }), run({})] })
  assert.deepEqual(rs.map((r) => r.outcome), ['approved', 'rejected', 'approved'])
  assert.equal(deployedNames(calls).length, 2, 'two tables, deployed once for three runs')
  assert.equal(calls.filter(([m]) => m === 'DELETE').length, 2)
  let n = 0
  const base = fakeGw({ rows: capRows('truong-phong') })
  const flaky = async (svc: string, path: string, opts: GwOptions = {}) => {
    if (path.endsWith('/execute') && ++n > 5) throw Object.assign(new Error('boom'), { detail: 'd' })
    return base.gw(svc, path, opts)
  }
  await assert.rejects(tryGraphs({ gw: flaky, svc: 's', log: silent }, { graph, pkg, context, runs: [run({}), run({}), run({})] }), (e) => (e as Error).message === 'boom')
  assert.equal(base.calls.filter(([m]) => m === 'DELETE').length, deployedNames(base.calls).length)
  assert.ok(deployedNames(base.calls).length > 0)
})

test('tryGraphs: past the total deadline the next deploy or execute is a 504 and every draft is still deleted', async () => {
  const { graph, pkg, context } = toTrinh()
  let t = 0
  const base = fakeGw({ rows: capRows('truong-phong') })
  const slow = async (svc: string, path: string, opts: GwOptions = {}) => { if (opts.method !== 'DELETE') t += 60_000; return base.gw(svc, path, opts) }
  const runs = [{ variables: inputsOf(graph), run: { sources: SOURCES } }, { variables: inputsOf(graph), run: { sources: SOURCES } }]
  await assert.rejects(tryGraphs({ gw: slow, svc: 's', log: silent, now: () => t }, { graph, pkg, context, runs }),
    (e) => (e as HttpError).status === 504 && (e as HttpError).message === 'Nền tảng không trả lời kịp, hãy chạy thử lại')
  const n = deployedNames(base.calls).length
  assert.ok(n > 0)
  assert.equal(base.calls.filter(([m]) => m === 'DELETE').length, n)
})

// Equality with trySteps (spec §12) on every bundled process.
const specFiles = readdirSync(specs).filter((f) => /^[a-z0-9-]+\.json$/.test(f)).sort()
const testValue = (f: CanvasField) => (f.type === 'long' ? '25000000' : f.type === 'enum' ? f.values![0].id : `test-${f.id}`)
const testColumn = (col: string, kieu: string) => (kieu === 'number' ? 7 : kieu === 'boolean' ? true : `test-${col}`)
const product = (lists: [string, unknown[]][]): Record<string, unknown>[] => lists.reduce<Record<string, unknown>[]>((acc, [name, values]) => acc.flatMap((c) => values.map((v) => ({ ...c, [name]: v }))), [{}])

for (const file of specFiles) {
  test(`the walk agrees with trySteps on ${file}`, async () => {
    const spec = specOf(file)
    const graph = graphOf(spec)
    const start = graph.nodes.find((n): n is StartNode => n.kind === 'start')!
    const branchVars = [...new Set(graph.nodes.filter((n): n is BranchNode => n.kind === 'branch').flatMap((n) => n.props.rows.flatMap((r) => r.when.map((c) => c.var))))]
    const capOutputs = (t: CanvasTable) => { const i = t.outputs.findIndex((o) => o.name === 'capDuyet'); return i < 0 ? [] : t.rows.map((r) => r.out[i].replace(/^"|"$/g, '')) }
    const valuesOf = (v: string): unknown[] => {
      const f = start.props.fields.find((x) => x.id === v && x.type === 'enum')
      if (f) return f.values!.map((x) => x.id)
      if (v === 'capDuyet') return [...new Set(graph.tables.flatMap(capOutputs))]
      if (graph.lookups.some((l) => v === `${l.name}_found`)) return [true, false]
      throw new Error(`no test values for ${v}`)
    }
    const cases = product([['allFound', [true, false]], ...branchVars.map((v): [string, unknown[]] => [v, valuesOf(v)])])
    assert.ok(cases.length >= 2)
    const issue = graph.nodes.find((n) => n.kind === 'issue')!
    for (const c of cases) {
      const values = Object.fromEntries(start.props.fields.filter((f) => f.type !== 'file').map((f) => [f.id, Object.hasOwn(c, f.id) ? c[f.id] : testValue(f)]))
      const looked = Object.fromEntries(graph.lookups.map((l) => {
        const found = Object.hasOwn(c, `${l.name}_found`) ? c[`${l.name}_found`] : c.allFound
        return [l.name, { found, columns: Object.fromEntries(Object.entries((SOURCES as CanvasSources)[l.view].cot!).map(([col, { kieu }]) => [col, testColumn(col, kieu)])) }]
      }))
      const { variables, errors } = canvasVariables(graph, SOURCES, { values, looked, username: 'u1' })
      assert.deepEqual(errors, [])
      const cap = c.capDuyet
      const runTable = async (table: CanvasTable) => (table.role === 'value' ? [{ capDuyet: cap, lyDoChuyenCap: '' }] : [])
      const r = await walkGraph(graph, { sources: SOURCES, variables }, runTable)
      const vars: Record<string, unknown> = { ...Object.fromEntries(variables.map((v) => [v.name, v.value])), ...(cap === undefined ? {} : { capDuyet: cap }) }
      const byId = new Map(graph.nodes.map((n) => [n.id, n]))
      const steps = r.path.map((p) => byId.get(p.node)!).filter((n): n is ApprovalNode | ApprovalTaskNode => n.kind === 'approval' || n.kind === 'approvalTask')
        .map((n) => ({ id: n.id, name: n.name, group: n.props.groupFrom ? String(vars[n.props.groupFrom] ?? '') : n.props.groups!.join(', ') }))
      if (r.path.some((p) => p.node === issue.id)) steps.push({ id: 'issue', name: issue.name, group: '' })
      assert.equal(r.outcome, 'approved', JSON.stringify(c))
      assert.deepEqual(steps, trySteps(spec, vars), JSON.stringify(c))
    }
  })
}

test('a branch reads in words: start field label, lookup column label, value in brackets', async () => {
  const start = N('start', 'start', { fields: [{ id: 'muc1', name: 'Số tiền', type: 'long' }] })
  const g = G([start, N('gw', 'branch', { rows: [{ id: 'r1', when: [{ var: 'muc1', op: '>', value: 50000000 }], reason: '' }], otherwise: false }), END],
    [E('start', 'out', 'gw'), E('gw', 'r1', 'end')])
  const r = await walk(g, {}, [typed('muc1', 80000000, 'number')])
  assert.equal(r.path[1].why, 'Số tiền lớn hơn 50.000.000 (80.000.000)')
})

test('the server wording equals the web wording (variable labels and condition sentences)', () => {
  const g = G([N('start', 'start', { fields: [{ id: 'muc1', name: 'Số tiền', type: 'long' }, { id: 'x', name: '', type: 'string' }] })], [],
    { lookups: [{ order: 1, name: 'cb', view: 'can_bo' }], tables: [{ key: 'k', name: 'Cấp', role: 'value', outputs: [{ name: 'cap', type: 'string' }, { name: 'capDuyet', type: 'string' }, { name: 'lyDoChuyenCap', type: 'string' }, { name: 'reason', type: 'string' }, { name: 'tuDat', label: 'Nhãn riêng', type: 'string' }] }] })
  const labelOf = labelsOf(g, { sources: SOURCES, roles: null, words: wordsFrom() })
  assert.deepEqual(OUTPUT_WORDS, WEB_OUTPUT_WORDS)
  for (const v of variablesOf(g, { sources: Object.values(SOURCES) })) assert.equal(labelOf(v.id), v.label)
  // a role-coded condition reads as the role's name on both sides
  const roles = [{ ma: 'cap1', ten: 'Ban Giám đốc' }, { ma: 'admin', ten: 'Quản trị' }]
  const valueOf = valueNamer(g, { roles, words: wordsFrom() } as Parameters<typeof valueNamer>[1])
  for (const value of ['cap1', 'khac']) {
    const c: CanvasCondition = { var: 'capDuyet', op: '==', value }
    assert.equal(sentenceOf(c, labelOf, valueOf), webSentenceOf(c, labelOf, valueOf))
  }
  assert.equal(sentenceOf({ var: 'capDuyet', op: '==', value: 'cap1' }, labelOf, valueOf), 'Cấp duyệt bằng Ban Giám đốc')
  assert.equal(valueOf('capDuyet', 'truong-phong'), 'truong-phong')
  // found flags and booleans
  for (const op of ['==', '!='] as CanvasOp[]) for (const value of [true, false]) {
    const c: CanvasCondition = { var: 'cb_found', op, value }
    assert.equal(sentenceOf(c, labelOf), webSentenceOf(c, labelOf))
    assert.equal(sentenceOf({ ...c, var: 'x' }, labelOf), webSentenceOf({ ...c, var: 'x' }, labelOf))
  }
  for (const op of ['==', '!=', '>', '<', '>=', '<='] as CanvasOp[]) {
    for (const c of [{ var: 'muc1', op, value: 5000 }, { var: 'muc1', op, ref: 'cb_found' }, { var: 'x', op, value: 'a' }, { var: 'x', op, value: true }] as CanvasCondition[]) {
      assert.equal(sentenceOf(c, labelOf), webSentenceOf(c, labelOf))
    }
  }
})

test('no server file imports from web/ (the production image has none)', () => {
  const bad: string[] = []
  const scan = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      const path = join(dir, e.name)
      if (e.isDirectory()) scan(path)
      else if (e.name.endsWith('.ts') && /^\s*(import|export)\b[^\n]*['"][^'"\n]*\/web\//m.test(readFileSync(path, 'utf8'))) bad.push(path)
    }
  }
  scan(fileURLToPath(new URL('../../', import.meta.url)))
  assert.deepEqual(bad, [])
})

test('every output name the builder can write has a plain-word label', () => {
  const src = readFileSync(new URL('../../builder/build.ts', import.meta.url), 'utf8')
  const names = [...src.matchAll(/outputs: \[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/name: '(\w+)'/g)].map((x) => x[1]))
  assert.ok(names.length >= 3)
  for (const n of names) {
    assert.ok(Object.hasOwn(OUTPUT_WORDS, n), `server OUTPUT_WORDS lacks ${n}`)
    assert.ok(Object.hasOwn(WEB_OUTPUT_WORDS, n), `web OUTPUT_WORDS lacks ${n}`)
  }
})

test('replay targets a visit, keeps prior writes and counts repeated visits against the same guard', async () => {
  const graph = G([N('start', 'start', { fields: [] }), approval('a'), N('v', 'revise', { fields: [] }), END, NO],
    [E('start', 'out', 'a'), E('a', 'duyet', 'end'), E('a', 'tu-choi', 'no'), E('a', 'bo-sung', 'v'), E('v', 'out', 'a')])
  const recording: NonNullable<CanvasTryRunInput['recording']> = { frames: [], prefix: [] }
  const choices = { a: ['bo-sung', 'duyet'] as CanvasDecision[] }
  const first = await walk(graph, { choices, recording })
  assert.deepEqual(recording.frames.map(f => f.frame.visit), [1, 1, 1, 2, 1])
  const second = { frames: recording.frames.slice(0, 3), prefix: first.path.slice(0, 3), port: 'tu-choi' }
  const changed = await walk(graph, { choices, recording: second })
  assert.equal(changed.outcome, 'rejected')
  assert.deepEqual(changed.path.slice(0, 3), first.path.slice(0, 3))
  assert.equal(second.frames[3].frame.visit, 2)
  assert.equal(second.frames[3].frame.output[0].value, 'tu-choi')
  assert.equal(recording.frames[3].frame.output[0].value, 'duyet')
  const loop = await walk(graph, { choices: { a: 'bo-sung' }, recording: { frames: recording.frames.slice(0, 3), prefix: first.path.slice(0, 3) } })
  assert.equal(loop.outcome, 'stopped')
  assert.equal(loop.path.filter(p => p.node === 'a').length, 3)
})

test('inspection redacts personal inputs and their derivatives and does not dump the variable bag', async () => {
  const graph = G([N('start', 'start', { fields: [{ id: 'identity', name: 'ID', personal: { mode: 'hash' } }] }), END],
    [E('start', 'out', 'end')])
  const recording: NonNullable<CanvasTryRunInput['recording']> = { frames: [], prefix: [] }
  await walk(graph, { recording }, [typed('identity', 'secret-id', 'text'), typed('identity_bam', 'private', 'text'), typed('other', 'private', 'text')])
  assert.equal(recording.frames[0].frame.input[0].value, 'Đã ẩn')
  assert.doesNotMatch(JSON.stringify(recording.frames.map(f => f.frame)), /private|secret-id|_bam/)
})

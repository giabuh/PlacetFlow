// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { emptyTry, lookedOf, tryInputs, missingValues, tryBody, defaultedLabels, pathView, pathUpTo, matchOf, cleanWhy } from '../model/try-state.ts'
import { canonGraph, packageToGraph } from '../../../../../server/canvas/codec.ts'
import { build, packageFiles } from '../../../../../server/builder/build.ts'
import { normalizeSpec } from '../../../../../server/builder/spec-normalize.ts'
import { availableTemplates } from '../../../../../server/workflow/templates.ts'
import { SOURCES } from '../../../../../test/support/test-sources.ts'
import type { CanvasGraph, CanvasNode, CanvasTryWalkResult, TryInputs, TryState } from '../model/types.ts'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const built = build(normalizeSpec(JSON.parse(readFileSync(new URL('../../../../../processes/specs/duyet-to-trinh.json', import.meta.url), 'utf8'))), SOURCES)
const graph = canonGraph(packageToGraph({ bpmn: built.bpmn, dmns: packageFiles((built as { key?: string }).key!, built).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)
const catalog = { sources: Object.values(SOURCES).map((s) => ({ view: s.view, nhan: s.nhan, ca_nhan: s.ca_nhan, cot: s.cot })) }
const inputs = tryInputs(graph, catalog)

test('inputs of a bundled graph', () => {
  assert.deepEqual(inputs.fields.map((f) => [f.id, f.kind, f.label, f.required]), [
    ['title', 'text', 'Nội dung tờ trình', true], ['hangMuc', 'enum', 'Hạng mục', true], ['soTien', 'number', 'Số tiền (đồng)', true], ['note', 'text', 'Thuyết minh', false],
  ])
  assert.equal(inputs.fields[1].values!.length, 4)
  assert.deepEqual(inputs.lookups.map((l) => [l.name, l.label, l.ownRecord, l.keyable, l.columns.length]), [['cb', 'Hồ sơ cán bộ', true, false, 6], ['dm', 'Định mức ngân sách còn lại', false, true, 7]])
  assert.deepEqual(inputs.approvals.map((a) => a.id), ['bgdReview', 'tpReview'])
  assert.deepEqual(inputs.staff, [])
  assert.deepEqual(inputs.timed, [{ id: 'screen', name: 'Nhận xét trước khi duyệt' }])
  assert.equal(inputs.hasIssue, true)
})

test('lookup columns come from the keyed cot, in thu_tu order', () => {
  const cb = graph.lookups.find((l) => l.name === 'cb')!
  const cot = { b: { nhan: 'B', kieu: 'text', thu_tu: 2 }, a: { nhan: 'A', kieu: 'number', thu_tu: 1 } }
  const one = tryInputs(graph, { sources: [{ view: cb.view, nhan: 'N', ca_nhan: true, cot }] })
  assert.deepEqual(one.lookups.find((l) => l.name === 'cb')!.columns, [{ id: 'a', label: 'A', kind: 'number' }, { id: 'b', label: 'B', kind: 'text' }])
})

test('a typed 25.000.000 on the bundled graph goes out as a number', () => {
  const s = { ...emptyTry(), values: { title: 'x', hangMuc: 'thiet-bi', soTien: '25.000.000' } }
  assert.equal(tryBody(graph, 1, inputs, s).values.soTien, 25000000)
})

test('lookedOf defaults to found with no columns', () => {
  assert.deepEqual(lookedOf(emptyTry(), 'cb'), { found: true, columns: {} })
  assert.deepEqual(lookedOf({ looked: { cb: { found: false } } } as unknown as TryState, 'cb'), { found: false })
})

test('timeouts of a block that no longer has a timer are dropped', () => {
  const s = { ...emptyTry(), timeouts: ['screen', 'gone'] }
  assert.deepEqual(tryBody(graph, 1, inputs, s).timeouts, ['screen'])
})

const hand = {
  fields: [{ id: 'amount', label: 'Số tiền', kind: 'number', required: true }, { id: 'note', label: 'Ghi chú', kind: 'string', required: false }],
  lookups: [
    { name: 'person', label: 'P', ownRecord: true, keyable: false, columns: [{ id: 'age', label: 'Tuổi', kind: 'number' }, { id: 'nm', label: 'Tên', kind: 'text' }] },
    { name: 'unit', label: 'U', ownRecord: false, keyable: true, columns: [{ id: 'cap', label: 'Hạn mức', kind: 'number' }] },
  ],
  approvals: [{ id: 'approval1', name: 'A', decisions: ['duyet', 'tu-choi'] }, { id: 'approval2', name: 'B', decisions: ['duyet'] }],
  staff: [{ id: 'staff1', name: 'S', fields: [{ id: 'x', label: 'X', kind: 'number', required: true }] }],
  timed: [{ id: 't1', name: 'T' }], hasIssue: true,
} as TryInputs

test('missingValues', () => {
  assert.deepEqual(missingValues(hand, emptyTry()), ['Số tiền', 'X'])
  const s = { ...emptyTry(), values: { amount: '1' }, staffValues: { staff1: { x: '2' } } }
  assert.deepEqual(missingValues(hand, s), [])
  const dated = { ...hand, fields: [{ id: 'hen', label: 'Ngày hẹn', kind: 'date', required: false }], staff: [] } as TryInputs
  const on = (hen: string) => missingValues(dated, { ...emptyTry(), values: { hen } })
  assert.deepEqual([on(''), on('5/1'), on('2027-01-05')], [[], ['Ngày hẹn'], []], 'half a date is not run as if it were empty')
})

test('body: defaults, typing, found and not found', () => {
  const s = { ...emptyTry(), values: { amount: '25.000.000', note: ' ' }, staffValues: { staff1: { x: '1.000' } } }
  s.looked = { person: { found: true, columns: { age: '30', nm: '', junk: 'z' } }, unit: { found: false, columns: { cap: '5' } } }
  const b = tryBody({ g: 1 } as unknown as CanvasGraph, 3, hand, s)
  assert.deepEqual(b.values, { amount: 25000000 })
  assert.deepEqual(b.looked, { person: { found: true, columns: { age: 30 } }, unit: { found: false } })
  assert.deepEqual(b.choices, { approval1: 'duyet', approval2: 'duyet' })
  assert.deepEqual(b.staffValues, { staff1: { x: 1000 } })
  assert.equal(b.baseVersion, 3)
  assert.ok(!('useOwnRecord' in b) && !('readKeys' in b))
  assert.deepEqual([b.timeouts, b.issueFails], [[], false])
})

test('body: own record, read key, choices, timeouts, issueFails', () => {
  const s = { ...emptyTry(), values: { amount: '1' }, useOwnRecord: true, readKeys: { unit: ' K1 ', person: 'no' }, choices: { approval1: 'tu-choi' as const }, timeouts: ['t1', 'gone'], issueFails: true }
  s.looked = { person: { found: true, columns: {} } }
  const b = tryBody({} as CanvasGraph, null, hand, s)
  assert.equal(b.useOwnRecord, true)
  assert.deepEqual(b.readKeys, { unit: ' K1 ' })
  assert.deepEqual(b.looked.person, { found: true })
  assert.equal(b.choices.approval1, 'tu-choi')
  assert.deepEqual([b.timeouts, b.issueFails, b.baseVersion], [['t1'], true, null])
})

test('defaultedLabels', () => {
  assert.deepEqual(defaultedLabels({ defaults: [{ lookup: 'unit', column: 'cap' }, { lookup: 'zz', column: 'q' }] }, hand), ['U · Hạn mức'])
  assert.deepEqual(defaultedLabels({}, hand), [])
})

test('pathView', () => {
  const [a, b] = [graph.nodes.find((n) => n.kind === 'start')!, graph.nodes.find((n) => n.kind === 'approval')!]
  const v = pathView(graph, { path: [
    { node: a.id, port: 'out', edge: 'f1', why: '' },
    { node: b.id, port: 'duyet', edge: 'f2', why: 'Hết giờ' },
    { node: b.id, port: 'tu-choi', edge: null, why: '' },
  ] })
  assert.deepEqual([...v.visited], [a.id, b.id])
  assert.deepEqual([...v.edges], ['f1', 'f2'])
  assert.equal(v.chips[a.id], '')
  assert.equal(v.chips[b.id], 'Từ chối')
  assert.equal(v.steps.length, 3)
  assert.equal(v.steps[1].why, 'Hết giờ')
})

test('pathView stays linear: 100 path entries give 100 steps', () => {
  const a = graph.nodes.find((n) => n.kind === 'start')!
  const v = pathView(graph, { path: Array.from({ length: 100 }, () => ({ node: a.id, port: 'out', edge: 'f1', why: '' })) })
  assert.equal(v.steps.length, 100)
  assert.equal(v.visited.size, 1)
})

test('matchOf: same edges and end match; a different edge names the first step that differs; an expected stop matches a stop', () => {
  const path = [{ node: 'a', edge: 'e1' }, { node: 'b', edge: 'e2' }, { node: 'z', edge: null }]
  const answer = { path, outcome: 'approved', stoppedAt: null } as unknown as Partial<CanvasTryWalkResult>
  assert.deepEqual(matchOf({ edges: ['e1', 'e2'], end: 'z', stoppedAt: null }, answer), { ok: true, at: -1 })
  assert.deepEqual(matchOf({ edges: ['e1', 'e9'], end: 'z', stoppedAt: null }, answer), { ok: false, at: 1 })
  assert.deepEqual(matchOf({ edges: ['e1', 'e2'], end: 'y', stoppedAt: null }, answer), { ok: false, at: -1 })
  const stop = { path: [{ node: 'a', edge: 'e1' }, { node: 'b', edge: null }], outcome: 'stopped', stoppedAt: { node: 'b', message: 'x' } } as unknown as Partial<CanvasTryWalkResult>
  assert.equal(matchOf({ edges: ['e1'], end: null, stoppedAt: 'b' }, stop).ok, true)
  assert.equal(matchOf({ edges: ['e1'], end: null, stoppedAt: null }, stop).ok, false)
})

test('pathUpTo keeps the prefix up to a step, the whole run for null', () => {
  const [a, b] = [graph.nodes.find((n) => n.kind === 'start')!, graph.nodes.find((n) => n.kind === 'approval')!]
  const v = pathView(graph, { path: [{ node: a.id, port: 'out', edge: null, why: '' }, { node: b.id, port: 'duyet', edge: 'f2', why: 'Hết giờ' }] })
  assert.equal(v.steps[1].edge, 'f2')
  const first = pathUpTo(v, 0)
  assert.deepEqual([[...first.visited], [...first.edges], Object.keys(first.chips)], [[a.id], [], [a.id]])
  const both = pathUpTo(v, 1)
  assert.deepEqual([[...both.visited], [...both.edges], both.chips[b.id]], [[a.id, b.id], ['f2'], 'Hết giờ'])
  assert.equal(pathUpTo(v, null), v)
})

test('pathView: a branch row reads as its sentence in the step and the chip, the otherwise keeps its words', () => {
  const gw = { id: 'gw', kind: 'branch', name: 'Chia trường hợp', props: { rows: [{ id: 'r1', when: [], reason: '' }], otherwise: true } } as unknown as CanvasNode
  const g = { ...graph, nodes: [...graph.nodes, gw] }
  const v = pathView(g, { path: [{ node: 'gw', port: 'r1', edge: 'e', why: 'Số tiền lớn hơn 5 (8)' }] })
  assert.deepEqual([v.steps[0].portLabel, v.steps[0].why, v.chips.gw], ['Số tiền lớn hơn 5 (8)', '', 'Số tiền lớn hơn 5 (8)'])
})

test('cleanWhy drops empty rule outputs and keeps the rest', () => {
  assert.equal(cleanWhy('Lý do chuyển cấp = "", Số tiền = 5'), 'Số tiền = 5')
  assert.equal(cleanWhy('Số tiền = 5, Lý do chuyển cấp = ""'), 'Số tiền = 5')
  assert.equal(cleanWhy('A = "", B = "x", C = ""'), 'B = "x"')
  assert.equal(cleanWhy('Lý do chuyển cấp = ""'), '')
  assert.equal(cleanWhy(undefined), '')
})

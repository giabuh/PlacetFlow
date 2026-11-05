// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { emptyTry, tryInputs, missingValues, tryBody, defaultedLabels, pathView } from './try-state.js'
import { canonGraph, packageToGraph } from '../../../../server/canvas-codec.js'
import { build, packageFiles } from '../../../../server/builder.js'
import { normalizeSpec } from '../../../../server/spec-normalize.js'
import { availableTemplates } from '../../../../server/templates.js'
import { SOURCES } from '../../../../server/test-sources.js'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const built = build(normalizeSpec(JSON.parse(readFileSync(new URL('../../../../processes/specs/duyet-to-trinh.json', import.meta.url), 'utf8'))), SOURCES)
const graph = canonGraph(packageToGraph({ bpmn: built.bpmn, dmns: packageFiles(built.key, built).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)
const catalog = { sources: Object.values(SOURCES).map((s) => ({ view: s.view, nhan: s.nhan, ca_nhan: s.ca_nhan, cot: Object.entries(s.cot).map(([ma, c]) => ({ ma, nhan: c.nhan, kieu: c.kieu })) })) }
const inputs = tryInputs(graph, catalog)

test('inputs of a bundled graph', () => {
  assert.ok(inputs.fields.length > 0 && inputs.fields.every((f) => f.kind !== 'file'))
  assert.equal(inputs.lookups.length, graph.lookups.length)
  assert.deepEqual(inputs.approvals.map((a) => a.id), graph.nodes.filter((n) => /^approval/.test(n.kind)).map((n) => n.id))
  assert.equal(inputs.hasIssue, true)
  assert.ok(inputs.lookups.every((l) => l.columns.length && l.label))
})

const hand = {
  fields: [{ id: 'amount', label: 'Số tiền', kind: 'number', required: true }, { id: 'note', label: 'Ghi chú', kind: 'string', required: false }],
  lookups: [
    { name: 'person', label: 'P', ownRecord: true, keyable: false, columns: [{ id: 'age', label: 'Tuổi', kind: 'number' }, { id: 'nm', label: 'Tên', kind: 'text' }] },
    { name: 'unit', label: 'U', ownRecord: false, keyable: true, columns: [{ id: 'cap', label: 'Hạn mức', kind: 'number' }] },
  ],
  approvals: [{ id: 'approval1', name: 'A', decisions: ['duyet', 'tu-choi'] }, { id: 'approval2', name: 'B', decisions: ['duyet'] }],
  staff: [{ id: 'staff1', name: 'S', fields: [{ id: 'x', label: 'X', kind: 'number', required: true }] }],
  timed: [], hasIssue: true,
}

test('missingValues', () => {
  assert.deepEqual(missingValues(hand, emptyTry()), ['Số tiền', 'X'])
  const s = { ...emptyTry(), values: { amount: '1' }, staffValues: { staff1: { x: '2' } } }
  assert.deepEqual(missingValues(hand, s), [])
})

test('body: defaults, typing, found and not found', () => {
  const s = { ...emptyTry(), values: { amount: '25.000.000', note: ' ' }, staffValues: { staff1: { x: '1.000' } } }
  s.looked = { person: { found: true, columns: { age: '30', nm: '', junk: 'z' } }, unit: { found: false, columns: { cap: '5' } } }
  const b = tryBody({ g: 1 }, 3, hand, s)
  assert.deepEqual(b.values, { amount: 25000000 })
  assert.deepEqual(b.looked, { person: { found: true, columns: { age: 30 } }, unit: { found: false } })
  assert.deepEqual(b.choices, { approval1: 'duyet', approval2: 'duyet' })
  assert.deepEqual(b.staffValues, { staff1: { x: 1000 } })
  assert.equal(b.baseVersion, 3)
  assert.ok(!('useOwnRecord' in b) && !('readKeys' in b))
  assert.deepEqual([b.timeouts, b.issueFails], [[], false])
})

test('body: own record, read key, choices, timeouts, issueFails', () => {
  const s = { ...emptyTry(), values: { amount: '1' }, useOwnRecord: true, readKeys: { unit: ' K1 ', person: 'no' }, choices: { approval1: 'tu-choi' }, timeouts: ['approval2'], issueFails: true }
  s.looked = { person: { found: true, columns: {} } }
  const b = tryBody({}, null, hand, s)
  assert.equal(b.useOwnRecord, true)
  assert.deepEqual(b.readKeys, { unit: ' K1 ' })
  assert.deepEqual(b.looked.person, { found: true })
  assert.equal(b.choices.approval1, 'tu-choi')
  assert.deepEqual([b.timeouts, b.issueFails, b.baseVersion], [['approval2'], true, null])
})

test('defaultedLabels', () => {
  assert.deepEqual(defaultedLabels({ defaults: [{ lookup: 'unit', column: 'cap' }, { lookup: 'zz', column: 'q' }] }, hand), ['U · Hạn mức'])
  assert.deepEqual(defaultedLabels({}, hand), [])
})

test('pathView', () => {
  const [a, b] = [graph.nodes.find((n) => n.kind === 'start'), graph.nodes.find((n) => n.kind === 'approval')]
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

// SPDX-License-Identifier: Apache-2.0
// addReasonRow patches a canvas graph's reasons table; ruleWords reads a proposal aloud. Pure, no DOM.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { markRaw, reactive } from 'vue'
import { readFileSync } from 'node:fs'
import { addReasonRow, ruleWords, fieldNames, parseMin } from '../rule.ts'
import { packageToGraph, graphToPackage } from '../../../../../server/canvas/codec.ts'
import { checkGraphShape, checkGraph, checkFiles } from '../../../../../server/canvas/check.ts'
import { prepareGraph } from '../../../../../server/canvas/model.ts'
import { packageFiles } from '../../../../../server/builder/build.ts'
import { validatePackage } from '../../../../../server/workflow/validate.ts'
import { availableTemplates } from '../../../../../server/workflow/templates.ts'
import { ruleInDmn } from '../../../../../server/ekg/bai-hoc.ts'
import { ENTERPRISE_SOURCES } from '../../../../../test/support/test-sources.ts'
import type { ReasonTableLike } from '../rule.ts'

const table = (extra: Partial<ReasonTableLike> = {}) => ({ key: 'lyDo', name: 'Lý do', hit: 'COLLECT', role: 'reasons', inputs: [], outputs: [{ name: 'reason', type: 'string', label: 'Lý do' }],
  rows: [{ id: 'r1', cells: [], out: ['"Thiếu báo giá"'], note: '' }], ...extra })
const graph = (t = table()) => ({ process: { key: 'p' }, tables: [t], nodes: [{ id: 's', kind: 'start' as const, props: { fields: [{ id: 'hangMuc', name: 'Loại chi', type: 'enum' }, { id: 'soTien', name: 'Số tiền', type: 'long' }] } }] })
const args = { categoryField: 'hangMuc', category: 'thiet-bi', amountField: 'soTien', min: 21000000, text: 'Chưa có biên bản nghiệm thu', labels: { hangMuc: 'Loại chi', soTien: 'Số tiền' } }

test('adds the two inputs, pads old rows with "-" and appends the row', () => {
  const g = graph()
  const { graph: out, error } = addReasonRow(g, args)
  assert.equal(error, undefined)
  const t = out!.tables[0]
  assert.deepEqual(t.inputs, [{ var: 'hangMuc', type: 'string', label: 'Loại chi' }, { var: 'soTien', type: 'number', label: 'Số tiền' }])
  assert.deepEqual(t.rows[0].cells, ['-', '-'])
  assert.deepEqual(t.rows[1], { id: 'r2', cells: ['== "thiet-bi"', '>= 21000000'], out: ['"Chưa có biên bản nghiệm thu"'], note: 'Từ lý do hay bị trả lại' })
  assert.deepEqual(g.tables[0].inputs, [], 'the input graph is not touched')
})

test('existing inputs are reused in place, the new cells follow the input order', () => {
  const t = table({ inputs: [{ var: 'soTien', type: 'number', label: 'Tiền' }, { var: 'x', type: 'boolean', label: 'X' }], rows: [{ id: 'r1', cells: ['> 5', 'true'], out: ['"A"'], note: '' }, { id: 'r3', cells: ['-', '-'], out: ['"B"'], note: '' }] })
  const { graph: out } = addReasonRow(graph(t), args)
  const o = out!.tables[0]
  assert.deepEqual(o.inputs.map((i) => i.var), ['soTien', 'x', 'hangMuc'])
  assert.deepEqual(o.rows[0].cells, ['> 5', 'true', '-'])
  assert.deepEqual(o.rows.at(-1)!.cells, ['>= 21000000', '-', '== "thiet-bi"'])
  assert.equal(o.rows.at(-1)!.id, 'r2', 'the first free r<n>')
})

test('the same output text with other conditions is refused, not deployed as a no-op version', () => {
  const t = table({ inputs: [{ var: 'soTien', type: 'number', label: 'Tiền' }], rows: [{ id: 'r1', cells: ['>= 100000000'], out: ['"Chưa có biên bản nghiệm thu"'], note: '' }] })
  assert.match(addReasonRow(graph(t), args).error!, /điều kiện khác/)
})

test('with both columns present, same text and other category or minimum is refused; identical is a no-op', () => {
  const inputs = [{ var: 'hangMuc', type: 'string' as const, label: 'Loại chi' }, { var: 'soTien', type: 'number' as const, label: 'Tiền' }]
  const g = graph(table({ inputs, rows: [{ id: 'r1', cells: ['== "thiet-bi"', '>= 21000000'], out: ['"Chưa có biên bản nghiệm thu"'], note: '' }] }))
  assert.match(addReasonRow(g, { ...args, min: 5000000 }).error!, /điều kiện khác/)
  assert.match(addReasonRow(g, { ...args, category: 'xay-dung' }).error!, /điều kiện khác/)
  const same = addReasonRow(g, args)
  assert.equal(same.error, undefined)
  assert.deepEqual(same.graph, g)
})

test('the same output text again leaves the content unchanged', () => {
  const once = addReasonRow(graph(), args).graph!
  const twice = addReasonRow(once, args).graph
  assert.deepEqual(twice, once)
  assert.notEqual(twice, once)
})

test('refusals: no reasons table, too many inputs, too many rows, unsafe values', () => {
  assert.match(addReasonRow({ tables: [table({ role: 'value' })] }, args).error!, /bảng lý do/)
  assert.match(addReasonRow({ tables: [] }, args).error!, /bảng lý do/)
  const wide = table({ inputs: Array.from({ length: 10 }, (_, i) => ({ var: `v${i}`, type: 'string' as const, label: 'v' })), rows: [] })
  assert.match(addReasonRow(graph(wide), args).error!, /10/)
  const rows = Array.from({ length: 200 }, (_, i) => ({ id: `r${i + 1}`, cells: [], out: [`"t${i}"`], note: '' }))
  assert.match(addReasonRow(graph(table({ rows })), args).error!, /200/)
  for (const bad of [{ text: '' }, { text: 'a"b' }, { text: 'a${b}' }, { text: 'x'.repeat(161) }, { min: 0 }, { min: 1.5 }, { text: 'Thiếu A; thiếu B' }, { min: 99999999999999999 }, { category: 'a"b' }]) assert.ok(addReasonRow(graph(), { ...args, ...bad }).error, JSON.stringify(bad))
})

test('every generated row id fits the canvas pattern', () => {
  let g = graph()
  for (let i = 0; i < 12; i++) g = addReasonRow(g, { ...args, text: `Lý do ${i}` }).graph!
  for (const r of g.tables[0].rows) assert.match(r.id, /^[a-z0-9][a-z0-9-]{0,39}$/)
  assert.equal(new Set(g.tables[0].rows.map((r) => r.id)).size, 13)
})

test('ruleWords reads the rule with the money format; fieldNames reads the start fields', () => {
  const p = { category: { field: 'hangMuc', id: 'thiet-bi', label: 'Thiết bị' }, amount: { field: 'soTien', min: 21000000 } }
  assert.equal(ruleWords(p, { hangMuc: 'Loại chi', soTien: 'Số tiền' }), 'Loại chi = Thiết bị và Số tiền ≥ 21.000.000 đ')
  assert.equal(ruleWords(p), 'Loại = Thiết bị và Số tiền ≥ 21.000.000 đ')
  assert.deepEqual(fieldNames(graph()), { hangMuc: 'Loại chi', soTien: 'Số tiền' })
  assert.deepEqual(fieldNames({}), {})
})

test('parseMin: digits or dotted thousands; anything else names the field', () => {
  assert.deepEqual(parseMin('21000000'), { min: 21000000 })
  assert.deepEqual(parseMin(' 21.000.000 '), { min: 21000000 })
  for (const bad of ['', '0', '21,5', '21.00', '1.2.3', 'abc', '99999999999999999', '99.999.999.999.999.999']) assert.match(parseMin(bad).error!, /Số tiền tối thiểu/, bad)
})

test('the dialog state holds the graph markRaw, so it still clones; a reactive graph would not', () => {
  const state = reactive({ graph: markRaw(graph()) })
  assert.equal(addReasonRow(state.graph, args).error, undefined)
  assert.throws(() => addReasonRow(reactive({ graph: graph() }).graph, args), /could not be cloned/)
})

test('mua-sam end-to-end: open package -> add lesson rule -> canvas check -> export package -> ruleInDmn recognizes it', () => {
  const dir = new URL('../../../../../processes/doanh-nghiep/', import.meta.url)
  const bpmn = readFileSync(new URL('mua-sam.bpmn20.xml', dir), 'utf8')
  const dmns = ['mua-sam.dieu-kien.dmn', 'mua-sam.cap-duyet.dmn'].map((name) => ({ name, xml: readFileSync(new URL(name, dir), 'utf8') }))
  const templates = availableTemplates()
  const sources = ENTERPRISE_SOURCES
  const opened = packageToGraph({ bpmn, dmns }, { sources, templates }).graph
  opened.process.keySource = 'deployed'

  const q = { categoryField: 'loaiChi', category: 'thiet-bi', amountField: 'soTien', min: 21_000_000, text: 'Thiết bị cần báo giá hai nhà cung cấp' }
  const patched = addReasonRow(opened, { ...q, labels: fieldNames(opened) })
  assert.equal(patched.error, undefined)

  assert.equal(checkGraphShape(patched.graph).ok, true)
  const prepared = prepareGraph(patched.graph!, { sources })
  const checked = checkGraph(prepared, { sources, templates, roles: null, roleList: null, terms: null as unknown as undefined, callerGroups: ['tp-ktoan'], isNewKey: false })
  assert.deepEqual(checked.findings.filter((f) => f.severity === 'error'), [])

  const pkg = graphToPackage(prepared, { sources })
  const files = packageFiles(prepared.process.key, pkg)
  assert.deepEqual(checkFiles(files.map(({ name, xml }) => ({ name, xml }))).filter((f) => f.severity === 'error'), [])
  validatePackage({ bpmn: pkg.bpmn, dmns: Object.values(pkg.dmns) }, sources, templates)

  const reasonsXml = files.find((f) => f.name === 'mua-sam.dieu-kien.dmn')?.xml
  assert.ok(reasonsXml)
  assert.equal(ruleInDmn(reasonsXml, { ...q, decision: 'muaSam_dieuKien' }), true)
})

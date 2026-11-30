// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dataMapOf } from '../../../../../server/canvas/flow.ts'
import { roleNamer } from '../model/managers.ts'
import { valueNamer } from '../model/labels.ts'
import { OP_WORDS, availableVars, rulesOf, sentenceOf, tableFromRules } from '../model/sentences.ts'
import type { CanvasDataMap, CanvasEdge, CanvasGraph, CanvasNode, CanvasOp, CanvasOutputValue, CanvasTable, NodeKind, RuleNode, StartNode } from '../model/types.ts'

const T = {
  key: 't', name: 'Cấp duyệt', role: 'value', hit: 'FIRST',
  inputs: [{ var: 'a', type: 'number', label: '' }, { var: 'b', type: 'string', label: '' }],
  outputs: [{ name: 'cap', type: 'string', label: '' }],
  rows: [
    { id: 'r1', cells: ['> 50000000', '-'], out: ['"Giám đốc"'], note: 'lớn' },
    { id: 'r2', cells: ['-', '== "x"'], out: ['"Trưởng phòng"'], note: '' },
  ],
} as CanvasTable

test('sentenceOf reads a condition with words and vi-VN numbers', () => {
  const label = (v: string) => (({ soTien: 'Số tiền' }) as Record<string, string>)[v] ?? v
  assert.equal(sentenceOf({ var: 'soTien', op: '>', value: 50000000 }, label), 'Số tiền lớn hơn 50.000.000')
  assert.equal(sentenceOf({ var: 'soTien', op: '>=', value: 1000 }, label), 'Số tiền từ 1.000 trở lên')
  assert.equal(sentenceOf({ var: 'x', op: '==', value: 'HN' }, label), 'x bằng HN')
  assert.equal(OP_WORDS['!='], 'khác')
})

test('rulesOf drops - cells; tableFromRules round-trips', () => {
  const rules = rulesOf(T)
  assert.deepEqual(rules[0], { id: 'r1', when: [{ var: 'a', op: '>', value: 50000000 }], then: { cap: 'Giám đốc' } })
  assert.deepEqual(tableFromRules(T, rules), T)
})

test('an input no rule uses any more is dropped with its cells', () => {
  const t = tableFromRules(T, rulesOf(T).slice(0, 1))
  assert.deepEqual(t.inputs.map((i) => i.var), ['a'])
  assert.deepEqual(t.rows[0].cells, ['> 50000000'])
})

test('a condition on a new variable adds the input, - in the other rows', () => {
  const rules = rulesOf(T)
  rules[1].when.push({ var: 'c', op: '==', value: true })
  const t = tableFromRules(T, rules)
  assert.deepEqual(t.inputs.map((i) => [i.var, i.type]), [['a', 'number'], ['b', 'string'], ['c', 'boolean']])
  assert.deepEqual(t.rows.map((r) => r.cells), [['> 50000000', '-', '-'], ['-', '== "x"', '== true']])
})

const graph: CanvasGraph = JSON.parse(readFileSync(new URL('../../../../../server/canvas/__tests__/fixtures/minimal.json', import.meta.url), 'utf8'))
const col = (thu_tu: number) => ({ kieu: 'text', thu_tu })
const sources = { can_bo: { cot: { ma_cb: col(1), ho_ten: col(2), don_vi: col(3), nhom_truong_don_vi: col(4) }, ca_nhan: true, cot_nhom_duyet: ['nhom_truong_don_vi'] },
  don_vi: { cot: { ma: col(1), ten: col(2) }, ca_nhan: false, cot_nhom_duyet: [] } }
const mapOf = (g: CanvasGraph) => dataMapOf(g, { sources, templates: [], roles: null, callerGroups: [], isNewKey: false } as unknown as Parameters<typeof dataMapOf>[1])
const catalog = { sources: [{ view: 'can_bo', nhan: 'Cán bộ', cot: { ho_ten: { nhan: 'Họ tên', thu_tu: 2 } } }] }
const last = (g: CanvasGraph) => g.nodes.find((n) => n.kind === 'issue' || n.kind === 'end')!.id

test('availableVars lists upstream variables in groups, none for an unconnected block', () => {
  const v = availableVars(graph, catalog, mapOf(graph), last(graph))
  assert.ok(v.some((x) => x.id === 'cb_ho_ten' && x.group === 'Từ Tra dữ liệu: Cán bộ' && x.label === 'Họ tên'))
  assert.ok(v.some((x) => x.id === 'soTien' && x.group === 'Từ biểu mẫu'))
  assert.deepEqual(availableVars(graph, catalog, mapOf(graph), 'start'), [])
})

test('availableVars skips a start field with no name', () => {
  const g = structuredClone(graph)
  ;(g.nodes.find((n) => n.kind === 'start') as StartNode).props.fields.push({ id: 'muc1', name: '', type: 'string' } as StartNode['props']['fields'][number])
  assert.ok(!availableVars(g, catalog, mapOf(g), last(g)).some((x) => x.id === 'muc1'))
})

test('sentenceOf with a ref, <=, and a boolean', () => {
  const label = (v: string) => (({ a: 'Số tiền', b: 'Định mức' }) as Record<string, string>)[v] ?? v
  assert.equal(sentenceOf({ var: 'a', op: '>', ref: 'b' }, label), 'Số tiền lớn hơn Định mức')
  assert.equal(sentenceOf({ var: 'a', op: '<=', value: 2000 }, label), 'Số tiền từ 2.000 trở xuống')
  assert.equal(sentenceOf({ var: 'a', op: '==', value: true }, label), 'Số tiền là đúng')
  assert.equal(sentenceOf({ var: 'a', op: '==', value: false }, label), 'Số tiền là sai')
  assert.equal(sentenceOf({ var: 'a', op: '!=', value: true }, label), 'Số tiền khác đúng')
})

test('a lookup found flag reads as having data or not', () => {
  const label = (v: string) => (v === 'hs_found' ? 'Hồ sơ nhân viên: có dữ liệu' : v)
  const s = (op: CanvasOp, value: boolean) => sentenceOf({ var: 'hs_found', op, value }, label)
  assert.equal(s('==', true), 'Có dữ liệu Hồ sơ nhân viên')
  assert.equal(s('!=', false), 'Có dữ liệu Hồ sơ nhân viên')
  assert.equal(s('==', false), 'Không có dữ liệu Hồ sơ nhân viên')
  assert.equal(s('!=', true), 'Không có dữ liệu Hồ sơ nhân viên')
})

test('a role code not in the org reads as itself, never as a missing group', () => {
  const roleOf = roleNamer([{ ma: 'nv', ten: 'Nhân viên' }, { ma: 'admin', ten: 'Quản trị' }])
  assert.equal(roleOf('nv'), 'Nhân viên')
  assert.equal(roleOf('truong-phong'), 'Nhóm không còn trong đơn vị')
  const valueOf = valueNamer({ nodes: [], tables: [] } as unknown as CanvasGraph, { roles: [{ ma: 'nv', ten: 'Nhân viên' }] })
  assert.equal(sentenceOf({ var: 'capDuyet', op: '==', value: 'truong-phong' }, (v) => v, valueOf), 'capDuyet bằng truong-phong')
  assert.equal(sentenceOf({ var: 'capDuyet', op: '==', value: 'nv' }, (v) => v, valueOf), 'capDuyet bằng Nhân viên')
  assert.equal(sentenceOf({ var: 'x', op: '==', value: 'HN' }, (v) => v, valueOf), 'x bằng HN')
})

const VALUES: CanvasOutputValue[] = [{ from: 'custom', code: 'truong-don-vi', label: 'Trưởng đơn vị của người gửi' }, { from: 'group', code: 'ban-giam-doc', label: 'cũ' }, { from: 'data', var: 'cb_ho_ten' }]
const withValues = (g: CanvasGraph) => {
  const out = structuredClone(g)
  out.tables.push({ key: 'ta', name: 'A', role: 'value', hit: 'FIRST', inputs: [], outputs: [{ name: 'capDuyet', type: 'string', label: 'Cấp duyệt', values: VALUES }], rows: [] } as unknown as CanvasTable)
  return out
}

test('valueNamer: output value names, group names from roles, enum choice names, else the raw text', () => {
  const g = withValues(graph)
  ;(g.nodes.find((n) => n.kind === 'start') as StartNode).props.fields.push({ id: 'loai', name: 'Loại', type: 'enum', values: [{ id: 'a1', name: 'Loại A' }] } as StartNode['props']['fields'][number])
  const nameOf = valueNamer(g, { roles: [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }] })
  assert.equal(nameOf('capDuyet', 'truong-don-vi'), 'Trưởng đơn vị của người gửi')
  assert.equal(nameOf('capDuyet', 'ban-giam-doc'), 'Ban Giám đốc')
  assert.equal(nameOf('loai', 'a1'), 'Loại A')
  assert.equal(nameOf('khac', 'ban-giam-doc'), 'Ban Giám đốc')
  assert.equal(nameOf('khac', 'truong-phong'), 'truong-phong')
})

test('availableVars: choices come from the declared values, a data-only output is skipped, the producer is the table\'s own node', () => {
  const g = structuredClone(graph)
  const rule = g.nodes.find((n) => n.kind === 'rule') as RuleNode
  const other = { ...structuredClone(rule), id: 'rule2', props: { table: 'tb' } }
  g.nodes.push(other)
  for (const e of g.edges.filter((x) => x.source === rule.id)) g.edges.push({ ...e, id: `${e.id}x`, source: 'rule2' })
  g.edges.push({ id: 'in2', source: rule.id, target: 'rule2' } as CanvasEdge)
  g.tables.push(
    { key: rule.props.table, name: 'A', role: 'value', hit: 'FIRST', inputs: [], outputs: [{ name: 'capDuyet', type: 'string', label: '', values: VALUES }], rows: [] } as unknown as CanvasTable,
    { key: 'tb', name: 'B', role: 'value', hit: 'FIRST', inputs: [], outputs: [{ name: 'chiData', type: 'string', label: 'Chỉ data', values: [{ from: 'data', var: 'cb_ho_ten' }] }], rows: [] } as unknown as CanvasTable)
  const v = availableVars(g, { ...catalog, roles: [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }] }, mapOf(g), 'rule2')
  assert.deepEqual(v.find((x) => x.id === 'capDuyet')?.choices, [{ value: 'truong-don-vi', label: 'Trưởng đơn vị của người gửi' }, { value: 'ban-giam-doc', label: 'Ban Giám đốc' }])
  assert.ok(!v.some((x) => x.id === 'chiData'))
})

test('a cell outside the simple grammar survives the round trip', () => {
  const t = { ...T, rows: [{ ...T.rows[0], cells: ['[1..5]', '-'] }, T.rows[1]] }
  assert.deepEqual(rulesOf(t)[0].when, [{ var: 'a', raw: '[1..5]' }])
  assert.deepEqual(tableFromRules(t, rulesOf(t)), t)
})

test('a ref condition takes the referenced variable kind; two conditions on one variable throw', () => {
  const rules = rulesOf(T)
  rules[0].when.push({ var: 'n', op: '>', ref: 'a' })
  assert.equal(tableFromRules(T, rules, { a: 'number' }).inputs.at(-1)!.type, 'number')
  rules[0].when.push({ var: 'a', op: '<', value: 5 })
  assert.throws(() => tableFromRules(T, rules), /mỗi dữ liệu một lần/)
})

test('availableVars: must-available on every path, plus staff fields', () => {
  const node = (id: string, kind: NodeKind, props: Record<string, unknown> = {}) => ({ id, kind, props }) as CanvasNode
  const g = {
    nodes: [node('s', 'start', { fields: [{ id: 'f1', name: 'Số tiền', type: 'long' }] }), node('br', 'branch'), node('lk', 'lookup'), node('st', 'staff', { fields: [{ id: 'g1', name: 'Ghi chú', type: 'string' }, { id: 'g2', name: 'Tệp', type: 'file' }] }), node('j', 'approval')],
    edges: [['s', 'br'], ['br', 'lk'], ['br', 'j'], ['lk', 'j'], ['j', 'st'], ['st', 'x']].map(([source, target], i) => ({ id: `e${i}`, source, target })) as CanvasEdge[],
    lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb' }], tables: [],
  } as unknown as CanvasGraph
  g.nodes.push(node('x', 'end'), node('after', 'approval'))
  g.edges.push({ id: 'e9', source: 'lk', target: 'after' } as CanvasEdge)
  const dm = { f1: { producers: ['s'] }, cb_ho_ten: { producers: ['lk'] }, g1: { producers: ['st'] } } as unknown as CanvasDataMap
  const ids = (n: string) => availableVars(g, catalog, dm, n).map((v) => v.id)
  assert.deepEqual(ids('j'), ['initiator', 'f1'])
  assert.deepEqual(ids('after'), ['initiator', 'f1', 'cb_found', 'cb_ho_ten'])
  assert.deepEqual(ids('x'), ['initiator', 'f1', 'g1'])
  assert.equal(availableVars(g, catalog, dm, 'x').at(-1)!.group, 'Từ người duyệt')
})

test('lookup found flags are available at the rule blocks after the lookups of the bundled mua-sam template', async () => {
  const { readTemplate } = await import('../../../../../server/canvas/templates.ts')
  const { packageToGraph } = await import('../../../../../server/canvas/codec.ts')
  const { SOURCES } = await import('../../../../../test/support/test-sources.ts')
  const { CATALOG } = await import('./test-catalog.ts')
  const { graph: g } = packageToGraph(readTemplate(fileURLToPath(new URL('../../../../../processes/doanh-nghiep', import.meta.url)), 'mua-sam')!, { sources: SOURCES, templates: [] })
  for (const node of ['rule', 'route']) {
    const v = availableVars(g, CATALOG, dataMapOf(g, CATALOG as unknown as Parameters<typeof dataMapOf>[1]), node)
    for (const id of ['cb_found', 'dm_found']) {
      const found = v.find((x) => x.id === id)
      assert.ok(found, `${id} at ${node}`)
      assert.equal(found.kind, 'boolean')
      assert.match(found.label, /: có dữ liệu$/)
      assert.match(found.group, /^Từ Tra dữ liệu: /)
    }
  }
})

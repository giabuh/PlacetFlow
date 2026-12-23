// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import { CATALOG } from './test-catalog.ts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { pick, labels, shown } from './pick.ts'
import type { BranchNode, CanvasGraph, CanvasTableRow, GraphOp, NodeKind, RuleNode } from '../model/types.ts'

const F = 'features/canvas/forms/'
const setProps = (id: string, path: string, value: unknown): GraphOp => ({ op: 'setProps', id, path, value })
function base(kind: NodeKind) {
  let g = newGraph({ managers: [] })
  g.nodes.pop()
  g = applyOps(g, [setProps('start', 'props.fields', [
    { id: 'muc1', name: 'Số tiền', type: 'long', required: true }, { id: 'muc2', name: 'Loại', type: 'enum', required: true, values: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] }, { id: 'muc3', name: 'Mức', type: 'long', required: false }])])
  const { id, ops } = newBlockOps(g, kind, { x: 300, y: 0 })
  g = applyOps(g, [...ops, { op: 'addEdge', edge: { id: 'in1', source: 'start', port: 'out', target: id, label: '' } }])
  return { g, id }
}
// Mounts a form and returns every op list it emitted; each must leave a graph the shape check accepts.
async function emitted(file: string, g: CanvasGraph, id: string, act: (page: MountedPage) => Promise<unknown>) {
  const lists: GraphOp[][] = []
  const node = g.nodes.find((n) => n.id === id)
  const page = await mountSfc(file, { spec: null, graph: g, node, catalog: CATALOG, onOps: (o: GraphOp[]) => lists.push(o) })
  await act(page)
  for (const ops of lists) assert.deepEqual(checkGraphShape(applyOps(g, ops)).findings, [], JSON.stringify(ops))
  return lists
}
const tableOf = (g: CanvasGraph, ops: GraphOp[]) => applyOps(g, ops).tables[0]

// A value table with two usable variables, one output and the given rules, for the sentence tests.
function valueTable(rules: CanvasTableRow[], hit = 'FIRST') {
  const { g, id } = base('rule')
  const key = g.tables[0].key
  const next = applyOps(g, [{ op: 'setTable', key, path: 'outputs', value: [{ name: 'cap', type: 'string', label: 'Cấp duyệt' }] },
    { op: 'setTable', key, path: 'hit', value: hit },
    { op: 'setTable', key, path: 'inputs', value: [{ var: 'muc1', type: 'number', label: '' }] },
    { op: 'setTable', key, path: 'rows', value: rules }])
  return { g: next, id }
}
const row = (id: string, cell: string, out: string, note = ''): CanvasTableRow => ({ id, cells: [cell], out: [out], note })
const REST = '"Giám đốc"'

test('RuleForm: add a rule, add and remove a condition, set an output; rows stay r1..rn and aligned', async () => {
  const { g, id } = base('rule')
  const run = (graph: CanvasGraph, act: (page: MountedPage) => Promise<unknown>) => emitted(`${F}RuleForm.vue`, graph, id, act)
  let cur = g
  const [o] = await run(cur, (p) => p.click('i-qo-add'))
  cur = applyOps(cur, o)
  assert.equal(cur.tables[0].outputs.length, 1)
  // a first-match table's new rule starts with one condition, so it is not the catch-all
  const [r1] = await run(cur, (p) => p.click('i-q-add'))
  cur = applyOps(cur, r1)
  assert.deepEqual(cur.tables[0].inputs, [{ var: 'muc1', type: 'number', label: '' }])
  assert.deepEqual(cur.tables[0].rows, [{ id: 'r1', cells: ['== 0'], out: [''], note: '' }])
  const [r2] = await run(cur, (p) => p.click('i-q-add'))
  cur = applyOps(cur, r2)
  assert.deepEqual(cur.tables[0].rows.map((r) => r.id), ['r1', 'r2'])
  const lists = await run(cur, async (p) => {
    await p.click('i-q0-c-add')
    await p.change('i-q0-o0', 'x')
    await p.click('i-q0-c0-del')
    await p.click('i-q1-del')
  })
  assert.equal(tableOf(cur, lists[0]).rows[0].cells.length, tableOf(cur, lists[0]).inputs.length)
  assert.deepEqual(tableOf(cur, lists[0]).inputs.map((i) => i.var), ['muc1', 'muc2'])
  assert.equal(tableOf(cur, lists[1]).rows[0].out[0], '"x"')
  assert.deepEqual(tableOf(cur, lists[2]).rows[0].cells, ['-'])
  assert.deepEqual(tableOf(cur, lists[3]).rows.map((r) => r.id), ['r1'])
})

test('RuleForm: ↑ and ↓ reorder rules, keep each note, stop at the ends and never pass "Còn lại"', async () => {
  const { g, id } = valueTable([row('r1', '> 1', '"a"', 'n1'), row('r2', '> 2', '"b"', 'n2'), row('r3', '-', REST, 'rest')])
  const page = await mountSfc(`${F}RuleForm.vue`, { spec: null, graph: g, node: g.nodes.find((n) => n.id === id), catalog: CATALOG })
  assert.equal(page.need('i-q0-up').props.disabled, true)
  assert.equal(page.need('i-q1-down').props.disabled, true, 'the last rule cannot go below Còn lại')
  assert.ok(!page.el('i-q2-up'), 'Còn lại has no arrows')
  const [up] = await emitted(`${F}RuleForm.vue`, g, id, (p) => p.click('i-q1-up'))
  assert.deepEqual(tableOf(g, up).rows.map((r) => [r.id, r.cells[0], r.out[0], r.note]), [['r1', '> 2', '"b"', 'n2'], ['r2', '> 1', '"a"', 'n1'], ['r3', '-', REST, 'rest']])
  const [down] = await emitted(`${F}RuleForm.vue`, g, id, (p) => p.click('i-q0-down'))
  assert.deepEqual(tableOf(g, down).rows.map((r) => r.cells[0]), ['> 2', '> 1', '-'])
})

test('RuleForm: Còn lại is a card of its own: a no-condition last rule fills it, typing creates it, clearing removes it, new rules go before it', async () => {
  const { g, id } = valueTable([row('r1', '> 1', '"a"')])
  const withRest = applyOps(g, [{ op: 'setTable', key: g.tables[0].key, path: 'rows', value: [row('r1', '> 1', '"a"'), row('r2', '-', REST)] }])
  const page = await mountSfc(`${F}RuleForm.vue`, { spec: null, graph: withRest, node: withRest.nodes.find((n) => n.id === id), catalog: CATALOG })
  assert.ok(page.text.includes('Còn lại — hồ sơ không khớp quy tắc nào ở trên'))
  assert.equal(page.need('i-q-rest-o0').value, 'Giám đốc')
  assert.ok(!page.el('i-q1'), 'it is not also drawn as a normal rule')
  // create
  const [made] = await emitted(`${F}RuleForm.vue`, g, id, (p) => p.change('i-q-rest-o0', 'Trưởng phòng'))
  assert.deepEqual(tableOf(g, made).rows.map((r) => [r.id, r.cells[0], r.out[0]]), [['r1', '> 1', '"a"'], ['r2', '-', '"Trưởng phòng"']])
  // edit
  const [edited] = await emitted(`${F}RuleForm.vue`, withRest, id, (p) => p.change('i-q-rest-o0', 'Khác'))
  assert.equal(tableOf(withRest, edited).rows[1].out[0], '"Khác"')
  // clear
  const [cleared] = await emitted(`${F}RuleForm.vue`, withRest, id, (p) => p.change('i-q-rest-o0', ''))
  assert.deepEqual(tableOf(withRest, cleared).rows.map((r) => r.id), ['r1'])
  // clearing when there is none changes nothing
  assert.deepEqual(await emitted(`${F}RuleForm.vue`, g, id, (p) => p.change('i-q-rest-o0', '')), [])
  // a new rule lands before Còn lại
  const [added] = await emitted(`${F}RuleForm.vue`, withRest, id, (p) => p.click('i-q-add'))
  assert.deepEqual(tableOf(withRest, added).rows.map((r) => r.cells[0]), ['> 1', '== ""', '-'].map((c, i) => (i === 1 ? tableOf(withRest, added).rows[1].cells[0] : c)))
  assert.equal(tableOf(withRest, added).rows.at(-1)!.out[0], REST)
  assert.equal(tableOf(withRest, added).rows.length, 3)
  // a UNIQUE table has no Còn lại card; its no-condition rule reads "Mọi trường hợp"
  const u = valueTable([row('r1', '-', '"a"')], 'UNIQUE')
  const unique = await mountSfc(`${F}RuleForm.vue`, { spec: null, graph: u.g, node: u.g.nodes.find((n) => n.id === u.id), catalog: CATALOG })
  assert.ok(!unique.el('i-q-rest'))
  assert.ok(unique.text.includes('Mọi trường hợp'))
})

test('RuleForm: a block nothing leads to says to connect it first; outputs and the overview stay', async () => {
  const { g, id } = valueTable([row('r1', '> 1', '"a"')])
  const alone = applyOps(g, [{ op: 'removeEdge', id: 'in1' }])
  const page = await mountSfc(`${F}RuleForm.vue`, { spec: null, graph: alone, node: alone.nodes.find((n) => n.id === id), catalog: CATALOG })
  assert.match(page.need('i-q-novars').text.trim(), /^Chưa bước nào dẫn tới bước này nên chưa có dữ liệu để chọn\./)
  assert.ok(page.el('i-qo0-label') && page.el('i-ov'))
  const ok = await mountSfc(`${F}RuleForm.vue`, { spec: null, graph: g, node: g.nodes.find((n) => n.id === id), catalog: CATALOG })
  assert.ok(!ok.el('i-q-novars'))
})

test('RuleForm: popup layout, one line per condition, the outputs section comes before the rules, the overview jumps to a rule', async () => {
  const { g, id } = valueTable([row('r1', '> 1', '"a"'), row('r2', '-', REST)])
  const page = await mountSfc(`${F}RuleForm.vue`, { spec: null, graph: g, node: g.nodes.find((n) => n.id === id), catalog: CATALOG })
  const t = page.text
  assert.ok(t.indexOf('Bảng này tính ra gì?') > t.indexOf('Tên bảng') && t.indexOf('Bảng này tính ra gì?') < t.indexOf('Cách chọn dòng') && t.indexOf('Cách chọn dòng') < t.indexOf('Quy tắc 1'))
  assert.ok(t.includes('Ví dụ: Cấp duyệt, Mức phụ cấp.') && !t.includes('Kết quả tính ra'))
  assert.ok(!page.el('i-r-view') && !t.includes('Xem dạng'))
  // the condition row never wraps and holds the keyword and "Bỏ" on the same line
  const line = page.need('i-q0-c0-var').parent!.parent!
  assert.match(line.props.class as string, /flex-nowrap/)
  const kids = line.children.filter((c) => c.tag)
  assert.ok(page.need('i-q0-c0-del').parent === line && kids[0].text === 'Nếu' && kids.at(-1) === page.need('i-q0-c0-del'))
  await page.click('i-ov-row0')
  assert.equal(page.focused, 'i-q0-c0-var')
  await page.click('i-ov-row1')
  assert.equal(page.focused, 'i-q-rest-o0')
})

test('RuleForm: an output is edited by its label and keeps its internal name; kind switch rewrites outputs and each row', async () => {
  let { g, id } = base('rule')
  g = applyOps(g, [{ op: 'setTable', key: g.tables[0].key, path: 'outputs', value: [{ name: 'a', type: 'string', label: '' }] },
    { op: 'setTable', key: g.tables[0].key, path: 'inputs', value: [{ var: 'initiator', type: 'string', label: '' }] },
    { op: 'setTable', key: g.tables[0].key, path: 'rows', value: [{ id: 'r1', cells: ['-'], out: ['x'], note: '' }] }])
  const lists = await emitted(`${F}RuleForm.vue`, g, id, async (p) => {
    await p.change('i-qo0-label', 'Cấp duyệt')
    await pick(p, 'i-qo0-type', 'Số')
    await pick(p, 'i-r-hit', 'Khi nhiều quy tắc cùng đúng: chỉ được một quy tắc đúng')
    await p.change('i-r-name', 'Bảng mới')
    await pick(p, 'i-r-role', 'Liệt kê lý do')
  })
  assert.equal(lists.length, 5)
  assert.deepEqual([tableOf(g, lists[0]).outputs[0].name, tableOf(g, lists[0]).outputs[0].label], ['a', 'Cấp duyệt'])
  assert.equal(tableOf(g, lists[1]).outputs[0].type, 'number')
  assert.equal(tableOf(g, lists[2]).hit, 'UNIQUE')
  assert.equal(tableOf(g, lists[3]).name, 'Bảng mới')
  const t = tableOf(g, lists[4])
  assert.deepEqual([t.role, t.hit, t.outputs, t.rows[0].out], ['reasons', 'COLLECT', [{ name: 'reason', type: 'string', label: '' }], ['']])
})

function withBranch() {
  let { g, id } = base('branch')
  g = applyOps(g, [
    { op: 'addNode', node: { ...g.nodes.find((n) => n.id === 'end-approved')!, id: 'end2', name: 'Kết thúc 2' } },
    setProps(id, 'props.rows', [{ id: 'r1', when: [{ var: 'muc1', op: '>', value: 5 }], reason: '' }]),
    { op: 'addEdge', edge: { id: 'f1', source: id, port: 'r1', target: 'end-approved', label: '' } },
    { op: 'addEdge', edge: { id: 'f2', source: id, port: 'otherwise', target: 'end2', label: '' } },
  ])
  return { g, id }
}

test('BranchForm: add and remove rows and conditions, typed values, operators by kind', async () => {
  const w = withBranch()
  const { id } = w
  const rows0 = (w.g.nodes.find((n) => n.id === id) as BranchNode).props.rows
  const g = applyOps(w.g, [setProps(id, 'props.rows', [...rows0, { id: 'r2', when: [{ var: 'muc2', op: '==', value: 'a' }], reason: '' }])])
  const lists = await emitted(`${F}BranchForm.vue`, g, id, async (p) => {
    await p.click('i-b-add')
    await p.click('i-b0-c-add')
    await pick(p, 'i-b0-c0-var', 'Loại')
    assert.deepEqual(await labels(p, 'i-b0-c0-op'), ['bằng', 'khác', 'lớn hơn', 'nhỏ hơn', 'từ … trở lên', 'từ … trở xuống'], 'a number compares every way')
    assert.deepEqual(await labels(p, 'i-b1-c0-op'), ['bằng', 'khác'], 'a text variable only compares for equality')
    await pick(p, 'i-b1-c0-value', 'B')
    await pick(p, 'i-b1-c0-op', 'khác')
    await p.change('i-b1-reason', 'Vượt mức')
  })
  assert.deepEqual((applyOps(g, lists[0]).nodes.find((n) => n.id === id) as BranchNode).props.rows.at(-1), { id: 'r3', when: [{ var: 'muc1', op: '==', value: '' }], reason: '' }, 'the value is asked for, never made up')
  assert.equal((applyOps(g, lists[1]).nodes.find((n) => n.id === id) as BranchNode).props.rows[0].when.length, 2)
  const row = (i: number) => (applyOps(g, lists[i]).nodes.find((n) => n.id === id) as BranchNode).props.rows
  assert.deepEqual(row(2)[0].when[0], { var: 'muc2', op: '==', value: 'a' })
  assert.equal((row(3)[1].when[0] as { value: unknown }).value, 'b')
  assert.equal(row(4)[1].when[0].op, '!=')
  assert.equal(row(5)[1].reason, 'Vượt mức')
})

test('BranchForm: number values, a reference to another variable, boolean values', async () => {
  const { g, id } = withBranch()
  const lists = await emitted(`${F}BranchForm.vue`, g, id, async (p) => {
    await p.change('i-b0-c0-value', '12')
    await p.change('i-b0-c0-value', 'abc')
    await p.check('i-b0-c0-isref')
    await pick(p, 'i-b0-c0-op', 'từ … trở xuống')
  })
  assert.equal(lists.length, 3, 'a number that is not a number is refused')
  const cond = (i: number) => (applyOps(g, lists[i]).nodes.find((n) => n.id === id) as BranchNode).props.rows[0].when[0]
  assert.deepEqual(cond(0), { var: 'muc1', op: '>', value: 12 })
  assert.deepEqual(cond(1), { var: 'muc1', op: '>', ref: 'muc3' })
  // a true/false value comes from a value table every path passes through
  const rule = newBlockOps(g, 'rule', { x: 100, y: 0 })
  const key = (applyOps(g, rule.ops).nodes.find((n) => n.id === rule.id) as RuleNode).props.table
  const b = applyOps(g, [...rule.ops, { op: 'setTable', key, path: 'outputs', value: [{ name: 'ok', type: 'boolean', label: 'Hợp lệ' }] }, { op: 'removeEdge', id: 'in1' },
    { op: 'addEdge', edge: { id: 'in2', source: 'start', port: 'out', target: rule.id, label: '' } }, { op: 'addEdge', edge: { id: 'in3', source: rule.id, port: 'out', target: id, label: '' } },
    setProps(id, 'props.rows', [{ id: 'r1', when: [{ var: 'ok', op: '==', value: true }], reason: '' }])])
  const bl = await emitted(`${F}BranchForm.vue`, b, id, (p) => pick(p, 'i-b0-c0-value', 'Sai'))
  assert.equal(((applyOps(b, bl[0]).nodes.find((n) => n.id === id) as BranchNode).props.rows[0].when[0] as { value: unknown }).value, false)
})

test('BranchForm: removing a row removes its edge; Còn lại is always shown and only added back when missing', async () => {
  const { g, id } = withBranch()
  const lists = await emitted(`${F}BranchForm.vue`, g, id, async (p) => {
    assert.ok(p.el('i-way-otherwise'), 'says where the rest leads')
    assert.ok(!p.el('i-b-add-otherwise'))
    await p.click('i-b0-del')
  })
  assert.deepEqual(lists, [[{ op: 'removeEdge', id: 'f1' }, setProps(id, 'props.rows', [])]])
  const off = applyOps(g, [{ op: 'removeEdge', id: 'f2' }, setProps(id, 'props.otherwise', false)])
  const back = await emitted(`${F}BranchForm.vue`, off, id, async (p) => { assert.ok(!p.el('i-way-otherwise')); await p.click('i-b-add-otherwise') })
  assert.deepEqual(back[0], [setProps(id, 'props.otherwise', true)])
})

test('RuleForm: an unquoted text output survives a sentence edit; a stale variable keeps its operators and is marked', async () => {
  let { g, id } = base('rule')
  const key = g.tables[0].key
  g = applyOps(g, [{ op: 'setTable', key, path: 'outputs', value: [{ name: 'cap', type: 'string', label: 'Cấp' }] },
    { op: 'setTable', key, path: 'inputs', value: [{ var: 'gone', type: 'number', label: '' }] },
    { op: 'setTable', key, path: 'rows', value: [{ id: 'r1', cells: ['> 5'], out: ['3'], note: '' }, { id: 'r2', cells: ['-'], out: ['true'], note: '' }] }])
  const lists = await emitted(`${F}RuleForm.vue`, g, id, async (p) => {
    assert.deepEqual(await labels(p, 'i-q0-c0-op'), ['bằng', 'khác', 'lớn hơn', 'nhỏ hơn', 'từ … trở lên', 'từ … trở xuống'])
    assert.match(await labels(p, 'i-q0-c0-var').then((l) => l.join('|')), /Dữ liệu cũ \(không còn dùng được\)/)
    await p.change('i-q0-o0', '3')
  })
  assert.deepEqual(tableOf(g, lists[0]).rows.map((r) => r.out), [['"3"'], ['true']])
  const kept = await emitted(`${F}RuleForm.vue`, g, id, (p) => p.click('i-q0-c-add'))
  assert.deepEqual(tableOf(g, kept[0]).rows.map((r) => r.out), [['3'], ['true']])
})

test('RuleForm: a new output takes the first free kq<n> as its name and "Kết quả N" as its label; renaming edits the label only', async () => {
  let { g, id } = base('rule')
  const key = g.tables[0].key
  const out = (name: string) => ({ name, type: 'string', label: '' })
  g = applyOps(g, [{ op: 'setTable', key, path: 'outputs', value: [out('kq2'), out('kq3')] }])
  const [side] = await emitted(`${F}RuleForm.vue`, g, id, (p) => p.click('i-qo-add'))
  assert.deepEqual(tableOf(g, side).outputs.map((o) => [o.name, o.label]), [['kq2', ''], ['kq3', ''], ['kq1', 'Kết quả 3']])
  const [rename] = await emitted(`${F}RuleForm.vue`, g, id, (p) => p.change('i-qo1-label', 'Mức duyệt'))
  assert.deepEqual(tableOf(g, rename).outputs.map((o) => [o.name, o.label]), [['kq2', ''], ['kq3', 'Mức duyệt']])
})

test('BranchForm: reads as words, offers only the variables available here and by their names', async () => {
  const { g, id } = withBranch()
  const page = await mountSfc(`${F}BranchForm.vue`, { spec: null, graph: g, node: g.nodes.find((n) => n.id === id), catalog: CATALOG })
  assert.match(page.text, /Nếu/)
  const names = await labels(page, 'i-b0-c0-var')
  assert.ok(names.includes('Từ biểu mẫu') && names.includes('Số tiền'))
  assert.ok(!names.includes('muc1'))
  assert.ok((await labels(page, 'i-b0-c0-op')).includes('lớn hơn'))
  // a block nothing leads to has no variables to offer
  const alone = applyOps(g, [{ op: 'removeEdge', id: 'in1' }])
  const none = await mountSfc(`${F}BranchForm.vue`, { spec: null, graph: alone, node: alone.nodes.find((n) => n.id === id), catalog: CATALOG })
  assert.equal(none.need('i-b-add').props.disabled, true)
})

test('RuleForm: rules read as sentences, editing one gives a table with the new column, a repeated variable is refused in words', async () => {
  let { g, id } = base('rule')
  const key = g.tables[0].key
  g = applyOps(g, [{ op: 'setTable', key, path: 'outputs', value: [{ name: 'cap', type: 'string', label: 'Cấp duyệt' }] }, { op: 'setTable', key, path: 'hit', value: 'UNIQUE' },
    { op: 'setTable', key, path: 'rows', value: [{ id: 'r1', cells: [], out: ['"Giám đốc"'], note: 'giữ' }] }])
  const lists = await emitted(`${F}RuleForm.vue`, g, id, async (p) => {
    assert.match(p.text, /thì/)
    await p.click('i-q0-c-add')
    await p.change('i-q0-o0', 'Trưởng phòng')
    await p.click('i-q-add')
  })
  const [add, then, rule] = lists.map((o) => tableOf(g, o))
  assert.deepEqual(add.inputs, [{ var: 'muc1', type: 'number', label: '' }])
  assert.deepEqual(add.rows, [{ id: 'r1', cells: ['== 0'], out: ['"Giám đốc"'], note: 'giữ' }])
  assert.equal(then.rows[0].out[0], '"Trưởng phòng"')
  assert.deepEqual(rule.rows.map((r) => r.id), ['r1', 'r2'])
  // the same variable twice in one rule never reaches the table
  const two = applyOps(g, [{ op: 'setTable', key, path: 'inputs', value: [{ var: 'muc3', type: 'number', label: '' }, { var: 'muc1', type: 'number', label: '' }] },
    { op: 'setTable', key, path: 'rows', value: [{ id: 'r1', cells: ['> 2', '> 1'], out: ['"x"'], note: '' }] }])
  const bad = await emitted(`${F}RuleForm.vue`, two, id, async (p) => {
    await pick(p, 'i-q0-c1-var', 'Mức')
    assert.match(p.text, /Một quy tắc chỉ so sánh mỗi dữ liệu một lần/)
  })
  assert.deepEqual(bad, [])
})

test('BranchForm: each branch has a visible "Trường hợp N" heading', async () => {
  const { g, id } = withBranch()
  const page = await mountSfc(`${F}BranchForm.vue`, { spec: null, graph: g, node: g.nodes.find((n) => n.id === id), catalog: CATALOG })
  assert.match(page.text, /Trường hợp 1/)
})

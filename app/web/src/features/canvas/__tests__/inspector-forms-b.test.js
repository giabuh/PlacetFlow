// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mjs'
import { checkGraphShape } from '../../../../../server/canvas/check.js'
import { CATALOG } from './test-catalog.js'
import { newBlockOps, newGraph } from '../model/blocks.js'
import { applyOps } from '../model/ops.js'
import { pick, labels, shown } from './pick.js'

const F = 'features/canvas/forms/'
const setProps = (id, path, value) => ({ op: 'setProps', id, path, value })
function base(kind) {
  let g = newGraph({ managers: [] })
  g.nodes.pop()
  g = applyOps(g, [setProps('start', 'props.fields', [
    { id: 'muc1', name: 'Số tiền', type: 'long', required: true }, { id: 'muc2', name: 'Loại', type: 'string', required: true }, { id: 'muc3', name: 'Mức', type: 'long', required: false }])])
  const { id, ops } = newBlockOps(g, kind, { x: 300, y: 0 })
  g = applyOps(g, [...ops, { op: 'addEdge', edge: { id: 'in1', source: 'start', port: 'out', target: id, label: '' } }])
  return { g, id }
}
// Mounts a form and returns every op list it emitted; each must leave a graph the shape check accepts.
async function emitted(file, g, id, act) {
  const lists = []
  const node = g.nodes.find((n) => n.id === id)
  const page = await mountSfc(file, { spec: null, graph: g, node, catalog: CATALOG, onOps: (o) => lists.push(o) })
  await act(page)
  for (const ops of lists) assert.deepEqual(checkGraphShape(applyOps(g, ops)).findings, [], JSON.stringify(ops))
  return lists
}
// The rule block opens in words; the table tests ask for the table first.
const asTable = (act) => async (p) => { await p.click('i-r-view'); await act(p) }
const tableOf = (g, ops) => applyOps(g, ops).tables[0]

test('RuleForm: input and output columns keep every row aligned, rows are r1..rn', async () => {
  const { g, id } = base('rule')
  const key = g.tables[0].key
  const run = async (graph, act) => emitted(`${F}RuleForm.vue`, graph, id, act)
  const [a] = await run(g, asTable((p) => p.click('i-in-add')))
  assert.equal(a[0].op, 'setTable')
  let cur = applyOps(g, a)
  assert.deepEqual(cur.tables[0].inputs, [{ var: 'initiator', type: 'string', label: '' }])
  const [o] = await run(cur, asTable((p) => p.click('i-out-add')))
  cur = applyOps(cur, o)
  const [r1] = await run(cur, asTable((p) => p.click('i-row-add')))
  cur = applyOps(cur, r1)
  const [r2] = await run(cur, asTable((p) => p.click('i-row-add')))
  cur = applyOps(cur, r2)
  assert.deepEqual(cur.tables[0].rows, [{ id: 'r1', cells: ['-'], out: [''], note: '' }, { id: 'r2', cells: ['-'], out: [''], note: '' }])
  // a second column in both directions touches every row in the same list
  const [in2] = await run(cur, asTable((p) => p.click('i-in-add')))
  assert.deepEqual(tableOf(cur, in2).rows.map((r) => r.cells), [['-', '-'], ['-', '-']])
  const [out2] = await run(cur, asTable((p) => p.click('i-out-add')))
  assert.deepEqual(tableOf(cur, out2).rows.map((r) => r.out), [['', ''], ['', '']])
  const [d] = await run(cur, asTable(async (p) => { await p.change('i-row0-c0', '> 5'); await p.change('i-row0-o0', 'x'); await p.change('i-row1-note', 'n') }))
  assert.deepEqual(cur.tables[0].rows[0].cells, ['-'])
  const lists = await run(cur, asTable(async (p) => { await p.change('i-row0-c0', '> 5'); await p.change('i-row1-note', 'n'); await p.click('i-row0-del'); await p.click('i-in0-del'); await p.click('i-out0-del') }))
  assert.equal(tableOf(cur, lists[0]).rows[0].cells[0], '> 5')
  assert.equal(tableOf(cur, lists[1]).rows[1].note, 'n')
  assert.deepEqual(tableOf(cur, lists[2]).rows.map((r) => r.id), ['r1'])
  assert.deepEqual(tableOf(cur, lists[3]).rows.map((r) => r.cells), [[], []])
  assert.deepEqual(tableOf(cur, lists[4]).rows.map((r) => r.out), [[], []])
  assert.equal(key, tableOf(cur, lists[0]).key)
  assert.ok(d)
})

test('RuleForm: an output is edited by its label and keeps its internal name; kind switch rewrites outputs and each row', async () => {
  let { g, id } = base('rule')
  g = applyOps(g, [{ op: 'setTable', key: g.tables[0].key, path: 'outputs', value: [{ name: 'a', type: 'string', label: '' }] },
    { op: 'setTable', key: g.tables[0].key, path: 'inputs', value: [{ var: 'initiator', type: 'string', label: '' }] },
    { op: 'setTable', key: g.tables[0].key, path: 'rows', value: [{ id: 'r1', cells: ['-'], out: ['x'], note: '' }] }])
  const lists = await emitted(`${F}RuleForm.vue`, g, id, asTable(async (p) => {
    await p.change('i-out0-name', 'Cấp duyệt')
    await pick(p, 'i-out0-type', 'Số')
    await pick(p, 'i-r-hit', 'Khi nhiều quy tắc cùng đúng: chỉ được một quy tắc đúng')
    await p.change('i-r-name', 'Bảng mới')
    await pick(p, 'i-r-role', 'Liệt kê lý do')
  }))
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
    { op: 'addNode', node: { ...g.nodes.find((n) => n.id === 'end-approved'), id: 'end2', name: 'Kết thúc 2' } },
    setProps(id, 'props.rows', [{ id: 'r1', when: [{ var: 'muc1', op: '>', value: 5 }], reason: '' }]),
    { op: 'addEdge', edge: { id: 'f1', source: id, port: 'r1', target: 'end-approved', label: '' } },
    { op: 'addEdge', edge: { id: 'f2', source: id, port: 'otherwise', target: 'end2', label: '' } },
  ])
  return { g, id }
}

test('BranchForm: add and remove rows and conditions, typed values, operators by kind', async () => {
  const w = withBranch()
  const { id } = w
  const rows0 = w.g.nodes.find((n) => n.id === id).props.rows
  const g = applyOps(w.g, [setProps(id, 'props.rows', [...rows0, { id: 'r2', when: [{ var: 'muc2', op: '==', value: 'a' }], reason: '' }])])
  const lists = await emitted(`${F}BranchForm.vue`, g, id, async (p) => {
    await p.click('i-b-add')
    await p.click('i-b0-c-add')
    await pick(p, 'i-b0-c0-var', 'Loại')
    assert.deepEqual(await labels(p, 'i-b0-c0-op'), ['bằng', 'khác', 'lớn hơn', 'nhỏ hơn', 'từ … trở lên', 'từ … trở xuống'], 'a number compares every way')
    assert.deepEqual(await labels(p, 'i-b1-c0-op'), ['bằng', 'khác'], 'a text variable only compares for equality')
    await p.change('i-b1-c0-value', 'abc')
    await pick(p, 'i-b1-c0-op', 'khác')
    await p.change('i-b1-reason', 'Vượt mức')
  })
  assert.deepEqual(applyOps(g, lists[0]).nodes.find((n) => n.id === id).props.rows.at(-1), { id: 'r3', when: [{ var: 'initiator', op: '==', value: '' }], reason: '' })
  assert.equal(applyOps(g, lists[1]).nodes.find((n) => n.id === id).props.rows[0].when.length, 2)
  const row = (i) => applyOps(g, lists[i]).nodes.find((n) => n.id === id).props.rows
  assert.deepEqual(row(2)[0].when[0], { var: 'muc2', op: '==', value: '' })
  assert.equal(row(3)[1].when[0].value, 'abc')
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
  const cond = (i) => applyOps(g, lists[i]).nodes.find((n) => n.id === id).props.rows[0].when[0]
  assert.deepEqual(cond(0), { var: 'muc1', op: '>', value: 12 })
  assert.deepEqual(cond(1), { var: 'muc1', op: '>', ref: 'muc3' })
  // a true/false value comes from a value table every path passes through
  const rule = newBlockOps(g, 'rule', { x: 100, y: 0 })
  const key = applyOps(g, rule.ops).nodes.find((n) => n.id === rule.id).props.table
  const b = applyOps(g, [...rule.ops, { op: 'setTable', key, path: 'outputs', value: [{ name: 'ok', type: 'boolean', label: 'Hợp lệ' }] }, { op: 'removeEdge', id: 'in1' },
    { op: 'addEdge', edge: { id: 'in2', source: 'start', port: 'out', target: rule.id, label: '' } }, { op: 'addEdge', edge: { id: 'in3', source: rule.id, port: 'out', target: id, label: '' } },
    setProps(id, 'props.rows', [{ id: 'r1', when: [{ var: 'ok', op: '==', value: true }], reason: '' }])])
  const bl = await emitted(`${F}BranchForm.vue`, b, id, (p) => pick(p, 'i-b0-c0-value', 'Sai'))
  assert.equal(applyOps(b, bl[0]).nodes.find((n) => n.id === id).props.rows[0].when[0].value, false)
})

test('BranchForm: removing a row removes its edge; Còn lại is always shown and only added back when missing', async () => {
  const { g, id } = withBranch()
  const lists = await emitted(`${F}BranchForm.vue`, g, id, async (p) => {
    assert.match(p.need('i-b-otherwise').text, /Còn lại/)
    assert.ok(!p.el('i-b-add-otherwise'))
    await p.click('i-b0-del')
  })
  assert.deepEqual(lists, [[{ op: 'removeEdge', id: 'f1' }, setProps(id, 'props.rows', [])]])
  const off = applyOps(g, [{ op: 'removeEdge', id: 'f2' }, setProps(id, 'props.otherwise', false)])
  const back = await emitted(`${F}BranchForm.vue`, off, id, async (p) => { assert.ok(!p.el('i-b-otherwise')); await p.click('i-b-add-otherwise') })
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
  const kept = await emitted(`${F}RuleForm.vue`, g, id, (p) => p.click('i-q1-c-add'))
  assert.deepEqual(tableOf(g, kept[0]).rows.map((r) => r.out), [['3'], ['true']])
})

test('RuleForm: a new output takes the first free kq<n> as its name and "Kết quả N" as its label; renaming edits the label only', async () => {
  let { g, id } = base('rule')
  const key = g.tables[0].key
  const out = (name) => ({ name, type: 'string', label: '' })
  g = applyOps(g, [{ op: 'setTable', key, path: 'outputs', value: [out('kq2'), out('kq3')] }])
  const [add] = await emitted(`${F}RuleForm.vue`, g, id, asTable((p) => p.click('i-out-add')))
  assert.deepEqual(tableOf(g, add).outputs.map((o) => o.name), ['kq2', 'kq3', 'kq1'])
  assert.equal(tableOf(g, add).outputs[2].label, 'Kết quả 3')
  const [side] = await emitted(`${F}RuleForm.vue`, g, id, (p) => p.click('i-qo-add'))
  assert.deepEqual(tableOf(g, side).outputs.map((o) => [o.name, o.label]), [['kq2', ''], ['kq3', ''], ['kq1', 'Kết quả 3']])
  const [rename] = await emitted(`${F}RuleForm.vue`, g, id, asTable((p) => p.change('i-out1-name', 'Mức duyệt')))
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
  g = applyOps(g, [{ op: 'setTable', key, path: 'outputs', value: [{ name: 'cap', type: 'string', label: 'Cấp duyệt' }] },
    { op: 'setTable', key, path: 'rows', value: [{ id: 'r1', cells: [], out: ['"Giám đốc"'], note: 'giữ' }] }])
  const lists = await emitted(`${F}RuleForm.vue`, g, id, async (p) => {
    assert.match(p.text, /thì/)
    assert.match(p.text, /Xem dạng bảng/)
    assert.ok(!p.text.includes('Cột điều kiện'))
    await p.click('i-q0-c-add')
    await p.change('i-q0-o0', 'Trưởng phòng')
    await p.click('i-q-add')
    await p.click('i-r-view')
    assert.match(p.text, /Cột điều kiện/)
    assert.match(p.text, /Xem dạng câu/)
  })
  const [add, then, rule] = lists.map((o) => tableOf(g, o))
  assert.deepEqual(add.inputs, [{ var: 'initiator', type: 'string', label: '' }])
  assert.deepEqual(add.rows, [{ id: 'r1', cells: ['== ""'], out: ['"Giám đốc"'], note: 'giữ' }])
  assert.equal(then.rows[0].out[0], '"Trưởng phòng"')
  assert.deepEqual(rule.rows.map((r) => r.id), ['r1', 'r2'])
  // the same variable twice in one rule never reaches the table
  const two = applyOps(g, [{ op: 'setTable', key, path: 'inputs', value: [{ var: 'initiator', type: 'string', label: '' }, { var: 'muc1', type: 'number', label: '' }] },
    { op: 'setTable', key, path: 'rows', value: [{ id: 'r1', cells: ['== "a"', '> 1'], out: ['"x"'], note: '' }] }])
  const bad = await emitted(`${F}RuleForm.vue`, two, id, async (p) => {
    await pick(p, 'i-q0-c1-var', 'Người gửi')
    assert.match(p.text, /Một quy tắc chỉ so sánh mỗi dữ liệu một lần/)
  })
  assert.deepEqual(bad, [])
})

test('BranchForm: each branch has a visible "Nhánh N" heading', async () => {
  const { g, id } = withBranch()
  const page = await mountSfc(`${F}BranchForm.vue`, { spec: null, graph: g, node: g.nodes.find((n) => n.id === id), catalog: CATALOG })
  assert.match(page.text, /Nhánh 1/)
})

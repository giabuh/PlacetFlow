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
  g = applyOps(g, [setProps('start', 'props.fields', [
    { id: 'muc1', name: 'Số tiền', type: 'long', required: true }, { id: 'muc2', name: 'Loại', type: 'string', required: true }, { id: 'muc3', name: 'Mức', type: 'long', required: false }])])
  const { id, ops } = newBlockOps(g, kind, { x: 300, y: 0 })
  g = applyOps(g, ops)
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
const tableOf = (g, ops) => applyOps(g, ops).tables[0]

test('RuleForm: input and output columns keep every row aligned, rows are r1..rn', async () => {
  const { g, id } = base('rule')
  const key = g.tables[0].key
  const run = async (graph, act) => emitted(`${F}RuleForm.vue`, graph, id, act)
  const [a] = await run(g, (p) => p.click('i-in-add'))
  assert.equal(a[0].op, 'setTable')
  let cur = applyOps(g, a)
  assert.deepEqual(cur.tables[0].inputs, [{ var: 'initiator', type: 'string', label: '' }])
  const [o] = await run(cur, (p) => p.click('i-out-add'))
  cur = applyOps(cur, o)
  const [r1] = await run(cur, (p) => p.click('i-row-add'))
  cur = applyOps(cur, r1)
  const [r2] = await run(cur, (p) => p.click('i-row-add'))
  cur = applyOps(cur, r2)
  assert.deepEqual(cur.tables[0].rows, [{ id: 'r1', cells: ['-'], out: [''], note: '' }, { id: 'r2', cells: ['-'], out: [''], note: '' }])
  // a second column in both directions touches every row in the same list
  const [in2] = await run(cur, (p) => p.click('i-in-add'))
  assert.deepEqual(tableOf(cur, in2).rows.map((r) => r.cells), [['-', '-'], ['-', '-']])
  const [out2] = await run(cur, (p) => p.click('i-out-add'))
  assert.deepEqual(tableOf(cur, out2).rows.map((r) => r.out), [['', ''], ['', '']])
  const [d] = await run(cur, async (p) => { await p.change('i-row0-c0', '> 5'); await p.change('i-row0-o0', 'x'); await p.change('i-row1-note', 'n') })
  assert.deepEqual(cur.tables[0].rows[0].cells, ['-'])
  const lists = await run(cur, async (p) => { await p.change('i-row0-c0', '> 5'); await p.change('i-row1-note', 'n'); await p.click('i-row0-del'); await p.click('i-in0-del'); await p.click('i-out0-del') })
  assert.equal(tableOf(cur, lists[0]).rows[0].cells[0], '> 5')
  assert.equal(tableOf(cur, lists[1]).rows[1].note, 'n')
  assert.deepEqual(tableOf(cur, lists[2]).rows.map((r) => r.id), ['r1'])
  assert.deepEqual(tableOf(cur, lists[3]).rows.map((r) => r.cells), [[], []])
  assert.deepEqual(tableOf(cur, lists[4]).rows.map((r) => r.out), [[], []])
  assert.equal(key, tableOf(cur, lists[0]).key)
  assert.ok(d)
})

test('RuleForm: output names follow the ID grammar; kind switch rewrites outputs and each row', async () => {
  let { g, id } = base('rule')
  g = applyOps(g, [{ op: 'setTable', key: g.tables[0].key, path: 'outputs', value: [{ name: 'a', type: 'string', label: '' }] },
    { op: 'setTable', key: g.tables[0].key, path: 'inputs', value: [{ var: 'initiator', type: 'string', label: '' }] },
    { op: 'setTable', key: g.tables[0].key, path: 'rows', value: [{ id: 'r1', cells: ['-'], out: ['x'], note: '' }] }])
  const lists = await emitted(`${F}RuleForm.vue`, g, id, async (p) => {
    await p.change('i-out0-name', '1bad')
    assert.ok(p.el('i-out-error'))
    await p.change('i-out0-name', 'capDuyet')
    await pick(p, 'i-out0-type', 'Số')
    await pick(p, 'i-r-hit', 'Khi nhiều dòng khớp: chỉ một dòng được khớp')
    await p.change('i-r-name', 'Bảng mới')
    await pick(p, 'i-r-role', 'Cho ra lý do')
  })
  assert.equal(lists.length, 5)
  assert.equal(tableOf(g, lists[0]).outputs[0].name, 'capDuyet')
  assert.equal(tableOf(g, lists[1]).outputs[0].type, 'number')
  assert.equal(tableOf(g, lists[2]).hit, 'UNIQUE')
  assert.equal(tableOf(g, lists[3]).name, 'Bảng mới')
  const t = tableOf(g, lists[4])
  assert.deepEqual([t.role, t.hit, t.outputs, t.rows[0].out], ['reasons', 'COLLECT', [{ name: 'reason', type: 'string', label: '' }], ['']])
})

function withBranch() {
  let { g, id } = base('branch')
  g = applyOps(g, [
    { op: 'addNode', node: { ...g.nodes.find((n) => n.id === 'end1'), id: 'end2', name: 'Kết thúc 2' } },
    setProps(id, 'props.rows', [{ id: 'r1', when: [{ var: 'muc1', op: '>', value: 5 }], reason: '' }]),
    { op: 'addEdge', edge: { id: 'f1', source: id, port: 'r1', target: 'end1', label: '' } },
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
    await p.change('i-b0-c0-var', 'muc2')
    const ops = (id) => p.need(id).children.map((o) => o.props.value).filter(Boolean)
    assert.deepEqual(ops('i-b0-c0-op'), ['==', '!=', '<', '>', '<=', '>='], 'a number compares every way')
    assert.deepEqual(ops('i-b1-c0-op'), ['==', '!='], 'a text variable only compares for equality')
    await p.change('i-b1-c0-value', 'abc')
    await p.change('i-b1-c0-op', '!=')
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
    await p.change('i-b0-c0-op', '<=')
  })
  assert.equal(lists.length, 3, 'a number that is not a number is refused')
  const cond = (i) => applyOps(g, lists[i]).nodes.find((n) => n.id === id).props.rows[0].when[0]
  assert.deepEqual(cond(0), { var: 'muc1', op: '>', value: 12 })
  assert.deepEqual(cond(1), { var: 'muc1', op: '>', ref: 'muc3' })
  const b = applyOps(g, [setProps(id, 'props.rows', [{ id: 'r1', when: [{ var: 'x_found', op: '==', value: true }], reason: '' }]),
    { op: 'setProcess', path: 'lookups', value: [{ order: 1, name: 'x', view: 'ho_so', column: 'ma', from: 'initiator' }] }])
  const bl = await emitted(`${F}BranchForm.vue`, b, id, (p) => p.change('i-b0-c0-value', 'false'))
  assert.equal(applyOps(b, bl[0]).nodes.find((n) => n.id === id).props.rows[0].when[0].value, false)
})

test('BranchForm: removing a row or the otherwise exit removes its edge in the same list', async () => {
  const { g, id } = withBranch()
  const lists = await emitted(`${F}BranchForm.vue`, g, id, async (p) => {
    await p.click('i-b0-del')
    await p.check('i-b-otherwise', false)
  })
  assert.deepEqual(lists[0], [{ op: 'removeEdge', id: 'f1' }, setProps(id, 'props.rows', [])])
  assert.deepEqual(lists[1], [{ op: 'removeEdge', id: 'f2' }, setProps(id, 'props.otherwise', false)])
  const on = applyOps(g, lists[1])
  const back = await emitted(`${F}BranchForm.vue`, on, id, (p) => p.check('i-b-otherwise'))
  assert.deepEqual(back[0], [setProps(id, 'props.otherwise', true)])
})

test('RuleForm: a new output takes the first free kq<n>, and a rename to a taken name is refused', async () => {
  let { g, id } = base('rule')
  const key = g.tables[0].key
  const out = (name) => ({ name, type: 'string', label: '' })
  g = applyOps(g, [{ op: 'setTable', key, path: 'outputs', value: [out('kq2'), out('kq3')] }])
  const [add] = await emitted(`${F}RuleForm.vue`, g, id, (p) => p.click('i-out-add'))
  assert.deepEqual(tableOf(g, add).outputs.map((o) => o.name), ['kq2', 'kq3', 'kq1'])
  const lists = await emitted(`${F}RuleForm.vue`, g, id, async (p) => {
    await p.change('i-out1-name', 'kq2')
    assert.ok(p.el('i-out-error'))
    await p.change('i-out1-name', 'kq3')
    await p.change('i-out1-name', 'ket')
    assert.ok(!p.el('i-out-error'))
  })
  assert.equal(lists.length, 2, 'the taken name emits nothing; the unchanged and a free name do')
  assert.equal(tableOf(g, lists[1]).outputs[1].name, 'ket')
})

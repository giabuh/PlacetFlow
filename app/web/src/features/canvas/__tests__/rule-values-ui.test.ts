// SPDX-License-Identifier: Apache-2.0
// The rule editor's kinds of result: Lựa chọn cells are picked and the list builds itself; Số and Đúng/Sai lists; no code on screen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import { CATALOG } from './test-catalog.ts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { tableFromRules, rulesOf } from '../model/sentences.ts'
import { pick } from './pick.ts'
import { valueOfCell } from '../model/output-values.ts'
import type { BranchNode, CanvasBranchRow, CanvasGraph, CanvasTable, CanvasTableOutput, CanvasTableRow, GraphOp } from '../model/types.ts'

const F = 'features/canvas/forms/'
const edge = (id: string, source: string, target: string): GraphOp => ({ op: 'addEdge', edge: { id, source, port: 'out', target, label: '' } })
const deep = (n: MountedElement): string => n.text + n.children.map(deep).join('')

// start -> [lookup] -> rule; the table has one output and two rules (muc1 > 5, then Còn lại).
function world({ output = { name: 'cap', type: 'string', label: 'Cấp duyệt' } as CanvasTableOutput, rows, lookup = false }: { output?: CanvasTableOutput; rows?: CanvasTableRow[]; lookup?: boolean } = {}) {
  let g = newGraph({ managers: [] })
  g.nodes.pop()
  g = applyOps(g, [{ op: 'setProps', id: 'start', path: 'props.fields', value: [{ id: 'muc1', name: 'Số tiền', type: 'long', required: true }] }])
  let from = 'start'
  if (lookup) {
    const l = newBlockOps(g, 'lookup', { x: 150, y: 0 })
    g = applyOps(g, [...l.ops, edge('e0', 'start', l.id)])
    g = { ...g, lookups: [{ order: 1, name: 'cb', view: 'ho_so', column: 'nhom_truong', from: 'initiator' }] }
    from = l.id
  }
  const r = newBlockOps(g, 'rule', { x: 300, y: 0 })
  g = applyOps(g, [...r.ops, edge('e1', from, r.id)])
  const key = g.tables.at(-1)!.key
  g = applyOps(g, [{ op: 'setTable', key, path: 'outputs', value: [output] }, { op: 'setTable', key, path: 'hit', value: 'FIRST' },
    { op: 'setTable', key, path: 'inputs', value: [{ var: 'muc1', type: 'number', label: '' }] },
    { op: 'setTable', key, path: 'rows', value: rows ?? [{ id: 'r1', cells: ['> 5'], out: [''], note: '' }, { id: 'r2', cells: ['-'], out: [''], note: '' }] }])
  return { g, id: r.id, key }
}
type World = { g: CanvasGraph; id: string; key: string }
const tableOf = (w: World) => w.g.tables.find((t) => t.key === w.key)!
const mount = (w: World, ops: GraphOp[][] = []) => mountSfc(`${F}RuleForm.vue`, { spec: null, graph: w.g, node: w.g.nodes.find((n) => n.id === w.id), catalog: CATALOG, onOps: (o: GraphOp[]) => ops.push(o) })
// Applies what the form emitted and returns the new world, so the next step starts from the saved table.
const next = (w: World, ops: GraphOp[][]) => { const g = applyOps(w.g, ops.flat()); assert.deepEqual(checkGraphShape(g).findings, []); return { ...w, g } }
const pickEntry = (page: MountedPage, id: string, entry: unknown) => (page.need(id).props.onPick as ((e: unknown) => void) | undefined)?.(entry)
const key = (page: MountedPage, id: string, k: string) => (page.need(`${id}-q`).props.onKeydown as (e: unknown) => void)({ key: k, preventDefault() {}, stopPropagation() {} })

test('a new result is Chữ tự do; switching to Lựa chọn, picking a group and creating a name builds the list', async () => {
  let w = world()
  const ops: GraphOp[][] = []
  let page = await mount(w, ops)
  assert.match(deep(page.need('i-qo0-type')), /Chữ tự do/)
  await pick(page, 'i-qo0-type', 'Lựa chọn')
  w = next(w, ops.splice(0))
  assert.deepEqual(tableOf(w).outputs[0].values, [])
  page = await mount(w, ops)
  assert.match(page.text, /Chưa có giá trị nào/)
  // rule 1: pick the group by typing its name
  await page.click('i-q0-o0')
  await page.input('i-q0-o0-q', 'ban giam doc')
  key(page, 'i-q0-o0', 'Enter')
  await page.settle()
  assert.equal(ops.length, 1)
  w = next(w, ops.splice(0))
  assert.deepEqual(tableOf(w).outputs[0].values, [{ from: 'group', code: 'ban-giam-doc', label: '' }])
  assert.equal(tableOf(w).rows[0].out[0], '"ban-giam-doc"')
  // Còn lại: create a new name
  page = await mount(w, ops)
  await page.click('i-q-rest-o0')
  await page.input('i-q-rest-o0-q', 'Trưởng đơn vị')
  key(page, 'i-q-rest-o0', 'Enter')
  await page.settle()
  w = next(w, ops.splice(0))
  const t = tableOf(w)
  assert.equal(t.outputs[0].values!.length, 2)
  assert.deepEqual(t.rows.map((r) => r.out[0]), ['"ban-giam-doc"', '"truong-don-vi"'])
  page = await mount(w, ops)
  assert.match(page.need('i-qo0-vals').text + page.need('i-qo0-vals').children.map(deep).join(''), /2 giá trị: Ban Giám đốc, Trưởng đơn vị/)
  assert.ok(!/ban-giam-doc|truong-don-vi/.test(page.text), 'no code on screen')
})

test('renaming in the dialog changes the label only, so cells keep their code', async () => {
  let w = world({ output: { name: 'cap', type: 'string', label: 'Cấp duyệt', values: [{ from: 'custom', code: 'truong-don-vi', label: 'Trưởng đơn vị' }] }, rows: [{ id: 'r1', cells: ['-'], out: ['"truong-don-vi"'], note: '' }] })
  const ops: GraphOp[][] = []
  const page = await mount(w, ops)
  await page.click('i-qo0-edit')
  await page.input('vl-0-label', 'Trưởng bộ phận')
  w = next(w, ops)
  assert.equal(tableOf(w).outputs[0].values![0].label, 'Trưởng bộ phận')
  assert.equal(tableOf(w).rows[0].out[0], '"truong-don-vi"')
})

test('leaving Lựa chọn asks first, keeps the cells, and the convert hint rebuilds the list', async () => {
  let w = world({ output: { name: 'cap', type: 'string', label: 'Cấp duyệt', values: [{ from: 'group', code: 'ban-giam-doc', label: '' }, { from: 'custom', code: 'truong-phong', label: 'Trưởng phòng' }] },
    rows: [{ id: 'r1', cells: ['> 5'], out: ['"ban-giam-doc"'], note: '' }, { id: 'r2', cells: ['-'], out: ['"truong-phong"'], note: '' }] })
  const ops: GraphOp[][] = []
  let page = await mount(w, ops)
  await pick(page, 'i-qo0-type', 'Chữ tự do')
  assert.equal(ops.length, 0, 'asks before dropping the list')
  assert.match(page.text, /Bỏ danh sách giá trị\?/)
  assert.match(page.text, /Các ô đã điền giữ nguyên chữ/);
  (page.find((p) => p.onSubmit)!.props.onSubmit as (e: unknown) => void)({ preventDefault() {} })
  await page.settle()
  w = next(w, ops.splice(0))
  assert.equal(tableOf(w).outputs[0].values, undefined)
  assert.deepEqual(tableOf(w).rows.map((r) => r.out[0]), ['"Ban Giám đốc"', '"Trưởng phòng"'])
  page = await mount(w, ops)
  assert.match(page.text, /Cột này chỉ có 2 giá trị lặp lại\. Đổi sang Lựa chọn để không gõ sai\?/)
  await page.click('i-qo0-convert')
  w = next(w, ops.splice(0))
  assert.deepEqual(tableOf(w).outputs[0].values!.map((v) => v.label).filter(Boolean).includes('Trưởng phòng'), true)
  assert.deepEqual(tableOf(w).outputs[0].values!.map((v) => [v.from, (v as { code?: unknown }).code]), [['group', 'ban-giam-doc'], ['custom', 'truong-phong']])
})

test('the convert hint is hidden for more than 10 different values or a long text', async () => {
  const many = Array.from({ length: 11 }, (_, i) => ({ id: `r${i + 1}`, cells: ['-'], out: [`"v${i}"`], note: '' }))
  assert.equal((await mount(world({ rows: many }))).el('i-qo0-convert'), null)
  assert.equal((await mount(world({ rows: [{ id: 'r1', cells: ['-'], out: [`"${'a'.repeat(41)}"`], note: '' }] }))).el('i-qo0-convert'), null)
})

test('picking a data value adds its input column and the cell is the bare name; a later condition edit keeps it', async () => {
  let w = world({ lookup: true, output: { name: 'cap', type: 'string', label: 'Cấp duyệt', values: [] } })
  const ops: GraphOp[][] = []
  let page = await mount(w, ops)
  await page.click('i-q0-o0')
  await page.click('i-q0-o0-more')
  assert.match(page.text, /Nhóm duyệt/);
  (page.need('i-q0-o0-o0').props.onClick as () => void)()
  await page.settle()
  w = next(w, ops.splice(0))
  const t = tableOf(w)
  assert.deepEqual(t.outputs[0].values!.map((v) => [v.from, (v as { var?: string }).var]), [['data', 'cb_nhom_truong']])
  assert.ok(t.inputs.some((i) => i.var === 'cb_nhom_truong'))
  assert.equal(t.rows[0].out[0], 'cb_nhom_truong')
  assert.equal(t.rows[0].cells.length, t.inputs.length)
  page = await mount(w, ops)
  await page.click('i-q0-c-add')
  const after = tableOf(next(w, ops.splice(0)))
  assert.ok(after.inputs.some((i) => i.var === 'cb_nhom_truong'))
  assert.equal(after.rows[0].out[0], 'cb_nhom_truong')
})

test('tableFromRules keeps an input named by a data value, and rulesOf reads the bare name as a value', () => {
  const table = { inputs: [{ var: 'cb_x', type: 'string', label: '' }], outputs: [{ name: 'cap', type: 'string', label: '', values: [{ from: 'data', var: 'cb_x', label: 'X' }] }], rows: [{ id: 'r1', cells: ['-'], out: ['cb_x'], note: '' }] } as unknown as CanvasTable
  const rules = rulesOf(table)
  assert.equal((rules[0].then.cap as { raw: string }).raw, 'cb_x')
  const back = tableFromRules(table, rules, {})
  assert.deepEqual(back.inputs.map((i) => i.var), ['cb_x'])
  assert.equal(back.rows[0].out[0], 'cb_x')
})

test('Số: the checkbox turns a fixed list on and off; a picked number joins the list', async () => {
  let w = world({ output: { name: 'pc', type: 'number', label: 'Mức phụ cấp' } })
  const ops: GraphOp[][] = []
  let page = await mount(w, ops)
  assert.equal(page.el('i-q0-o0')!.tag, 'input')
  await page.check('i-qo0-fixed', true)
  w = next(w, ops.splice(0))
  assert.deepEqual(tableOf(w).outputs[0].values, [])
  page = await mount(w, ops)
  await page.click('i-q0-o0')
  await page.input('i-q0-o0-q', '2')
  key(page, 'i-q0-o0', 'Enter')
  await page.settle()
  w = next(w, ops.splice(0))
  assert.deepEqual(tableOf(w).outputs[0].values, [{ from: 'custom', code: 2, label: '' }])
  assert.equal(tableOf(w).rows[0].out[0], '2')
  page = await mount(w, ops)
  await page.check('i-qo0-fixed', false)
  w = next(w, ops.splice(0))
  assert.equal(tableOf(w).outputs[0].values, undefined)
  assert.equal(tableOf(w).rows[0].out[0], '2')
})

test('Đúng/Sai: Có / Không by default; "Đặt tên khác" creates the named pair and opens the dialog', async () => {
  let w = world({ output: { name: 'can', type: 'boolean', label: 'Cần duyệt?' } })
  const ops: GraphOp[][] = []
  let page = await mount(w, ops)
  assert.match(deep(page.need('i-q0-o0')), /Chọn…/)
  await pick(page, 'i-q0-o0', 'Có')
  assert.equal(tableOf(next(w, ops.splice(0))).rows[0].out[0], 'true')
  assert.match(deep(page.need('i-qo0-vals')), /Có \/ Không/)
  await page.click('i-qo0-names')
  w = next(w, ops.splice(0))
  assert.deepEqual(tableOf(w).outputs[0].values, [{ from: 'custom', code: true, label: 'Có' }, { from: 'custom', code: false, label: 'Không' }])
  assert.match(page.text, /Giá trị của Cần duyệt\?/)
  page = await mount(w, ops)
  assert.equal(page.el('i-q0-o0')!.props.role, undefined)
  assert.ok(page.el('i-q0-o0-q') === null)
})

test('removing a data value drops the input column it added, but keeps one a condition uses', async () => {
  const out: CanvasTableOutput = { name: 'cap', type: 'string', label: 'Cấp duyệt', values: [{ from: 'data', var: 'cb_nhom_truong', label: 'Nhóm' }] }
  const inputs = [{ var: 'muc1', type: 'number', label: '' }, { var: 'cb_nhom_truong', type: 'string', label: 'Nhóm' }]
  let w = world({ lookup: true, output: out })
  w = { ...w, g: applyOps(w.g, [{ op: 'setTable', key: w.key, path: 'inputs', value: inputs }, { op: 'setTable', key: w.key, path: 'rows', value: [{ id: 'r1', cells: ['> 5', '-'], out: ['cb_nhom_truong'], note: '' }, { id: 'r2', cells: ['-', '-'], out: [''], note: '' }] }]) }
  const ops: GraphOp[][] = []
  const page = await mount(w, ops)
  await page.click('i-qo0-edit')
  await page.click('vl-0-del')
  const t = tableOf(next(w, ops))
  assert.deepEqual(t.inputs.map((i) => i.var), ['muc1'])
  assert.deepEqual(t.rows.map((r) => r.cells), [['> 5'], ['-']])
  assert.equal(t.outputs[0].values!.length, 0)
})

const TEXT_ROWS = [{ id: 'r1', cells: ['> 5'], out: ['"truong-phong"'], note: '' }, { id: 'r2', cells: ['> 3'], out: ['"Trưởng phòng duyệt"'], note: '' }, { id: 'r3', cells: ['-'], out: ['"ban-giam-doc"'], note: '' }]
const withBranch = (w: World) => {
  const row = (v: string, value: string): CanvasBranchRow => ({ id: `r-${v}`, when: [{ var: v, op: '==', value }], reason: '' })
  w.g.nodes.push({ id: 'gw1', kind: 'branch', name: 'Rẽ', position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { rows: [row('cap', 'Trưởng phòng duyệt'), row('muc1', 'Trưởng phòng duyệt')], otherwise: true }, parts: {}, timer: null })
  return w
}
const checkChoice = (w: World) => {
  const o = tableOf(w).outputs[0]
  assert.deepEqual(o.values!.map((v) => [v.from, (v as { code?: unknown }).code]), [['custom', 'truong-phong'], ['custom', 'truong-phong-duyet'], ['group', 'ban-giam-doc']])
  assert.equal(o.values![1].label, 'Trưởng phòng duyệt')
  assert.ok(tableOf(w).rows.every((r) => valueOfCell(o, r.out[0]) !== null))
}

test('Kiểu -> Lựa chọn rewrites the filled cells to match the new list', async () => {
  const ops: GraphOp[][] = []
  const page = await mount(world({ rows: TEXT_ROWS }), ops)
  await pick(page, 'i-qo0-type', 'Lựa chọn')
  checkChoice(next(world({ rows: TEXT_ROWS }), ops.splice(0)))
})

test('Đổi sang Lựa chọn also rewrites a branch that compared the old text, in the same edit', async () => {
  const w = withBranch(world({ rows: TEXT_ROWS }))
  const ops: GraphOp[][] = []
  const page = await mount(w, ops)
  await page.click('i-qo0-convert')
  assert.equal(ops.length, 1)
  const done = next(w, ops.splice(0))
  checkChoice(done)
  const rows = (done.g.nodes.find((n) => n.id === 'gw1') as BranchNode).props.rows
  assert.equal((rows[0].when[0] as { value: unknown }).value, 'truong-phong-duyet')
  assert.equal((rows[1].when[0] as { value: unknown }).value, 'Trưởng phòng duyệt')
})

test('Số: turning the fixed list on lists the distinct numbers and normalises the cells', async () => {
  const w = world({ output: { name: 'pc', type: 'number', label: 'Mức' }, rows: [{ id: 'r1', cells: ['> 5'], out: ['2'], note: '' }, { id: 'r2', cells: ['> 3'], out: ['1.50'], note: '' }, { id: 'r3', cells: ['-'], out: ['2'], note: '' }] })
  const ops: GraphOp[][] = []
  const page = await mount(w, ops)
  await page.check('i-qo0-fixed', true)
  const done = next(w, ops.splice(0))
  assert.deepEqual(tableOf(done).outputs[0].values!.map((v) => (v as { code: unknown }).code), [2, 1.5])
  assert.deepEqual(tableOf(done).rows.map((r) => r.out[0]), ['2', '1.5', '2'])
})

test('Kiểu Số -> Lựa chọn reads the numbers as text and rewrites cells and branch conditions', async () => {
  let w = world({ output: { name: 'cap', type: 'number', label: 'Mức' }, rows: [{ id: 'r1', cells: ['> 5'], out: ['2'], note: '' }, { id: 'r2', cells: ['-'], out: ['1.5'], note: '' }] })
  const b = newBlockOps(w.g, 'branch', { x: 500, y: 0 })
  w = { ...w, g: applyOps(w.g, [...b.ops, { op: 'setProps', id: b.id, path: 'props.rows', value: [{ id: 'b1', when: [{ var: 'cap', op: '==', value: 2 }], to: null }] }]) }
  const ops: GraphOp[][] = []
  const page = await mount(w, ops)
  await pick(page, 'i-qo0-type', 'Lựa chọn')
  const t = (ops.flat().find((o) => o.op === 'setTable') as { value: CanvasTable }).value
  assert.deepEqual(t.outputs[0].values!.map((v) => v.label), ['2', '1.5'])
  assert.equal(t.outputs[0].type, 'string')
  assert.deepEqual(t.rows.map((r) => r.out[0]), ['"2"', '"1-5"'])
  assert.equal(((ops.flat().find((o) => o.op === 'setProps' && (o as { id: string }).id === b.id) as { value: CanvasBranchRow[] }).value[0].when[0] as { value: unknown }).value, '2')
})

test('Kiểu Đúng/Sai -> Lựa chọn reads true/false as Có/Không and rewrites the branch', async () => {
  let w = world({ output: { name: 'ok', type: 'boolean', label: 'Đạt' }, rows: [{ id: 'r1', cells: ['> 5'], out: ['true'], note: '' }, { id: 'r2', cells: ['-'], out: ['false'], note: '' }] })
  const b = newBlockOps(w.g, 'branch', { x: 500, y: 0 })
  w = { ...w, g: applyOps(w.g, [...b.ops, { op: 'setProps', id: b.id, path: 'props.rows', value: [{ id: 'b1', when: [{ var: 'ok', op: '==', value: true }], to: null }] }]) }
  const ops: GraphOp[][] = []
  const page = await mount(w, ops)
  await pick(page, 'i-qo0-type', 'Lựa chọn')
  const t = (ops.flat().find((o) => o.op === 'setTable') as { value: CanvasTable }).value
  assert.deepEqual(t.outputs[0].values!.map((v) => v.label), ['Có', 'Không'])
  assert.deepEqual(t.rows.map((r) => r.out[0]), ['"co"', '"khong"'])
  assert.equal(((ops.flat().find((o) => o.op === 'setProps' && (o as { id: string }).id === b.id) as { value: CanvasBranchRow[] }).value[0].when[0] as { value: unknown }).value, 'co')
})

test('Chữ tự do -> Lựa chọn lists a bare approval-group data cell once and leaves the cell', async () => {
  const w = world({ lookup: true, rows: [{ id: 'r1', cells: ['> 5'], out: ['"Hành chính"'], note: '' }, { id: 'r2', cells: ['-'], out: ['cb_nhom_truong'], note: '' }, { id: 'r3', cells: ['-'], out: ['cb_nhom_truong'], note: '' }] })
  const ops: GraphOp[][] = []
  const page = await mount(w, ops)
  await page.click('i-qo0-convert')
  const t = (ops.flat().find((o) => o.op === 'setTable') as { value: CanvasTable }).value
  const data = t.outputs[0].values!.filter((v) => v.from === 'data')
  assert.equal(data.length, 1)
  assert.equal(data[0].var, 'cb_nhom_truong')
  assert.ok(data[0].label)
  assert.equal(t.rows[1].out[0], 'cb_nhom_truong')
})

test('leaving Lựa chọn for Chữ tự do writes visible names in cells and branch conditions', async () => {
  let w = world({ output: { name: 'cap', type: 'string', label: 'Cấp', values: [{ from: 'custom', code: 'truong-don-vi', label: 'Trưởng đơn vị' }] },
    rows: [{ id: 'r1', cells: ['> 5'], out: ['"truong-don-vi"'], note: '' }, { id: 'r2', cells: ['-'], out: ['"truong-don-vi"'], note: '' }] })
  const b = newBlockOps(w.g, 'branch', { x: 500, y: 0 })
  w = { ...w, g: applyOps(w.g, [...b.ops, { op: 'setProps', id: b.id, path: 'props.rows', value: [{ id: 'b1', when: [{ var: 'cap', op: '==', value: 'truong-don-vi' }], to: null }] }]) }
  const ops: GraphOp[][] = []
  const page = await mount(w, ops)
  await pick(page, 'i-qo0-type', 'Chữ tự do');
  (page.find((p) => p.onSubmit)!.props.onSubmit as (e: unknown) => void)({ preventDefault() {} })
  await page.settle()
  const all = ops.flat()
  const t = (all.find((o) => o.op === 'setTable') as { value: CanvasTable }).value
  assert.equal(t.outputs[0].values, undefined)
  assert.deepEqual(t.rows.map((r) => r.out[0]), ['"Trưởng đơn vị"', '"Trưởng đơn vị"'])
  assert.equal(((all.find((o) => o.op === 'setProps' && (o as { id: string }).id === b.id) as { value: CanvasBranchRow[] }).value[0].when[0] as { value: unknown }).value, 'Trưởng đơn vị')
})

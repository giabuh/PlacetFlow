// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { dataMapOf } from '../../../../../server/canvas/flow.ts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import { CATALOG } from './test-catalog.ts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { availableVars, comparable } from '../model/sentences.ts'
import { pick, labels } from './pick.ts'
import type { CanvasCheckCtx } from '../../../../../server/canvas/types.ts'
import type { AvailableVar, CanvasGraph, CanvasTable, CanvasTableInput, CanvasTableOutput, CanvasTableRow, GraphOp } from '../model/types.ts'

const F = 'features/canvas/forms/'
const ENUM = { id: 'muc4', name: 'Loại hồ sơ', type: 'enum', required: true, values: [{ id: 'v1', name: 'Mua sắm' }, { id: 'v2', name: 'Đi lại' }] }
const setProps = (id: string, path: string, value: unknown): GraphOp => ({ op: 'setProps', id, path, value })
const edge = (id: string, source: string, target: string): GraphOp => ({ op: 'addEdge', edge: { id, source, port: 'out', target, label: '' } })

// start -> rule A (outputs `cap`: "Giám đốc", "Trưởng phòng") -> rule B; start also has an enum and a text field.
function world() {
  let g = newGraph({ managers: [] })
  g.nodes.pop()
  g = applyOps(g, [setProps('start', 'props.fields', [{ id: 'muc1', name: 'Số tiền', type: 'long', required: true }, { id: 'muc2', name: 'Ghi chú', type: 'string', required: false }, ENUM])])
  const a = newBlockOps(g, 'rule', { x: 300, y: 0 })
  g = applyOps(g, [...a.ops, edge('e1', 'start', a.id)])
  const keyA = g.tables.at(-1)!.key
  g = applyOps(g, [{ op: 'setTable', key: keyA, path: 'outputs', value: [{ name: 'cap', type: 'string', label: 'Cấp duyệt' }] },
    { op: 'setTable', key: keyA, path: 'inputs', value: [{ var: 'muc1', type: 'number', label: '' }] },
    { op: 'setTable', key: keyA, path: 'rows', value: [{ id: 'r1', cells: ['> 1'], out: ['"Giám đốc"'], note: '' }, { id: 'r2', cells: ['> 0'], out: ['"Trưởng phòng"'], note: '' }, { id: 'r3', cells: ['-'], out: ['"Giám đốc"'], note: '' }] }])
  const b = newBlockOps(g, 'rule', { x: 600, y: 0 })
  g = applyOps(g, [...b.ops, edge('e2', a.id, b.id)])
  return { g, a: a.id, b: b.id, keyB: g.tables.at(-1)!.key }
}
const varsAt = (g: CanvasGraph, id: string) => availableVars(g, CATALOG, dataMapOf(g, CATALOG as unknown as CanvasCheckCtx), id)
const withRules = (w: ReturnType<typeof world>, rows: CanvasTableRow[], inputs: CanvasTableInput[], outputs: CanvasTableOutput[] = [{ name: 'kq', type: 'string', label: 'Kết quả' }]) =>
  applyOps(w.g, [{ op: 'setTable', key: w.keyB, path: 'outputs', value: outputs }, { op: 'setTable', key: w.keyB, path: 'inputs', value: inputs },
    { op: 'setTable', key: w.keyB, path: 'rows', value: rows }, { op: 'setTable', key: w.keyB, path: 'hit', value: 'FIRST' }])
const mount = (g: CanvasGraph, id: string, ops: GraphOp[][] = []) => mountSfc(`${F}RuleForm.vue`, { spec: null, graph: g, node: g.nodes.find((n) => n.id === id), catalog: CATALOG, onOps: (o: GraphOp[]) => ops.push(o) })

test('availableVars: choices for an enum field and for the results of a value table, none for others', () => {
  const w = world()
  const v = Object.fromEntries(varsAt(w.g, w.b).map((x) => [x.id, x]))
  assert.deepEqual(v.muc4.choices, [{ value: 'v1', label: 'Mua sắm' }, { value: 'v2', label: 'Đi lại' }])
  assert.equal(v.muc4.kind, 'string')
  assert.deepEqual(v.cap.choices, [{ value: 'Giám đốc', label: 'Giám đốc' }, { value: 'Trưởng phòng', label: 'Trưởng phòng' }])
  for (const id of ['muc1', 'muc2', 'initiator']) assert.equal(v[id].choices, undefined, id)
})

test('CondEditor: an enum var gets a select of its choices, a text var an input; a stale value stays; switching var resets', async () => {
  const w = world()
  const g = withRules(w, [{ id: 'r1', cells: ['== "v1"', '== "x"'], out: ['"a"'], note: '' }, { id: 'r2', cells: ['-', '-'], out: ['"b"'], note: '' }], [{ var: 'muc4', type: 'string', label: '' }, { var: 'muc2', type: 'string', label: '' }])
  const ops: GraphOp[][] = []
  const page = await mount(g, w.b, ops)
  assert.equal(page.need('i-q0-c0-value').props.role, 'combobox')
  assert.ok(page.need('i-q0-c0-value').children.some((c) => c.text.trim() === 'Mua sắm'))
  assert.deepEqual(await labels(page, 'i-q0-c0-value'), ['Mua sắm', 'Đi lại'])
  assert.equal(page.need('i-q0-c1-value').tag, 'input')
  await pick(page, 'i-q0-c0-value', 'Đi lại')
  assert.equal((ops.at(-1)![0] as { value: CanvasTable }).value.rows[0].cells[0], '== "v2"')
  // switching to the other enum-less var gives an empty value, back to an enum var gives its first choice
  const stale = withRules(w, [{ id: 'r1', cells: ['== "cu"'], out: ['"a"'], note: '' }, { id: 'r2', cells: ['-'], out: ['"b"'], note: '' }], [{ var: 'muc4', type: 'string', label: '' }])
  const p2 = await mount(stale, w.b)
  assert.deepEqual(await labels(p2, 'i-q0-c0-value'), ['Mua sắm', 'Đi lại', 'Giá trị đã bị xoá'])
  const sw: GraphOp[][] = []
  const p3 = await mount(withRules(w, [{ id: 'r1', cells: ['== "x"'], out: ['"a"'], note: '' }, { id: 'r2', cells: ['-'], out: ['"b"'], note: '' }], [{ var: 'muc2', type: 'string', label: '' }]), w.b, sw)
  await pick(p3, 'i-q0-c0-var', 'Loại hồ sơ')
  assert.equal((sw.at(-1)![0] as { value: CanvasTable }).value.rows[0].cells[0], '== "v1"')
})

test('warnings: blank value, initiator, empty result, empty Còn lại; each hides once filled', async () => {
  const w = world()
  const rows = (v: string, o: string, rest: string): CanvasTableRow[] => [{ id: 'r1', cells: [v], out: [o], note: '' }, { id: 'r2', cells: ['-'], out: [rest], note: '' }]
  const inp = (var_: string): CanvasTableInput[] => [{ var: var_, type: 'string', label: '' }]
  const blank = await mount(withRules(w, rows('== ""', '"a"', '"b"'), inp('cap')), w.b)
  assert.match(blank.need('i-q0-c0-warn').text, /So với giá trị nào\?/)
  const filled = await mount(withRules(w, rows('== "Giám đốc"', '"a"', '"b"'), inp('cap')), w.b)
  assert.ok(!filled.el('i-q0-c0-warn') && !filled.el('i-q0-nores') && !filled.el('i-q-rest-warn'))
  const who = await mount(withRules(w, rows('== "quan.tri"', '"a"', '"b"'), inp('initiator')), w.b)
  assert.match(who.need('i-q0-c0-warn').text, /“Người gửi” là chữ tự do/)
  assert.match(who.need('i-q0-c0-warn').props.class as string, /text-red-deep/)
  const nores = await mount(withRules(w, rows('== "x"', '""', '"b"'), inp('muc2')), w.b)
  assert.equal(nores.need('i-q0-nores').text.trim(), 'Chưa điền kết quả cho quy tắc này.')
  const norest = await mount(withRules(w, [{ id: 'r1', cells: ['== "x"'], out: ['"a"'], note: '' }], inp('muc2')), w.b)
  assert.equal(norest.need('i-q-rest-warn').text.trim(), 'Hồ sơ không khớp quy tắc nào sẽ không có kết quả.')
})

test('result suggestions: a datalist per output with the distinct values typed in the table', async () => {
  const w = world()
  const g = withRules(w, [{ id: 'r1', cells: ['== "x"'], out: ['"Giám đốc"'], note: '' }, { id: 'r2', cells: ['== "y"'], out: ['"Giám đốc"'], note: '' }, { id: 'r3', cells: ['-'], out: ['"Kế toán"'], note: '' }], [{ var: 'muc2', type: 'string', label: '' }])
  const page = await mount(g, w.b)
  const list = page.need('i-q-dl0')
  assert.deepEqual(list.children.filter((o) => o.tag === 'option').map((o) => o.props.value), ['Giám đốc', 'Kế toán'])
  assert.equal(page.need('i-q0-o0').props.list, 'i-q-dl0')
  assert.equal(page.need('i-q-rest-o0').props.list, 'i-q-dl0')
})

test('outputs sit on one non-wrapping row and the big ✕ buttons keep ids, labels and ops', async () => {
  const w = world()
  const g = withRules(w, [{ id: 'r1', cells: ['== "x"'], out: ['"a"'], note: '' }, { id: 'r2', cells: ['-'], out: ['"b"'], note: '' }], [{ var: 'muc2', type: 'string', label: '' }])
  const ops: GraphOp[][] = []
  const page = await mount(g, w.b, ops)
  const line = page.need('i-qo0-label').parent!
  assert.match(line.props.class as string, /flex-nowrap/)
  for (const [id, label] of [['i-qo0-del', 'Bỏ kết quả 1'], ['i-q0-del', 'Bỏ quy tắc 1'], ['i-q0-c0-del', 'Bỏ điều kiện 1 của quy tắc 1']]) {
    assert.equal(page.need(id).props['aria-label'], label, id)
    assert.match(page.need(id).props.class as string, /size-9/)
    assert.equal(page.need(id).text.trim(), '', `${id} has no words`)
  }
  await page.click('i-q0-del')
  assert.deepEqual(applyOps(g, ops.at(-1)!).tables.find((t) => t.key === w.keyB)!.rows.map((r) => r.id), ['r1'])
  await page.click('i-q0-c0-del')
  await page.click('i-qo0-del')
  for (const o of ops) assert.deepEqual(checkGraphShape(applyOps(g, o)).findings, [])
})

test('comparable: not the sender, not free text from a form; numbers, enums, results are fine', () => {
  const w = world()
  const ok = varsAt(w.g, w.b).filter(comparable).map((x) => x.id).sort()
  assert.deepEqual(ok, ['cap', 'muc1', 'muc4'])
  assert.equal(comparable({ id: 'x', kind: 'string', group: 'Từ Tra dữ liệu: A' } as AvailableVar), true)
  assert.equal(comparable({ id: 'x', kind: 'string', group: 'Từ người duyệt' } as AvailableVar), false)
})

test('rule popup: pickers hide free text and sender, the tip names them, an old condition on free text is red and switchable', async () => {
  const w = world()
  const g = withRules(w, [{ id: 'r1', cells: ['== "x"'], out: ['"a"'], note: '' }, { id: 'r2', cells: ['-'], out: ['"b"'], note: '' }], [{ var: 'muc2', type: 'string', label: '' }])
  const ops: GraphOp[][] = []
  const page = await mount(g, w.b, ops)
  assert.ok(!(await labels(page, 'i-q0-c0-var')).includes('Người gửi'))
  assert.ok(page.need('i-q-tip'))
  await page.click('i-q-tip-toggle')
  assert.match(page.text, /Không thấy “Người gửi”, “Ghi chú”\?/)
  assert.match(page.need('i-q0-c0-warn').text, /“Ghi chú” là chữ tự do/)
  await pick(page, 'i-q0-c0-var', 'Số tiền')
  assert.equal((ops.at(-1)![0] as { value: CanvasTable }).value.rows[0].cells[0], '== ""', 'the number is asked for')
  // a new rule starts on a comparable var
  const fresh: GraphOp[][] = []
  const p2 = await mount(withRules(w, [{ id: 'r1', cells: ['-'], out: ['"a"'], note: '' }], []), w.b, fresh)
  await p2.click('i-q-add')
  assert.equal((fresh.at(-1)![0] as { value: CanvasTable }).value.inputs[0].var, 'muc1')
})

test('tip: lists at most three hidden labels, hides when nothing is hidden', async () => {
  const v = (id: string, label: string) => ({ id, label, kind: 'string', group: 'Từ biểu mẫu' })
  const tip = (vars: unknown[]) => mountSfc(`${F}FreeTextTip.vue`, { id: 't', vars })
  const open = await tip([v('a', 'A'), v('b', 'B'), v('c', 'C'), v('d', 'D')])
  assert.doesNotMatch(open.text, /Không thấy “A”/)
  assert.equal(open.need('t-toggle').props['aria-expanded'], false)
  assert.equal(open.el('t-body') ?? undefined, undefined)
  await open.click('t-toggle')
  assert.equal(open.need('t-toggle').props['aria-expanded'], true)
  assert.ok(open.need('t-body'))
  assert.match(open.text, /Không thấy “A”, “B”, “C”…\?/)
  assert.equal((await tip([{ id: 'n', label: 'N', kind: 'number', group: 'Từ biểu mẫu' }])).el('t') ?? undefined, undefined)
})

test('CondEditor: the compare-with-data checkbox says why it is disabled', async () => {
  const mk = (kind: string, extra: unknown[] = []) => mountSfc(`${F}CondEditor.vue`, { id: 'c', vars: [{ id: 'x', label: 'X', kind, group: 'g' }, ...extra], cond: { var: 'x', op: '==', value: kind === 'number' ? 1 : kind === 'boolean' ? true : 'a' } })
  for (const [k, w] of [['number', 'số'], ['string', 'chữ']]) {
    const p = await mk(k)
    assert.equal(p.need('c-isref').props.disabled, true)
    assert.match(p.text, /So với dữ liệu khác/)
    assert.equal(p.need('c-isref').props['aria-label'], `So với dữ liệu khác. Không có dữ liệu ${w} nào khác để so`)
  }
  assert.equal((await mk('boolean')).el('c-isref'), null, 'yes or no is one choice')
  const ok = await mk('number', [{ id: 'y', label: 'Y', kind: 'number', group: 'g' }])
  assert.ok(!ok.need('c-isref').props.disabled)
})

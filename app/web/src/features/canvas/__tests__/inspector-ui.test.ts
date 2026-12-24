// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import { CATALOG } from './test-catalog.ts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { pick, labels } from './pick.ts'
import { CONTROL as SERVER_CONTROL } from '../../../../../server/builder/spec.ts'
import { GUIDE_URL } from '../model/guide.ts'
import { CONTROL, cleanOps, cleanText } from '../model/text.ts'
import { datGoiSo } from '../model/cong-khai.ts'
import type { CanvasField, CanvasGraph, CanvasNode, CanvasNodeTimer, GraphOp, NodeKind, RuleNode, StartNode } from '../model/types.ts'

const base = () => { const g = newGraph({ managers: [] }); g.nodes.pop(); (g.nodes[0] as StartNode).props.fields = []; return g }
// Puts a lookup block between the start block and `nodeId`, so the lookup's columns reach it on every path.
function viaLookup(g: CanvasGraph, nodeId: string) {
  const lk = newBlockOps(g, 'lookup', { x: 100, y: 0 })
  return applyOps(g, [...lk.ops, { op: 'addEdge', edge: { id: 'e-a', source: 'start', port: 'out', target: lk.id, label: '' } }, { op: 'addEdge', edge: { id: 'e-b', source: lk.id, port: 'out', target: nodeId, label: '' } }])
}
function withBlock(kind: NodeKind, tweak: (g: CanvasGraph) => CanvasGraph = (g) => g) {
  let g = tweak(base())
  const { id, ops } = newBlockOps(g, kind, { x: 300, y: 0 })
  g = applyOps(g, ops)
  return { g, node: g.nodes.find((n) => n.id === id)! }
}
// Mounts a form, runs `act`, and returns every op list it emitted. Each list must leave a graph the shape check accepts.
async function emitted(file: string, { g, node }: { g: CanvasGraph; node: CanvasNode }, act: (page: MountedPage) => Promise<unknown>, extra: Record<string, unknown> = {}) {
  const lists: GraphOp[][] = []
  const page = await mountSfc(file, { spec: null, graph: g, node, catalog: CATALOG, onOps: (o: GraphOp[]) => lists.push(o), ...extra })
  await act(page)
  for (const ops of lists) assert.deepEqual(checkGraphShape(applyOps(g, ops)).findings, [], JSON.stringify(ops))
  return lists
}
const F = 'features/canvas/forms/'
const INSPECTOR = 'features/canvas/components/Inspector.vue'
const setProps = (id: string, path: string, value: unknown): GraphOp => ({ op: 'setProps', id, path, value })

test('StartForm: add, rename, retype to a choice, require, move and remove a field', async () => {
  const start = { g: base(), node: base().nodes[0] }
  assert.deepEqual(await emitted(`${F}StartForm.vue`, start, (p) => p.click('i-f-add')), [
    [setProps('start', 'props.fields', [{ id: 'muc1', name: '', type: 'string', required: false }])],
  ])
  const g = applyOps(base(), [setProps('start', 'props.fields', [
    { id: 'muc1', name: 'A', type: 'string', required: false }, { id: 'muc2', name: 'B', type: 'string', required: false }])])
  const node = g.nodes[0]
  const [a, b, c, d, e, f] = await emitted(`${F}StartForm.vue`, { g, node }, async (p) => {
    await p.change('i-f0-name', 'Họ tên')
    await pick(p, 'i-f0-type', 'Chọn một')
    await p.check('i-f1-required')
    await p.click('i-f1-up')
    await p.click('i-f1-del')
    assert.equal(p.need('i-f0-up').props.disabled, true)
    await p.click('i-f-add')
  })
  assert.equal((a[0] as { value: CanvasField[] }).value[0].name, 'Họ tên')
  assert.deepEqual((b[0] as { value: CanvasField[] }).value[0], { id: 'muc1', name: 'A', type: 'enum', required: false, values: [{ id: 'gt1', name: '' }] })
  assert.equal((c[0] as { value: CanvasField[] }).value[1].required, true)
  assert.deepEqual((d[0] as { value: CanvasField[] }).value.map((x) => x.id), ['muc2', 'muc1'])
  assert.deepEqual((e[0] as { value: CanvasField[] }).value.map((x) => x.id), ['muc1'])
  assert.equal((f[0] as { value: CanvasField[] }).value.at(-1)!.id, 'muc3')
})

test('FieldsEditor: a start field takes a meaning that fits its kind; a new kind drops one that no longer fits; revise copies none', async () => {
  const g = applyOps(base(), [setProps('start', 'props.fields', [
    { id: 'soTien', name: 'Số tiền', type: 'long', required: true }, { id: 'donVi', name: 'Đơn vị', type: 'string', required: true },
    { id: 'tep', name: 'Tệp', type: 'file', required: false }])])
  const lists = await emitted(`${F}StartForm.vue`, { g, node: g.nodes[0] }, async (p) => {
    assert.deepEqual(await labels(p, 'i-f0-meaning'), ['Không', 'Số tiền'])
    assert.deepEqual(await labels(p, 'i-f1-meaning'), ['Không', 'Đơn vị chịu chi', 'Loại chi', 'Nhà cung cấp (mã số thuế)', 'Lời văn: được sửa khi cấp lại'])
    assert.equal(p.el('i-f2-meaning') === null, true, 'a file means nothing to the graph')
    await pick(p, 'i-f0-meaning', 'Số tiền')
    await pick(p, 'i-f1-meaning', 'Đơn vị chịu chi')
  })
  assert.equal((lists[0][0] as { value: CanvasField[] }).value[0].meaning, 'amount')
  assert.equal((lists[1][0] as { value: CanvasField[] }).value[1].meaning, 'unit')
  const m = applyOps(g, [...lists[0], ...lists[1]])
  const [retyped, cleared] = await emitted(`${F}StartForm.vue`, { g: m, node: m.nodes[0] }, async (p) => {
    await pick(p, 'i-f0-type', 'Chữ')
    await pick(p, 'i-f1-meaning', 'Không')
  })
  assert.equal('meaning' in (retyped[0] as { value: CanvasField[] }).value[0], false, 'a text field cannot be the amount')
  assert.equal((retyped[0] as { value: CanvasField[] }).value[1].meaning, 'unit')
  assert.equal('meaning' in (cleared[0] as { value: CanvasField[] }).value[1], false)
  const { g: withRevise, node: revise } = withBlock('revise', () => m)
  const [copied] = await emitted(INSPECTOR, { g: withRevise, node: revise }, async (p) => { await p.check('i-rev-soTien') })
  assert.deepEqual((copied[0] as { value: CanvasField[] }).value, [{ id: 'soTien', name: 'Số tiền', type: 'long', required: true }])
})

test('FieldsEditor: enum values are added, renamed and removed', async () => {
  const fields = [{ id: 'muc1', name: 'A', type: 'enum', required: false, values: [{ id: 'gt1', name: 'x' }, { id: 'gt2', name: 'y' }] }]
  const g = base()
  const g2 = applyOps(g, [setProps('start', 'props.fields', [{ id: 'title', name: 'Tiêu đề', type: 'string', required: true }, ...fields])])
  const lists = await emitted(`${F}StartForm.vue`, { g: g2, node: g2.nodes[0] }, async (p) => {
    await p.click('i-f1-v-add')
    await p.change('i-f1-v1', 'z')
    await p.click('i-f1-v0-del')
    await pick(p, 'i-f1-type', 'Chữ')
  })
  assert.deepEqual((lists[0][0] as { value: CanvasField[] }).value[1].values!.map((v) => v.id), ['gt1', 'gt2', 'gt3'])
  assert.equal((lists[1][0] as { value: CanvasField[] }).value[1].values![1].name, 'z')
  assert.deepEqual((lists[2][0] as { value: CanvasField[] }).value[1].values!.map((v) => v.id), ['gt2'])
  assert.equal('values' in (lists[3][0] as { value: CanvasField[] }).value[1], false)
  assert.deepEqual(await labels(await mountSfc(`${F}StartForm.vue`, { spec: null, graph: g2, node: g2.nodes[0], catalog: CATALOG }), 'i-f1-type'), ['Chữ', 'Số', 'Ngày', 'Chọn một', 'Tệp', 'Ảnh chụp', 'Chữ ký tay', 'Vị trí', 'Quét mã'])
})

test('ApprovalForm: fixed groups, a data column, decisions and the exception note', async () => {
  const made = withBlock('approval', (h) => applyOps(h, [{ op: 'setProcess', path: 'lookups', value: [{ order: 1, name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }] }]))
  const g = viaLookup(made.g, made.node.id)
  const node = g.nodes.find((n) => n.id === made.node.id)!
  const id = node.id
  const lists = await emitted(`${F}ApprovalForm.vue`, { g, node }, async (p) => {
    ;(p.need('i-grp-q').props.onFocus as () => void)()
    await p.settle()
    await p.click('i-grp-o-hanh-chinh')
    await p.check('i-who-from')
    await p.check('i-exc')
    await p.check('i-dec-bo-sung')
    assert.equal(p.el('i-dec-tu-choi')!.checked, true)
  })
  assert.deepEqual(lists[0], [setProps(id, 'props.groups', ['hanh-chinh'])])
  assert.deepEqual(lists[1], [setProps(id, 'props.groupFrom', 'hs_nhom_truong'), setProps(id, 'props.groups', null)])
  assert.deepEqual(lists[2], [setProps(id, 'props.exceptionNote', true)])
  assert.deepEqual(lists[3], [setProps(id, 'props.decisions', ['duyet', 'tu-choi', 'bo-sung'])])
})

test('ApprovalForm: the column choice needs a lookup whose source marks a group column, and switching back clears it', async () => {
  const none = withBlock('approval')
  const page = await mountSfc(`${F}ApprovalForm.vue`, { spec: null, graph: none.g, node: none.node, catalog: CATALOG })
  assert.equal(page.need('i-who-from').props.disabled, true)
  const g = applyOps(viaLookup(none.g, none.node.id), [{ op: 'setProcess', path: 'lookups', value: [{ order: 1, name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }, { order: 2, name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' }] },
    setProps(none.node.id, 'props.groups', null), setProps(none.node.id, 'props.groupFrom', 'hs_nhom_truong')])
  const node = g.nodes.find((n) => n.id === none.node.id)!
  const lists = await emitted(`${F}ApprovalForm.vue`, { g, node }, async (p) => {
    assert.deepEqual(await labels(p, 'i-from'), ['Từ Tra dữ liệu: Hồ sơ nhân viên', 'Nhóm duyệt'])
    await p.check('i-who-fixed')
  })
  assert.deepEqual(lists[0], [setProps(node.id, 'props.groupFrom', null)])
})

test('ApprovalForm: turning a decision off removes the edge on its port in the same list', async () => {
  let { g, node } = withBlock('approval')
  g = applyOps(g, [setProps(node.id, 'props.decisions', ['duyet', 'tu-choi', 'bo-sung']), { op: 'addEdge', edge: { id: 'f1', source: node.id, port: 'tu-choi', target: 'end-approved', label: '' } }])
  node = g.nodes.find((n) => n.id === node.id)!
  const lists = await emitted(`${F}ApprovalForm.vue`, { g, node }, (p) => p.check('i-dec-tu-choi', false))
  assert.deepEqual(lists, [[{ op: 'removeEdge', id: 'f1' }, setProps(node.id, 'props.decisions', ['duyet', 'bo-sung'])]])
})

test('TimerEditor: on adds a timer, a number and unit rewrite the ISO duration, off removes it', async () => {
  const { g, node } = withBlock('approval')
  const on = await emitted(`${F}TimerEditor.vue`, { g, node }, (p) => p.check('i-timer-on'))
  assert.deepEqual(on, [[setProps(node.id, 'timer', { id: `${node.id}Timer`, duration: 'P1D', edge: null })]])
  const g2 = applyOps(g, on[0])
  const n2 = g2.nodes.find((n) => n.id === node.id)!
  const lists = await emitted(`${F}TimerEditor.vue`, { g: g2, node: n2 }, async (p) => {
    await p.change('i-timer-n', '30')
    await pick(p, 'i-timer-unit', 'phút')
    await pick(p, 'i-timer-unit', 'giờ')
    await p.change('i-timer-n', '0')
    await p.check('i-timer-on', false)
  })
  assert.deepEqual(lists.map((l) => (l[0] as { value: CanvasNodeTimer | null }).value?.duration), ['P30D', 'PT1M', 'PT1H', undefined])
  assert.equal((lists[3][0] as { value: unknown }).value, null)
  assert.equal(lists.length, 4)
})

test('TimerEditor: turning the timer off also removes the edge on the timer port', async () => {
  let { g, node } = withBlock('approval')
  g = applyOps(g, [setProps(node.id, 'timer', { id: 'aTimer', duration: 'PT5M', edge: null }), { op: 'addEdge', edge: { id: 'f9', source: node.id, port: 'timer', target: 'end-approved', label: '' } }])
  node = g.nodes.find((n) => n.id === node.id)!
  const lists = await emitted(`${F}TimerEditor.vue`, { g, node }, (p) => p.check('i-timer-on', false))
  assert.equal(applyOps(g, lists[0]).edges.length, 0)
})

test('EndForm sets the outcome', async () => {
  const lists = await emitted(`${F}EndForm.vue`, { g: base(), node: base().nodes[1] }, (p) => p.check('i-out-rejected'))
  assert.deepEqual(lists, [[setProps('end-approved', 'props.outcome', 'rejected')]])
})

test('Inspector: name and note change, tabs and counts, data marks personal variables, close', async () => {
  const { g, node } = withBlock('end')
  const dataMap = { initiator: { producers: [node.id], users: [], personal: false }, hs_ma: { producers: [], users: [node.id], personal: true }, other: { producers: ['x'], users: ['x'], personal: false } }
  const findings = [{ severity: 'error', code: 'a', message: 'Chưa nối', node: node.id }, { severity: 'warning', code: 'b', message: 'Khác', node: 'start' }]
  const lists: GraphOp[][] = []
  let closed = 0
  const page = await mountSfc('features/canvas/components/Inspector.vue', { spec: null, graph: { ...g, lookups: [{ order: 1, name: 'hs', view: 'ho_so', from: 'initiator' }] }, node, catalog: CATALOG, findings, dataMap, onOps: (o: GraphOp[]) => lists.push(o), onClose: () => closed++ })
  assert.match(page.need('i-name-text').text, /Kết thúc|\S/)
  await page.change('i-name', 'Xong')
  await page.change('i-doc', 'Ghi')
  assert.deepEqual(lists, [[setProps(node.id, 'name', 'Xong')], [setProps(node.id, 'doc', 'Ghi')]])
  assert.match(page.text, /Thiết lập/)
  assert.match(page.text, /Dữ liệu/)
  assert.match(page.text, /Cần làm \(1\)/)
  assert.match(page.text, /Chưa nối/)
  assert.doesNotMatch(page.text, /Khác/)
  assert.match(page.text, /Hồ sơ nhân viên · Mã/)
  assert.doesNotMatch(page.text, /hs_ma/)
  assert.ok(page.find((p) => p['data-icon'] === 'lock'), 'a personal value has its lock')
  assert.doesNotMatch(page.text, /other/)
  await page.click('i-tab-err')
  assert.equal(page.need('i-tab-err').props['aria-selected'], true)
  assert.equal(page.need('i-panel-set').props.hidden, true)
  await page.click('i-close')
  assert.equal(closed, 1)
  assert.equal(page.need('i-close').props['aria-label'], 'Đóng bảng thiết lập')
})

test('Inspector: the kind picks the form, and only some kinds have a time limit', async () => {
  const mount = (kind: NodeKind) => { const x = withBlock(kind); return mountSfc('features/canvas/components/Inspector.vue', { spec: null, graph: x.g, node: x.node, catalog: CATALOG }) }
  assert.ok((await mount('approval')).el('i-timer-on'))
  assert.ok(!(await mount('end')).el('i-timer-on'))
  const FORM_ID = { start: 'i-f-add', approval: 'i-who-fixed', approvalTask: 'i-who-fixed', staff: 'i-who-fixed', revise: 'i-rev-title', end: 'i-out-approved',
    lookup: 'i-lk-add', screening: 'i-sc-criteria', issue: 'i-doc-template', rule: 'i-edit-rule', branch: 'i-b-add' }
  for (const [kind, id] of Object.entries(FORM_ID)) {
    if (['revise', 'start', 'approvalTask'].includes(kind)) continue // not made by newBlockOps, or no ids of their own
    const x = withBlock(kind as NodeKind, (g) => g)
    const page = await mountSfc('features/canvas/components/Inspector.vue', { spec: null, graph: x.g, node: x.node, catalog: CATALOG })
    assert.ok(page.el(id), `${kind}: ${id}`)
  }
})

test('Inspector: a newline typed in Ghi chú, a null data map and null findings still give a graph the shape check accepts', async () => {
  const { g, node } = withBlock('end')
  const lists: GraphOp[][] = []
  const page = await mountSfc('features/canvas/components/Inspector.vue', { spec: null, graph: g, node, catalog: CATALOG, findings: null, dataMap: null, onOps: (o: GraphOp[]) => lists.push(o) })
  await page.change('i-doc', 'a\nb\te')
  await page.change('i-name', 'e\u0301')
  assert.deepEqual(lists[0], [setProps(node.id, 'doc', 'a b e')])
  assert.deepEqual(lists[1], [setProps(node.id, 'name', '\u00e9')])
  for (const ops of lists) assert.deepEqual(checkGraphShape(applyOps(g, ops)).findings, [])
  assert.match(page.text, /Cần làm \(0\)/)
  assert.equal(page.need('i-name').props.maxlength, '200')
})

test('Inspector: a refused timer number is put back in the input', async () => {
  const { g, node } = withBlock('approval', (h) => h)
  const g2 = applyOps(g, [setProps(node.id, 'timer', { id: 'aTimer', duration: 'P3D', edge: null })])
  const page = await mountSfc('features/canvas/components/Inspector.vue', { spec: null, graph: g2, node: g2.nodes.find((n) => n.id === node.id), catalog: CATALOG })
  await page.change('i-timer-n', '0')
  assert.equal(page.need('i-timer-n').value, '3')
})

test('text.ts: the web pattern is the server one, and cleanOps cleans nested strings only under value', () => {
  for (let c = 0; c < 0x10000; c++) {
    const ch = String.fromCharCode(c)
    assert.equal(new RegExp(CONTROL.source, 'u').test(ch), SERVER_CONTROL.test(ch), c.toString(16))
  }
  assert.equal(cleanText('a\r\nb\u0000c\uFFFFd'), 'a  b c d')
  assert.equal(cleanText('a\ud800b'), 'a\ufffdb')
  assert.equal(CONTROL.global, false)
  assert.equal(cleanText('a ${x} #{y} $${z}'), 'a $ {x} # {y} $$ {z}')
  const ops: GraphOp[] = [{ op: 'setProps', id: 'x\ny', path: 'props.fields', value: [{ name: 'a\nb', values: [{ name: 'c\td' }], required: true, n: 1 }] }, { op: 'removeEdge', id: 'f1' }]
  assert.deepEqual(cleanOps(ops), [{ op: 'setProps', id: 'x\ny', path: 'props.fields', value: [{ name: 'a b', values: [{ name: 'c d' }], required: true, n: 1 }] }, { op: 'removeEdge', id: 'f1' }])
})

test('Inspector: a block nothing leads to opens with the hint above its settings; a connected one does not', async () => {
  const { g, node } = withBlock('end')
  const mount = (graph: CanvasGraph) => mountSfc('features/canvas/components/Inspector.vue', { spec: null, graph, node, catalog: CATALOG })
  const lone = await mount(g)
  assert.match(lone.need('i-unconnected').text.trim(), /^Chưa bước nào dẫn tới bước này\./)
  const linked = await mount(applyOps(g, [{ op: 'addEdge', edge: { id: 'e-a', source: 'start', port: 'out', target: node.id, label: '' } }]))
  assert.ok(!linked.el('i-unconnected'))
})

test('ApprovalForm: a staff block opens the form builder from a button, an approval block has none', async () => {
  const { g, node } = withBlock('staff')
  const page = await mountSfc(`${F}ApprovalForm.vue`, { spec: null, graph: g, node, catalog: CATALOG })
  assert.equal(page.el('i-f0-name'), null)
  assert.equal(page.el('fb-add-string'), null)
  await page.click('i-open-staff-builder')
  assert.ok(page.el('fb-add-string'))
  assert.equal(page.el('fb-add-file'), null)
  const made = withBlock('approval')
  const ap = await mountSfc(`${F}ApprovalForm.vue`, { spec: null, graph: made.g, node: made.node, catalog: CATALOG })
  assert.equal(ap.el('i-open-staff-builder'), null)
})

test('Inspector: a rule block shows its first three rules as cards; the form and the table are only in the popup', async () => {
  const { g, node } = withBlock('rule')
  const rows = ['> 1', '> 2', '> 3', '> 4', '-'].map((c, i) => ({ id: `r${i}`, cells: [c], out: ['"a"'] }))
  const table = { ...g.tables.find((x) => x.key === (node as RuleNode).props.table)!, hit: 'FIRST', inputs: [{ var: 'title', kind: 'number' }], outputs: [{ name: 'muc', label: 'Mức', type: 'string' }], rows }
  const g2 = { ...g, tables: g.tables.map((x) => (x.key === table.key ? table : x)) }
  const page = await mountSfc(INSPECTOR, { spec: null, graph: g2, node, catalog: CATALOG })
  const dupes = () => { const seen: unknown[] = []; page.find((p) => { if (p.id) seen.push(p.id); return false }); return seen.length - new Set(seen).size }
  assert.ok(page.el('i-edit-rule'))
  assert.ok(!page.el('i-ov'), 'no table in the panel')
  assert.ok(page.el('i-rule-0') && page.el('i-rule-1') && page.el('i-rule-2'))
  assert.ok(!page.el('i-rule-3'), 'only the first three')
  assert.match(page.text, /5 quy tắc/)
  for (const id of ['i-r-role', 'i-r-name', 'i-q-add', 'i-qo-add']) assert.equal(page.el(id), null, `${id} is not editable in the panel`)
  await page.click('i-edit-rule')
  assert.ok(page.el('i-r-role') && page.el('i-q-add'))
  assert.equal(dupes(), 0)
  await page.press('Đóng')
  assert.ok(!page.el('i-r-role'))
})

test('Inspector: a rule card reads a number as 5.000.000 and a true or false output as Đúng or Sai; raw values stay in the dialog table', async () => {
  const { g, node } = withBlock('rule')
  const table = { ...g.tables.find((x) => x.key === (node as RuleNode).props.table)!, hit: 'FIRST', inputs: [{ var: 'title', kind: 'number' }],
    outputs: [{ name: 'muc', label: 'Mức', type: 'number' }, { name: 'cho', label: 'Cho phép', type: 'boolean' }], rows: [{ id: 'r0', cells: ['> 1'], out: ['5000000', 'true'] }, { id: 'r1', cells: ['-'], out: ['0', 'false'] }] }
  const g2 = { ...g, tables: g.tables.map((x) => (x.key === table.key ? table : x)) }
  const page = await mountSfc(INSPECTOR, { spec: null, graph: g2, node, catalog: CATALOG })
  assert.ok(page.text.includes('= 5.000.000') && page.text.includes('= Đúng') && page.text.includes('= Sai'))
  assert.ok(!page.text.includes('5000000') && !page.text.includes('= true'))
  const overview = await mountSfc(`${F}RuleOverview.vue`, { spec: null, table })
  assert.ok(overview.text.includes('5000000'), 'the dialog table is unchanged')
})

test('CondEditor: inline keeps one line and leaves the default layout alone', async () => {
  const props = { id: 'c', cond: { var: 'muc1', op: '>', value: 1 }, vars: [{ id: 'muc1', label: 'Số tiền', kind: 'number', group: 'g' }] }
  const plain = await mountSfc(`${F}CondEditor.vue`, { spec: null, ...props })
  const inline = await mountSfc(`${F}CondEditor.vue`, { spec: null, ...props, inline: true })
  assert.match(plain.need('c-value').parent!.props.class as string, /flex-wrap/)
  assert.match(inline.need('c-value').parent!.props.class as string, /flex-nowrap/)
  assert.equal((plain.need('c-value').props.class as string).includes('flex-1'), false)
})

test('a staff block has the tick "Gọi theo số thứ tự"; a review block does not', async () => {
  const s = withBlock('staff')
  assert.deepEqual(await emitted('features/canvas/forms/ApprovalForm.vue', s, (p) => p.check('i-goi-so')), [datGoiSo(s.node, true)])
  const a = withBlock('approval')
  const page = await mountSfc('features/canvas/forms/ApprovalForm.vue', { spec: null, graph: a.g, node: a.node, catalog: CATALOG })
  assert.ok(!page.el('i-goi-so'))
})

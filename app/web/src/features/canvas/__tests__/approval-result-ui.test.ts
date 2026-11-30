// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement } from '../../../../dev/mount-sfc.mts'
import { CATALOG } from './test-catalog.ts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { dataMapOf } from '../../../../../server/canvas/flow.ts'
import { availableVars } from '../model/sentences.ts'
import { approvalSentence } from '../model/summary.ts'
import { labels, shown } from './pick.ts'
import type { CanvasCheckCtx } from '../../../../../server/canvas/types.ts'
import type { ApprovalNode, CanvasGraph, CanvasNode, CanvasOutputValue, GraphOp, NodeKind, StartNode } from '../model/types.ts'

const F = 'features/canvas/forms/'
const edge = (id: string, source: string, target: string): GraphOp => ({ op: 'addEdge', edge: { id, source, port: 'out', target, label: '' } })
const text = (n: MountedElement): string => n.text + n.children.map(text).join('')
const ROLE = CATALOG.roles[0]

// start -> rule (table `cap`, output capDuyet) -> `kind` block. `values` are the output's allowed values.
function world(kind: NodeKind, values: CanvasOutputValue[] | null) {
  let g = newGraph({ managers: [] })
  g.nodes.pop()
  ;(g.nodes[0] as StartNode).props.fields = []
  const r = newBlockOps(g, 'rule', { x: 200, y: 0 })
  g = applyOps(g, [...r.ops, edge('e1', 'start', r.id)])
  const key = g.tables.at(-1)!.key
  if (values) {
    const o = { name: 'capDuyet', type: 'string', label: 'Cấp duyệt', values }
    g = applyOps(g, [{ op: 'setTable', key, path: 'outputs', value: [o] }, { op: 'setTable', key, path: 'rows', value: [{ id: 'r1', cells: [], out: [values[0].from === 'data' ? values[0].var : JSON.stringify(values[0].code)], note: '' }] }])
  }
  const b = newBlockOps(g, kind, { x: 400, y: 0 })
  g = applyOps(g, [...b.ops, edge('e2', r.id, b.id)])
  return { g, node: g.nodes.find((n) => n.id === b.id)! }
}
const VALUES: CanvasOutputValue[] = [{ from: 'group', code: ROLE.ma, label: '' }, { from: 'data', var: 'nguoi', label: '' }]
const mount = (file: string, { g, node }: { g: CanvasGraph; node: CanvasNode }, ops: GraphOp[][] = []) => mountSfc(`${F}${file}`, { spec: null, graph: g, node, catalog: CATALOG, dataMap: dataMapOf(g, CATALOG as unknown as CanvasCheckCtx), onOps: (o: GraphOp[]) => ops.push(o) })

test('ApprovalForm: the by-result radio needs an eligible output, and picking it sets groupFrom and clears groups', async () => {
  for (const kind of ['approval', 'staff'] as NodeKind[]) {
    const none = world(kind, null)
    assert.equal((await mount('ApprovalForm.vue', none)).el('i-who-result'), null, kind)
    const w = world(kind, VALUES)
    const ops: GraphOp[][] = []
    const page = await mount('ApprovalForm.vue', w, ops)
    assert.ok(page.el('i-who-result'), kind)
    await page.check('i-who-result')
    const id = w.node.id
    assert.deepEqual(ops[0], [{ op: 'setProps', id, path: 'props.groupFrom', value: 'capDuyet' }, { op: 'setProps', id, path: 'props.groups', value: null }])
  }
})

test('ApprovalForm and ApprovalPanel: the mapping box shows names and icons, never codes', async () => {
  const w = world('approval', VALUES)
  const g = applyOps(w.g, [{ op: 'setProps', id: w.node.id, path: 'props.groupFrom', value: 'capDuyet' }, { op: 'setProps', id: w.node.id, path: 'props.groups', value: null }])
  const node = g.nodes.find((n) => n.id === w.node.id) as ApprovalNode
  const form = await mount('ApprovalForm.vue', { g, node })
  assert.equal(form.need('i-who-result').props.checked, true)
  assert.ok(form.el('i-who-result-out'))
  assert.match(shown(form, 'i-who-result-out'), /^Cấp duyệt · /)
  assert.deepEqual((await labels(form, 'i-who-result-out')).length, 1)
  const panel = await mount('ApprovalPanel.vue', { g, node })
  const box = text(panel.need('i-apps-values'))
  assert.match(box, /Mỗi giá trị giao cho/)
  assert.ok(box.includes(ROLE.ten), box)
  assert.ok(!box.includes(ROLE.ma) || ROLE.ma === ROLE.ten, box)
  assert.match(approvalSentence(node, g, CATALOG), /^Người theo Cấp duyệt duyệt/)
})

test('CondEditor: a stored value outside the choices is shown as deleted with a message', async () => {
  const vars = [{ id: 'cap', label: 'Cấp duyệt', kind: 'string', group: 'x', choices: [{ value: 'a', label: 'A' }] }]
  const page = await mountSfc(`${F}CondEditor.vue`, { spec: null, id: 'c', vars, cond: { var: 'cap', op: '==', value: 'cu' } })
  assert.match(text(page.need('c-warn')), /Giá trị này đã bị xoá khỏi danh sách: hãy chọn lại\./)
  assert.match(text(page.need('c-value')), /Giá trị đã bị xoá/)
  assert.doesNotMatch(text(page.need('c-value')), /cu/)
  const ok = await mountSfc(`${F}CondEditor.vue`, { spec: null, id: 'c', vars, cond: { var: 'cap', op: '==', value: 'a' } })
  assert.equal(ok.el('c-warn'), null)
})

test('an output whose values are all data is offered to approvals but hidden from branches', async () => {
  const w = world('approval', [{ from: 'data', var: 'nguoi', label: '' }])
  const ops: GraphOp[][] = []
  const page = await mount('ApprovalForm.vue', w, ops)
  assert.ok(page.el('i-who-result'))
  await page.check('i-who-result')
  assert.equal((ops[0][0] as { value: unknown }).value, 'capDuyet')
  const b = world('branch', [{ from: 'data', var: 'nguoi', label: '' }])
  assert.ok(!availableVars(b.g, CATALOG, dataMapOf(b.g, CATALOG as unknown as CanvasCheckCtx), b.node.id).some((v) => v.id === 'capDuyet'))
})

test('ApprovalForm: a stored result that is no longer eligible says so and keeps its label', async () => {
  const w = world('approval', VALUES)
  const set = (path: string, value: unknown): GraphOp => ({ op: 'setProps', id: w.node.id, path, value })
  const key = w.g.tables.find((t) => t.role === 'value')!.key
  const g = applyOps(w.g, [set('props.groupFrom', 'capDuyet'), { op: 'setTable', key, path: 'rows', value: [] }])
  const page = await mount('ApprovalForm.vue', { g, node: g.nodes.find((n) => n.id === w.node.id)! })
  assert.match(text(page.need('i-who-result-bad')), /Kết quả này không còn dùng được để chọn người duyệt\./)
  assert.notEqual(shown(page, 'i-who-result-out'), '')
})

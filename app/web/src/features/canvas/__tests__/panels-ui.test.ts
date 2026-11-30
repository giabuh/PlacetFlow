// SPDX-License-Identifier: Apache-2.0
// The approval, issue and revise panels as the side panel shows them: a read-only summary; the editor appears only after the header's Thiết lập button.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { CATALOG } from './test-catalog.ts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { addFieldOps } from '../model/form-fields.ts'
import { applyOps } from '../model/ops.ts'
import type { CanvasField, CanvasGraph, CanvasNode, GraphOp, NodeKind, StartNode } from '../model/types.ts'

function withBlock(kind: NodeKind, tweak: (g: CanvasGraph) => CanvasGraph = (g) => g) {
  let g = tweak(newGraph({ managers: [] }))
  const { id, ops } = newBlockOps(g, kind, { x: 300, y: 0 })
  g = applyOps(g, ops)
  return { g, node: g.nodes.find((n) => n.id === id)! }
}
const mount = ({ g, node }: { g: CanvasGraph; node: CanvasNode }, extra: Record<string, unknown> = {}) => mountSfc('features/canvas/components/Inspector.vue', { spec: null, graph: g, node, catalog: CATALOG, ...extra })

test('ApprovalPanel: who approves is one facts row, not a second sentence; the form only after the button', async () => {
  const { g, node } = withBlock('approval')
  const g2 = applyOps(g, [{ op: 'setProps', id: node.id, path: 'props.groups', value: ['hanh-chinh'] }])
  const page = await mount({ g: g2, node: g2.nodes.find((n) => n.id === node.id)! })
  assert.ok(page.text.includes('AI DUYỆT') && page.text.includes('Hành chính'))
  assert.equal(page.el('i-apps-sentence'), null, 'no repeated sentence')
  assert.ok(page.need('i-open-approval') && page.text.includes('⚙ Thiết lập'))
  for (const id of ['i-who-fixed', 'i-appr-sentence']) assert.equal(page.el(id), null, id)
  await page.click('i-open-approval')
  assert.ok(page.el('i-who-fixed'))
})

test('ApprovalPanel: staff shows who acts and its fields, with the staff wording', async () => {
  const { g, node } = withBlock('staff')
  const g2 = applyOps(g, [{ op: 'setProps', id: node.id, path: 'props.groups', value: ['hanh-chinh'] }])
  const page = await mount({ g: g2, node: g2.nodes.find((n) => n.id === node.id)! })
  assert.ok(page.text.includes('NGƯỜI XỬ LÝ') && page.text.includes('Hành chính'))
  assert.ok(page.el('i-apps-fields') && page.text.includes('Mục người xử lý nhập'))
  assert.equal(page.el('i-apps-who'), null)
  assert.equal(page.el('i-apps-sentence'), null)
  assert.ok(page.need('i-open-approval') && page.text.includes('⚙ Thiết lập'))
  assert.equal(page.el('i-who-fixed'), null)
  await page.click('i-open-approval')
  assert.ok(page.el('i-who-fixed'))
})

test('IssuePanel: chosen template and ledger show; the select appears after the button', async () => {
  const { g, node } = withBlock('issue', (g) => applyOps(g, [{ op: 'setProcess', path: 'document', value: { template: 'phieu-phe-duyet', ledger: null } }]))
  const page = await mount({ g, node })
  assert.ok(page.text.includes('MẪU') && page.text.includes('Phiếu phê duyệt'), 'the template is a facts row')
  assert.equal(page.el('i-docs-template'), null)
  assert.match(page.need('i-docs-ledger').text, /Không dùng/)
  assert.ok(page.el('i-docs-preview'))
  assert.equal(page.el('i-doc-template'), null)
  await page.click('i-open-issue')
  assert.ok(page.el('i-doc-template'))
})

test('IssuePanel: no template chosen reads as muted text; an unknown code reads as missing', async () => {
  const none = withBlock('issue')
  assert.match((await mount(none)).need('i-docs-template').text, /^Chưa chọn mẫu/)
  const { g, node } = withBlock('issue', (g) => applyOps(g, [{ op: 'setProcess', path: 'document', value: { template: 'gone', ledger: null } }]))
  assert.match((await mount({ g, node })).text, /không còn/i)
})

test('RevisePanel: lists only chosen fields; the picker opens from the button and toggling emits setProps', async () => {
  const { g, node } = withBlock('revise', (g) => applyOps(g, addFieldOps(g, g.nodes[0] as StartNode, 'string')))
  const lists: GraphOp[][] = []
  const page = await mount({ g, node }, { onOps: (o: GraphOp[]) => lists.push(o) })
  assert.equal(page.need('i-revs-none').text.trim(), 'Chưa chọn mục nào')
  assert.equal(page.el('i-rf-muc1'), null)
  assert.equal(page.el('rp-muc1'), null)
  await page.click('i-open-revise')
  await page.click('rp-muc1')
  assert.equal(lists[0][0].op, 'setProps')
  assert.equal((lists[0][0] as { path: string }).path, 'props.fields')
  assert.deepEqual((lists[0][0] as { value: CanvasField[] }).value.map((f) => f.id), ['muc1'])
})

test('RevisePanel: chosen fields are listed; with no start fields the message shows and the button is hidden', async () => {
  const one = withBlock('revise', (g) => applyOps(g, addFieldOps(g, g.nodes[0] as StartNode, 'string')))
  const g2 = applyOps(one.g, [{ op: 'setProps', id: one.node.id, path: 'props.fields', value: [{ id: 'muc1', name: 'Họ tên', type: 'string', required: false }] }])
  const page = await mount({ g: g2, node: g2.nodes.find((n) => n.id === one.node.id)! })
  assert.ok(page.el('i-revs-list'))
  assert.match(page.text, /Họ tên/)
  const empty = withBlock('revise', (g) => { (g.nodes[0] as StartNode).props.fields = []; return g })
  const p2 = await mount(empty)
  assert.equal(p2.el('i-open-revise'), null)
  assert.match(p2.text, /chưa có mục nào/)
})

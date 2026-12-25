// SPDX-License-Identifier: Apache-2.0
// Application settings, generated pages and repair, through the same store the Canvas edits with.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applicationTemplates } from '../../../../../server/studio/templates.ts'
import { defaultWorkspace } from '../../../../../server/studio/workspace.ts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import { createGraphState } from '../model/graph-state.ts'
import { appFindings, graphFromTemplate, repairOps, workspaceOps } from '../model/app-workspace.ts'
import type { CanvasGraph } from '../model/types.ts'

const template = applicationTemplates.find((m) => m.id === 'nhap-kho')!
const made = () => graphFromTemplate(template, 'quan-ly', 'nhan-vien', ['kiem-kho', 'kiem-kho'])
const plainGraph = (): CanvasGraph => { const g = made(); delete g.process.workspace; return g }

test('a template becomes a new, valid process that names itself after its title', () => {
  const g = made()
  assert.deepEqual([g.process.key, g.process.keySource, g.process.name], ['', 'name', 'Nhập kho'])
  assert.deepEqual([g.process.managers, g.process.starters], [['quan-ly'], ['nhan-vien']])
  assert.deepEqual(g.nodes.flatMap((n) => (n.kind === 'staff' ? [n.props.groups] : [])), [['kiem-kho'], ['kiem-kho']])
  assert.deepEqual(checkGraphShape(g).findings, [])
})

for (const m of applicationTemplates) test(`template ${m.id} opens as a valid draft whose pages need no repair`, () => {
  const g = graphFromTemplate(m, 'quan-ly', 'nhan-vien', m.steps.map(() => 'kiem-kho'))
  assert.deepEqual([g.process.key, g.process.name, checkGraphShape(g).findings, appFindings(g)], ['', m.name, [], []])
})

test('a step whose group is chosen later stands in the draft without one, and is never given to the managers', () => {
  const graph = graphFromTemplate(template, 'quan-ly', 'nhan-vien', ['kiem-kho', ''])
  assert.deepEqual(template.steps.map((s) => (graph.nodes.find((n) => n.id === s.id)!.props as { groups: string[] | null }).groups), [['kiem-kho'], null])
})

test('a settings change is one undo entry, and undo gives back a graph without settings', () => {
  const store = createGraphState({ graph: plainGraph() })
  store.dispatch(workspaceOps(store.get().graph, { subject: '  Lô hàng ', view: 'board' }))
  assert.deepEqual(store.get().graph.process.workspace, { ...defaultWorkspace(), subject: 'Lô hàng', view: 'board' })
  store.undo()
  assert.equal('workspace' in store.get().graph.process, false)
  assert.equal(store.get().canUndo, false)
})

test('choosing what already applies is no edit; a value the contract refuses is reported as null', () => {
  assert.deepEqual(workspaceOps(plainGraph(), { view: 'list' }), [])
  assert.deepEqual(workspaceOps(made(), { subject: 'Lô hàng' }), [])
  assert.equal(workspaceOps(plainGraph(), { registers: ['khong-phai-uuid'] }), null)
})

// The page of "Kiểm đếm" hides a field, and "Cất hàng" is deleted while its page is customized.
function broken() {
  const store = createGraphState({ graph: made() })
  const form = (hide: string[]) => [{ id: 'form', type: 'form' as const, fields: { hide } }]
  store.dispatch(workspaceOps(store.get().graph, { pages: [
    { id: 'step-stage1', kind: 'step', step: 'stage1', title: 'Đếm hàng', audience: [], nav: false, blocks: form(['da_xoa']) },
    { id: 'step-stage2', kind: 'step', step: 'stage2', title: 'Cất', audience: [], nav: false, blocks: form([]) },
  ] }))
  store.dispatch([{ op: 'removeNode', id: 'stage2' }])
  return store
}

test('findings of the application are errors that name their page and offer the repair', () => {
  const found = appFindings(broken().get().graph)
  assert.deepEqual(found.map((f) => [f.severity, f.code, f.at]), [
    ['error', 'app-field-missing', { page: 'step-stage1', block: 'form' }],
    ['error', 'app-step-missing', { page: 'step-stage2' }],
  ])
  assert.ok(found.every((f) => f.fix?.label === 'Sửa giúp'))
  assert.deepEqual(appFindings(plainGraph()), [])
})

test('repair is one undo entry and keeps the page the administrator renamed', () => {
  const store = broken()
  const before = store.get().graph
  store.dispatch(repairOps(before))
  assert.deepEqual(appFindings(store.get().graph), [])
  assert.deepEqual(store.get().graph.process.workspace!.pages.map((p) => p.title), ['Đếm hàng'])
  assert.deepEqual(repairOps(store.get().graph), [])
  store.undo()
  assert.equal(store.get().graph, before)
})

test('a finding the repair cannot settle offers no repair', () => {
  const g = made()
  g.process.workspace!.pages = [{ id: 'rieng', kind: 'custom', title: 'Riêng', audience: [], nav: true, blocks: [{ id: 'nut', type: 'button', title: 'Mở' }] }]
  assert.deepEqual(appFindings(g).map((f) => [f.code, f.fix]), [['app-action-missing', undefined]])
})

test('a page arranged for others than those who create warns here before anything is sent', () => {
  const g = made()
  g.process.workspace = { ...defaultWorkspace(), pages: [{ id: 'create', kind: 'create', title: 'Tạo phiếu', audience: ['ke-toan'], nav: false, blocks: [{ id: 'form', type: 'form' }] }] }
  assert.deepEqual(appFindings(g).map((f) => [f.severity, f.code, f.at, f.fix]), [['warning', 'app-audience-outside', { page: 'create' }, undefined]])
})

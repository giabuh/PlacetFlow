// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { flowOf, resolveApp } from '../../../../../server/studio/app.ts'
import { instantiate } from '../../../../../server/studio/solution.ts'
import { templates } from '../../../../../server/studio/templates.ts'
import { defaultWorkspace, isWorkspace, type Block, type Workspace } from '../../../../../server/studio/workspace.ts'
import { newBlockOps, newGraph } from '../../canvas/model/blocks.ts'
import { applyOps, connectOps } from '../../canvas/model/ops.ts'
import { addPage, customizePage, duplicateBlock, insertBlock, moveBlock, nudge, pagesOf, removeBlock, removePage, renamePage, resetPage, updateBlock, updatePage, type Edit } from '../ops.ts'

const flow = flowOf(instantiate(templates.find((m) => m.id === 'nhap-kho')!, 'quan-ly', 'nhan-vien', ['kho', 'kho']))
const empty = defaultWorkspace()
const done = (e: Edit): Workspace => {
  if (!e.ok) assert.fail(e.reason)
  assert.ok(isWorkspace(e.workspace))
  return e.workspace
}
const refused = (e: Edit) => (e.ok ? 'accepted' : e.reason)
// A home page an administrator arranged: stats tasks records.
const full = done(insertBlock(flow, done(insertBlock(flow, empty, 'home', 'tasks', { parent: null, index: 0 })), 'home', 'stats', { parent: null, index: 0 }))
// The tree of a page as text, so a test reads as the page does.
const outline = (blocks: Block[]): string => blocks.map((b) => b.id + (b.children ? '(' + outline(b.children) + ')' : '')).join(' ')
const page = (w: Workspace, id = 'home') => pagesOf(flow, w).find((p) => p.id === id)!
const shape = (w: Workspace, id = 'home') => outline(page(w, id).blocks)

test('inserting into a generated page stores that page with its place in the application', () => {
  const w = done(insertBlock(flow, empty, 'home', 'text', { parent: null, index: 1 }))
  assert.equal(shape(w), 'records text')
  assert.deepEqual(w.pages.map((p) => [p.id, p.kind]), [['home', 'home']])
  assert.deepEqual(resolveApp(flow, w).pages.map((p) => [p.id, p.generated]),
    [['home', false], ['create', true], ['record', true], ['step-stage1', true], ['step-stage2', true]])
  assert.deepEqual(empty.pages, [])
})

test('a container accepts blocks, any other block does not', () => {
  const w = done(insertBlock(flow, full, 'home', 'section', { parent: null, index: 0 }))
  const nested = done(insertBlock(flow, w, 'home', 'text', { parent: 'section', index: 0 }))
  assert.equal(shape(nested), 'section(text) stats tasks records')
  assert.equal(refused(insertBlock(flow, w, 'home', 'text', { parent: 'stats', index: 0 })), 'not-container')
  assert.equal(refused(insertBlock(flow, w, 'home', 'text', { parent: 'gone', index: 0 })), 'not-found')
  assert.equal(refused(insertBlock(flow, w, 'gone', 'text', { parent: null, index: 0 })), 'not-found')
})

test('a page stops at sixty blocks and four levels', () => {
  let w = full
  for (let i = 0; i < 57; i++) w = done(insertBlock(flow, w, 'home', 'divider', { parent: null, index: 0 }))
  assert.equal(refused(insertBlock(flow, w, 'home', 'divider', { parent: null, index: 0 })), 'too-many-blocks')
  w = full
  for (const parent of [null, 'section', 'section-2']) w = done(insertBlock(flow, w, 'home', 'section', { parent, index: 0 }))
  w = done(insertBlock(flow, w, 'home', 'text', { parent: 'section-3', index: 0 }))
  assert.equal(shape(w), 'section(section-2(section-3(text))) stats tasks records')
  const deep = done(insertBlock(flow, w, 'home', 'section', { parent: 'section-3', index: 0 }))
  assert.equal(refused(insertBlock(flow, deep, 'home', 'text', { parent: 'section-4', index: 0 })), 'too-deep')
})

test('a form goes once on the create page or a step page', () => {
  assert.equal(refused(insertBlock(flow, full, 'home', 'form', { parent: null, index: 0 })), 'wrong-page')
  assert.equal(refused(insertBlock(flow, empty, 'create', 'form', { parent: null, index: 0 })), 'one-form')
})

// section(text) columns() stats tasks records
const nested = () => {
  let w = done(insertBlock(flow, full, 'home', 'columns', { parent: null, index: 0 }))
  w = done(insertBlock(flow, w, 'home', 'section', { parent: null, index: 0 }))
  return done(insertBlock(flow, w, 'home', 'text', { parent: 'section', index: 0 }))
}

test('a block moves within its container and across containers, counted on the page as it was', () => {
  const w = nested()
  assert.equal(shape(done(moveBlock(flow, w, 'home', 'stats', { parent: null, index: 5 }))), 'section(text) columns() tasks records stats')
  assert.equal(shape(done(moveBlock(flow, w, 'home', 'records', { parent: null, index: 2 }))), 'section(text) columns() records stats tasks')
  assert.equal(shape(done(moveBlock(flow, w, 'home', 'stats', { parent: 'section', index: 1 }))), 'section(text stats) columns() tasks records')
  assert.equal(shape(done(moveBlock(flow, w, 'home', 'text', { parent: null, index: 5 }))), 'section() columns() stats tasks records text')
})

test('a move that changes nothing hands back the same workspace, so no undo step appears', () => {
  const w = nested()
  for (const index of [2, 3]) assert.equal(done(moveBlock(flow, w, 'home', 'stats', { parent: null, index })), w)
  assert.equal(done(moveBlock(flow, full, 'home', 'stats', { parent: null, index: 0 })), full)
})

test('a container never goes inside itself or below the fourth level', () => {
  const w = nested()
  assert.equal(refused(moveBlock(flow, w, 'home', 'section', { parent: 'section', index: 0 })), 'inside-itself')
  let deep = done(moveBlock(flow, w, 'home', 'columns', { parent: 'section', index: 0 }))
  assert.equal(refused(moveBlock(flow, deep, 'home', 'section', { parent: 'columns', index: 0 })), 'inside-itself')
  for (const parent of [null, 'section-2']) deep = done(insertBlock(flow, deep, 'home', 'section', { parent, index: 0 }))
  assert.equal(shape(deep), 'section-2(section-3()) section(columns() text) stats tasks records')
  assert.equal(shape(done(moveBlock(flow, deep, 'home', 'section', { parent: 'section-3', index: 0 }))), 'section-2(section-3(section(columns() text))) stats tasks records')
  const taller = done(insertBlock(flow, deep, 'home', 'text', { parent: 'columns', index: 0 }))
  assert.equal(refused(moveBlock(flow, taller, 'home', 'section', { parent: 'section-3', index: 0 })), 'too-deep')
})

test('the buttons and keys move a block up, down, into its neighbour and out again', () => {
  const blocks = page(nested()).blocks
  assert.deepEqual(nudge(blocks, 'stats', 'up'), { parent: null, index: 1 })
  assert.deepEqual(nudge(blocks, 'stats', 'down'), { parent: null, index: 4 })
  assert.deepEqual(nudge(blocks, 'stats', 'in'), { parent: 'columns', index: 0 })
  assert.deepEqual(nudge(blocks, 'columns', 'in'), { parent: 'section', index: 1 })
  assert.deepEqual(nudge(blocks, 'section', 'in'), { parent: 'columns', index: 0 })
  assert.deepEqual(nudge(blocks, 'text', 'out'), { parent: null, index: 1 })
  assert.deepEqual([nudge(blocks, 'section', 'up'), nudge(blocks, 'records', 'down'), nudge(blocks, 'stats', 'out'), nudge(blocks, 'tasks', 'in')], [null, null, null, null])
})

test('a copy sits after the original with ids of its own', () => {
  const w = done(duplicateBlock(flow, nested(), 'home', 'section'))
  assert.equal(shape(w), 'section(text) section-2(text-2) columns() stats tasks records')
  assert.equal(refused(duplicateBlock(flow, full, 'create', 'form')), 'one-form')
})

test('removing a container removes what it holds', () => {
  assert.equal(shape(done(removeBlock(flow, nested(), 'home', 'section'))), 'columns() stats tasks records')
  assert.equal(refused(removeBlock(flow, full, 'home', 'gone')), 'not-found')
})

test('a setting is written, cleared and checked; an expression never gets in', () => {
  const w = done(updateBlock(flow, full, 'home', 'records', { title: 'Lô hàng', view: 'board' }))
  assert.deepEqual(page(w).blocks[2], { id: 'records', type: 'records', view: 'board', scope: 'all', title: 'Lô hàng' })
  assert.deepEqual(page(done(updateBlock(flow, w, 'home', 'records', { title: undefined }))).blocks[2], { id: 'records', type: 'records', view: 'board', scope: 'all' })
  assert.equal(done(updateBlock(flow, w, 'home', 'records', { title: 'Lô hàng' })), w)
  assert.equal(refused(updateBlock(flow, w, 'home', 'records', { title: '${execution}' })), 'expression')
  assert.equal(refused(updateBlock(flow, w, 'home', 'records', { title: 'a'.repeat(61) })), 'invalid')
})

const REGISTER = '11111111-1111-4111-8111-111111111111'
test('picking a register or a workflow links it to the application, up to ten', () => {
  let w = done(insertBlock(flow, empty, 'home', 'register', { parent: null, index: 0 }))
  w = done(updateBlock(flow, w, 'home', 'register', { register: REGISTER }))
  assert.deepEqual(w.registers, [REGISTER])
  w = done(insertBlock(flow, w, 'home', 'button', { parent: null, index: 0 }))
  w = done(updateBlock(flow, w, 'home', 'button', { action: { kind: 'start', workflow: 'giao-hang', map: {} } }))
  assert.deepEqual(w.workflows, ['giao-hang'])
  assert.deepEqual(resolveApp(flow, w).findings, [])
  const full = { ...w, workflows: Array.from({ length: 10 }, (_, i) => 'w' + i) }
  assert.equal(refused(updateBlock(flow, full, 'home', 'button', { action: { kind: 'start', workflow: 'khac', map: {} } })), 'too-many-links')
})

test('a page is added, renamed, given an audience and removed; a generated one goes back to the workflow', () => {
  let w = done(addPage(flow, empty, 'Bảng kho'))
  w = done(addPage(flow, w, 'Bảng kho'))
  assert.deepEqual(w.pages.map((p) => [p.id, p.title, p.nav]), [['page', 'Bảng kho', true], ['page-2', 'Bảng kho', true]])
  w = done(renamePage(flow, w, 'page-2', '  Hàng lỗi '))
  w = done(updatePage(flow, w, 'page-2', { audience: ['kho'], nav: false }))
  assert.deepEqual([page(w, 'page-2').title, page(w, 'page-2').audience, page(w, 'page-2').nav], ['Hàng lỗi', ['kho'], false])
  assert.equal(refused(renamePage(flow, w, 'page-2', ' ')), 'invalid')
  assert.equal(refused(renamePage(flow, w, 'page-2', '#{x}')), 'expression')
  w = done(removePage(flow, w, 'page'))
  assert.equal(refused(removePage(flow, w, 'home')), 'generated')
  w = done(renamePage(flow, w, 'step-stage1', 'Đếm hàng'))
  assert.equal(page(w, 'step-stage1').kind, 'step')
  w = done(resetPage(flow, w, 'step-stage1'))
  assert.equal(page(w, 'step-stage1').title, 'Kiểm đếm')
  assert.deepEqual(w.pages.map((p) => p.id), ['page-2'])
  assert.equal(done(resetPage(flow, w, 'home')), w)
})

test('a workflow drawn on the Canvas can have its pages edited, even before it has a name', () => {
  let g = newGraph({ managers: [] })
  const block = newBlockOps(g, 'staff', { x: 300, y: 0 })
  g = applyOps(g, block.ops)
  g = applyOps(g, connectOps(g, { source: 'start', port: 'out', target: block.id }))
  const drawn = flowOf(g)
  assert.equal(drawn.steps.length, 1)
  for (const p of pagesOf(drawn, empty)) done(insertBlock(drawn, empty, p.id, 'text', { parent: null, index: 0 }))
})

test('a generated page can be stored as it is, once', () => {
  const w = done(customizePage(flow, empty, 'step-stage1'))
  assert.deepEqual(w.pages, [page(empty, 'step-stage1')])
  assert.equal(done(customizePage(flow, w, 'step-stage1')), w)
  assert.equal(refused(customizePage(flow, w, 'gone')), 'not-found')
})

test('an application stops at forty stored pages, whether added or customized', () => {
  let w = empty
  for (let i = 0; i < 40; i++) w = done(addPage(flow, w, 'Trang'))
  assert.equal(refused(addPage(flow, w, 'Trang')), 'too-many-pages')
  assert.equal(refused(insertBlock(flow, w, 'home', 'text', { parent: null, index: 0 })), 'too-many-pages')
})

test('a page whose step left the workflow can be opened and removed', () => {
  const w: Workspace = { ...empty, pages: [{ id: 'step-old', kind: 'step', step: 'old', title: 'Bước cũ', audience: [], nav: false, blocks: [{ id: 'form', type: 'form' }] }] }
  assert.equal(page(w, 'step-old').title, 'Bước cũ')
  assert.deepEqual(done(removePage(flow, w, 'step-old')).pages, [])
})

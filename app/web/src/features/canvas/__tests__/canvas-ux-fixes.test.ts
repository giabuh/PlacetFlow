// SPDX-License-Identifier: Apache-2.0
// Judge walkthrough fixes: undo anywhere on the page, a hover card that keeps label and value apart, a readable opening zoom.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { READABLE_ZOOM, historyShortcut, opsFromKey } from '../model/board-events.ts'
import type { CanvasGraph } from '../model/types.ts'

const key = (k: string, o: Record<string, unknown> = {}, target: Record<string, unknown> = {}) => ({ key: k, ctrlKey: true, target, ...o })
const none = { querySelector: () => null }

test('Ctrl/Cmd+Z undoes, Ctrl+Shift+Z and Ctrl+Y redo, anywhere on the page', () => {
  assert.equal(historyShortcut(key('z'), none), 'undo')
  assert.equal(historyShortcut(key('Z', { shiftKey: true }), none), 'redo')
  assert.equal(historyShortcut(key('y'), none), 'redo')
  assert.equal(historyShortcut(key('z', { ctrlKey: false, metaKey: true }), none), 'undo')
  assert.equal(opsFromKey({ nodes: [], edges: [], notes: [] } as unknown as CanvasGraph, [], key('y')), 'redo')
  assert.equal(historyShortcut(key('z', { ctrlKey: false }), none), null)
})

test('the page shortcut leaves text fields, open dialogs and keys another handler took alone', () => {
  const field = { closest: (sel: string) => (sel.includes('input') ? {} : null) }
  assert.equal(historyShortcut(key('z', {}, field), none), null)
  assert.equal(historyShortcut(key('z'), { querySelector: () => ({}) }), null)
  assert.equal(historyShortcut(key('z', { defaultPrevented: true }), none), null)
})

test('the page listens for the shortcut and drops it on unmount, and the toolbar has Hoàn tác / Làm lại buttons', () => {
  const src = readFileSync(new URL('../Canvas.vue', import.meta.url), 'utf8')
  assert.match(src, /addEventListener\('keydown', onHistoryKey\)/)
  assert.match(src, /removeEventListener\('keydown', onHistoryKey\)/)
  assert.match(src, /aria-label="Hoàn tác"[^>]*:disabled="!state\.canUndo"/)
  assert.match(src, /aria-label="Làm lại"[^>]*:disabled="!state\.canRedo"/)
})

test('a hover card row keeps its label apart from its value, visually and in the text', async () => {
  const facts = { tile: 'people', icon: 'start', kind: 'Bước', title: 'Duyệt', badges: {}, meta: 'm', rows: [{ label: 'Người xử lý', text: 'Chưa chọn ai xử lý' }] }
  const html = await renderSfc('features/canvas/components/BlockHoverCard.vue', { facts, at: { left: 0, top: 0, arrow: 8 } })
  assert.match(html, /min-w-17[^>]*>Người xử lý<span class="sr-only">: <\/span><\/span>/)
  assert.doesNotMatch(html, /class="w-17/)
})

test('the opening zoom keeps 13px labels near 12px, and the new-graph frame is the opening view, not the whole-graph fit', () => {
  assert.ok(READABLE_ZOOM * 13 >= 11.5)
  const src = readFileSync(new URL('../Canvas.vue', import.meta.url), 'utf8')
  assert.match(src, /const fitBoard = \(\) => nextTick\(\(\) => board\.value\?\.start\?\.\(\)\)/)
})

test('a shown hover card closes when its block leaves the graph, and the checklist popover stacks above the assistant notes', () => {
  const board = readFileSync(new URL('../components/CanvasBoard.vue', import.meta.url), 'utf8')
  assert.match(board, /hover\.value = \{ id: base\.id,/)
  assert.match(board, /watch\(\(\) => props\.graph\.nodes, \(nodes\) => \{ if \(hover\.value && !nodes\.some\(\(n\) => n\.id === hover\.value\.id\)\) hideCard\(\) \}\)/)
  const page = readFileSync(new URL('../Canvas.vue', import.meta.url), 'utf8')
  assert.match(page, /bottom-48 z-10 flex w-80/)
  assert.match(page, /pointer-events-none absolute inset-3 z-20 flex/)
})

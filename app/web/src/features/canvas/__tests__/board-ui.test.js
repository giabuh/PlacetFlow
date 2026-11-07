// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mjs'

test('the palette lists the groups, labels its search and keeps Sắp có disabled', async () => {
  const html = await renderSfc('features/canvas/components/Palette.vue', { editing: false })
  assert.match(html, /aria-label="Tìm khối"/)
  assert.match(html, /Rẽ nhánh/)
  assert.match(html, /aria-disabled="true"[^>]*>[\s\S]*Song song/)
  assert.doesNotMatch(await renderSfc('features/canvas/components/Palette.vue', { editing: true }), /Tìm khối/)
  assert.match(await renderSfc('features/canvas/components/Palette.vue', { editing: true }), /aria-label="Thêm khối"/)
})

test('a block card shows its badges and one row per port', async () => {
  const data = { kind: 'approval', name: 'Duyệt 1', title: 'Duyệt', icon: '✓', hasInput: true, errors: 2, warnings: 1, personal: true, unresolvedIds: ['u1', 'u2', 'u3'], assistant: 2, chip: 'Đạt', role: 'producer', current: false,
    rows: [{ port: 'duyet', label: 'Duyệt', error: true }, { port: 'tu-choi', label: 'Từ chối', error: false }] }
  const html = await renderSfc('features/canvas/components/BlockNode.vue', { id: 'a1', data })
  for (const l of ['2 lỗi', '1 cảnh báo', 'Có dữ liệu cá nhân', '2 ghi chú của trợ lý']) assert.match(html, new RegExp(`aria-label="${l}"`))
  assert.match(html, /data-handleid="duyet"/)
  assert.match(html, /data-handleid="tu-choi"/)
  assert.match(html, /data-handleid="in"/)
})


test('a block card shows the overlay: ring, dim, chip, and one button per open reference', async () => {
  const data = { kind: 'approval', name: 'A', title: 'Duyệt', icon: '✓', hasInput: true, errors: 0, warnings: 0, personal: false, unresolvedIds: ['u1', 'u2'],
    assistant: 2, chip: 'Đạt', role: 'producer', tried: null, current: false, rows: [] }
  const html = await renderSfc('features/canvas/components/BlockNode.vue', { id: 'a1', data })
  assert.match(html, /ring-green/)
  assert.match(html, /✦ 2/)
  assert.match(html, /bg-blue-tint[^>]*>Đạt/)
  assert.equal(html.split('aria-label="Chọn giá trị thay cho tham chiếu chưa có"').length, 3)
  assert.match(await renderSfc('features/canvas/components/BlockNode.vue', { id: 'a1', data: { ...data, role: 'dim' } }), /opacity-40/)
  assert.match(await renderSfc('features/canvas/components/BlockNode.vue', { id: 'a1', data: { ...data, role: null, tried: 'visited' } }), /ring-blue/)
})

test('a note has a grip strip and a delete button, since its textarea is nodrag and swallows Delete', async () => {
  const html = await renderSfc('features/canvas/components/NoteNode.vue', { id: 'n1', data: { text: 'x', linked: false } })
  assert.match(html, /aria-label="Xóa ghi chú"/)
  assert.match(html, /cursor-grab/)
})

test('a note shows its text, the link button, and Bỏ nối only when linked', async () => {
  const html = await renderSfc('features/canvas/components/NoteNode.vue', { id: 'n1', data: { text: 'Nhớ kiểm tra', linked: false } })
  assert.match(html, /bg-amber-tint/)
  assert.match(html, /aria-label="Nối ghi chú với một khối"/)
  assert.doesNotMatch(html, /Bỏ nối/)
  assert.match(await renderSfc('features/canvas/components/NoteNode.vue', { id: 'n1', data: { text: '', linked: true } }), /Bỏ nối/)
})

test('the palette starts as the + rail when told to', async () => {
  const html = await renderSfc('features/canvas/components/Palette.vue', { editing: false, start: false })
  assert.doesNotMatch(html, /Tìm khối/)
  assert.match(html, /aria-label="Thêm khối"/)
})

test('the board runs its setup and renders (a read before its declaration would throw here)', async () => {
  const { newGraph } = await import('../model/blocks.js')
  const g = newGraph({ managers: [] })
  g.notes.push({ id: 'note1', text: 'x', position: { x: 0, y: 200 }, size: { w: 200, h: 90 }, attachedTo: null, linkId: null })
  const html = await renderSfc('features/canvas/components/CanvasBoard.vue', { graph: g })
  assert.match(html, /Khung vẽ/)
  assert.match(html, /Thêm khối/)
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { newGraph } from '../../canvas/model/blocks.ts'
import type { PackCard } from '../drafts.ts'

const catalog = { roles: [{ ma: 'hanh-chinh', ten: 'Hành chính' }], sources: [] }
const card = (status: PackCard['status'], more: Partial<PackCard> = {}): PackCard => ({
  proposal: { ten: 'Đề nghị mua sắm', lyDo: 'Vì ai cũng cần mua đồ', nguoiDuyet: 'Trưởng phòng', moTaVe: 'mô tả dài đủ dùng' },
  status, edited: false, ...(status === 'ready' || status === 'errors' || status === 'installed' ? { graph: newGraph({ managers: ['hanh-chinh'] }) } : {}), ...more,
})
const render = (c: PackCard) => renderSfc('features/org/PackProcessCard.vue', { card: c, catalog, userRoles: ['hanh-chinh'], busy: '' })
const button = (html: string, name: string) => html.match(new RegExp('<button[^>]*aria-label="' + name + ' [^>]*>'))?.[0] ?? ''
const off = (tag: string) => /\sdisabled[="\s>]/.test(tag)

test('the detail pane shows the name, the reason and the approver plainly, with Sửa and Vẽ lại and no checkbox', async () => {
  const html = await render(card('ready'))
  assert.match(html, /Đề nghị mua sắm/)
  assert.match(html, /Vì ai cũng cần mua đồ/)
  assert.match(html, /Trưởng phòng/)
  assert.match(html, /data-icon="check"[\s\S]*Sẵn sàng để cài/)
  assert.doesNotMatch(html, /type="checkbox"|Chi tiết/)
  for (const name of ['Sửa', 'Vẽ lại']) assert.ok(button(html, name) && !off(button(html, name)), name)
  assert.match(button(html, 'Sửa'), /aria-expanded="false"/)
})

test('an errors card lists each error, tells the person to press Sửa, and keeps warnings apart', async () => {
  const html = await render(card('errors', { findings: [{ severity: 'error', code: 'x', message: 'Thiếu nhóm' }, { severity: 'warning', code: 'y', message: 'Nên xem' }] as PackCard['findings'] }))
  assert.match(html, /1 lỗi cần sửa/)
  assert.match(html, /Thiếu nhóm/)
  assert.match(html, /Bấm Sửa/)
  assert.match(html, /Nên xem/)
})

test('a drawing card shows a placeholder and cannot be edited or redrawn; an existing process is explained', async () => {
  const drawing = await render(card('drawing'))
  assert.match(drawing, /Đang vẽ…/)
  for (const name of ['Sửa', 'Vẽ lại']) assert.ok(off(button(drawing, name)), name)
  assert.match(await render(card('exists')), /Đã có quy trình này trong hệ thống/)
})

test('a failed card shows its message and points to Vẽ lại', async () => {
  const html = await render(card('failed', { message: 'AI chưa vẽ xong' }))
  assert.match(html, /AI chưa vẽ xong/)
  assert.match(html, /Bấm Vẽ lại/)
})

test('an installed card cannot be edited or redrawn', async () => {
  const html = await render(card('installed'))
  assert.match(html, /data-icon="check"[\s\S]*Đã cài/)
  for (const name of ['Sửa', 'Vẽ lại']) assert.ok(off(button(html, name)), name)
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { newGraph } from '../../canvas/model/blocks.ts'
import type { PackCard } from '../drafts.ts'

const catalog = { roles: [{ ma: 'hanh-chinh', ten: 'Hành chính' }], sources: [] }
const card = (status: PackCard['status'], more: Partial<PackCard> = {}): PackCard => ({
  proposal: { ten: 'Đề nghị mua sắm', lyDo: 'Vì ai cũng cần mua đồ', nguoiDuyet: 'Trưởng phòng', moTaVe: 'mô tả dài đủ dùng' },
  status, ticked: false, edited: false, ...(status === 'ready' || status === 'errors' ? { graph: newGraph({ managers: ['hanh-chinh'] }) } : {}), ...more,
})
const render = (c: PackCard) => renderSfc('features/org/PackProcessCard.vue', { card: c, catalog, userRoles: ['hanh-chinh'], busy: '' })
const checkbox = (html: string) => html.match(/<input[^>]*type="checkbox"[^>]*>/)?.[0] ?? ''

test('a ready card shows a checkbox, the name, its status and two actions; the reason waits behind Chi tiết', async () => {
  const html = await render(card('ready'))
  assert.ok(checkbox(html) && !/disabled/.test(checkbox(html)))
  assert.match(html, /Đề nghị mua sắm/)
  assert.match(html, /✓ Sẵn sàng/)
  assert.match(html, />Sửa</)
  assert.match(html, />Vẽ lại</)
  assert.match(html, /Chi tiết/)
  assert.doesNotMatch(html, /Vì ai cũng cần mua đồ|Trưởng phòng/)
})

test('an errors card has the checkbox disabled and counts its errors', async () => {
  const html = await render(card('errors', { findings: [{ severity: 'error', code: 'x', message: 'Thiếu nhóm' }, { severity: 'warning', code: 'y', message: 'Nên xem' }] as PackCard['findings'] }))
  assert.match(checkbox(html), /disabled/)
  assert.match(html, /⚠ 1 lỗi/)
})

test('a drawing card says so and cannot be ticked; an existing process is explained', async () => {
  const drawing = await render(card('drawing'))
  assert.match(drawing, /Đang vẽ…/)
  assert.match(checkbox(drawing), /disabled/)
  const exists = await render(card('exists'))
  assert.match(exists, /Đã có quy trình này/)
  assert.match(checkbox(exists), /disabled/)
})

test('an installed card cannot be edited, redrawn or ticked again', async () => {
  const html = await render(card('installed', { ticked: true, graph: newGraph({ managers: ['hanh-chinh'] }) }))
  assert.match(html, /✓ Đã cài/)
  assert.match(checkbox(html), /disabled/)
  for (const name of ['Sửa', 'Vẽ lại']) assert.match(html.match(new RegExp(`<button[^>]*>\\s*${name}\\s*<`))?.[0] ?? '', /disabled/, name)
})

test('a ticked card that did not install can still be unticked; an unticked one cannot be ticked', async () => {
  assert.doesNotMatch(checkbox(await render(card('install-failed', { ticked: true }))), /disabled/)
  assert.match(checkbox(await render(card('install-failed'))), /disabled/)
})

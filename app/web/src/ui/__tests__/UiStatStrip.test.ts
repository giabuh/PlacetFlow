// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mts'
import { mountSfc } from '../../../dev/mount-sfc.mts'

const ITEMS = [
  { id: 'running', label: 'Đang xử lý', mobileLabel: 'Đang xử lý', value: 4 },
  { id: 'stale', label: 'Hồ sơ chờ quá 3 ngày', shortLabel: 'Chờ quá 3 ngày', mobileLabel: 'Quá 3 ngày', value: 0, okChip: 'ổn' },
  { id: 'finished', label: 'Hồ sơ kết thúc trong kỳ', shortLabel: 'Kết thúc trong kỳ', mobileLabel: 'Kết thúc', value: 7, trend: { prev: 0, pct: null } },
  { id: 'issued', label: 'Văn bản đã cấp trong kỳ', shortLabel: 'Văn bản đã cấp', mobileLabel: 'Văn bản', value: 6, trend: { prev: 8, pct: -25, than: '30 ngày trước' } },
]

test('UiStatStrip renders two columns, four or five when wide, with anchor ids and ok chip; the change is in words, and growth from nothing is not told', async () => {
  const html = await renderSfc('ui/UiStatStrip.vue', {
    items: [...ITEMS.slice(0, 3), ITEMS[3], { id: 'same', label: 'Giữ nguyên', value: 5, trend: { prev: 5, pct: 0 } }],
    onSource: () => {},
  })
  for (const id of ['running', 'stale', 'finished', 'issued']) assert.match(html, new RegExp(`id="so-lieu-${id}"`))
  assert.doesNotMatch(html, />Nguồn</)
  assert.match(html, />ổn</)
  assert.doesNotMatch(html, /\+7/)
  assert.match(html, />−2 so với 30 ngày trước</)
  assert.match(html, />Bằng kỳ trước</)
  // Full label + value stays in aria-label even when shortLabel / mobileLabel are shown visually.
  assert.match(html, /aria-label="Hồ sơ chờ quá 3 ngày: 0, mở danh sách"/)
  assert.match(html, /aria-label="Văn bản đã cấp trong kỳ: 6, −2 so với 30 ngày trước, mở danh sách"/)
  assert.match(html, /grid-cols-2/)
  assert.match(html, /lg:grid-cols-5/, 'five figures are one row, none alone on a line')
  assert.match(await renderSfc('ui/UiStatStrip.vue', { items: ITEMS }), /lg:grid-cols-4/)
  assert.match(await renderSfc('ui/UiStatStrip.vue', { items: [{ label: 'Lỗi', value: 0, hint: 'Không có gì cần sửa' }] }), /text-fog[^>]*>Không có gì cần sửa</, 'a hint is quiet, a note is amber')
})

test('UiStatStrip pressing a figure calls onSource with that item', async () => {
  const clicked: string[] = []
  const page = await mountSfc('ui/UiStatStrip.vue', { items: ITEMS, onSource: (c: { id: string }) => clicked.push(c.id) })
  await page.click('so-lieu-nut-finished')
  assert.deepEqual(clicked, ['finished'])
})

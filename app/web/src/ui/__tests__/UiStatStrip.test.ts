// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mts'
import { mountSfc } from '../../../dev/mount-sfc.mts'

const ITEMS = [
  { id: 'running', label: 'Hồ sơ đang chạy', mobileLabel: 'Đang chạy', value: 4 },
  { id: 'stale', label: 'Hồ sơ chờ quá 3 ngày', shortLabel: 'Chờ quá 3 ngày', mobileLabel: 'Quá 3 ngày', value: 0, okChip: 'ổn' },
  { id: 'finished', label: 'Hồ sơ kết thúc trong kỳ', shortLabel: 'Kết thúc trong kỳ', mobileLabel: 'Kết thúc', value: 7, trend: { prev: 0, pct: null } },
  { id: 'issued', label: 'Văn bản đã cấp trong kỳ', shortLabel: 'Văn bản đã cấp', mobileLabel: 'Văn bản', value: 6, trend: { prev: 8, pct: -25 } },
]

test('UiStatStrip renders 2x2/4-col strip with anchor ids, ok chip, +N and −N trend chips, and no chip when equal', async () => {
  const html = await renderSfc('ui/UiStatStrip.vue', {
    items: [...ITEMS.slice(0, 3), ITEMS[3], { id: 'same', label: 'Giữ nguyên', value: 5, trend: { prev: 5, pct: 0 } }],
    onSource: () => {},
  })
  for (const id of ['running', 'stale', 'finished', 'issued']) assert.match(html, new RegExp(`id="so-lieu-${id}"`))
  assert.doesNotMatch(html, />Nguồn</)
  assert.match(html, />ổn</)
  assert.match(html, /title="Kỳ trước: 0"[^>]*>\+7</)
  assert.match(html, /title="Kỳ trước: 8"[^>]*>−2</)
  assert.doesNotMatch(html, /title="Kỳ trước: 5"/)
  // Full label + value stays in aria-label even when shortLabel / mobileLabel are shown visually.
  assert.match(html, /aria-label="Nguồn của Hồ sơ chờ quá 3 ngày: 0"/)
  assert.match(html, /aria-label="Nguồn của Văn bản đã cấp trong kỳ: 6, kỳ trước 8"/)
  assert.match(html, /grid-cols-2/)
  assert.match(html, /lg:grid-cols-4/)
})

test('UiStatStrip pressing a figure calls onSource with that item', async () => {
  const clicked: string[] = []
  const page = await mountSfc('ui/UiStatStrip.vue', { items: ITEMS, onSource: (c: { id: string }) => clicked.push(c.id) })
  await page.click('so-lieu-nut-finished')
  assert.deepEqual(clicked, ['finished'])
})

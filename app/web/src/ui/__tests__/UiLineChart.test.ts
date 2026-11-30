// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mts'

const DAYS = ['2026-11-12', '2026-11-13', '2026-11-14']

test('UiLineChart renders compact ~170px plot height, legend totals, and sr-only data table', async () => {
  const html = await renderSfc('ui/UiLineChart.vue', {
    labels: DAYS,
    series: [
      { id: 'incoming', label: 'Đến', values: [1, 8, 2] },
      { id: 'finished', label: 'Kết thúc', values: [0, 5, 2] },
    ],
    ariaLabel: 'Lưu lượng 3 ngày',
  })
  assert.doesNotMatch(html, /\bh-60\b/, 'old 240px height should be replaced by ~170px')
  assert.match(html, /\bsm:h-38\b/)
  assert.match(html, /Đến[\s\S]*?<b[^>]*>11<\/b>/)
  assert.match(html, /Kết thúc[\s\S]*?<b[^>]*>7<\/b>/)
  assert.match(html, /<caption>Lưu lượng 3 ngày<\/caption>/)
})

test('UiLineChart renders empty message when all values are zero', async () => {
  const html = await renderSfc('ui/UiLineChart.vue', {
    labels: DAYS,
    series: [{ id: 'incoming', label: 'Đến', values: [0, 0, 0] }],
    ariaLabel: 'Trống',
  })
  assert.match(html, /Chưa có dữ liệu trong kỳ/)
})

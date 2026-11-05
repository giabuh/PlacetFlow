// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mjs'

test('the palette lists the groups, labels its search and keeps Sắp có disabled', async () => {
  const html = await renderSfc('screens/canvas/Palette.vue', { editing: false })
  assert.match(html, /aria-label="Tìm khối"/)
  assert.match(html, /Rẽ nhánh/)
  assert.match(html, /aria-disabled="true"[^>]*>[\s\S]*Song song/)
  assert.doesNotMatch(await renderSfc('screens/canvas/Palette.vue', { editing: true }), /Tìm khối/)
  assert.match(await renderSfc('screens/canvas/Palette.vue', { editing: true }), /aria-label="Thêm khối"/)
})

test('a block card shows its badges and one row per port', async () => {
  const data = { kind: 'approval', name: 'Duyệt 1', title: 'Duyệt', icon: '✓', hasInput: true, errors: 2, warnings: 1, personal: true, unresolved: 3,
    rows: [{ port: 'duyet', label: 'Duyệt', error: true }, { port: 'tu-choi', label: 'Từ chối', error: false }] }
  const html = await renderSfc('screens/canvas/BlockNode.vue', { id: 'a1', data })
  for (const l of ['2 lỗi', '1 cảnh báo', 'Có dữ liệu cá nhân', '3 tham chiếu chưa khớp']) assert.match(html, new RegExp(`aria-label="${l}"`))
  assert.match(html, /data-handleid="duyet"/)
  assert.match(html, /data-handleid="tu-choi"/)
  assert.match(html, /data-handleid="in"/)
})


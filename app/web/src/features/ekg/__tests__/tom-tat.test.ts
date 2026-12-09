// SPDX-License-Identifier: Apache-2.0
// The summary strip of the integration map page.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'

const F = 'features/ekg/TomTat.vue'
const open = [
  { id: 1, loai: 'xung-dot', state: 'cho', unit: 'kho', unitName: 'Kho vận', title: 'Dữ liệu lệch' },
  { id: 2, loai: 'xung-dot', state: 'cho', unit: 'kho', unitName: 'Kho vận', title: 'Dữ liệu lệch' },
  { id: 3, loai: 'nguon', state: 'cho', unit: '', unitName: null, title: 'Xác nhận nguồn' },
]
const sources = [
  { key: 'a', view: 'a', label: 'A', department: 'Kho', records: 200, linked: 150 },
  { key: 'b', view: 'b', label: 'B', department: 'Kho', records: 200, linked: 50 },
]
const budget = (rows: Array<{ donVi: string; tenDonVi: string; soGhi: number | null; doThi: number | null; khop: boolean }>, state = 'ok') =>
  ({ state, coLech: rows.some((r) => !r.khop), rows: rows.map((r) => ({ ...r, badge: r.khop ? 'Khớp' : 'Lệch' })) })

test('the level chips count the sources; unknown shows a dash, not zero', async () => {
  const html = await renderSfc(F, { tep: 1, tuDoc: 2, ghi: null })
  assert.match(html, /Mức 1 · Tải tệp · 1/)
  assert.match(html, /Mức 2 · Tự đọc · 2/)
  assert.match(html, /Mức 3 · Đọc và ghi · —/)
  assert.match(html, /Ba mức là gì\?/)
  assert.match(html, /id="info-muc"/)
  assert.match(html, /id="muc-ket-noi"/)
  assert.match(await renderSfc(F, { tep: 0, tuDoc: 0, ghi: 0 }), /Mức 3 · Đọc và ghi · 0/)
})

test('pending and linked cells: count, units, the link to the list, linked share with a bar', async () => {
  const html = await renderSfc(F, { tep: 0, tuDoc: 0, ghi: 0, open, sources })
  assert.match(html, /3 việc/)
  assert.match(html, /2 đơn vị/, 'Kho vận and the unassigned group')
  assert.match(html, /href="#viec-cho-xac-nhan"[^>]*>Xem danh sách/)
  assert.match(html, /200 \/ 400 · 50%/)
  const none = await renderSfc(F, { tep: 0, tuDoc: 0, ghi: 0, open: [], sources })
  assert.match(none, /Không có việc chờ/)
  assert.doesNotMatch(none, /Xem danh sách/)
})

test('a user without the map sees no pending and no linked cell, and dashes for the unknown levels', async () => {
  const html = await renderSfc(F, { tep: 2, tuDoc: null, ghi: null })
  assert.doesNotMatch(html, /Việc đang chờ|Bản ghi đã liên kết|Không có việc chờ/)
  assert.match(html, /Mức 1 · Tải tệp · 2/)
  assert.match(html, /Mức 2 · Tự đọc · —/)
})

test('budget: all units match shows the count and keeps the table closed; the cell is for the administrator only', async () => {
  const rows = [{ donVi: 'a', tenDonVi: 'Kho vận', soGhi: 5, doThi: 5, khop: true }, { donVi: 'b', tenDonVi: 'Mua hàng', soGhi: 1, doThi: 1, khop: true }]
  const html = await renderSfc(F, { tep: 0, tuDoc: 0, ghi: 0, nganSach: budget(rows) })
  assert.match(html, /2\/2 đơn vị khớp/)
  assert.match(html, /aria-expanded="false"[^>]*>Xem từng đơn vị/)
  assert.doesNotMatch(html, /Sổ ghi/)
  assert.doesNotMatch(await renderSfc(F, { tep: 0, tuDoc: 0, ghi: 0 }), /Đối soát ngân sách/)
})

test('budget: when some units differ the table starts open with the differing rows first', async () => {
  const rows = [{ donVi: 'a', tenDonVi: 'Kho vận', soGhi: 5, doThi: 5, khop: true }, { donVi: 'b', tenDonVi: 'Mua hàng', soGhi: 1, doThi: 9, khop: false }]
  const html = await renderSfc(F, { tep: 0, tuDoc: 0, ghi: 0, nganSach: budget(rows) })
  assert.match(html, /1\/2 lệch/)
  assert.match(html, /aria-expanded="true"/)
  assert.match(html, /Sổ ghi/)
  assert.ok(html.indexOf('Mua hàng') < html.indexOf('Kho vận'), 'the differing unit first')
})

test('budget: not synced and unreadable states say so without a table', async () => {
  const off = await renderSfc(F, { tep: 0, tuDoc: 0, ghi: 0, nganSach: budget([], 'loi') })
  assert.match(off, /Chưa đọc được số ngân sách/)
  const never = await renderSfc(F, { tep: 0, tuDoc: 0, ghi: 0, nganSach: { state: 'chua-dong-bo', coLech: false, rows: [{ donVi: 'a', tenDonVi: 'Kho vận', soGhi: 1, doThi: null, khop: false, badge: null }] } })
  assert.match(never, /chưa đồng bộ lần nào/)
})

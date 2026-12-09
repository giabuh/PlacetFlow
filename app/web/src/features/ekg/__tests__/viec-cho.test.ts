// SPDX-License-Identifier: Apache-2.0
// The pending-confirmations list: its pure helpers and the rendered rows.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { MAP } from './ban-do-fixtures.test.ts'
import { ageText, handlerOf, kindFilters, pendingSummary, viecRows, UNASSIGNED } from '../viec-cho.ts'

const NOW = Date.parse('2026-12-09T10:00:00Z')

test('age: today, then whole days, empty when unknown', () => {
  assert.equal(ageText('2026-12-09T01:00:00Z', NOW), 'Hôm nay')
  assert.equal(ageText('2026-12-06T09:00:00Z', NOW), '3 ngày')
  assert.equal(ageText('2026-12-08T09:00:00Z', NOW), '1 ngày')
  assert.equal(ageText(undefined, NOW), '')
  assert.equal(ageText('không phải ngày', NOW), '')
})

test('handler: the server name wins, else the unit head, else unassigned', () => {
  const o = { id: 1, loai: 'gop', state: 'mo', unit: 'kho', unitName: 'Kho vận', title: 'x' }
  assert.equal(handlerOf({ ...o, nguoiXuLy: 'Quản trị hệ thống' }), 'Quản trị hệ thống')
  assert.equal(handlerOf(o), 'Trưởng Kho vận')
  assert.equal(handlerOf({ ...o, unit: '', unitName: null }), UNASSIGNED)
})

test('kind filters count every item and list only the kinds present', () => {
  const f = kindFilters([{ loai: 'gop' }, { loai: 'gop' }, { loai: 'xung-dot' }])
  assert.deepEqual(f.map((x) => [x.label, x.count]), [['Tất cả', 3], ['Ghép nhà cung cấp', 2], ['Dữ liệu lệch', 1]])
  assert.deepEqual(kindFilters([]).map((x) => x.count), [0])
})

test('summary: unassigned items are one group', () => {
  assert.deepEqual(pendingSummary([{ unit: 'kho' }, { unit: 'kho' }, { unit: '' }, { unit: '' }, { unit: 'mh' }]), { count: 5, units: 3 })
  assert.deepEqual(pendingSummary([]), { count: 0, units: 0 })
})

test('summary: the system administrator is its own group, apart from unassigned items', () => {
  assert.deepEqual(pendingSummary([{ unit: '', nguoiXuLy: 'Quản trị hệ thống' }, { unit: '', nguoiXuLy: 'Chưa giao' }, { unit: '' }]), { count: 3, units: 2 })
  assert.deepEqual(pendingSummary([{ unit: 'kho', nguoiXuLy: 'Trưởng Kho vận' }, { unit: 'kho' }]), { count: 2, units: 2 })
})

test('rows filter by kind', () => {
  assert.deepEqual(viecRows(MAP.open, MAP.sources, 'xung-dot').map((r) => r.id), [6])
  assert.equal(viecRows(MAP.open, MAP.sources).length, 2)
})

test('the open items: source beside the owning unit, the waiting state, the generic title, the filters', async () => {
  const html = await renderSfc('features/ekg/ViecCho.vue', { map: MAP })
  assert.match(html, /id="viec-cho-xac-nhan"/)
  assert.match(html, /id="xung-dot-3"/)
  assert.match(html, /Tất cả[\s\S]*?>2</)
  assert.match(html, />Ghép nhà cung cấp</)
  assert.match(html, /Chưa có nguồn gốc/)
  assert.match(html, />Kho vận · Tài sản</, 'an open item names its source beside the owning unit')
  assert.match(html, />Chờ đồng bộ kiểm tra lại</)
  assert.match(html, /Xác nhận nhà cung cấp: “An Phat” \(Kho vận\)/)
  assert.match(html, />Trưởng Kho vận</)
  assert.match(html, />Chưa giao</)
  assert.doesNotMatch(html, /Đang chờ xử lý/, 'the state column is gone')
})

test('Mở việc only when the viewer may act, with the age and the handler', async () => {
  const open = [
    { ...MAP.open[0], taoLuc: new Date(Date.now() - 3 * 86_400_000 - 3_600_000).toISOString(), nguoiXuLy: 'Trưởng Kho vận', viecId: 't-9' },
    { ...MAP.open[1], taoLuc: new Date().toISOString() },
  ]
  const html = await renderSfc('features/ekg/ViecCho.vue', { map: { ...MAP, open } })
  assert.equal((html.match(/Mở việc<\/a>/g) ?? []).length, 1)
  assert.match(html, /href="#\/viec\/t-9"/)
  assert.match(html, />3 ngày</)
  assert.match(html, />Hôm nay</)
})

test('a conflict with a ticket shows its code and state, linked to the ticket', async () => {
  const open = [...MAP.open, { id: 8, loai: 'xung-dot', state: 'mo', unit: 'ktoan', unitName: 'Phòng Kế toán', title: 'Dữ liệu lệch: Số tài khoản', view: 'kt_doi_tuong',
    phieu: { id: 42, ma: 'PT-000042', trangThai: 'dang-ap-dung' } }]
  const html = await renderSfc('features/ekg/ViecCho.vue', { map: { ...MAP, open } })
  assert.match(html, /href="#\/lien-thong\?phieu=42"/)
  assert.match(html, /PT-000042 · Đang áp dụng/)
})

test('no open items says so', async () => {
  const html = await renderSfc('features/ekg/ViecCho.vue', { map: { sources: [], links: [], open: [], state: { syncedAt: null, error: null } } })
  assert.match(html, /Không có việc nào đang chờ\./)
})

// SPDX-License-Identifier: Apache-2.0
// The integration map and the registration form as plain data (spec 2, C9): states and their tones, per-source counts, the
// open items by owner, a layout whose blocks never overlap, and the form rules the BFF would otherwise refuse.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BLOCK, NO_OWNER, sourceState, linkedShare, openCounts, openTotal, openText, openRows, mapLayout, formOf, setKind, setMeaning, formGap } from '../ban-do.js'

const SOURCES = [
  { key: 'DataSource:kho_tai_san', view: 'kho_tai_san', label: 'Tài sản', department: 'Kho vận', unit: 'kho', records: 3, linked: 1 },
  { key: 'DataSource:kt_doi_tuong', view: 'kt_doi_tuong', label: 'Đối tượng', department: 'Phòng Kế toán', unit: 'ktoan', records: 4, linked: 4 },
  { key: 'DataSource:mh_ncc', view: 'mh_ncc', label: 'Nhà cung cấp', department: 'Phòng Mua hàng', unit: 'mh', records: 4, linked: 4 },
]
const OPEN = [
  { id: 6, loai: 'xung-dot', state: 'mo', unit: '', unitName: null, title: 'Dữ liệu lệch: Mã số thuế của Nhà cung cấp mẫu', view: null },
  { id: 5, loai: 'xung-dot', state: 'cho-kiem-tra', unit: 'ktoan', unitName: 'Phòng Kế toán', title: 'Dữ liệu lệch: Số tài khoản của Quảng cáo Ánh Dương (mẫu)', view: 'kt_doi_tuong' },
  { id: 4, loai: 'gop', state: 'mo', unit: 'kho', unitName: 'Kho vận', title: 'Xác nhận nhà cung cấp: “Thiet bi An Phat” (Kho vận)', view: 'kho_tai_san' },
  { id: 3, loai: 'gop', state: 'mo', unit: 'kho', unitName: 'Kho vận', title: 'Xác nhận nhà cung cấp: “An Phat” (Kho vận)', view: 'kho_tai_san' },
]

test('a registration is active, waiting on its head, or returned with a note', () => {
  assert.deepEqual(sourceState({ trang_thai: 'hoat-dong', returned: null }), { label: 'Đang hoạt động', tone: 'good' })
  assert.deepEqual(sourceState({ trang_thai: 'cho-xac-nhan', returned: null }), { label: 'Chờ xác nhận', tone: 'current' })
  assert.deepEqual(sourceState({ trang_thai: 'cho-xac-nhan', returned: { by: 'tp.kho', note: 'Thiếu cột', at: '2026-11-06T01:00:00Z' } }), { label: 'Bị trả lại', tone: 'wait' })
})

test('per source: the share linked and the open items by kind; a conflict no master settles counts for no source', () => {
  assert.equal(linkedShare(SOURCES[0]), 33)
  assert.equal(linkedShare({ records: 0, linked: 0 }), 0)
  const counts = openCounts(OPEN)
  assert.deepEqual(counts.get('kho_tai_san'), { gop: 2 })
  assert.deepEqual(counts.get('kt_doi_tuong'), { 'xung-dot': 1 })
  assert.equal(counts.has(null), false)
  assert.equal(openText(counts.get('kho_tai_san')), '2 ghép nhà cung cấp')
  assert.equal(openText({ nguon: 1, 'xung-dot': 2 }), '1 xác nhận nguồn · 2 dữ liệu lệch')
  assert.equal(openText(undefined), 'Không có')
  assert.equal(openTotal({ nguon: 1, 'xung-dot': 2 }), 3)
  assert.equal(openTotal(undefined), 0)
})

test('the open items by owner, then by id; a conflict with no master last, as "Chưa có nguồn gốc"', () => {
  assert.equal(NO_OWNER, 'Chưa có nguồn gốc')
  assert.deepEqual(openRows(OPEN).map((r) => [r.id, r.owner, r.kind]), [
    [3, 'Kho vận', 'Ghép nhà cung cấp'], [4, 'Kho vận', 'Ghép nhà cung cấp'], [5, 'Phòng Kế toán', 'Dữ liệu lệch'], [6, NO_OWNER, 'Dữ liệu lệch']])
})

test('the map: up to eight blocks inside the drawing and apart from each other; a labelled line per pair that shares entities', () => {
  const many = (n) => Array.from({ length: n }, (_, i) => ({ ...SOURCES[0], key: `DataSource:v${i}`, view: `v${i}` }))
  for (const n of [1, 2, 3, 5, 7, 8]) {
    const m = mapLayout(many(n), [])
    for (const b of m.blocks) {
      assert.ok(b.x - BLOCK.width / 2 >= 0 && b.x + BLOCK.width / 2 <= m.width && b.y - BLOCK.height / 2 >= 0 && b.y + BLOCK.height / 2 <= m.height, `${n}: ${b.view} inside`)
      for (const o of m.blocks) {
        if (o !== b) assert.ok(Math.abs(b.x - o.x) >= BLOCK.width || Math.abs(b.y - o.y) >= BLOCK.height, `${n}: ${b.view} / ${o.view} apart`)
      }
    }
  }
  assert.deepEqual(mapLayout([SOURCES[0]], []).blocks.map((b) => [b.x, b.y]), [[360, 220]], 'one source sits in the middle')
  const m = mapLayout(SOURCES, [{ a: 'DataSource:kho_tai_san', b: 'DataSource:mh_ncc', shared: 1 },
    { a: 'DataSource:kt_doi_tuong', b: 'DataSource:mh_ncc', shared: 3 }, { a: 'DataSource:khac', b: 'DataSource:mh_ncc', shared: 9 }])
  assert.deepEqual(m.lines.map((l) => [l.key, l.shared]), [['DataSource:kho_tai_san|DataSource:mh_ncc', 1], ['DataSource:kt_doi_tuong|DataSource:mh_ncc', 3]],
    'a link to a source not on the map is left out')
  const [line] = m.lines
  const [a, , b] = m.blocks
  assert.deepEqual([line.x1, line.y1, line.x2, line.y2, line.mx, line.my], [a.x, a.y, b.x, b.y, Math.round((a.x + b.x) / 2), Math.round((a.y + b.y) / 2)])
})

test('the form: from a proposal or a registered source; one meaning per column; the entity change drops the other kind', () => {
  const proposal = { thuc_the: 'Asset', khoa: 'ma_ts', khai_niem: { ten: 'Asset.name', ncc_ghi_tay: 'Asset.vendorName' }, don_vi: 'kho', ly_do: 'Theo tên cột', nguon: 'ai', shapes: {} }
  let form = formOf('kho_tai_san', proposal)
  assert.deepEqual(form, { view: 'kho_tai_san', thuc_the: 'Asset', khoa: 'ma_ts', khai_niem: { ten: 'Asset.name', ncc_ghi_tay: 'Asset.vendorName' },
    goc: [], don_vi: 'kho', nguon: 'ai', ly_do: 'Theo tên cột' }, 'exactly the body of POST /api/admin/lien-thong/nguon')
  form = setMeaning(form, 'het_bao_hanh', 'Asset.name')
  assert.deepEqual(form.khai_niem, { ncc_ghi_tay: 'Asset.vendorName', het_bao_hanh: 'Asset.name' }, 'a meaning moves to the column it is given to')
  form = setMeaning({ ...form, goc: ['Asset.vendorName'] }, 'ncc_ghi_tay', '')
  assert.deepEqual([form.khai_niem, form.goc], [{ het_bao_hanh: 'Asset.name' }, []], 'an emptied meaning loses its master tick')
  form = setKind({ ...form, khai_niem: { ten: 'Vendor.name', het_bao_hanh: 'Asset.name' }, goc: ['Vendor.name', 'Asset.name'] }, 'Asset')
  assert.deepEqual([form.thuc_the, form.khai_niem, form.goc], ['Asset', { het_bao_hanh: 'Asset.name' }, ['Asset.name']])
  const again = formOf('mh_ncc', { view: 'mh_ncc', thuc_the: 'Vendor', khoa: 'mst', khai_niem: { mst: 'Vendor.taxCode' }, goc: ['Vendor.taxCode'], don_vi: 'mh', trang_thai: 'cho-xac-nhan' })
  assert.deepEqual(again, { view: 'mh_ncc', thuc_the: 'Vendor', khoa: 'mst', khai_niem: { mst: 'Vendor.taxCode' }, goc: ['Vendor.taxCode'], don_vi: 'mh', nguon: 'quy-tac', ly_do: '' },
    'a registered source is sent again as it was, without its state')
  assert.deepEqual(formOf('', null), { view: '', thuc_the: '', khoa: '', khai_niem: {}, goc: [], don_vi: '', nguon: 'quy-tac', ly_do: '' })
})

test('what still stops the form, in the order of its fields', () => {
  const full = formOf('kho_tai_san', { thuc_the: 'Asset', khoa: 'ma_ts', khai_niem: {}, don_vi: 'kho' })
  assert.equal(formGap(full), '')
  assert.equal(formGap({ ...full, view: '' }), 'Hãy chọn nguồn')
  assert.equal(formGap({ ...full, thuc_the: '' }), 'Hãy chọn loại thực thể')
  assert.equal(formGap({ ...full, khoa: '' }), 'Hãy chọn cột khóa')
  assert.equal(formGap({ ...full, don_vi: '' }), 'Hãy chọn đơn vị sở hữu nguồn')
})

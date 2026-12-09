// SPDX-License-Identifier: Apache-2.0
// The integration map and the registration form as plain data (spec 2, C9): states and their tones, per-source counts, the
// open items by owner, a layout whose blocks never overlap, and the form rules the BFF would otherwise refuse.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CARD, LABEL, NO_OWNER, sourceRows, sourceState, linkedShare, openCounts, openTotal, openText, openRows, departmentLayout, isCsv, formOf, setKind, setMeaning, formGap } from '../ban-do.ts'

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
  assert.equal(counts.has(null as unknown as string), false)
  assert.equal(openText(counts.get('kho_tai_san')), '2 ghép nhà cung cấp')
  assert.equal(openText({ nguon: 1, 'xung-dot': 2 }), '1 xác nhận nguồn · 2 dữ liệu lệch')
  assert.equal(openText(undefined), 'Không có')
  assert.equal(openTotal({ nguon: 1, 'xung-dot': 2 }), 3)
  assert.equal(openTotal(undefined), 0)
})

test('the open items by owner (with the source name when known), then by id; a conflict with no master last, as "Chưa có nguồn gốc"', () => {
  assert.equal(NO_OWNER, 'Chưa có nguồn gốc')
  assert.deepEqual(openRows(OPEN).map((r) => [r.id, r.owner, r.kind]), [
    [3, 'Kho vận', 'Ghép nhà cung cấp'], [4, 'Kho vận', 'Ghép nhà cung cấp'], [5, 'Phòng Kế toán', 'Dữ liệu lệch'], [6, NO_OWNER, 'Dữ liệu lệch']])
  assert.deepEqual(openRows(OPEN, SOURCES).map((r) => [r.id, r.owner, r.kind]), [
    [3, 'Kho vận · Tài sản', 'Ghép nhà cung cấp'], [4, 'Kho vận · Tài sản', 'Ghép nhà cung cấp'],
    [5, 'Phòng Kế toán · Đối tượng', 'Dữ liệu lệch'], [6, NO_OWNER, 'Dữ liệu lệch']])
})

const LIVE = [
  { key: 'DataSource:kho_tai_san', view: 'kho_tai_san', label: 'Tài sản', department: 'Kho vận', records: 3, linked: 0 },
  { key: 'DataSource:kt_doi_tuong', view: 'kt_doi_tuong', label: 'Đối tượng thanh toán', department: 'Phòng Kế toán', records: 5, linked: 5 },
  { key: 'DataSource:kt_loai_chi', view: 'kt_loai_chi', label: 'Loại chi', department: 'Phòng Kế toán', records: 7, linked: 7 },
  { key: 'DataSource:mh_ncc', view: 'mh_ncc', label: 'Nhà cung cấp', department: 'Phòng Mua hàng', records: 7, linked: 7 },
  { key: 'DataSource:ns_lien_he', view: 'ns_lien_he', label: 'Liên hệ cá nhân', department: 'Phòng Nhân sự', records: 6, linked: 6 },
]
const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

test('the map by department: frames by name in three columns, the sources inside their frame, a CSV link marked', () => {
  const m = departmentLayout(LIVE, [])
  assert.deepEqual(m.frames.map((f) => f.department), ['Kho vận', 'Phòng Kế toán', 'Phòng Mua hàng', 'Phòng Nhân sự'])
  assert.deepEqual(m.cards.filter((c) => c.department === 'Phòng Kế toán').map((c) => c.label), ['Đối tượng thanh toán', 'Loại chi'])
  const [kho, ketoan, , nhansu] = m.frames
  assert.ok(ketoan.h > kho.h, 'two sources make a taller frame')
  assert.equal(nhansu.x, kho.x, 'the fourth department starts the second row')
  assert.ok(nhansu.y > kho.y + ketoan.h, 'a row is as tall as its tallest frame')
  for (const c of m.cards) {
    const f = m.frames.find((x) => x.department === c.department)!
    assert.ok(c.x >= f.x && c.x + c.w <= f.x + f.w && c.y >= f.y && c.y + c.h <= f.y + f.h, `${c.view} inside its frame`)
    assert.deepEqual([c.w, c.h], [CARD.width, CARD.height])
  }
  assert.equal(isCsv('ngoai_doi_xe'), true)
  assert.equal(isCsv('mh_ncc'), false)
  assert.equal(departmentLayout([{ ...LIVE[0], key: 'DataSource:ngoai_doi_xe', view: 'ngoai_doi_xe' }], []).cards[0].csv, true)
  assert.equal(m.cards[0].csv, false)
  assert.deepEqual(departmentLayout([], []), { width: 0, height: 0, frames: [], cards: [], lines: [] })
})

test('the map by department: twenty sources in twelve departments, no card or frame on another, all inside the drawing', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ key: `DataSource:v${i}`, view: `v${i}`, label: `Nguồn ${String(i).padStart(2, '0')}`,
    department: `Phòng ${String(i % 12).padStart(2, '0')}`, records: 1, linked: 0 }))
  const m = departmentLayout(many, [])
  assert.equal(m.frames.length, 12)
  assert.equal(m.cards.length, 20)
  for (const list of [m.cards, m.frames]) {
    for (const a of list) {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= m.width && a.y + a.h <= m.height, 'inside the drawing')
      for (const b of list) if (a !== b) assert.ok(!overlap(a, b), 'apart')
    }
  }
})

test('the map by department: an S between columns from edge to edge, a loop on the right within a column, unknown sources left out', () => {
  const links = [{ a: 'DataSource:kt_doi_tuong', b: 'DataSource:mh_ncc', shared: 5 }, { a: 'DataSource:kho_tai_san', b: 'DataSource:ns_lien_he', shared: 2 },
    { a: 'DataSource:khac', b: 'DataSource:mh_ncc', shared: 9 }]
  const m = departmentLayout(LIVE, links)
  assert.deepEqual(m.lines.map((l) => [l.key, l.a, l.b, l.shared]), [
    ['DataSource:kt_doi_tuong|DataSource:mh_ncc', 'DataSource:kt_doi_tuong', 'DataSource:mh_ncc', 5],
    ['DataSource:kho_tai_san|DataSource:ns_lien_he', 'DataSource:kho_tai_san', 'DataSource:ns_lien_he', 2]])
  const card = (key: string) => m.cards.find((c) => c.key === key)!
  const kt = card('DataSource:kt_doi_tuong')
  const mh = card('DataSource:mh_ncc')
  assert.ok(m.lines[0].d.startsWith(`M${kt.x + kt.w} ${kt.y + kt.h / 2} C`), 'from the right edge of the left card')
  assert.ok(m.lines[0].d.endsWith(` ${mh.x} ${mh.y + mh.h / 2}`), 'to the left edge of the right card')
  const kho = card('DataSource:kho_tai_san')
  assert.ok(m.lines[1].d.startsWith(`M${kho.x + kho.w} ${kho.y + kho.h / 2} C`), 'Kho and Nhân sự share a column: a loop from the right edge')
  assert.equal(m.lines[1].mx, kho.x + kho.w + 51)
})

const labelRect = (l: { mx: number; my: number }) => ({ x: l.mx - LABEL.width / 2, y: l.my - LABEL.height / 2, w: LABEL.width, h: LABEL.height })

test('the map by department: a label never lands on a card, a frame, another label or outside the drawing; a column 1 to 3 line runs above the frames', () => {
  const depts = ['A', 'B', 'C', 'D', 'E', 'F', 'G']
  const many = depts.flatMap((dep, i) => [0, 1, 2].slice(0, 1 + (i % 3)).map((n) => ({ key: `DataSource:${dep}${n}`, view: `${dep}${n}`,
    label: `Nguồn ${dep}${n}`, department: `Phòng ${dep}`, records: 1, linked: 0 })))
  const keys = many.map((s) => s.key)
  const links = keys.flatMap((a, i) => keys.slice(i + 1).filter((_, j) => (i + j) % 3 === 0).map((b) => ({ a, b, shared: 1 + i })))
  for (const [sources, ls] of [[many, links], [LIVE, [{ a: 'DataSource:kho_tai_san', b: 'DataSource:mh_ncc', shared: 2 }, { a: 'DataSource:kho_tai_san', b: 'DataSource:ns_lien_he', shared: 1 },
    { a: 'DataSource:kt_doi_tuong', b: 'DataSource:kt_loai_chi', shared: 4 }, { a: 'DataSource:kt_doi_tuong', b: 'DataSource:mh_ncc', shared: 5 }]]] as const) {
    const m = departmentLayout([...sources], [...ls])
    assert.ok(m.lines.length >= 4)
    const rects = m.lines.map(labelRect)
    rects.forEach((r, i) => {
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= m.width && r.y + r.h <= m.height, 'inside the drawing')
      for (const o of [...m.cards, ...m.frames]) assert.ok(!overlap(r, o), `label ${i} clear of blocks`)
      rects.forEach((q, j) => { if (i !== j) assert.ok(!overlap(r, q), `labels ${i} and ${j} apart`) })
    })
  }
  const three = departmentLayout(LIVE.slice(0, 4), [{ a: 'DataSource:kho_tai_san', b: 'DataSource:mh_ncc', shared: 2 }])
  const top = Math.min(...three.frames.map((f) => f.y))
  assert.ok(three.lines[0].my + LABEL.height / 2 <= top, 'the label of a line over the middle column sits above all frames')
  assert.ok(Number(three.lines[0].d.match(/L[\d.]+ ([\d.]+) L[\d.]+ \1 /)?.[1]) < top, 'and so does its run')
})

test('the merged table rows: by department then name, the share linked, what waits, and the sources it shares with (most first)', () => {
  const rows = sourceRows({ sources: SOURCES, links: [{ a: SOURCES[0].key, b: SOURCES[2].key, shared: 1 }, { a: SOURCES[1].key, b: SOURCES[2].key, shared: 3 }], open: OPEN })
  assert.deepEqual(rows.map((r) => r.label), ['Tài sản', 'Đối tượng', 'Nhà cung cấp'])
  assert.deepEqual(rows.map((r) => [r.share, r.pending, r.open]), [[33, 2, '2 ghép nhà cung cấp'], [100, 1, '1 dữ liệu lệch'], [100, 0, 'Không có']])
  assert.deepEqual(rows[2].sharedWith, [{ key: SOURCES[1].key, label: 'Đối tượng', shared: 3 }, { key: SOURCES[0].key, label: 'Tài sản', shared: 1 }])
  assert.deepEqual(rows[0].sharedWith, [{ key: SOURCES[2].key, label: 'Nhà cung cấp', shared: 1 }])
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

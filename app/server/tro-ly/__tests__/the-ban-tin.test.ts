// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { theOf } from '../the-ban-tin.ts'
import type { BulletinItem } from '../types.ts'

const item = (code: string, level: string, facts: Record<string, unknown>, extra: Partial<BulletinItem> = {}): BulletinItem => ({ key: `${code}:1`, code, level, units: [], leadersOnly: false, text: 'câu dài', facts,
  path: [{ fact: 'căn cứ' }], link: { route: 'operations', query: {} }, ...extra })
const LEADER = { leader: true, heads: [] }
const HEAD = { leader: false, heads: ['kho'] }
// Words only: separators like "-" and "·" are not counted.
const words = (s: string) => s.trim().split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length

test('overdue: the count, who to nudge, and hand-over for leaders only', () => {
  const i = item('overdue', 'cao', { count: 3, process: 'Mua sắm', step: 'Trưởng phòng duyệt', processKey: 'mua-sam', stepKey: 'tp-duyet', days: 9 })
  const t = theOf(i, LEADER)
  assert.deepEqual([t.so, t.nhanSo, t.muc], [3, 'hồ sơ quá hạn', 'chan'])
  assert.equal(t.ketLuan, 'Trưởng phòng duyệt · Mua sắm đang kẹt 9 ngày')
  assert.deepEqual(t.nut.map((n) => n.ma), ['nhac', 'giao-tam', 'xem'])
  assert.deepEqual(theOf(i, HEAD).nut.map((n) => n.ma), ['nhac', 'xem'])
})

test('budget running out, a data conflict, a shared contact, an asset ending', () => {
  const b = theOf(item('budgetRunOut', 'cao', { unitName: 'Phòng Marketing', daysLeft: 20, left: 100e6 }, { link: { route: 'overview', query: { 'dinh-muc': 'mkt' } } }), LEADER)
  assert.deepEqual([b.so, b.nhanSo, b.ketLuan], [20, 'ngày nữa hết ngân sách', 'Phòng Marketing hết ngân sách trước cuối năm'])
  assert.deepEqual(b.nut.map((n) => n.ma), ['hoi', 'xem'])
  assert.match(b.nut[0].cau!, /Phòng Marketing/)
  const d = theOf(item('dataConflict', 'trung-binh', { concept: 'Số tài khoản', vendor: 'Ánh Dương', days: 0 }), LEADER)
  assert.deepEqual([d.so, d.nhanSo, d.muc, d.ketLuan], ['Mới', 'phát hiện hôm nay', 'luu-y', 'Số tài khoản Ánh Dương lệch giữa hai phòng'])
  const dSame = theOf(item('dataConflict', 'trung-binh', { concept: 'Số tài khoản', vendor: 'Hòa Bình', days: 0, sameDepartment: true }), LEADER)
  assert.equal(dSame.ketLuan, 'Số tài khoản Hòa Bình lệch giữa hai nguồn')
  const s = theOf(item('sharedContact', 'cao', { vendor: 'Ánh Dương' }, { leadersOnly: true }), LEADER)
  assert.deepEqual(s.nut.map((n) => n.ma), ['da-kiem-tra', 'xem'])
  const w = theOf(item('warrantySoon', 'trung-binh', { name: 'Bản quyền thiết kế', days: 18 }), LEADER)
  assert.deepEqual([w.so, w.nhanSo, w.ketLuan], [18, 'ngày nữa hết hạn', 'Bản quyền thiết kế sắp hết hạn'])
})

test('long names are cut so a verdict stays at most 12 words; the full sentence stays as the detail', () => {
  const long = 'Công ty trách nhiệm hữu hạn thương mại dịch vụ quảng cáo truyền thông Ánh Dương Việt Nam'
  for (const i of [item('sharedContact', 'cao', { vendor: long }), item('dataConflict', 'cao', { concept: 'Số tài khoản', vendor: long, days: 3 }),
    item('warrantySoon', 'trung-binh', { name: long, days: 2 }), item('budgetRunOut', 'cao', { unitName: long, daysLeft: 2, left: 1 }),
    item('overdue', 'trung-binh', { count: 1, process: long, step: long, processKey: 'k', stepKey: 's', days: 3 })]) {
    const t = theOf(i, LEADER)
    assert.ok(words(t.ketLuan) <= 12, `${i.code}: ${t.ketLuan}`)
    assert.equal(t.chiTiet, 'câu dài')
    assert.deepEqual(t.canCu, [{ fact: 'căn cứ' }])
  }
})

test('an unknown kind still makes a card from its sentence', () => {
  const t = theOf(item('moi', 'thap', {}), LEADER)
  assert.equal(t.muc, 'ok')
  assert.deepEqual(t.nut.map((n) => n.ma), ['xem'])
})

test('a unit name with a dash is kept whole when it fits, and a cut never ends on the dash', () => {
  const b = (unitName: string) => theOf(item('budgetRunOut', 'cao', { unitName, daysLeft: 9, left: 1 }), LEADER).ketLuan
  assert.equal(b('Phòng Hành chính - Tổng hợp'), 'Phòng Hành chính - Tổng hợp hết ngân sách trước cuối năm')
  assert.equal(b('Phòng Hành chính - Tổng hợp và Quản trị'), 'Phòng Hành chính - Tổng hợp và… hết ngân sách trước cuối năm')
  const s = theOf(item('sharedContact', 'cao', { vendor: 'Công ty In - Mẫu Việt Nam' }), LEADER).ketLuan
  assert.equal(s, 'Công ty In - Mẫu Việt… trùng liên hệ với nội bộ')
  const d = theOf(item('sharedContact', 'cao', { vendor: 'Công ty In Mẫu Việt - Nam' }), LEADER).ketLuan
  assert.equal(d, 'Công ty In Mẫu Việt… trùng liên hệ với nội bộ')
})

test('a note in brackets is left to the detail', () => {
  const w = theOf(item('warrantySoon', 'trung-binh', { name: 'Bản quyền phần mềm thiết kế (12 tháng, 3 máy)', days: 15 }), LEADER)
  assert.equal(w.ketLuan, 'Bản quyền phần mềm thiết kế sắp hết hạn')
})

test('a stale file and an unregistered file: one number, a short verdict, and the button that opens the upload', () => {
  const stale = theOf(item('staleFile', 'trung-binh', { ten: 'Danh sách xe', days: 40 }, { link: { route: 'lienThong', query: { muc: 'cua-toi', nguon: 'xe' } } }), HEAD)
  assert.deepEqual([stale.so, stale.nhanSo, stale.ketLuan, stale.nut.map((n) => n.nhan)], [40, 'ngày chưa cập nhật', 'Danh sách xe cần tải bản mới', ['Tải bản mới']])
  const unregistered = theOf(item('fileUnregistered', 'trung-binh', { ten: 'Tài sản kho phụ' }, { link: { route: 'lienThong', query: {} } }), HEAD)
  assert.deepEqual([unregistered.ketLuan, unregistered.nut.map((n) => n.nhan)], ['Tài sản kho phụ chưa dùng làm căn cứ', ['Đăng ký nguồn']])
})

test('tickets: one never sent, one late, one refused: the number, a short verdict and the button to the ticket', () => {
  const link = { route: 'lienThong', query: { phieu: '4' } }
  const late = theOf(item('phieuQuaHan', 'trung-binh', { ma: 'PT-000004', nguon: 'Nhà cung cấp', days: 9 }, { link }), HEAD)
  assert.deepEqual([late.so, late.nhanSo, late.ketLuan], [9, 'ngày chưa khớp', 'PT-000004 · Nhà cung cấp chưa cập nhật'])
  assert.deepEqual(late.nut.map((n) => n.nhan), ['Xem phiếu'])
  const failed = theOf(item('phieuGuiLoi', 'cao', { ma: 'PT-000003', nguon: 'Nhà cung cấp' }, { link }), LEADER)
  assert.deepEqual([failed.so, failed.nhanSo, failed.muc], [1, 'phiếu gửi lỗi', 'chan'])
  const refused = theOf(item('phieuTuChoi', 'trung-binh', { ma: 'PT-000006', phongBan: 'Phòng Kế toán' }, { link }), HEAD)
  assert.equal(refused.ketLuan, 'Phòng Kế toán giữ giá trị của mình')
  assert.ok(words(refused.ketLuan) <= 12)
  const softwareRefused = theOf(item('phieuKhongApDung', 'trung-binh', { ma: 'PT-000008', phongBan: 'Phòng Mua hàng', nguon: 'Nhà cung cấp' }, { link }), HEAD)
  assert.deepEqual([softwareRefused.so, softwareRefused.nhanSo, softwareRefused.muc], [1, 'phiếu không áp dụng', 'luu-y'])
  assert.equal(softwareRefused.ketLuan, 'Phòng Mua hàng không áp dụng PT-000008')
  assert.deepEqual(softwareRefused.nut.map((n) => n.nhan), ['Xem phiếu'])
  assert.ok(words(softwareRefused.ketLuan) <= 12)
})

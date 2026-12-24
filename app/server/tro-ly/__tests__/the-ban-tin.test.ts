// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { theOf } from '../the-ban-tin.ts'
import type { BulletinItem } from '../types.ts'

const item = (code: string, level: string, facts: Record<string, unknown>, extra: Partial<BulletinItem> = {}): BulletinItem => ({ key: `${code}:1`, code, level, units: [], leadersOnly: false, text: 'câu dài', facts,
  path: [{ fact: 'căn cứ' }], link: { route: 'operations', query: {} }, ...extra })
const LEADER = { leader: true, heads: [] }
const HEAD = { leader: false, heads: ['kho'] }
const ALL = { cuaToi: 0, nhac: true, giaoTam: true }

test('late reviews: a sentence, a reminder, a hand-over for leaders only, and the list where the reader may open it', () => {
  const i = item('overdue', 'cao', { count: 3, process: 'Mua sắm', step: 'Trưởng phòng duyệt', processKey: 'mua-sam', stepKey: 'tp-duyet', days: 9 })
  const t = theOf(i, LEADER, ALL)
  assert.deepEqual([t.so, t.nhanSo, t.muc], [3, 'hồ sơ quá hạn', 'chan'])
  assert.equal(t.ketLuan, '3 hồ sơ Mua sắm chờ ở bước Trưởng phòng duyệt, lâu nhất 9 ngày')
  assert.deepEqual(t.nut.map((n) => n.ma), ['nhac', 'giao-tam', 'xem'])
  assert.deepEqual(theOf(i, HEAD, ALL).nut.map((n) => n.ma), ['nhac'])
  assert.deepEqual(theOf(i, HEAD).nut, [], 'nothing is offered while it is not known to work')
})

test('late reviews that wait for the reader say so and lead to them; some of many keep the sentence about the step', () => {
  const i = item('overdue', 'cao', { count: 3, process: 'Mua sắm', step: 'Trưởng phòng duyệt', processKey: 'mua-sam', stepKey: 'tp-duyet', days: 9 })
  const mine = theOf(i, HEAD, { cuaToi: 3, nhac: false, giaoTam: false })
  assert.equal(mine.ketLuan, '3 hồ sơ Mua sắm chờ bạn xử lý, lâu nhất 9 ngày')
  assert.deepEqual(mine.nut, [{ ma: 'xu-ly', nhan: 'Xử lý', link: { route: 'tasks', query: { 'quy-trinh': 'mua-sam', buoc: 'tp-duyet', han: 'qua' } } }], 'as many as the sentence says')
  const some = theOf(i, LEADER, { ...ALL, cuaToi: 1 })
  assert.match(some.ketLuan, /chờ ở bước/)
  assert.deepEqual(some.nut.map((n) => n.ma), ['xu-ly', 'nhac', 'giao-tam', 'xem'])
  const keyless = theOf({ ...i, facts: { ...i.facts, processKey: '00000000-0000-1000-8000-000000000001' } }, HEAD, { ...ALL, cuaToi: 3 })
  assert.deepEqual(keyless.nut[0].link, { route: 'tasks', query: { han: 'qua' } })
})

test('budget running out, a data conflict, a shared contact', () => {
  const link = { route: 'overview', query: { 'dinh-muc': 'mkt' } }
  const budget = item('budgetRunOut', 'cao', { unitName: 'Phòng Marketing', daysLeft: 20, left: 100e6 }, { link })
  const b = theOf(budget, LEADER)
  assert.deepEqual([b.so, b.nhanSo, b.ketLuan], [20, 'ngày nữa hết ngân sách', 'Ngân sách Phòng Marketing sẽ hết sau khoảng 20 ngày'])
  assert.deepEqual(b.nut.map((n) => n.ma), ['xem', 'hoi'])
  assert.match(b.nut[1].cau!, /Phòng Marketing/)
  assert.deepEqual(theOf(budget, HEAD).nut.map((n) => n.ma), ['hoi'], 'only the leaders have the budgets on their overview')
  const about = { path: [{ node: 'Vendor:mst:1', label: 'Ánh Dương' }] }
  const d = theOf(item('dataConflict', 'trung-binh', { concept: 'Số tài khoản', vendor: 'Ánh Dương', days: 0 }, about), LEADER)
  assert.deepEqual([d.so, d.nhanSo, d.muc, d.ketLuan], ['Mới', 'phát hiện hôm nay', 'luu-y', 'Số tài khoản của Ánh Dương ghi khác nhau ở hai phòng'])
  const same = theOf(item('dataConflict', 'trung-binh', { concept: 'Số tài khoản', vendor: 'Hòa Bình', days: 0, sameDepartment: true }), LEADER)
  assert.equal(same.ketLuan, 'Số tài khoản của Hòa Bình ghi khác nhau ở hai nguồn dữ liệu')
  const s = theOf(item('sharedContact', 'cao', { vendor: 'Ánh Dương', via: 'số điện thoại' }, { leadersOnly: true, ...about }), LEADER)
  assert.equal(s.ketLuan, 'Ánh Dương trùng số điện thoại với hồ sơ nhân sự')
  assert.deepEqual(s.nut.map((n) => n.ma), ['xem', 'da-kiem-tra'], 'the first button opens the matter, it does not close it')
  assert.deepEqual([d.nhom, s.nhom, same.nhom], ['Vendor:mst:1', 'Vendor:mst:1', undefined], 'items about one supplier can be one row')
})

test('an asset ending: leaders open it, a head who cannot is offered a request instead', () => {
  const i = item('warrantySoon', 'trung-binh', { name: 'Bản quyền thiết kế', days: 18 }, { link: { route: 'banSao', query: { nut: 'Record:1' } } })
  const w = theOf(i, LEADER)
  assert.deepEqual([w.so, w.nhanSo, w.ketLuan], [18, 'ngày nữa hết hạn', 'Bản quyền thiết kế sẽ hết hạn sau 18 ngày'])
  assert.deepEqual(w.nut.map((n) => n.link), [i.link])
  assert.deepEqual(theOf(i, HEAD).nut.map((n) => [n.nhan, n.link?.route]), [['Tạo đề nghị', 'catalog']])
  assert.equal(theOf({ ...i, facts: { name: 'Bản quyền', days: 0 } }, LEADER).ketLuan, 'Bản quyền hết hạn hôm nay')
})

test('an unknown kind still makes a row from its sentence', () => {
  const t = theOf(item('moi', 'thap', {}), LEADER)
  assert.deepEqual([t.muc, t.ketLuan], ['ok', 'câu dài'])
  assert.deepEqual(t.nut.map((n) => n.ma), ['xem'])
})

test('a stale file and an unregistered file', () => {
  const stale = theOf(item('staleFile', 'trung-binh', { ten: 'Danh sách xe', days: 40 }, { link: { route: 'lienThong', query: { muc: 'cua-toi', nguon: 'xe' } } }), HEAD)
  assert.deepEqual([stale.so, stale.nhanSo, stale.ketLuan, stale.nut.map((n) => n.nhan)], [40, 'ngày chưa cập nhật', 'Tệp Danh sách xe đã 40 ngày chưa cập nhật', ['Tải bản mới']])
  const unregistered = theOf(item('fileUnregistered', 'trung-binh', { ten: 'Tài sản kho phụ' }, { link: { route: 'lienThong', query: {} } }), HEAD)
  assert.deepEqual([unregistered.ketLuan, unregistered.nut.map((n) => n.nhan)], ['Tệp Tài sản kho phụ đã tải lên nhưng chưa dùng được', ['Xem tệp']])
})

test('data change tickets: no code in the sentence, one button to the ticket', () => {
  const link = { route: 'lienThong', query: { phieu: '4' } }
  const of = (code: string, level: string, facts: Record<string, unknown>) => theOf(item(code, level, facts, { link }), HEAD)
  const rows = [of('phieuQuaHan', 'trung-binh', { ma: 'PT-000004', nguon: 'Nhà cung cấp', days: 9 }), of('phieuGuiLoi', 'cao', { ma: 'PT-000003', nguon: 'Nhà cung cấp' }),
    of('phieuTuChoi', 'trung-binh', { ma: 'PT-000006', phongBan: 'Phòng Kế toán' }), of('phieuKhongApDung', 'trung-binh', { ma: 'PT-000008', phongBan: 'Phòng Mua hàng', nguon: 'Nhà cung cấp' })]
  assert.deepEqual(rows.map((r) => r.ketLuan), ['Yêu cầu sửa dữ liệu Nhà cung cấp đã 9 ngày chưa xong', 'Chưa gửi được yêu cầu sửa dữ liệu tới Nhà cung cấp',
    'Phòng Kế toán không đồng ý sửa dữ liệu của mình', 'Phần mềm của Phòng Mua hàng không nhận yêu cầu sửa dữ liệu'])
  for (const r of rows) assert.deepEqual(r.nut, [{ ma: 'xem', nhan: 'Xem yêu cầu', link }])
})

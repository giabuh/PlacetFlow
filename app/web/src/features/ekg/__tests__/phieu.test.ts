// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STATE, stateOf, changeLines, levelCount, readCount, LEVEL, rowOf, actorOf, ticketSteps, nextActor, isOpen } from '../phieu.ts'

test('a ticket reads its state in words, late wins over waiting, and each column as old → new', () => {
  assert.deepEqual(stateOf({ trangThai: 'dang-ap-dung', quaHan: false }), STATE['dang-ap-dung'])
  assert.deepEqual(stateOf({ trangThai: 'cho-xac-nhan', quaHan: true }), { label: 'Quá hạn', tone: 'bad' })
  assert.deepEqual(stateOf({ trangThai: 'da-khop' }), { label: 'Đã khớp', tone: 'good' })
  assert.deepEqual(stateOf({ trangThai: 'la' }), { label: 'la', tone: 'neutral' })
  assert.deepEqual(changeLines({ thaoTac: 'sua', truong: [{ nhan: 'Số tài khoản', cu: '1', moi: '2' }, { nhan: 'Tên', cu: null, moi: 'An' }] }), ['Số tài khoản: 1 → 2', 'Tên: An'])
  assert.equal(rowOf({ ['kh' + 'oa']: { cot: 'ma_so_thue', nhan: 'Mã số thuế', giaTri: '0312' } } as Parameters<typeof rowOf>[0]), 'Mã số thuế = 0312')
  assert.equal(rowOf({ ['kh' + 'oa']: { cot: 'ma_so_thue', giaTri: '0312' } } as Parameters<typeof rowOf>[0]), 'ma_so_thue = 0312')
  assert.equal(actorOf('he-thong'), 'Hệ thống')
  assert.equal(actorOf('placetflow-bff'), 'Hệ thống')
  assert.equal(actorOf('tp.mh'), 'tp.mh')
  assert.deepEqual(changeLines({ thaoTac: 'them', truong: [{ nhan: 'Tên', cu: null, moi: 'An Phát' }] }), ['Tên: An Phát'])
})

test('mức 3 counts the sources that have a receive address; each level has its words', () => {
  assert.equal(levelCount([{ muc: 'ghi' }, { muc: 'tu-doc' }, { muc: 'ghi' }], 'ghi'), 2)
  assert.equal(levelCount([], 'ghi'), 0)
  assert.deepEqual(Object.keys(LEVEL), ['tep', 'tu-doc', 'ghi'])
})

test('mức 2 counts each read source once and leaves out the ones at mức 3', () => {
  const tickets = [{ view: 'ngoai_ncc', muc: 'ghi' }, { view: 'mh_ncc', muc: 'tu-doc' }]
  assert.equal(readCount(['mh_ncc', 'kt_doi_tuong', 'ngoai_ncc', 'mh_ncc'], tickets), 2)
  assert.equal(readCount(['mh_ncc'], []), 1)
})

const at = '2026-11-03T02:00:00.000Z'
const j = (...s: Array<[string, string, string?]>) => s.map(([trangThai, boi, ghiChu]) => ({ trangThai, boi, ghiChu: ghiChu ?? null }))
const states = (p: Parameters<typeof ticketSteps>[0]) => ticketSteps(p).map((s) => s.state)

test('ticketSteps: every state', () => {
  assert.deepEqual(states({ trangThai: 'cho-xac-nhan', nhatKy: j(['cho-xac-nhan', 'he-thong']) }), ['done', 'current', 'todo', 'todo'])
  assert.deepEqual(states({ trangThai: 'dang-ap-dung', nhatKy: j(['cho-xac-nhan', 'he-thong'], ['dang-ap-dung', 'tp.mh']) }), ['done', 'done', 'current', 'todo'])
  assert.deepEqual(states({ trangThai: 'da-gui', nhatKy: j(['cho-xac-nhan', 'he-thong'], ['dang-ap-dung', 'tp.mh'], ['da-gui', 'he-thong']) }), ['done', 'done', 'current', 'todo'])
  assert.deepEqual(states({ trangThai: 'gui-loi', nhatKy: j(['cho-xac-nhan', 'he-thong'], ['dang-ap-dung', 'tp.mh'], ['gui-loi', 'he-thong']) }), ['done', 'done', 'bad', 'todo'])
  assert.deepEqual(states({ trangThai: 'da-khop', nhatKy: j(['cho-xac-nhan', 'he-thong'], ['dang-ap-dung', 'tp.mh'], ['da-khop', 'he-thong']) }), ['done', 'done', 'done', 'done'])
  assert.equal(ticketSteps({ trangThai: 'dang-ap-dung', nhatKy: j(['dang-ap-dung', 'tp.mh']) })[1].title, 'Trưởng phòng xác nhận: xong')
})

test('ticketSteps: áp ngay shows step 2 done as "Tự xác nhận"', () => {
  const steps = ticketSteps({ trangThai: 'dang-ap-dung', nhatKy: j(['cho-xac-nhan', 'he-thong'], ['dang-ap-dung', 'he-thong']) })
  assert.deepEqual(steps.map((s) => s.state), ['done', 'done', 'current', 'todo'])
  assert.match(steps[1].title, /Tự xác nhận/)
})

test('ticketSteps: a refusal stops at 2 when refused while waiting and at 3 when the department software refused', () => {
  assert.deepEqual(states({ trangThai: 'tu-choi', nhatKy: j(['cho-xac-nhan', 'he-thong'], ['tu-choi', 'tp.mh', 'sai']) }), ['done', 'stopped', 'todo', 'todo'])
  const late = ticketSteps({ trangThai: 'tu-choi', nhatKy: j(['cho-xac-nhan', 'he-thong'], ['dang-ap-dung', 'tp.mh'], ['tu-choi', 'he-thong']) })
  assert.deepEqual(late.map((s) => s.state), ['done', 'done', 'stopped', 'todo'])
  assert.match(late[2].title, /dừng/)
})

test('nextActor: who acts next for each state, level and refusal', () => {
  const base = { phongBan: 'Phòng Mua hàng', nhatKy: j(['cho-xac-nhan', 'he-thong']) }
  assert.equal(nextActor({ ...base, trangThai: 'cho-xac-nhan', muc: 'ghi' }), 'Chờ trưởng Phòng Mua hàng')
  assert.equal(nextActor({ ...base, trangThai: 'dang-ap-dung', muc: 'tep' }), 'Sửa trong tệp rồi tải bản mới')
  assert.equal(nextActor({ ...base, trangThai: 'dang-ap-dung', muc: 'ghi' }), 'Đang gửi tới phần mềm của phòng')
  assert.equal(nextActor({ ...base, trangThai: 'dang-ap-dung', muc: 'tu-doc' }), 'Phòng Mua hàng sửa trong phần mềm của phòng')
  assert.equal(nextActor({ ...base, trangThai: 'da-gui', muc: 'ghi' }), 'Phần mềm của phòng đã nhận, chờ đọc lại')
  assert.equal(nextActor({ ...base, trangThai: 'gui-loi', muc: 'ghi', guiLoi: 'HTTP 500' }), 'Gửi lỗi: HTTP 500')
  assert.match(nextActor({ ...base, trangThai: 'da-khop', khopLuc: at }), /^Đã thấy giá trị mới lúc /)
  assert.equal(nextActor({ ...base, trangThai: 'tu-choi', nhatKy: j(['tu-choi', 'tp.mh', 'Sai số']) }), 'tp.mh: “Sai số”')
  assert.equal(nextActor({ ...base, trangThai: 'tu-choi', nhatKy: j(['tu-choi', 'he-thong']), loiNhan: 'Trùng mã' }), 'Hệ thống: “Trùng mã”')
  assert.equal(nextActor({ ...base, trangThai: 'tu-choi', nhatKy: j(['tu-choi', 'tp.mh']) }), 'Bị từ chối bởi tp.mh')
})

test('open vs closed: gui-loi is still open, da-khop and tu-choi are closed', () => {
  assert.deepEqual(['cho-xac-nhan', 'dang-ap-dung', 'da-gui', 'gui-loi', 'da-khop', 'tu-choi'].map((s) => isOpen({ trangThai: s })), [true, true, true, true, false, false])
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apiError } from '../../../core/api-error.ts'
import { cauNgoaiGio, chanLaySo, chuanHoa, demSo, giaTriGui, kiemTatCa, loiTruong, tinhTrang, tuChoi } from '../bieu-mau.ts'
import type { TruongCongKhai } from '../../../../../server/dich-vu/types.ts'

const CCCD: TruongCongKhai = { id: 'cccd', ten: 'Số căn cước công dân', kieu: 'string', batBuoc: true, goiY: '12 số trên thẻ căn cước', caNhan: { kind: 'cccd', chars: 'digits', min: 12, max: 12 } }
const TEN: TruongCongKhai = { id: 'hoTen', ten: 'Họ và tên', kieu: 'string', batBuoc: true, caNhan: {} }
const VIEC: TruongCongKhai = { id: 'viec', ten: 'Việc cần làm', kieu: 'enum', batBuoc: true, giaTri: [{ id: 'khai-sinh', ten: 'Khai sinh' }, { id: 'ket-hon', ten: 'Kết hôn' }] }
const GHI: TruongCongKhai = { id: 'ghiChu', ten: 'Ghi chú', kieu: 'string', batBuoc: false }
const TUOI: TruongCongKhai = { id: 'tuoi', ten: 'Tuổi', kieu: 'long', batBuoc: false }
const TU = { phieu: 'số thứ tự', quay: 'quầy' }
const DV = { gioMo: '07:30', gioDong: '17:00' }

test('a number typed in groups is sent as digits; the count follows what was typed', () => {
  assert.equal(chuanHoa(CCCD, ' 079 075.001-234 '), '079075001234')
  assert.equal(chuanHoa(TEN, '  Nguyễn Văn An '), 'Nguyễn Văn An')
  assert.deepEqual(demSo(CCCD, '079 075 001'), { co: 9, can: 12 })
  assert.equal(demSo(TEN, 'An'), null)
})

test('each mistake is one sentence saying what to do', () => {
  assert.equal(loiTruong(CCCD, ''), 'Mời bạn nhập số căn cước công dân.')
  assert.equal(loiTruong(CCCD, '0790750012'), 'Số căn cước công dân cần đủ 12 số. Bạn đã nhập 10.')
  assert.equal(loiTruong(CCCD, '07907500123a'), 'Số căn cước công dân chỉ gồm chữ số.')
  assert.equal(loiTruong(CCCD, '079 075 001 234'), null)
  assert.equal(loiTruong(VIEC, ''), 'Mời bạn chọn việc cần làm.')
  assert.equal(loiTruong(VIEC, 'khac'), 'Mời bạn chọn việc cần làm.')
  assert.equal(loiTruong(VIEC, 'ket-hon'), null)
  assert.equal(loiTruong(GHI, ''), null)
  assert.equal(loiTruong(TUOI, 'bảy mươi'), 'Tuổi chỉ gồm chữ số.')
  const NGAY: TruongCongKhai = { id: 'ngaySinh', ten: 'Ngày sinh', kieu: 'date', batBuoc: true }
  assert.equal(loiTruong(NGAY, ''), 'Mời bạn chọn ngày sinh.')
  assert.equal(loiTruong(NGAY, '30/02/2026'), 'Ngày chưa đúng. Gõ đủ ngày/tháng/năm, ví dụ 05/01/2027.')
  assert.equal(loiTruong(NGAY, '1975-02-28'), null)
  assert.equal(loiTruong({ ...GHI, caNhan: { chars: 'alnum', min: 10, max: 15 } }, 'GD4 79'), 'Ghi chú chỉ gồm chữ và số, không có dấu cách.')
  assert.equal(loiTruong({ ...GHI, caNhan: { chars: 'alnum', min: 10, max: 15 } }, 'GD479'), 'Ghi chú cần từ 10 đến 15 ký tự.')
})

test('the whole form: errors by field id, and what is sent leaves empty optional fields out', () => {
  const truong = [CCCD, TEN, GHI]
  assert.deepEqual(kiemTatCa(truong, { cccd: '079075001234', hoTen: '' }), { hoTen: 'Mời bạn nhập họ và tên.' })
  assert.deepEqual(giaTriGui(truong, { cccd: '079 075 001 234', hoTen: ' An ', ghiChu: '  ' }), { cccd: '079075001234', hoTen: 'An' })
})

test('a refusal of the server becomes a field error or one sentence with one next action', () => {
  assert.deepEqual(tuChoi(apiError(400, { code: 'truong:cccd', message: 'Số căn cước cần đủ 12 số' }), DV, TU), { truong: 'cccd', cau: 'Số căn cước cần đủ 12 số' })
  assert.equal(tuChoi(apiError(409, { code: 'ngoai-gio', message: 'x' }), DV, TU, '18:00').cau, 'Đã hết giờ nhận số hôm nay. Mở lại lúc 07:30 ngày làm việc tới.')
  assert.equal(tuChoi(apiError(409, { code: 'het-so', message: 'x' }), DV, TU).cau, 'Đã hết số thứ tự lấy từ xa hôm nay. Mời bạn đến trực tiếp để lấy số thứ tự tại quầy.')
  assert.equal(tuChoi(apiError(409, { code: 'trung', message: 'x' }), DV, TU).cau, 'Bạn đã có số thứ tự hôm nay. Mời bạn hỏi bàn hướng dẫn để xem lại số của mình.')
  assert.equal(tuChoi(apiError(429, null), DV, TU).cau, 'Đang có nhiều người lấy số. Mời bạn chờ một phút rồi bấm lại.')
  assert.equal(tuChoi(new TypeError('Failed to fetch'), DV, TU).cau, 'Mất mạng. Mời bạn kiểm tra kết nối rồi bấm lại.')
  assert.equal(tuChoi(apiError(502, null), DV, TU).cau, 'Chưa lấy được số thứ tự. Mời bạn thử lại sau ít phút.')
  for (const e of [apiError(409, { code: 'trung', message: 'm' }), apiError(500, { message: 'TypeError: x at y' })]) assert.ok(!/token|hash|TypeError|500/.test(tuChoi(e, DV, TU).cau))
})

test('outside hours or with no remote number left, the page says so instead of showing a form', () => {
  const dv = { moCua: true, gioMo: '07:30', gioDong: '17:00', conTuXa: 5 }
  assert.equal(chanLaySo(dv, TU, { tuXa: true }), null)
  assert.equal(chanLaySo({ ...dv, moCua: false }, TU, { tuXa: true, luc: '06:05' }), 'Chưa đến giờ nhận số. Hôm nay mở lúc 07:30.')
  assert.equal(chanLaySo({ ...dv, conTuXa: 0 }, TU, { tuXa: true }), 'Đã hết số thứ tự lấy từ xa hôm nay. Mời bạn đến trực tiếp để lấy số thứ tự tại quầy.')
  assert.equal(chanLaySo({ ...dv, conTuXa: 0 }, TU, { tuXa: false }), null, 'the cap is for remote numbers only')
})

test('a closed service knows the time: before opening, after closing, and when the clock of the phone is wrong', () => {
  assert.equal(cauNgoaiGio(DV, '07:29'), 'Chưa đến giờ nhận số. Hôm nay mở lúc 07:30.')
  assert.equal(cauNgoaiGio(DV, '17:00'), 'Đã hết giờ nhận số hôm nay. Mở lại lúc 07:30 ngày làm việc tới.')
  assert.equal(cauNgoaiGio(DV, '09:00'), 'Hiện chưa nhận số. Giờ nhận số từ 07:30 đến 17:00.')
})

test('a service of the list has one state, never two that disagree', () => {
  const d = { ...DV, moCua: true, conTuXa: 20 }
  assert.deepEqual(tinhTrang(d, '09:00'), { loai: 'mo', cau: 'Đang nhận số' })
  assert.deepEqual(tinhTrang({ ...d, conTuXa: 0 }, '09:00'), { loai: 'het', cau: 'Hết số lấy từ xa, còn lấy tại quầy' })
  assert.deepEqual(tinhTrang({ ...d, moCua: false }, '18:00'), { loai: 'dong', cau: 'Mở lại lúc 07:30' })
  assert.deepEqual(tinhTrang({ ...d, moCua: false }, '06:00'), { loai: 'dong', cau: 'Mở lúc 07:30' })
})

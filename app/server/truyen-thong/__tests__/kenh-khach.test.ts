// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  canGapNguoi,
  cheDoTraLoi,
  hetHanGiu,
  laDongYUuDai,
  laQuanLy,
  laSenderThat,
  laTuChoiChamSoc,
  lyDoLapHoSo,
  quyetDinhTuNut,
} from '../kenh-khach.ts'
import { lichMau, quyetDinhBuoc, trong24h } from '../cham-soc.ts'
import { ghiNhanMidBot, laTinNhanVienTuAppFb } from '../facebook.ts'

test('lyDoLapHoSo: thứ tự ưu tiên và null khi không có gì', () => {
  assert.equal(lyDoLapHoSo({ canNguoi: false, sdt: '', biChan: false }), null)
  assert.equal(lyDoLapHoSo({ canNguoi: true, sdt: '0901234567', biChan: true })?.lyDo, 'can-nguoi')
  assert.equal(lyDoLapHoSo({ canNguoi: false, sdt: '0901234567', biChan: false })?.lyDo, 'de-sdt')
  const r = lyDoLapHoSo({ canNguoi: false, sdt: '', biChan: true, lyDoChan: 'Hứa giảm 30% ngoài EKG' })
  assert.equal(r?.lyDo, 'bi-chan'); assert.match(r!.moTa, /30%/)
})

test('lyDoLapHoSo edge cases: trim sdt and biChan without lyDoChan', () => {
  assert.equal(lyDoLapHoSo({ canNguoi: false, sdt: '   ', biChan: false }), null)
  assert.equal(lyDoLapHoSo({ canNguoi: false, sdt: '  0901234567  ', biChan: false })?.lyDo, 'de-sdt')
  const rChan = lyDoLapHoSo({ canNguoi: false, sdt: '', biChan: true, lyDoChan: '   ' })
  assert.equal(rChan?.lyDo, 'bi-chan')
  assert.equal(rChan?.moTa, 'Trả lời tự động bị Quy chế giữ lại')
})

test('cheDoTraLoi theo bảng 4.4', () => {
  const now = Date.parse('2026-12-18T10:00:00Z')
  assert.equal(cheDoTraLoi({ coHoSoMo: false, nguoiGiu: '', now }), 'binh-thuong')
  assert.equal(cheDoTraLoi({ coHoSoMo: true, nguoiGiu: '', now }), 'trong-gioi-han')
  assert.equal(cheDoTraLoi({ coHoSoMo: true, nguoiGiu: 'nv.a', now }), 'im-lang')
  assert.equal(cheDoTraLoi({ coHoSoMo: false, nguoiGiu: '', tamDungAppDen: '2026-12-18T10:20:00Z', now }), 'tam-dung-app')
  assert.equal(cheDoTraLoi({ coHoSoMo: false, nguoiGiu: '', tamDungAppDen: '2026-12-18T09:00:00Z', now }), 'binh-thuong')
})

test('cheDoTraLoi edge cases: nguoiGiu whitespace and invalid tamDungAppDen', () => {
  const now = Date.parse('2026-12-18T10:00:00Z')
  assert.equal(cheDoTraLoi({ coHoSoMo: true, nguoiGiu: '   ', now }), 'trong-gioi-han')
  assert.equal(cheDoTraLoi({ coHoSoMo: false, nguoiGiu: '', tamDungAppDen: 'invalid-date', now }), 'binh-thuong')
  assert.equal(cheDoTraLoi({ coHoSoMo: false, nguoiGiu: '', tamDungAppDen: null, now }), 'binh-thuong')
})

test('quyetDinhTuNut khớp Hộp đen', () => {
  assert.deepEqual(quyetDinhTuNut('chot'), { decision: 'duyet', chamSoc: 'khong' })
  assert.deepEqual(quyetDinhTuNut('hen-lai'), { decision: 'tu-choi', chamSoc: 'co' })
  assert.deepEqual(quyetDinhTuNut('khong-tiep-tuc'), { decision: 'tu-choi', chamSoc: 'khong' })
})

test('hetHanGiu: khách nhắn sau lần NV trả lời cuối và quá số phút', () => {
  const now = Date.parse('2026-12-18T10:31:00Z')
  assert.equal(hetHanGiu({ khachNhanCuoi: '2026-12-18T10:00:00Z', nvTraLoiCuoi: '2026-12-18T09:59:00Z', phut: 30, now }), true)
  assert.equal(hetHanGiu({ khachNhanCuoi: '2026-12-18T10:00:00Z', nvTraLoiCuoi: '2026-12-18T10:05:00Z', phut: 30, now }), false)
  assert.equal(hetHanGiu({ khachNhanCuoi: '2026-12-18T10:10:00Z', nvTraLoiCuoi: null, phut: 30, now }), false)
})

test('hetHanGiu edge cases: invalid dates, negative/zero phut, boundary', () => {
  const now = Date.parse('2026-12-18T10:30:00Z')
  assert.equal(hetHanGiu({ khachNhanCuoi: null, phut: 30, now }), false)
  assert.equal(hetHanGiu({ khachNhanCuoi: 'bad', phut: 30, now }), false)
  assert.equal(hetHanGiu({ khachNhanCuoi: '2026-12-18T10:00:00Z', phut: 0, now }), false)
  assert.equal(hetHanGiu({ khachNhanCuoi: '2026-12-18T10:00:00Z', phut: -5, now }), false)
  // Exactly 30 min (now - khach = 30 * 60_000)
  assert.equal(hetHanGiu({ khachNhanCuoi: '2026-12-18T10:00:00Z', nvTraLoiCuoi: '2026-12-18T09:50:00Z', phut: 30, now: Date.parse('2026-12-18T10:30:00Z') }), true)
})

test('laSenderThat chỉ nhận PSID số', () => {
  assert.equal(laSenderThat('26184736251234'), true)
  for (const s of ['sandbox_1', 'thu-abc', 'manual_x', '123', ' 12345 ', '12345\n']) {
    assert.equal(laSenderThat(s), false)
  }
})

test('canGapNguoi, laTuChoiChamSoc, laDongYUuDai, laQuanLy', () => {
  assert.equal(canGapNguoi('Cho mình gặp người tư vấn trực tiếp được không'), 'Khách xin gặp người tư vấn')
  assert.equal(canGapNguoi('cho minh noi chuyen voi nhan vien'), 'Khách xin gặp người tư vấn')
  assert.equal(canGapNguoi('Mình chuyển khoản rồi mà chưa thấy xác nhận'), 'Khách hỏi xác nhận chuyển khoản')
  assert.match(String(canGapNguoi('Tôi muốn khiếu nại')), /phàn nàn/)
  assert.equal(canGapNguoi('Khóa IELTS học phí bao nhiêu vậy?'), null)
  assert.equal(canGapNguoi('giảm cho em 30% nhé'), 'Khách đề nghị giảm giá ngoài bảng giá chuẩn')
  assert.equal(canGapNguoi('xin giảm thêm 20%'), 'Khách đề nghị giảm giá ngoài bảng giá chuẩn')
  assert.equal(canGapNguoi('bớt giá cho mình đi'), 'Khách đề nghị giảm giá ngoài bảng giá chuẩn')
  assert.equal(canGapNguoi('bớt chút cho em nhé'), 'Khách đề nghị giảm giá ngoài bảng giá chuẩn')
  assert.equal(canGapNguoi('giảm 30% cho em'), 'Khách đề nghị giảm giá ngoài bảng giá chuẩn')
  assert.equal(canGapNguoi('giảm 30% được không'), 'Khách đề nghị giảm giá ngoài bảng giá chuẩn')
  assert.equal(canGapNguoi('có giảm giá không'), null)
  assert.equal(canGapNguoi('nhóm 2 người giảm 15% áp dụng thế nào'), null)
  assert.equal(canGapNguoi('Giảm 15% cho nhóm 2 học viên áp dụng thế nào?'), null)
  assert.equal(canGapNguoi('Giảm 15% cho doanh nghiệp đăng ký quý này còn không?'), null)
  assert.equal(canGapNguoi('Ưu đãi giảm 10% cho sinh viên áp dụng thế nào?'), null)
  assert.equal(canGapNguoi('Bot gửi bảng giá cho em với'), null)
  assert.equal(laTuChoiChamSoc('Dừng'), true)
  assert.equal(laTuChoiChamSoc('Không nhận nữa'), true)
  assert.equal(laTuChoiChamSoc('Dừng lại cho mình hỏi giá'), true)
  assert.equal(laTuChoiChamSoc('Học phí bao nhiêu'), false)
  assert.equal(laTuChoiChamSoc('x', 'QR_DUNG_CHAM_SOC'), true)
  assert.equal(laDongYUuDai('Nhận ưu đãi qua Messenger'), true)
  assert.equal(laDongYUuDai('x', 'QR_NHAN_UU_DAI'), true)
  assert.equal(laDongYUuDai('Học phí bao nhiêu'), false)
  assert.equal(laQuanLy(['nhan-vien', 'ban-giam-doc']), true)
  assert.equal(laQuanLy(['nhan-vien', 'tp-tuyen-sinh']), true)
  assert.equal(laQuanLy(['nhan-vien', 'truong-phong-kd']), true)
  assert.equal(laQuanLy(['nhan-vien', 'quan-tri-he-thong']), true)
  assert.equal(laQuanLy(['nhan-vien', 'tu-van-quan-1']), false)
})

test('nurture schedules (24h & day-du) respect the 24h window, opt-in, holder and phone availability', () => {
  const now = Date.parse('2026-12-18T00:00:00Z')
  assert.equal(lichMau('24h').length, 2)
  assert.equal(lichMau('day-du').length, 5)
  const inWindow = new Date(now - 2 * 3_600_000).toISOString()
  const outWindow = new Date(now - 30 * 3_600_000).toISOString()
  assert.equal(trong24h(inWindow, now), true)
  assert.equal(quyetDinhBuoc({ buoc: { loai: 'nhac' }, khachNhanCuoi: inWindow, dongYUuDai: false, coSdt: false, tuChoi: false, coNguoiGiu: false, now }), 'gui')
  assert.equal(quyetDinhBuoc({ buoc: { loai: 'uu-dai' }, khachNhanCuoi: outWindow, dongYUuDai: false, coSdt: false, tuChoi: false, coNguoiGiu: false, now }), 'bo-qua')
  assert.equal(quyetDinhBuoc({ buoc: { loai: 'uu-dai' }, khachNhanCuoi: outWindow, dongYUuDai: false, coSdt: true, tuChoi: false, coNguoiGiu: false, now }), 'lap-ho-so-goi')
  assert.equal(quyetDinhBuoc({ buoc: { loai: 'uu-dai' }, khachNhanCuoi: outWindow, dongYUuDai: true, coSdt: false, tuChoi: false, coNguoiGiu: false, now }), 'gui-token')
  assert.equal(quyetDinhBuoc({ buoc: { loai: 'nhac' }, khachNhanCuoi: inWindow, dongYUuDai: false, coSdt: false, tuChoi: false, coNguoiGiu: true, now }), 'tam-dung')
  assert.equal(quyetDinhBuoc({ buoc: { loai: 'nhac' }, khachNhanCuoi: inWindow, dongYUuDai: false, coSdt: false, tuChoi: true, coNguoiGiu: false, now }), 'bo-qua')
  assert.equal(quyetDinhBuoc({ buoc: { loai: 'goi-dien' }, khachNhanCuoi: inWindow, dongYUuDai: false, coSdt: true, tuChoi: false, coNguoiGiu: false, now }), 'lap-ho-so-goi')
})

test('laTinNhanVienTuAppFb ignores echoes of our own sends (mid or app_id) and flags Page-app replies', () => {
  ghiNhanMidBot('m_bot_1')
  assert.equal(laTinNhanVienTuAppFb({ mid: 'm_bot_1', app_id: 263902037430900 }, '1261207806131710'), false)
  assert.equal(laTinNhanVienTuAppFb({ mid: 'm_x', app_id: 1261207806131710 }, '1261207806131710'), false)
  assert.equal(laTinNhanVienTuAppFb({ mid: 'm_staff', app_id: 263902037430900 }, '1261207806131710'), true)
})

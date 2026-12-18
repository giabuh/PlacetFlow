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
import { LICH_MAC_DINH, quyetDinhBuoc, taoLichChamSoc, trong24h } from '../cham-soc.ts'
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

test('nurture schedule has 6 steps and respects the 24h window, opt-in, holder and phone availability', () => {
  const now = Date.parse('2026-12-18T00:00:00Z')
  const steps = taoLichChamSoc('psid_1', { hoTen: 'Nguyễn Văn Vũ', sp: null, pageName: 'EduFlow' }, now)
  assert.equal(steps.length, LICH_MAC_DINH.length)
  assert.equal(steps[0].gui_luc, '2026-12-18T03:00:00.000Z')
  assert.match(steps[0].noi_dung, /Vũ/)
  const base = { trang_thai: 'tu-dong' as const, tu_choi_cham_soc: false, dong_y_uu_dai: false }
  const inWindow = { ...base, khach_nhan_cuoi: new Date(now - 2 * 3_600_000).toISOString() }
  const outWindow = { ...base, khach_nhan_cuoi: new Date(now - 30 * 3_600_000).toISOString() }
  assert.equal(trong24h(inWindow.khach_nhan_cuoi, now), true)
  assert.deepEqual(quyetDinhBuoc({ loai: 'messenger' }, inWindow, false, now), { hanhDong: 'gui', kenh: 'trong-24h' })
  assert.equal(quyetDinhBuoc({ loai: 'uu-dai' }, outWindow, false, now).hanhDong, 'bo-qua')
  assert.equal(quyetDinhBuoc({ loai: 'uu-dai' }, outWindow, true, now).hanhDong, 'viec')
  assert.deepEqual(quyetDinhBuoc({ loai: 'uu-dai' }, { ...outWindow, dong_y_uu_dai: true }, false, now), { hanhDong: 'gui', kenh: 'uu-dai-da-dong-y' })
  assert.equal(quyetDinhBuoc({ loai: 'messenger' }, { ...inWindow, trang_thai: 'nhan-vien' }, false, now).hanhDong, 'hoan')
  assert.equal(quyetDinhBuoc({ loai: 'messenger' }, { ...inWindow, tu_choi_cham_soc: true }, false, now).hanhDong, 'bo-qua')
  assert.equal(quyetDinhBuoc({ loai: 'goi-dien' }, inWindow, true, now).hanhDong, 'viec')
})

test('laTinNhanVienTuAppFb ignores echoes of our own sends (mid or app_id) and flags Page-app replies', () => {
  ghiNhanMidBot('m_bot_1')
  assert.equal(laTinNhanVienTuAppFb({ mid: 'm_bot_1', app_id: 263902037430900 }, '1261207806131710'), false)
  assert.equal(laTinNhanVienTuAppFb({ mid: 'm_x', app_id: 1261207806131710 }, '1261207806131710'), false)
  assert.equal(laTinNhanVienTuAppFb({ mid: 'm_staff', app_id: 263902037430900 }, '1261207806131710'), true)
})

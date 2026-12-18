import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lyDoLapHoSo, cheDoTraLoi, quyetDinhTuNut, hetHanGiu, laSenderThat } from '../kenh-khach.ts'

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

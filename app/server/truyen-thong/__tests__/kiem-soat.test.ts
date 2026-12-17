// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  kiemSoatNoiDung,
  tachSoTienVnd,
  tachPhanTram,
  tachSoDienThoai,
  tachDuongDan,
  xayMauAnToan,
} from '../kiem-soat.ts'
import type { SanPhamTriThuc } from '../types.ts'

const SP: SanPhamTriThuc[] = [{
  id: 'SP-01',
  ten: 'Gói Quản lý Kho Pro',
  gia: 4_500_000,
  giaHienThi: '4.500.000đ',
  uuDai: 'Giảm 15% trong tháng 12',
  chiNhanh: 'TP.HCM',
  hotline: '0908123456',
  moTa: 'Quản lý nhập xuất tồn, bảo hành 12 tháng, xem tại https://placetflow.vn/kho',
  raw: {},
}]

test('1. tachSoTienVnd parses 4.500.000đ, 3,8 triệu, 450k, 45tr, 45.000.000đ accurately', () => {
  const got = tachSoTienVnd('Giá 4.500.000đ, gói lớn 45tr (45.000.000đ), ưu đãi còn 3,8 triệu hoặc 450k').map((x) => x.value)
  assert.deepEqual(got, [4_500_000, 45_000_000, 45_000_000, 3_800_000, 450_000])
})

test('2. tachSoTienVnd ignores formatted phone numbers and plain years', () => {
  const got = tachSoTienVnd('Năm 2026 liên hệ 0908.123.456 hoặc +84.912.345.678 để nhận báo giá')
  assert.deepEqual(got, [])
})

test('3. tachPhanTram extracts integer and decimal percentages', () => {
  assert.deepEqual(tachPhanTram('Giảm 15% đến 20,5% và tối đa 30.25%').map((x) => x.value), [15, 20.5, 30.25])
})

test('4. tachSoDienThoai extracts and normalizes VN mobile and 1800/1900 hotlines', () => {
  assert.deepEqual(
    tachSoDienThoai('Gọi 0908.123.456 hoặc +84 912-345-678 hoặc tổng đài 1900 1234'),
    ['0908123456', '0912345678', '19001234'],
  )
})

test('5. tachDuongDan extracts full URLs and common shortlinks without trailing punctuation', () => {
  assert.deepEqual(
    tachDuongDan('Xem tại https://placetflow.vn/kho, hoặc bit.ly/deal-hot! Zalo: zalo.me/0908123456.'),
    ['https://placetflow.vn/kho', 'bit.ly/deal-hot', 'zalo.me/0908123456'],
  )
})

test('6. kiemSoatNoiDung passes clean copy matching EKG price, percent, hotline, and URL', () => {
  const res = kiemSoatNoiDung(
    'Gói Quản lý Kho Pro chỉ 4.500.000đ (4,5 triệu), giảm 15% trong tháng này! Gọi 0908 123 456 hoặc xem https://placetflow.vn/kho',
    { sanPham: SP, tuCam: ['cam kết 100%', 'rẻ nhất thị trường'] },
  )
  assert.equal(res.trangThai, 'hop-le')
  assert.deepEqual(res.loi, [])
})

test('7. kiemSoatNoiDung flags hallucinated VND price not present in EKG', () => {
  const res = kiemSoatNoiDung('Gói Quản lý Kho Pro giá sốc chỉ 1.990.000đ hôm nay!', { sanPham: SP, tuCam: [] })
  assert.equal(res.trangThai, 'chan')
  assert.equal(res.loi.length, 1)
  assert.equal(res.loi[0].loai, 'gia-sai')
})

test('8. kiemSoatNoiDung flags hallucinated discount percentage', () => {
  const res = kiemSoatNoiDung('Ưu đãi khủng giảm 50% cho khách đăng ký sớm!', { sanPham: SP, tuCam: [] })
  assert.equal(res.trangThai, 'chan')
  assert.ok(res.loi.some((l) => l.loai === 'phan-tram-sai' && l.giaTri.includes('50%')))
})

test('9. kiemSoatNoiDung flags unauthorized phone number', () => {
  const res = kiemSoatNoiDung('Liên hệ tư vấn riêng qua số 0999.888.777 nhé!', { sanPham: SP, tuCam: [] })
  assert.equal(res.trangThai, 'chan')
  assert.ok(res.loi.some((l) => l.loai === 'sdt-la' && l.giaTri === '0999888777'))
})

test('10. kiemSoatNoiDung flags unauthorized URL and shortlink', () => {
  const res = kiemSoatNoiDung('Đặt nhanh tại https://scam.example/deal hoặc bit.ly/khong-hop-le', { sanPham: SP, tuCam: [] })
  assert.equal(res.trangThai, 'chan')
  const urlErrors = res.loi.filter((l) => l.loai === 'link-la')
  assert.equal(urlErrors.length, 2)
})

test('11. kiemSoatNoiDung catches forbidden phrases both with and without Vietnamese diacritics', () => {
  const res1 = kiemSoatNoiDung('Sản phẩm RẺ NHẤT THỊ TRƯỜNG và cam kết 100% hài lòng', {
    sanPham: SP,
    tuCam: ['cam kết 100%', 'rẻ nhất thị trường'],
  })
  assert.equal(res1.trangThai, 'chan')
  assert.equal(res1.loi.filter((l) => l.loai === 'tu-cam').length, 2)

  const res2 = kiemSoatNoiDung('Cam ket 100% va re nhat thi truong luon a', {
    sanPham: SP,
    tuCam: ['cam kết 100%', 'rẻ nhất thị trường'],
  })
  assert.equal(res2.trangThai, 'chan')
  assert.equal(res2.loi.filter((l) => l.loai === 'tu-cam').length, 2)
})

test('12. kiemSoatNoiDung blocks all 5 violation categories simultaneously', () => {
  const res = kiemSoatNoiDung(
    'Cam ket 100% giá chỉ 1.990.000đ, giảm 50%! Liên hệ 0999888777 hoặc https://scam.example/deal',
    { sanPham: SP, tuCam: ['cam kết 100%'] },
  )
  assert.equal(res.trangThai, 'chan')
  const kinds = new Set(res.loi.map((l) => l.loai))
  assert.deepEqual(kinds, new Set(['gia-sai', 'phan-tram-sai', 'sdt-la', 'link-la', 'tu-cam']))
})

test('13. kiemSoatNoiDung extracts quoted forbidden terms and official hotline from quyCheTexts', () => {
  const res = kiemSoatNoiDung(
    'Gọi hotline 19001234, sản phẩm "độc quyền số 1"',
    {
      sanPham: SP,
      tuCam: [],
      quyCheTexts: ['Điều 2. Cấm dùng các từ "độc quyền số 1", “tuyệt đối”. Hotline chính thức 1900 1234.'],
    },
  )
  assert.equal(res.trangThai, 'chan')
  assert.equal(res.loi.length, 1)
  assert.equal(res.loi[0].loai, 'tu-cam')
})

test('14. xayMauAnToan builds deterministic EKG reply and falls back to mau_du_phong when empty', () => {
  const reply = xayMauAnToan(SP, { mau_du_phong: 'Vui lòng để lại SĐT.' })
  assert.match(reply, /Gói Quản lý Kho Pro/)
  assert.match(reply, /4\.500\.000/)
  assert.match(reply, /0908123456/)
  // Ensure the safe template itself passes kiemSoatNoiDung with zero violations
  const check = kiemSoatNoiDung(reply, { sanPham: SP, tuCam: ['cam kết 100%'] })
  assert.equal(check.trangThai, 'hop-le')

  const emptyReply = xayMauAnToan([], { mau_du_phong: 'Vui lòng để lại SĐT.' })
  assert.equal(emptyReply, 'Vui lòng để lại SĐT.')
})

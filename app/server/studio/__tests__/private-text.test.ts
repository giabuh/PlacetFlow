// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { purchase, registers, plugins } from '../fixtures/purchase.ts'
import { pack } from '../package.ts'
import { privateText, writtenText } from '../private-text.ts'
import { packages } from '../templates.ts'

test('keys, addresses and long numbers are found, also where they look like an identifier', () => {
  const key = (...p: string[]) => p.join('') // in parts, so no scanner takes a test for a leak
  for (const [text, what] of [
    [key('sk_', 'live_', '51Habcdefghij'), 'khóa'], ['Dùng ' + key('sk-', 'proj-', 'abc123def456ghi'), 'khóa'], [key('gh', 'p_', 'a1B2'.repeat(9)), 'khóa'], [key('AK', 'IA', 'ABCDEFGH12345678'), 'khóa'],
    ['mã ' + 'a1B2c3D4'.repeat(4), 'khóa'], ['0123456789abcdef'.repeat(2), 'khóa'],
    ['may-chu.noi-bo.vn', 'mạng'], ['Mở kho.example.com/don để xem', 'mạng'], ['ke-toan.local', 'mạng'], ['Vào 192.168.1.20', 'mạng'], ['10.0.0.5:8080', 'mạng'], ['172.16.4.9', 'mạng'], ['localhost:3000', 'mạng'],
    ['Chuyển vào 19012345678901', 'tài khoản'], ['STK 1234 5678 9012', 'tài khoản'], ['== "123456789"', 'tài khoản'],
    ['Gọi (028) 3822 1234', 'điện thoại'], ['024 3826 1234', 'điện thoại'], ['024.3826.1234', 'điện thoại'], ['+84 24 3826 1234', 'điện thoại'], ['Tổng đài 1900 1234', 'điện thoại'], ['0912 345 678', 'điện thoại'],
    ['a@b.vn', 'email'],
  ]) assert.match(privateText({ title: text }).join(), new RegExp(what), text)
})

test('amounts, dates, versions and names of parts are left alone', () => {
  for (const text of ['< 5000000000', '>= 1000000000', 'Trên 1.000.000.000 đồng', 'Từ 5.000.000 đến 10.000.000 đồng', 'Ngày 2026-12-23 08:30', '23/12/2026', '1.4.0', 'Apache-2.0', 'Phiên bản 2.10.3',
    'Mục 1.2.3.4a', 'Điền theo mẫu v.v. Sau đó gửi', 'Năm 2026', 'Từ 08:00 đến 17:30'])
    assert.deepEqual(privateText({ title: text }), [], text)
  for (const id of ['sid-8B9A1C2D-1234-4ABC-9DEF-0123456789AB', 'Activity_0a1b2c3', 'nhom-12', 'quy-trinh-1']) assert.deepEqual(privateText({ id }), [], id)
  for (const p of [...packages, pack(purchase(), { id: 'mua-hang', version: '1.0.0', registers, plugins })]) assert.deepEqual(privateText(p), [])
})

test('long text is searched in little time', () => {
  for (const text of ['a'.repeat(2000), '0 '.repeat(1000), 'a.'.repeat(1000), 'a-'.repeat(1000), '1.'.repeat(1000), 'aB1'.repeat(666), '123 '.repeat(500)]) {
    const from = performance.now()
    for (let i = 0; i < 20; i++) privateText(text + ' !')
    assert.ok(performance.now() - from < 500, text.slice(0, 6))
  }
})

test('everything a person wrote is listed once before it leaves', () => {
  const p = pack(purchase(), { id: 'mua-hang', version: '1.0.0', registers, plugins })
  const list = writtenText(p)
  for (const s of ['Mua hàng', 'Đề nghị, duyệt và nhận hàng', 'Ghi trên thẻ', 'Đếm được', 'Bảng kho', 'Đơn giá', 'Trong giờ', '2026 PlacetFlow']) assert.ok(list.includes(s), s)
  assert.equal(new Set(list).size, list.length)
  assert.ok(!list.includes('mst-check') && !list.includes('nhom-1'))
})

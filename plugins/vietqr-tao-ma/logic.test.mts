// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle, crc16, cleanText } from './logic.mts'

const run = (inputs: Record<string, unknown>, maNganHang = '970436') => handle({ config: { maNganHang }, inputs })
const body = (s: string) => s.slice(0, -4)
// Independent bitwise check of the trailing CRC.
const crcOk = (s: string) => s.slice(-8, -4) === '6304' && s.slice(-4) === crc16(body(s))

test('CRC16/CCITT-FALSE giá trị chuẩn', () => assert.equal(crc16('123456789'), '29B1'))
test('không số tiền: tiền tố dựng tay và CRC', () => {
  const s = run({ soTaiKhoan: '1234567890', soTien: 0, noiDung: '' }).writes.chuoiQr
  assert.equal(body(s), '00020101021138540010A00000072701240006970436011012345678900208QRIBFTTA53037045802VN6304')
  assert.ok(crcOk(s))
})
test('có số tiền và nội dung', () => {
  const r = run({ soTaiKhoan: '1234567890', soTien: 50000, noiDung: 'Thanh toán đơn 12' })
  assert.equal(r.port, 'xong')
  assert.equal(body(r.writes.chuoiQr), '000201010212' + '38540010A00000072701240006970436011012345678900208QRIBFTTA' + '5303704' + '540550000' + '5802VN' + '62210817Thanh toan don 12' + '6304')
  assert.ok(crcOk(r.writes.chuoiQr))
})
test('hạn mức nội dung và làm sạch', () => {
  assert.equal(cleanText('  Đặt   hàng #12/ABC — Nguyễn Văn Á  '), 'Dat hang 12ABC Nguyen Van A')
  assert.equal(cleanText('a'.repeat(60)), 'a'.repeat(50))
  assert.equal(cleanText('a'.repeat(49) + ' x'), 'a'.repeat(49))
  assert.equal(cleanText(null), '')
  assert.equal(cleanText('###'), '')
})
test('không hợp lệ', () => {
  const bad = { port: 'khongHopLe', writes: { chuoiQr: '' } }
  assert.deepEqual(run({ soTaiKhoan: '12345', soTien: 0 }), bad)
  assert.deepEqual(run({ soTaiKhoan: '1'.repeat(20), soTien: 0 }), bad)
  assert.deepEqual(run({ soTaiKhoan: '12345a', soTien: 0 }), bad)
  assert.deepEqual(run({ soTaiKhoan: '1234567', soTien: -1 }), bad)
  assert.deepEqual(run({ soTaiKhoan: '1234567', soTien: 1.5 }), bad)
  assert.deepEqual(run({ soTaiKhoan: '1234567', soTien: 0 }, '9704'), bad)
  assert.deepEqual(run({ soTaiKhoan: '1234567', soTien: 0 }, ''), bad)
})

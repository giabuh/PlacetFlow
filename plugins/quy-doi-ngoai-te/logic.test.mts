// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'

const run = (soTien: unknown, tyGia: unknown = 25400, maTienTe = 'USD') => handle({ config: { maTienTe, tyGia }, inputs: { soTien } })

test('1.000 USD', () => assert.deepEqual(run(1000), { port: 'xong', writes: { soTienVnd: 25400000, dienGiai: '1.000 USD × 25.400 đ = 25.400.000 đ' } }))
test('số nhỏ không có dấu chấm', () => assert.equal(run(5, 100, 'EUR').writes.dienGiai, '5 EUR × 100 đ = 500 đ'))
test('số 0', () => assert.deepEqual(run(0, 170, 'JPY'), { port: 'xong', writes: { soTienVnd: 0, dienGiai: '0 JPY × 170 đ = 0 đ' } }))
test('tỷ giá dạng chữ', () => assert.equal(run(2, '1234567', 'GBP').writes.soTienVnd, 2469134))
test('triệu', () => assert.equal(run(1234567, 1000, 'KRW').writes.dienGiai, '1.234.567 KRW × 1.000 đ = 1.234.567.000 đ'))
test('không hợp lệ', () => {
  const bad = { port: 'khongHopLe', writes: { soTienVnd: 0, dienGiai: '' } }
  assert.deepEqual(run(-1), bad)
  assert.deepEqual(run(1.5), bad)
  assert.deepEqual(run(null), bad)
  assert.deepEqual(run(1, 0), bad)
  assert.deepEqual(run(1, -5), bad)
  assert.deepEqual(run(1, 25400, 'XYZ'), bad)
  assert.deepEqual(run(9007199254740991, 2), bad)
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { soTien, khoangTien } from '../so-tien.ts'

test('amounts in the ways people write them', () => {
  for (const [s, n] of [['45tr', 45e6], ['45 tr', 45e6], ['45 triệu', 45e6], ['1,5 tỷ', 1.5e9], ['1.5 tỷ', 1.5e9], ['500k', 5e5],
    ['500 nghìn', 5e5], ['500 ngàn', 5e5], ['25.000.000 đ', 25e6], ['25.000.000', 25e6], ['2,5tr', 2.5e6], ['12 triệu đồng', 12e6],
    ['5 trieu', 5e6]] as Array<[string, number]>) {
    assert.equal(soTien(`mua máy in khoảng ${s} được không`), n, s)
  }
})

test('a bare small number is not money', () => {
  for (const s of ['mua 5 laptop', 'năm 2026', 'quý 2', '12%', 'tháng 11']) assert.equal(soTien(s), null, s)
})

test('ranges', () => {
  assert.deepEqual(khoangTien('duyệt các hồ sơ dưới 5tr'), { duoi: 5e6 })
  assert.deepEqual(khoangTien('hồ sơ từ 5 triệu trở xuống'), { duoi: 5e6 })
  assert.deepEqual(khoangTien('trên 10 triệu'), { tren: 10e6 })
  assert.deepEqual(khoangTien('5 triệu trở lên'), { tren: 5e6 })
  assert.deepEqual(khoangTien('từ 2tr đến 5tr'), { tren: 2e6, duoi: 5e6 })
  assert.deepEqual(khoangTien('không quá 3 triệu'), { duoi: 3e6 })
  assert.deepEqual(khoangTien('duyet giup ho so hop le duoi 5 trieu'), { duoi: 5e6 })
  assert.deepEqual(khoangTien('duyệt hết hồ sơ hợp lệ'), {})
  assert.deepEqual(khoangTien('duyệt hồ sơ 5 triệu'), {})
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { khacBiet, cotDoi, kiemTep } from '../nguon-tep.js'

test('khacBiet counts added, removed and changed rows by key', () => {
  const old = [['A', '1'], ['B', '2'], ['C', '3']]
  const now = [['A', '1'], ['B', '9'], ['D', '4']]
  assert.deepEqual(khacBiet(old, now, 0), { them: 1, bot: 1, sua: 1 })
})

test('khacBiet compares whole rows before a key is known', () => {
  assert.deepEqual(khacBiet([['A', '1']], [['A', '2']], -1), { them: 1, bot: 1, sua: 0 })
})

test('cotDoi lists added and missing columns, order does not count', () => {
  assert.deepEqual(cotDoi(['mst', 'ten'], ['ten', 'mst']), { them: [], thieu: [] })
  assert.deepEqual(cotDoi(['mst', 'ten'], ['mst', 'sdt']), { them: ['sdt'], thieu: ['ten'] })
})

const file = (rows) => ({ columns: [{ name: 'mst' }, { name: 'ten' }], rows })
const reg = { khoa: 'mst', khai_niem: { mst: 'Vendor.taxCode', ten: 'Vendor.name' } }

test('kiemTep refuses an empty or repeated key and a malformed tax code, with the CSV line', () => {
  const problems = kiemTep(file([['0101234567', 'A'], ['', 'B'], ['0101234567', 'C'], ['123', 'D'], ['0101234567-001', 'E']]), reg)
  assert.deepEqual(problems, [
    'Dòng 3: cột khóa trống',
    'Dòng 4: khóa "0101234567" trùng dòng 2',
    'Dòng 5: mã số thuế "123" phải có 10 hoặc 13 chữ số',
  ])
})

test('kiemTep asks nothing of a source not registered yet, and names a missing key column', () => {
  assert.deepEqual(kiemTep(file([['', '']]), null), [])
  assert.deepEqual(kiemTep({ columns: [{ name: 'ten' }], rows: [] }, reg), ['Thiếu cột khóa "mst" của nguồn đã đăng ký'])
})

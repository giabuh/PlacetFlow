// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { khacBiet, cotDoi, kiemTep, motLoi } from '../nguon-tep.ts'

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

const file = (rows: string[][]) => ({ columns: [{ name: 'mst' }, { name: 'ten' }], rows })
const reg = { khoa: 'mst', khai_niem: { mst: 'Vendor.taxCode', ten: 'Vendor.name' } }

test('kiemTep refuses an empty or repeated key and a malformed tax code, with the CSV line', () => {
  const problems = kiemTep(file([['0101234567', 'A'], ['', 'B'], ['0101234567', 'C'], ['123', 'D'], ['0101234567-001', 'E']]), reg)
  assert.deepEqual(problems, [
    'Dòng 3: cột “mst” trống nên không nhận ra được dòng này',
    'Dòng 4: “0101234567” ở cột “mst” đã có ở dòng 2',
    'Dòng 5: mã số thuế "123" phải có 10 hoặc 13 chữ số',
  ])
})

test('kiemTep asks nothing of a source not registered yet, and names a missing key column', () => {
  assert.deepEqual(kiemTep(file([['', '']]), null), [])
  assert.deepEqual(kiemTep({ columns: [{ name: 'ten' }], rows: [] }, reg), ['Thiếu cột “mst”, là cột để nhận ra từng dòng'])
})

test('kiemTep names a column as the file does', () => {
  assert.deepEqual(kiemTep({ columns: [{ name: 'mst', label: 'Mã số thuế' }, { name: 'ten', label: 'Tên' }], rows: [['', 'A']] }, reg), ['Dòng 2: cột “Mã số thuế” trống nên không nhận ra được dòng này'])
})

test('kiemTep reads every mapped column the way the sync will: what it would drop is refused, an empty cell is not', () => {
  const columns = ['ma', 'sdt', 'email', 'stk', 'mua', 'het'].map((name) => ({ name }))
  const r = { khoa: 'ma', khai_niem: { sdt: 'Person.phone', email: 'Person.email', stk: 'Person.bankAccount' } }
  const rows = [['1', '0909 123 456', 'a@b.vn', '0071-000-123', '', ''], ['2', '09O9', 'abc', 'không có', '', ''], ['3', '', '', '', '', '']]
  assert.deepEqual(kiemTep({ columns, rows }, r), [
    'Dòng 3: số điện thoại "09O9" phải có ít nhất 9 chữ số',
    'Dòng 3: email "abc" không đúng dạng email',
    'Dòng 3: số tài khoản "không có" không có chữ số',
  ])
})

test('kiemTep refuses a date that is not a real day and an expiry before the purchase', () => {
  const columns = ['ma', 'mua', 'het'].map((name) => ({ name }))
  const r = { khoa: 'ma', khai_niem: { mua: 'Asset.purchasedAt', het: 'Asset.expiresAt' } }
  const rows = [['1', '01/03/2026', '2027-03-01'], ['2', '31/02/2026', '2027-01-01'], ['3', '2026-06-01', '15/05/2026']]
  assert.deepEqual(kiemTep({ columns, rows }, r), [
    'Dòng 3: ngày mua "31/02/2026" không phải ngày thật (viết 31/12/2026 hoặc 2026-12-31)',
    'Dòng 4: ngày hết hạn trước ngày mua',
  ])
})

test('motLoi: the first problem and how many more', () => {
  assert.equal(motLoi(['A']), 'A')
  assert.equal(motLoi(['A', 'B', 'C']), 'A (và 2 lỗi khác)')
})

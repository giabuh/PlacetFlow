// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'

const run = (hoTen) => handle({ inputs: { hoTen } })
const BAD = { port: 'khongHopLe', writes: { hoTenChuan: '', ho: '', tenDem: '', ten: '' } }

test('ví dụ trong yêu cầu', () => assert.deepEqual(run('nguyễn  VĂN a'), { port: 'hopLe', writes: { hoTenChuan: 'Nguyễn Văn A', ho: 'Nguyễn', tenDem: 'Văn', ten: 'A' } }))
test('nhiều tên đệm', () => assert.deepEqual(run('  trần THỊ  Ngọc   HÀ ').writes, { hoTenChuan: 'Trần Thị Ngọc Hà', ho: 'Trần', tenDem: 'Thị Ngọc', ten: 'Hà' }))
test('hai từ thì tên đệm rỗng', () => assert.deepEqual(run('lê lợi').writes, { hoTenChuan: 'Lê Lợi', ho: 'Lê', tenDem: '', ten: 'Lợi' }))
test('gạch nối và dấu nháy', () => {
  assert.equal(run('phạm minh-anh khoa').writes.hoTenChuan, 'Phạm Minh-Anh Khoa')
  assert.equal(run("o'brien john").writes.hoTenChuan, "O'Brien John")
})
test('chữ ghép tổ hợp được chuẩn về NFC', () => assert.equal(run('Nguye\u0302\u0303n an').writes.hoTenChuan, 'Nguy\u1ec5n An'))
test('tab và xuống dòng coi như khoảng trắng', () => assert.equal(run('an\tbình\ncường').writes.hoTenChuan, 'An Bình Cường'))
test('không hợp lệ', () => {
  for (const v of ['', '   ', 'An', 'Nguyễn 2 An', 'Nguyễn @ An', 'Nguyễn Văn A!', 'Nguyễn -', null, undefined, 'a '.repeat(150)]) assert.deepEqual(run(v), BAD)
})

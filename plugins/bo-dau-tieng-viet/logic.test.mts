// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'

const run = (vanBan) => handle({ inputs: { vanBan } })

test('địa chỉ có đ và dấu', () => assert.deepEqual(run('Đường Nguyễn Huệ, Quận 1'), { port: 'xong', writes: { khongDau: 'Duong Nguyen Hue, Quan 1', slug: 'duong-nguyen-hue-quan-1' } }))
test('chữ hoa', () => assert.deepEqual(run('ĐẠI HỌC'), { port: 'xong', writes: { khongDau: 'DAI HOC', slug: 'dai-hoc' } }))
test('dấu dạng tổ hợp', () => assert.equal(run('e\u0301').writes.khongDau, 'e'))
test('giữ nguyên khoảng trắng, ký hiệu', () => assert.equal(run('  Bữa  ăn!  ').writes.khongDau, '  Bua  an!  '))
test('slug gộp ký hiệu, bỏ gạch ngang đầu cuối', () => assert.equal(run('--Hà Nội & Huế!!--').writes.slug, 'ha-noi-hue'))
test('chỉ ký hiệu: xong nhưng slug rỗng', () => assert.deepEqual(run('!!!'), { port: 'xong', writes: { khongDau: '!!!', slug: '' } }))
test('slug tối đa 100 ký tự và không kết thúc bằng gạch ngang', () => {
  assert.equal(run('a'.repeat(150)).writes.slug.length, 100)
  const s = run('abc '.repeat(40)).writes.slug // 25 words of "abc-" end exactly at char 100
  assert.equal(s.length, 99)
  assert.ok(!s.endsWith('-'))
})
test('rỗng', () => { for (const v of ['', '  \n', null, undefined]) assert.deepEqual(run(v), { port: 'rong', writes: { khongDau: '', slug: '' } }) })

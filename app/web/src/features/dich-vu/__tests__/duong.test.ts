// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { trangOf, duongLaySo, duongPhieu, DUONG_DANH_SACH } from '../duong.ts'

test('each path is one screen', () => {
  assert.deepEqual(trangOf('/dich-vu'), { ten: 'danh-sach' })
  assert.deepEqual(trangOf('/dich-vu/'), { ten: 'danh-sach' })
  assert.deepEqual(trangOf('/dich-vu/ho-tich'), { ten: 'lay-so', ma: 'ho-tich' })
  assert.deepEqual(trangOf('/phieu/Zm9vYmFyYmF6cXV4MTIzNA'), { ten: 'phieu', maXem: 'Zm9vYmFyYmF6cXV4MTIzNA' })
})

test('anything else is "not found", never a guess', () => {
  for (const p of ['/', '/dich-vu/Ho Tich', '/dich-vu/a/b', '/phieu', '/phieu/ngan', '/phieu/<script>', '/khac'])
    assert.deepEqual(trangOf(p), { ten: 'khong-co' }, p)
})

test('the links the screens use', () => {
  assert.equal(DUONG_DANH_SACH, '/dich-vu')
  assert.equal(duongLaySo('ho-tich'), '/dich-vu/ho-tich')
  assert.equal(duongPhieu('abc_DEF-123456789'), '/phieu/abc_DEF-123456789')
})

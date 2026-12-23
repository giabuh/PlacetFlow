// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { trang, datTrang, roiTrang, cungTrang, thamSo, chiDuoc, moTaTrang, GOI_Y_TRANG, type PageContextRef } from '../ngu-canh.ts'

const HS: PageContextRef = { loai: 'ho-so', id: 'abc', ten: 'Sửa mái che' }
test('a page sets itself and clears only itself', () => {
  datTrang(HS)
  roiTrang({ loai: 'tong-quan', ky: 30 })
  assert.deepEqual(trang.value, HS)
  roiTrang(HS)
  assert.equal(trang.value, null)
})
test('the query names the page; the ↗ shows only on the same page and the same case', () => {
  assert.deepEqual(thamSo(HS), { trang: 'ho-so', id: 'abc' })
  assert.deepEqual(thamSo({ loai: 'tong-quan', ky: 7 }), { trang: 'tong-quan', ky: 7 })
  assert.deepEqual(thamSo(null), {})
  assert.ok(cungTrang({ loai: 'ho-so', id: 'abc' }, HS))
  assert.ok(!cungTrang({ loai: 'ho-so', id: 'x' }, HS))
  assert.ok(chiDuoc({ trang: { loai: 'ho-so', id: 'abc' } }, { cho: 'tac-dong' }, HS))
  assert.ok(!chiDuoc({ trang: { loai: 'ho-so', id: 'abc' } }, {}, HS))
  assert.ok(!chiDuoc({ trang: null }, { cho: 'tac-dong' }, HS))
  assert.equal(moTaTrang(HS), 'Hồ sơ “Sửa mái che”')
  assert.equal(moTaTrang({ loai: 'tong-quan', ky: 30 }), 'Tổng quan 30 ngày')
  assert.equal(GOI_Y_TRANG['ho-so'].length, 3)
})

test('the inbox is a page without an id', () => {
  assert.deepEqual(thamSo({ loai: 'hop-viec' }), { trang: 'hop-viec' })
  assert.ok(cungTrang({ loai: 'hop-viec' }, { loai: 'hop-viec' }))
  assert.equal(moTaTrang({ loai: 'hop-viec' }), 'Việc cần làm')
  assert.equal(GOI_Y_TRANG['hop-viec'].length, 3)
})

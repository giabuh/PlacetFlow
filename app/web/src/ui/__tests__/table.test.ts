// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterRows, pageOf, pageWindow, plain } from '../table.ts'

const rows = [{ t: 'Duyệt đề cương' }, { t: 'Giấy xác nhận' }, { t: null }]

test('plain drops case and diacritics', () => {
  assert.equal(plain('Đề Cương ĐÀO tạo'), 'de cuong dao tao')
})

test('search ignores case and diacritics', () => {
  assert.deepEqual(filterRows(rows, 'duyet', (r) => [r.t]), [rows[0]])
  assert.deepEqual(filterRows(rows, '  ', (r) => [r.t]), rows)
  assert.deepEqual(filterRows(rows, 'ĐỀ CƯƠNG', (r) => [r.t]), [rows[0]])
})

test('page is clamped and numbered from 1', () => {
  const many = Array.from({ length: 23 }, (_, i) => i)
  assert.deepEqual(pageOf(many, 3, 10), { rows: [20, 21, 22], page: 3, pages: 3, from: 21, to: 23, total: 23 })
  assert.equal(pageOf(many, 9, 10).page, 3)
  assert.equal(pageOf(many, 0, 10).page, 1)
  assert.deepEqual(pageOf([], 1, 10), { rows: [], page: 1, pages: 1, from: 0, to: 0, total: 0 })
})

test('page buttons show a window with gaps', () => {
  assert.deepEqual(pageWindow(1, 5), [1, 2, 3, 4, 5])
  assert.deepEqual(pageWindow(5, 40), [1, null, 4, 5, 6, null, 40])
  assert.deepEqual(pageWindow(1, 40), [1, 2, null, 40])
  assert.deepEqual(pageWindow(40, 40), [1, null, 39, 40])
  assert.deepEqual(pageWindow(3, 40), [1, 2, 3, 4, null, 40])
})

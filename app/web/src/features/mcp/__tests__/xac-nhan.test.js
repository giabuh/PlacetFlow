// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { linesOf, resultRows, expiresText } from '../xac-nhan.js'

test('linesOf shows before → after only when there is a before', () => {
  const card = { lines: [{ label: 'Hạn mức', before: '10', after: '20' }, { label: 'Tên', after: 'A' }, { label: 'Ghi chú', before: '', after: 'B' }] }
  assert.deepEqual(linesOf(card), [{ label: 'Hạn mức', text: '10 → 20' }, { label: 'Tên', text: 'A' }, { label: 'Ghi chú', text: 'B' }])
  assert.deepEqual(linesOf({}), [])
  assert.deepEqual(linesOf(null), [])
})

test('resultRows reads ok, failed with the message, and not run', () => {
  const rows = resultRows([
    { method: 'POST', path: '/a', status: 200, message: 'ok' },
    { method: 'PUT', path: '/b', status: 403, message: 'Không có quyền' },
    { method: 'PUT', path: '/c', status: 500 },
    { method: 'DELETE', path: '/d', status: null, message: '' },
  ])
  assert.deepEqual(rows.map((r) => [r.call, r.tone, r.text]), [
    ['POST /a', 'good', 'xong'], ['PUT /b', 'bad', 'Không có quyền'], ['PUT /c', 'bad', 'lỗi 500'], ['DELETE /d', 'neutral', 'chưa chạy'],
  ])
  assert.deepEqual(resultRows(undefined), [])
})

test('expiresText rounds minutes up and says when it is over', () => {
  assert.equal(expiresText(1_000_000 + 12 * 60000 - 1, 1_000_000), 'Hết hạn sau 12 phút')
  assert.equal(expiresText(1_000_000 + 1, 1_000_000), 'Hết hạn sau 1 phút')
  assert.equal(expiresText(1_000_000, 1_000_000), 'Thẻ đã hết hạn')
  assert.equal(expiresText(undefined, 5), 'Thẻ đã hết hạn')
})

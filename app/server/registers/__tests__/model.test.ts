// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { access, cell, definition, preview, type Book, type Sheet } from '../model.ts'

const spec = definition({ name: 'Máy', fields: [
  { name: 'Ngày', type: 'date', required: true }, { name: 'Ghi chú', type: 'text' },
  { name: 'Giá', type: 'number' }, { name: 'Duyệt', type: 'status' },
] })
const book: Book = { ...spec, owner: 'me', reader: 'read', editor: 'change', revision: 1, id: 'book' }
const sheet: Sheet = { ...access(book, { id: 'me', roles: ['quan-tri-quy-trinh'] })!, rows: [], links: [] }
const titles = 'Mã,Ngày,Ghi chú,Giá\n'
test('register imports preserve quotes, newlines, integer zero, and protected defaults', () => {
  const result = preview(sheet, '\uFEFF' + titles + '01,2024-02-29,"Máy ""A"",\nổn",0\r\n')
  assert.equal(result.length, 1)
  assert.deepEqual(result[0].data, { code: '01', fields: ['2024-02-29', 'Máy "A",\nổn', 0, 'Chờ xử lý'], linked: null })
  assert.deepEqual(result[0].errors, [])
  assert.equal(preview(sheet, (titles + '02,2024-02-29,,').replaceAll(',', '\t'))[0].errors.length, 0)
})
test('all duplicate rows and invalid values are reported before insert', () => {
  const result = preview(sheet, titles + 'Q,2025-02-29,,1e300\n q ,,,2\nB,2026-12-21')
  assert.deepEqual(result.map(r => r.errors.length), [3, 2, 1])
  assert.throws(() => preview(sheet, titles + 'q,2024-12-02,"broken,3'), /ngoặc/)
  assert.throws(() => preview(sheet, titles + 'x,2024-02-02,,3\n'.repeat(501)), /500/)
  assert.throws(() => preview(sheet, 'Mã,Ngày,Ghi chú,Giá,Duyệt\nx,2024-02-02,,3,Đã xác nhận'), /thứ tự/)
  assert.throws(() => cell(spec.fields[3], 'Đã xác nhận'), /xác nhận/)
})
test('register definition rejects invalid types, reserved names, and duplicate display names', () => {
  for (const fields of [[], [{ name: 'MÃ', type: 'text' }], [{ name: 'a', type: 'constructor' }],
    [{ name: 'A', type: 'date' }, { name: 'a', type: 'text' }]]) assert.throws(() => definition({ name: 'A', fields }))
})
test('owner must retain admin role, other administrators have no automatic access', () => {
  assert.equal(access(book, { id: 'me', roles: [] }), undefined)
  assert.equal(access(book, { id: 'other', roles: ['quan-tri-quy-trinh'] }), undefined)
  assert.equal(access(book, { id: 'a', roles: ['read'] })!.edit, false)
  assert.equal(access(book, { id: 'a', roles: ['change'] })!.edit, true)
  assert.equal(access(book, { id: 'a', roles: ['change'] })!.manage, false)
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultWorkspace } from '../../studio/workspace.ts'
import { checkRecordLink, nearMatches } from '../link.ts'
import type { Book } from '../model.ts'

const id = '11111111-1111-4111-8111-111111111111'
const book: Book = { id, name: 'Sổ A', owner: 'chu-so', reader: null, editor: null, parent: null, revision: 1, fields: [
  { name: 'Tên', type: 'text', required: true }, { name: 'Số lượng', type: 'number', required: false },
  { name: 'Ngày', type: 'date', required: false }, { name: 'Duyệt', type: 'status', required: true },
] }
const field = (key: string, type = 'string', required = true) => ({ id: key, name: 'Mục ' + key, type, required })
const start = [field('ma'), field('ten'), field('soLuong', 'long', false), field('ngay', 'string', false), field('anh', 'photo', false), field('tuyChon', 'string', false)]
const linked = (columns: Record<string, string>, code = 'ma') => ({ ...defaultWorkspace(), registers: [id], record: { register: id, code, columns } })
const codes = (...args: Parameters<typeof checkRecordLink>) => checkRecordLink(...args).map((p) => p.code)

test('a link that covers the register can be published, and so can an application without one', () => {
  assert.deepEqual(checkRecordLink(linked({ 0: 'ten', 1: 'soLuong', 2: 'ngay' }), start, book), [])
  assert.deepEqual(checkRecordLink(linked({ 0: 'ten', 2: 'han' }), [...start, field('han', 'date', false)], book), [])
  assert.deepEqual(codes(linked({ 0: 'ten', 1: 'han' }), [...start, field('han', 'date', false)], book), ['type-mismatch'])
  assert.deepEqual(checkRecordLink(defaultWorkspace(), start, undefined), [])
})
test('publication names every column the link cannot fill', () => {
  assert.deepEqual(codes(linked({ 0: 'ten', 7: 'ten' }), start, book), ['column-missing'])
  assert.deepEqual(codes(linked({ 0: 'ten', 1: 'ten' }), start, book), ['type-mismatch'])
  assert.deepEqual(codes(linked({ 0: 'anh' }), start, book), ['type-mismatch'])
  assert.deepEqual(codes(linked({ 1: 'soLuong' }), start, book), ['required-unmapped'])
  assert.deepEqual(codes(linked({ 0: 'tuyChon' }), start, book), ['required-optional'])
  assert.deepEqual(codes(linked({ 0: 'ten', 3: 'ten' }), start, book), ['controlled-column'])
})
test('a hidden column asks for nothing, a group is filled by its name, and a register out of use takes no new link', () => {
  const [name, ...rest] = book.fields
  assert.deepEqual(codes(linked({ 1: 'soLuong' }), start, { ...book, fields: [{ ...name, hidden: true }, ...rest] }), [])
  assert.deepEqual(codes(linked({ 0: 'ten', 2: 'ngay' }), start, { ...book, fields: [name, rest[0], { name: 'Nhóm', type: 'team', required: false }, rest[2]] }), [])
  assert.deepEqual(codes(linked({ 0: 'ten' }), start, { ...book, retired_at: '2026-12-01T00:00:00Z' }), ['register-missing'])
})
test('the code must be a required, readable start field and the register must accept new rows', () => {
  assert.deepEqual(codes(linked({ 0: 'ten' }, 'tuyChon'), start, book), ['code-field'])
  assert.deepEqual(codes(linked({ 0: 'ten' }, 'khongCo'), start, book), ['code-field'])
  assert.deepEqual(codes(linked({ 0: 'ten' }), start, book, ['ma']), ['code-personal'])
  assert.deepEqual(codes(linked({ 0: 'khongCo' }), start, book), ['field-missing'])
  assert.deepEqual(codes(linked({ 0: 'ten' }), start, undefined), ['register-missing'])
  assert.deepEqual(codes(linked({ 0: 'ten' }), start, { ...book, parent: 'khac' }), ['linked-register'])
})
test('a date typed the Vietnamese way finds the row that stores it', () => {
  const rows = [{ id: 'r', code: 'A', fields: ['An', 5, '2025-03-15', 'Chờ xử lý'], linked: null }]
  const link = { register: id, code: 'ma', columns: { 2: 'ngay' } }
  for (const typed of ['15/03/2025', '15-3-2025', '2025-03-15']) assert.deepEqual(nearMatches(book, rows, link, 'B', { ngay: typed }), [{ code: 'A', fields: { ngay: '2025-03-15' } }], typed)
  assert.deepEqual(nearMatches(book, rows, link, 'B', { ngay: '16/03/2025' }), [])
})

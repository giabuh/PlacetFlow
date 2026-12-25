// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { access, cell, check, definition, headers, namesIn, preview, sheetOf, showCell, teamsOf, type Book, type Entry, type Sheet } from '../model.ts'

const spec = definition({ name: 'Máy', fields: [
  { name: 'Ngày', type: 'date', required: true }, { name: 'Ghi chú', type: 'text' },
  { name: 'Giá', type: 'number' }, { name: 'Duyệt', type: 'status' },
] })
const book: Book = { ...spec, owner: 'me', readers: ['read'], editor: 'change', revision: 1, id: 'book' }
const sheet: Sheet = { ...access(book, { id: 'me', roles: ['quan-tri-quy-trinh'] })!, rows: [], links: [] }
const titles = 'Mã,Ngày,Ghi chú,Giá\n'
test('register imports preserve quotes, newlines, integer zero, and protected defaults', () => {
  const result = preview(sheet, '\uFEFF' + titles + '01,2024-02-29,"Máy ""A"",\nổn",0\r\n')
  assert.equal(result.rows.length, 1)
  assert.deepEqual(result.rows[0].data, { code: '01', fields: ['2024-02-29', 'Máy "A",\nổn', 0, 'Chờ xử lý'], linked: null })
  assert.deepEqual(result.rows[0].errors, [])
  assert.equal(preview(sheet, (titles + '02,2024-02-29,,').replaceAll(',', '\t')).rows[0].errors.length, 0)
})
test('all duplicate rows and invalid values are reported before insert', () => {
  const result = preview(sheet, titles + 'Q,2025-02-29,,1e300\n q ,,,2\nB,2026-12-21')
  assert.deepEqual(result.rows.map(r => r.errors.length), [3, 2, 1])
  assert.throws(() => preview(sheet, titles + 'q,2024-12-02,"broken,3'), /ngoặc/)
  assert.throws(() => preview(sheet, titles + 'x,2024-02-02,,3\n'.repeat(501)), /500/)
  assert.throws(() => cell(spec.fields[3], 'Đã xác nhận'), /xác nhận/)
})
const errorsOf = (text: string) => preview(sheet, text).rows.map(r => r.errors)
test('a CSV saved by Excel with Vietnamese settings goes in unchanged in meaning', () => {
  const { rows, ignored } = preview(sheet, '\uFEFFMã;Ngày;Ghi chú;Giá\r\nTB-01;15/03/2025;"Máy in; tầng 2";1.200\r\nTB-02;5/1/2025;Màn 24";1.200.000,5\r\nTB-03;5-1-2025;;1,5\r\n;;;\r\n')
  assert.deepEqual(rows.map(r => r.errors), [[], [], []])
  assert.deepEqual(rows.map(r => r.data.fields.slice(0, 3)), [['2025-03-15', 'Máy in; tầng 2', 1200], ['2025-01-05', 'Màn 24"', 1200000.5], ['2025-01-05', '', 1.5]])
  assert.deepEqual(ignored, [])
})
test('the separator is the one of the header line, not one inside a name', () => {
  const wide: Sheet = { ...sheet, fields: [{ name: 'Cỡ (dài, rộng, cao)', type: 'text', required: false }, { name: 'Loại; nhóm', type: 'text', required: false }] }
  for (const text of ['Mã;Cỡ (dài, rộng, cao);"Loại; nhóm"\nA;1, 2, 3;B', 'Mã,"Cỡ (dài, rộng, cao)",Loại; nhóm\nA,"1, 2, 3",B', 'Mã\tCỡ (dài, rộng, cao)\tLoại; nhóm\nA\t1, 2, 3\tB'])
    assert.deepEqual(preview(wide, text).rows.map(r => r.data), [{ code: 'A', fields: ['1, 2, 3', 'B'], linked: null }], text)
})
test('columns are matched by name in any order, and what is left out is named', () => {
  const result = preview(sheet, 'GIA\tghi  chu\tNgười giữ\tNGÀY\tMã\t\n1.200\tMáy\tLan\t15/03/2025\tA\t')
  assert.deepEqual(result.rows[0], { row: 2, data: { code: 'A', fields: ['2025-03-15', 'Máy', 1200, 'Chờ xử lý'], linked: null }, errors: [] })
  assert.deepEqual(result.ignored.map(i => result.titles[i]), ['Người giữ'])
  // Data under a column without a name would be lost without a word.
  assert.deepEqual(preview(sheet, 'Mã\tNgày\t\nA\t15/03/2025\tquên').ignored, [2])
})
test('names that differ only in their marks are never mixed up', () => {
  const near: Sheet = { ...sheet, fields: [{ name: 'Sơ', type: 'text', required: false }, { name: 'Số', type: 'text', required: false }] }
  assert.deepEqual(preview(near, 'Mã,Số,Sơ\nA,1,2').rows[0].data.fields, ['2', '1'])
  assert.deepEqual(preview(near, 'Mã,Số\nA,1').columns, [0, null, 1])
  assert.deepEqual(preview(near, 'Mã,So\nA,1').columns, [0, null, null])
  assert.deepEqual(preview(near, 'Mã,Số,Số\nA,1,2').columns, [0, null, null])
})
test('marks are left out of a name, never written in another way', () => {
  const pay: Sheet = { ...sheet, fields: [{ name: 'Lương', type: 'number', required: true }] }
  const asked = preview(pay, 'Mã\tLượng\nA\t12')
  assert.deepEqual([asked.columns, asked.ignored, asked.rows], [[0, null], [1], []])
  assert.deepEqual(preview(pay, 'Mã\tLượng\nA\t12', [0, 1]).rows[0].data.fields, [12])
  for (const title of ['Luong', 'LUONG', 'lương', ' Lương ']) assert.deepEqual(preview(pay, 'Mã\t' + title + '\nA\t12').columns, [0, 1], title)
  const plain: Sheet = { ...sheet, fields: [{ name: 'So luong', type: 'number', required: true }, { name: 'Ghi chú', type: 'text', required: false }] }
  assert.deepEqual(preview(plain, 'Mã\tSố lượng\tGhi  chú\nA\t12\tx').columns, [0, 1, 2])
})
test('a pasted cell that opens a quote and closes it in another cell is refused, not joined', () => {
  const list: Sheet = { ...sheet, fields: [{ name: 'Ghi chú', type: 'text', required: false }] }
  assert.throws(() => preview(list, 'Mã\tGhi chú\nA0\tx\nA1\t"loại 1\nA2\tống 5"\nA3\ty'), /dòng 3/)
  assert.deepEqual(preview(list, 'Mã\tGhi chú\nA1\t"dòng 1\ndòng 2"\nA2\tống 5"').rows.map(r => r.data.fields), [['dòng 1\ndòng 2'], ['ống 5"']])
})
test('a comma before exactly three digits is read as a decimal and says so', () => {
  const hints = (n: string) => preview(sheet, 'Mã\tNgày\tGiá\nA\t15/03/2025\t' + n).rows[0]
  assert.deepEqual([hints('1,200').data.fields[2], hints('1,200').errors, hints('1,200').hints], [1.2, [], ['Giá: “1,200” được đọc là 1,2. Nếu ý bạn là 1200, hãy viết 1.200']])
  assert.equal(hints('-12,500').hints?.length, 1)
  for (const clear of ['1,2', '1,25', '1.200', '1.200,500', '0,125', '1200,500', '']) assert.equal(hints(clear).hints, undefined, clear)
})
test('a column that is not found can be pointed at', () => {
  const text = 'Số thiết bị,Ngày KT,Giá\nA,15/03/2025,3'
  const asked = preview(sheet, text)
  assert.deepEqual([asked.columns, asked.ignored, asked.rows], [[null, null, null, 2], [0, 1], []])
  const told = preview(sheet, text, [0, 1, null, 2])
  assert.deepEqual(told.rows[0].data, { code: 'A', fields: ['2025-03-15', '', 3, 'Chờ xử lý'], linked: null })
  assert.deepEqual(told.ignored, [])
  for (const wrong of ['x', [0], [0, 0, null, 2], [0, 9, null, 2], [0, -1, null, 2], [0, 1.5, null, 2], [0, '1', null, 2]]) assert.throws(() => preview(sheet, text, wrong), /cột/)
})
test('a status in the sheet is never changed without a word', () => {
  assert.deepEqual(errorsOf('Mã,Ngày,Duyệt\nA,15/03/2025,Chờ xử lý\nB,15/03/2025,'), [[], []])
  assert.match(errorsOf('Mã,Ngày,Duyệt\nA,15/03/2025,Đã xác nhận')[0].join(), /Duyệt.*Chờ xử lý/)
})
test('impossible days and unclear numbers are refused with an example', () => {
  for (const day of ['30/02/2025', '15/13/2025', '15/03/25', 'ngày 15/03/2025', '03/2025', '15/03/2025 08:00']) assert.match(errorsOf('Mã,Ngày\nA,' + day)[0].join(), /31\/12\/2026/, day)
  for (const n of ['0.125', '1200.500', '12 cái']) assert.match(errorsOf('Mã;Ngày;Giá\nA;15/03/2025;' + n)[0].join(), /1\.200\.000/, n)
})
test('a value typed by a machine keeps its meaning: 1.234 as a number is not 1.234 as text', () => {
  assert.equal(cell(spec.fields[2], 1.234), 1.234)
  assert.equal(cell(spec.fields[2], '1.234'), 1234)
  assert.throws(() => cell(spec.fields[2], Infinity))
})
test('what the table shows is imported again as the same values', () => {
  const fields: Entry['fields'][] = [['2025-03-05', 'a "b"; c, d', 1200, 'Chờ xử lý'], ['2024-02-29', '', 1.2, 'Chờ xử lý'], ['2025-12-31', '1.200', -1234567.125, 'Chờ xử lý'], ['2025-12-31', 'x', '', 'Chờ xử lý'], ['2025-12-31', 'x', 0, 'Chờ xử lý']]
  for (const separator of ['\t', ';', ',']) {
    const line = (cells: string[]) => cells.map(v => '"' + v.replaceAll('"', '""') + '"').join(separator)
    const text = [line([...headers(sheet), 'Duyệt']), ...fields.map((row, i) => line(['M' + i, ...row.map((v, j) => showCell(spec.fields[j], v))]))].join('\r\n')
    const back = preview(sheet, text)
    assert.deepEqual(back.rows.flatMap(r => r.errors), [])
    assert.deepEqual(back.rows.map(r => r.data.fields), fields)
  }
  assert.deepEqual(fields[0].map((v, j) => showCell(spec.fields[j], v)), ['05/03/2025', 'a "b"; c, d', '1.200', 'Chờ xử lý'])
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
test('an error stands at its cell, and goes when the cell is corrected', () => {
  const pasted = sheetOf('Giá\tMã\tNgày\n12 cái\tA\t30/02/2025\n5\tA\t1/2/2025', namesIn(sheet))
  const [first, second] = check(sheet, pasted).rows
  assert.deepEqual(Object.keys(first.cells!), ['0', '1', '2'])
  assert.deepEqual(second.cells, { 1: 'Trùng mã trong bảng nhập' })
  pasted.rows[0].cells = ['12', 'B', '28/02/2025']
  assert.deepEqual(check(sheet, pasted).rows.map(r => [r.errors, r.cells]), [[[], undefined], [[], undefined]])
})
test('a team is read by its name or its id and shown by its name', () => {
  const teams = teamsOf([{ ma: 'kt', ten: 'Tổ Kỹ thuật (trực đêm)' }, { ma: 'a', ten: 'Ca (sáng)' }, { ma: 'b', ten: 'Ca (chiều)' }, { ma: 'x', ten: null }])
  assert.deepEqual(teams.map(t => t.name), ['Tổ Kỹ thuật', 'Ca (sáng)', 'Ca (chiều)', 'x'])
  const field = { name: 'Đội', type: 'team' as const, required: false }
  for (const typed of ['kt', 'Tổ Kỹ thuật', ' tổ kỹ thuật ', 'to ky thuat']) assert.equal(cell(field, typed, teams), 'kt', typed)
  assert.equal(cell(field, '', teams), '')
  assert.throws(() => cell(field, 'Tổ Điện', teams), /Tổ Điện/)
  assert.deepEqual([showCell(field, 'kt', teams), showCell(field, 'da-xoa', teams)], ['Tổ Kỹ thuật', 'da-xoa'])
})
test('a hidden column is neither asked for nor matched', () => {
  const less: Sheet = { ...sheet, fields: sheet.fields.map(f => f.name === 'Ngày' || f.name === 'Duyệt' ? { ...f, hidden: true } : f) }
  assert.deepEqual(headers(less), ['Mã', 'Ghi chú', 'Giá'])
  const { rows, ignored } = preview(less, 'Mã\tNgày\tGiá\nA\t15/03/2025\t3')
  assert.deepEqual([rows[0].errors, rows[0].data.fields, ignored], [[], ['', '', 3, 'Chờ xử lý'], [1]])
})
test('a register out of use is seen by its owner alone', () => {
  const old = { ...book, retired_at: '2026-12-01T00:00:00Z' }
  const mine = access(old, { id: 'me', roles: ['quan-tri-quy-trinh', 'change'] })!
  assert.deepEqual([mine.manage, mine.edit, mine.retired], [true, false, true])
  assert.equal(access(old, { id: 'a', roles: ['read', 'change'] }), undefined)
})

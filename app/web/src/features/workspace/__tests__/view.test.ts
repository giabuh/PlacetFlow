// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { MeasurePage, RecordPage, RecordRow } from '../../../../../server/workspaces/types.ts'
import { tallyOf } from '../../../../../server/workspaces/tally.ts'
import { boardColumns, calendarField, dayOf, figures, monthGrid, showValue } from '../view.ts'

const row = (id: string, step: string | null, extra: Partial<RecordRow> = {}): RecordRow => ({ id, title: id, step: step ? { id: step, name: 'Bước ' + step } : null,
  outcome: step ? 'open' : 'approved', ending: step ? null : 'Hoàn thành', startedAt: '2026-01-05T02:00:00Z', since: null, endedAt: null, mine: false, taskId: null, holder: null, values: {}, ...extra })
const steps = [{ id: 'a', name: 'Bước a', kind: 'staff' as const }, { id: 'b', name: 'Bước b', kind: 'staff' as const }]
const page = (rows: RecordRow[], counts: Record<string, number>, total = rows.length, truncated = false): RecordPage => ({ rows, counts, total, tally: tallyOf(rows), truncated })

test('the board has one column per step in workflow order, then the ended cases', () => {
  const columns = boardColumns(steps, page([row('1', 'b'), row('2', null), row('3', 'b')], { b: 7, approved: 1 }))
  assert.deepEqual(columns.map((c) => [c.name, c.total, c.rows.map((r) => r.id)]), [['Bước a', 0, []], ['Bước b', 7, ['1', '3']], ['Hoàn thành', 1, ['2']]])
})

test('a cancelled case is neither finished nor refused: it has its own column', () => {
  const columns = boardColumns(steps, page([row('1', null, { outcome: 'cancelled' })], { cancelled: 1, approved: 0 }))
  assert.deepEqual(columns.slice(2).map((c) => [c.name, c.total]), [['Đã hủy', 1]])
})

test('a case its sender took back has a column of its own', () => {
  const columns = boardColumns(steps, page([row('1', null, { outcome: 'withdrawn' })], { withdrawn: 1 }))
  assert.deepEqual(columns.slice(2).map((c) => [c.name, c.total]), [['Đã rút lại', 1]])
})

test('a case on a step the current version no longer has keeps its own column', () => {
  const columns = boardColumns(steps, page([row('1', 'cu')], { cu: 1 }))
  assert.deepEqual(columns.map((c) => c.id), ['a', 'b', 'cu'])
  assert.equal(columns[2]!.name, 'Bước cu')
})

test('a board limited to some steps shows only those, and a search counts what it found', () => {
  const found = page([row('1', 'a')], { a: 9, b: 4, approved: 3 })
  assert.deepEqual(boardColumns(steps, found, { stages: ['a'] }).map((c) => [c.id, c.total]), [['a', 9]])
  assert.deepEqual(boardColumns(steps, found, { searching: true }).map((c) => [c.id, c.total]), [['a', 1], ['b', 0]])
})

test('the calendar uses the first field that holds dates, else the start time', () => {
  const fields = [{ id: 'ten', name: 'Tên', type: 'string', required: true }, { id: 'hen', name: 'Hẹn', type: 'string', required: false }]
  assert.equal(calendarField(fields, [row('1', 'a', { values: { ten: 'x', hen: '2026-02-03' } }), row('2', 'a', { values: { ten: 'y', hen: null } })])?.id, 'hen')
  assert.equal(calendarField(fields, [row('1', 'a', { values: { ten: 'x', hen: '2026-02-31' } })]), undefined, 'not a day of any month')
  // A field declared a date wins over text that happens to hold days.
  const due = { id: 'han', name: 'Hạn', type: 'date', required: false }
  assert.equal(calendarField([...fields, due], [row('1', 'a', { values: { ten: 'x', hen: '2026-02-03', han: '2026-02-05' } })])?.id, 'han')
  assert.equal(calendarField([...fields, due], [row('1', 'a', { values: { ten: 'x', hen: '2026-02-03', han: null } })])?.id, 'hen')
})

test('a day is the day in Vietnam', () => {
  assert.equal(dayOf('2026-01-31T18:00:00Z'), '2026-02-01')
  assert.equal(dayOf('2026-01-31'), '2026-01-31')
  assert.equal(dayOf('khong'), '')
})

test('a month is drawn in whole weeks from Monday', () => {
  const weeks = monthGrid('2026-02')
  assert.deepEqual([weeks[0]![0], weeks[0]![6], weeks.at(-1)!.at(-1), weeks.length], ['2026-01-26', '2026-02-01', '2026-03-01', 5])
})

test('figures are the ones the server counted: a sum when asked for, else the number of cases', () => {
  const fields = [{ id: 'soLuong', name: 'Số lượng', type: 'long', required: true }]
  const g = (key: string, name: string, count: number, sum: number | null = null) => ({ key, name, count, sum })
  const answer = (groups: MeasurePage['groups'], count = 3, sum: number | null = null): MeasurePage => ({ groups, count, sum, truncated: false })
  assert.deepEqual(figures({ sum: 'soLuong' }, answer([], 412, 9000), fields), [{ id: 'sum', label: 'Tổng số lượng', value: 9000 }])
  assert.deepEqual(figures({}, answer([], 412), fields), [{ id: 'sum', label: 'Tổng số', value: 412 }])
  // An end nobody reached takes no place; a step without a case does, so the flow reads whole.
  assert.deepEqual(figures({ by: 'stage' }, answer([g('a', 'Bước a', 2), g('b', 'Bước b', 0), g('approved', 'Hoàn thành', 1), g('cancelled', 'Đã hủy', 0)]), fields).map((f) => [f.label, f.value]), [['Bước a', 2], ['Bước b', 0], ['Hoàn thành', 1]])
  assert.deepEqual(figures({ by: 'field', field: 'kho', sum: 'soLuong' }, answer([g('A', 'A', 2, 50), g(' rest', 'Các giá trị khác', 9, 7), g('', 'Chưa điền', 1, 0)]), fields).map((f) => [f.label, f.value]), [['A', 50], ['Các giá trị khác', 7], ['Chưa điền', 0]])
})

test('a value reads as a person writes it', () => {
  assert.deepEqual([showValue('long', 1200000), showValue('long', '1200'), showValue('string', '0901234567'), showValue('string', '2026-03-04'), showValue('string', true), showValue('string', null), showValue('string', '')],
    ['1.200.000', '1.200', '0901234567', '04/03/2026', 'Có', '—', '—'])
  // As app/server/workspaces/access.ts sends them: a count or a name, never a storage key.
  assert.deepEqual([showValue('file', 'bien-ban.pdf'), showValue('file', 1), showValue('photo', 2), showValue('signature', 1), showValue('photo', null)], ['bien-ban.pdf', '1 tệp', '2 ảnh', 'Đã ký', '—'])
  assert.equal(showValue('location', '{"lat":10.5,"lng":106.25,"acc":5}'), '10.500000, 106.250000')
  assert.equal(showValue('string', '<b>x</b>'), '<b>x</b>', 'text stays text')
})

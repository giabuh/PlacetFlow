// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { RecordPage, RecordRow } from '../../../../../server/workspaces/types.ts'
import { boardColumns, calendarField, dayOf, figures, monthGrid, showValue } from '../view.ts'

const row = (id: string, step: string | null, extra: Partial<RecordRow> = {}): RecordRow => ({ id, title: id, step: step ? { id: step, name: 'Bước ' + step } : null,
  outcome: step ? 'open' : 'approved', startedAt: '2026-01-05T02:00:00Z', since: null, endedAt: null, mine: false, taskId: null, values: {}, ...extra })
const steps = [{ id: 'a', name: 'Bước a', kind: 'staff' as const }, { id: 'b', name: 'Bước b', kind: 'staff' as const }]
const page = (rows: RecordRow[], counts: Record<string, number>, total = rows.length, truncated = false): RecordPage => ({ rows, counts, total, truncated })

test('the board has one column per step in workflow order, then the ended cases', () => {
  const columns = boardColumns(steps, page([row('1', 'b'), row('2', null), row('3', 'b')], { b: 7, approved: 1 }))
  assert.deepEqual(columns.map((c) => [c.name, c.total, c.rows.map((r) => r.id)]), [['Bước a', 0, []], ['Bước b', 7, ['1', '3']], ['Hoàn thành', 1, ['2']]])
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

test('figures by step come from the counts of every case, not from the rows of one page', () => {
  const r = figures({ by: 'stage' }, page([row('1', 'a')], { a: 40, b: 2, approved: 5 }, 47), { steps, fields: [] })
  assert.deepEqual(r, { items: [{ id: 'a', label: 'Bước a', value: 40 }, { id: 'b', label: 'Bước b', value: 2 }, { id: 'approved', label: 'Hoàn thành', value: 5 }], partial: false })
})

test('a sum over rows that are not all here says so', () => {
  const fields = [{ id: 'soLuong', name: 'Số lượng', type: 'long', required: true }]
  const rows = [row('1', 'a', { values: { soLuong: 5 } }), row('2', 'b', { values: { soLuong: '7' } }), row('3', 'b', { values: { soLuong: null } })]
  assert.deepEqual(figures({ sum: 'soLuong' }, page(rows, {}), { steps, fields }), { items: [{ id: 'sum', label: 'Tổng số lượng', value: 12 }], partial: false })
  assert.equal(figures({ sum: 'soLuong' }, page(rows, {}, 90), { steps, fields }).partial, true)
  assert.equal(figures({ sum: 'soLuong' }, page(rows, {}, 3, true), { steps, fields }).partial, true)
})

test('figures by month run in time order, by field start with the largest', () => {
  const rows = [row('1', 'a', { startedAt: '2026-02-01T03:00:00Z', values: { kho: 'B' } }), row('2', 'a', { values: { kho: 'A' } }), row('3', 'a', { values: { kho: 'A' } }), row('4', 'a')]
  assert.deepEqual(figures({ by: 'month' }, page(rows, {}), { steps, fields: [] }).items.map((f) => [f.label, f.value]), [['01/2026', 3], ['02/2026', 1]])
  assert.deepEqual(figures({ by: 'field', field: 'kho' }, page(rows, {}), { steps, fields: [] }).items.map((f) => [f.label, f.value]), [['A', 2], ['B', 1], ['Chưa điền', 1]])
})

test('a value reads as a person writes it', () => {
  assert.deepEqual([showValue('long', 1200000), showValue('long', '1200'), showValue('string', '0901234567'), showValue('string', '2026-03-04'), showValue('string', true), showValue('string', null), showValue('string', '')],
    ['1.200.000', '1.200', '0901234567', '04/03/2026', 'Có', '—', '—'])
  // As app/server/workspaces/access.ts sends them: a count or a name, never a storage key.
  assert.deepEqual([showValue('file', 'bien-ban.pdf'), showValue('file', 1), showValue('photo', 2), showValue('signature', 1), showValue('photo', null)], ['bien-ban.pdf', '1 tệp', '2 ảnh', 'Đã ký', '—'])
  assert.equal(showValue('location', '{"lat":10.5,"lng":106.25,"acc":5}'), '10.500000, 106.250000')
  assert.equal(showValue('string', '<b>x</b>'), '<b>x</b>', 'text stays text')
})

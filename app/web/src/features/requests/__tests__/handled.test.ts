// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decidedLine, newest, settling, type Handled, type HandledRow } from '../handled.ts'

const AUTO = 'Đang xử lý tự động', NOW = Date.parse('2026-12-24T10:00:00Z')
const row = (id: string, over: Partial<HandledRow> = {}): HandledRow => ({ processInstanceId: id, process: 'Mua sắm', title: 'Đề nghị ' + id, decision: 'duyet', decidedAt: '2026-12-24T09:59:00Z', waitingFor: AUTO, holder: null, ending: null, endedAt: null, escalation: null, issueError: null, href: null, ...over })

test('the list is asked again only for what was decided a moment ago and nobody has yet', () => {
  assert.equal(settling([row('a'), row('b', { waitingFor: null })], NOW), 'a,b')
  assert.equal(settling([row('a', { ending: 'Đã duyệt', waitingFor: null }), row('b', { waitingFor: 'Ban Giám đốc duyệt' }), row('c', { decidedAt: '2026-12-24T08:00:00Z' }), row('d', { decidedAt: null })], NOW), '')
})

test('a newer first page takes the place of the old one and leaves the older pages on screen', () => {
  const shown: Handled = { rows: [row('a'), row('b'), row('c')], total: 9, next: 3 }
  const got = newest(shown, { rows: [row('new'), row('a', { ending: 'Đã duyệt' })], total: 10, next: 2 })
  assert.deepEqual([got.rows.map((r) => [r.processInstanceId, r.ending]), got.total, got.next], [[['new', null], ['a', 'Đã duyệt'], ['b', null], ['c', null]], 10, 3])
  assert.deepEqual(newest({ rows: [], total: 0, next: null }, shown), shown)
})

test('the decision is left out when the badge says the same', () => {
  const line = (decision: string, ending: string | null) => decidedLine({ decision, ending })
  assert.deepEqual([line('tu-choi', 'Từ chối'), line('duyet', 'Đã duyệt')], ['', ''])
  assert.deepEqual([line('duyet', 'Từ chối'), line('bo-sung', null), line('duyet', 'Hoàn thành')], ['Bạn đã chọn: Duyệt', 'Bạn đã chọn: Yêu cầu bổ sung', 'Bạn đã chọn: Duyệt'])
})

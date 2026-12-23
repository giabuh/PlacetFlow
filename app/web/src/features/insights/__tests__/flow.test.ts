// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { flowRows } from '../flow.ts'

const chart = (n: number) => ({ kind: 'lines' as const, labels: Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10)), series: [{ id: 'incoming', label: 'Đến', values: Array(n).fill(1) }, { id: 'finished', label: 'Kết thúc', values: Array(n).fill(2) }] })

test('whole weeks ending today, the newest first, the oldest days as one shorter row', () => {
  assert.deepEqual(flowRows(chart(16)), [{ label: '10/11–16/11', values: [7, 14] }, { label: '03/11–09/11', values: [7, 14] }, { label: '01/11–02/11', values: [2, 4] }])
})
test('single days over seven days', () => {
  const rows = flowRows(chart(7))
  assert.deepEqual([rows.length, rows[0]], [7, { label: '07/11', values: [1, 2] }])
})

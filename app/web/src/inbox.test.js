// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AI_FILTERS, filterTasks, processCounts } from './inbox.js'

const tasks = [
  { id: 1, processKey: 'a', process: 'Bê', aiVerdict: 'hop-le' },
  { id: 2, processKey: 'b', process: 'An', aiVerdict: 'can-luu-y' },
  { id: 3, processKey: 'a', process: 'Bê' },
]
const ids = (list) => list.map((t) => t.id)

test('filterTasks filters by process and by AI verdict', () => {
  assert.deepEqual(ids(filterTasks(tasks, { process: 'a' })), [1, 3])
  assert.deepEqual(ids(filterTasks(tasks, { ai: 'hop-le' })), [1])
  assert.deepEqual(ids(filterTasks(tasks)), [1, 2, 3])
})

test('filterTasks combines both filters and keeps the order', () => {
  assert.deepEqual(ids(filterTasks(tasks, { process: 'a', ai: 'hop-le' })), [1])
  assert.deepEqual(ids(filterTasks(tasks, { process: 'b', ai: 'hop-le' })), [])
})

test('processCounts groups by process and sorts by name', () => {
  assert.deepEqual(processCounts(tasks), [{ key: 'b', name: 'An', count: 1 }, { key: 'a', name: 'Bê', count: 2 }])
  assert.deepEqual(processCounts([]), [])
})

test('AI_FILTERS lists the verdict choices', () => {
  assert.deepEqual(AI_FILTERS, [
    ['', 'Tất cả'],
    ['hop-le', 'Hợp lệ'],
    ['can-luu-y', 'Cần lưu ý'],
    ['khong-du-dieu-kien', 'Không đủ điều kiện'],
    ['khong-kha-dung', 'AI không khả dụng'],
  ])
})

// SPDX-License-Identifier: Apache-2.0
// Filters of the task inbox: pure functions over the rows of GET /api/tasks.
export const AI_FILTERS = [
  ['', 'Tất cả'],
  ['hop-le', 'Hợp lệ'],
  ['can-luu-y', 'Cần lưu ý'],
  ['khong-du-dieu-kien', 'Không đủ điều kiện'],
  ['khong-kha-dung', 'AI không khả dụng'],
]

// An empty filter matches every task; both filters must match, and the order of the list is kept.
export function filterTasks(tasks, { process = '', ai = '' } = {}) {
  return tasks.filter((t) => (!process || t.processKey === process) && (!ai || t.aiVerdict === ai))
}

// One entry per process that has tasks (a task without processKey cannot be filtered by process, so it is not counted), by name.
export function processCounts(tasks) {
  const byKey = new Map()
  for (const t of tasks) {
    if (!t.processKey) continue
    const entry = byKey.get(t.processKey) ?? { key: t.processKey, name: t.process || t.processKey, count: 0 }
    entry.count++
    byKey.set(t.processKey, entry)
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
}

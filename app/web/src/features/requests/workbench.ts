// SPDX-License-Identifier: Apache-2.0
import { processCounts } from './inbox.ts'
import type { TaskSummary } from '../../../../server/requests/types.ts'

export type Surface = 'page' | 'panel' | 'dialog'
export type WorkItem = Omit<TaskSummary, 'title' | 'initiator' | 'aiVerdict'> & { title?: string; initiator?: string | null; aiVerdict?: string | null }
export function surface(value?: string): Surface {
  return value === 'panel' || value === 'dialog' ? value : 'page'
}

// Only the current user's task projection can generate a section. In particular,
// a stale dashboard URL must not substitute a different workflow after a grant changes.
export function workbench(rows: WorkItem[], query: Record<string, string>) {
  const options = processCounts(rows)
  // A direct opening shows every assigned workflow. Explicit bookmarks retain their scope.
  const first = query.mot || undefined
  const second = query.hai || undefined
  const keys = first || second ? [...new Set([first, second].filter((key): key is string => !!key))] : options.map(o => o.key)
  const titles = new Map(options.map(p => [p.key, p.name]))
  const byKey = new Map(keys.map(key => [key, [] as WorkItem[]]))
  for (const row of rows) {
    if (row.processKey) byKey.get(row.processKey)?.push(row)
    else if (!first && !second) {
      if (!byKey.has('')) byKey.set('', [])
      byKey.get('')!.push(row)
    }
  }
  const groups = Array.from(byKey, ([key, items]) => ({
    key, items, title: key ? titles.get(key) ?? 'Không có việc được giao' : 'Việc khác',
  }))
  return { options, groups, first, second, mode: surface(query.kieu) }
}

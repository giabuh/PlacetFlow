// SPDX-License-Identifier: Apache-2.0
// The operations board (K15): for one process, where every open request stands right now. Columns are the process's
// user tasks in flow order, read from its BPMN, so a process made in the designer gets a board with no setting; a card
// is one open request; a request waiting OVERDUE_HOURS (3 days, as the overview counts) on a person is flagged.

import { STALE_HOURS } from './overview.ts'
import { verdictBy } from '../requests/verdict.ts'
import type { FlowableVariable } from '../workflow/types.ts'
import type { BoardColumn, BoardColumnSpec, BoardGraph, BoardInstance, BoardTask, OperationsBoardResult, StandingCase } from './types.ts'

export const OVERDUE_HOURS = STALE_HOURS
// A request with no open user task is in an automated step: lookups, AI screening or issuing.
export const AUTO = 'auto'

const varsOf = (list?: FlowableVariable[]): Record<string, unknown> => Object.fromEntries((list ?? []).map((x) => [x.name, x.value]))

// The user tasks of a flowGraph in the order a request meets them (breadth first from the start event).
export function boardColumns({ start, nodes, next }: BoardGraph): BoardColumnSpec[] {
  const order: BoardColumnSpec[] = []
  const seen = new Set<string>()
  const queue = start ? [start] : []
  while (queue.length) {
    const id = queue.shift()!
    if (seen.has(id) || !nodes.has(id)) continue
    seen.add(id)
    const n = nodes.get(id)!
    if (n.kind === 'userTask') order.push({ id, name: n.name || id, kind: n.supplement ? 'supplement' : 'review' })
    queue.push(...(next.get(id) ?? []))
  }
  return order
}

// Where each open request stands. The oldest open task decides (parallel steps are rare; the longest wait is what matters).
export function standing({ instances, tasks, now }: { instances: BoardInstance[]; tasks: BoardTask[]; now: number }): StandingCase[] {
  const taskOf = new Map<string, BoardTask>()
  for (const t of [...tasks].sort((a, b) => Date.parse(a.createTime) - Date.parse(b.createTime))) {
    if (!taskOf.has(t.processInstanceId)) taskOf.set(t.processInstanceId, t)
  }
  return instances.map((instance) => {
    const task = taskOf.get(instance.id) ?? null
    const hours = task && Math.max(0, Math.floor((now - Date.parse(task.createTime)) / 3_600_000))
    return { instance, task, hours, late: hours !== null && hours >= OVERDUE_HOURS }
  })
}
// Longest wait first; requests in automated steps last, by start time.
export const byWait = (a: { hours: number | null; startTime: string | null }, b: { hours: number | null; startTime: string | null }): number =>
  (b.hours ?? -1) - (a.hours ?? -1) || String(a.startTime).localeCompare(String(b.startTime))

// instances: open historic process instances with variables; tasks: their open tasks; now: epoch ms.
export function operationsBoard({ graph, instances, tasks, now }: { graph: BoardGraph; instances: BoardInstance[]; tasks: BoardTask[]; now: number }): OperationsBoardResult {
  const columns = new Map<string, BoardColumn>(boardColumns(graph).map((c) => [c.id, { ...c, cases: [] }]))
  const auto: BoardColumn = { id: AUTO, name: 'Hệ thống đang xử lý', kind: 'system', cases: [] }
  let overdue = 0
  for (const { instance: i, task, hours, late } of standing({ instances, tasks, now })) {
    const v = varsOf(i.variables)
    if (late) overdue++
    let column = auto
    if (task) {
      // A request still on an older version of the process may sit on a step the latest version no longer has.
      if (!columns.has(task.taskDefinitionKey)) columns.set(task.taskDefinitionKey, { id: task.taskDefinitionKey, name: task.name, kind: 'review', cases: [] })
      column = columns.get(task.taskDefinitionKey)!
    }
    column.cases.push({ id: i.id, title: (v.title as string | null) ?? null, initiator: (v.initiator as string | null) ?? null, aiVerdict: (v.aiVerdict as string | null) ?? null, ...(v.aiVerdict ? { aiBy: verdictBy(v) } : {}),
      startTime: i.startTime ?? null, since: task?.createTime ?? null, hours, overdue: late })
  }
  const list = [...columns.values(), auto]
  for (const c of list) c.cases.sort(byWait)
  return { columns: list, open: instances.length, overdue, overdueHours: OVERDUE_HOURS }
}

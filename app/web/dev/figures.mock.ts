// SPDX-License-Identifier: Apache-2.0
// Tổng quan, Vận hành and Quản lý for the applications of the mock (?as=ql manages them): counted from the same records their
// pages list, as the server does.
import { LINEAGE_ITEMS, lineageOf, summarize } from '../../server/insights/overview.ts'
import { WITHDRAWN } from '../../server/workflow/progress.ts'
import type { LineageResponse, OperationsBoardResponse, OverviewDays, OverviewInput, OverviewTableRow } from '../../server/insights/types.ts'
import type { CanvasGraph } from '../../server/canvas/types.ts'
import { wayIn } from './builder-fixtures.ts'
import type { AdminProcessRow } from '../../server/workflow/types.ts'
import type { RecordPage, WorkspaceSummary, WorkspaceView } from '../../server/workspaces/types.ts'

type Source = { respond: (route: string, get: boolean, body: unknown, query: string) => unknown; deployed: (key: string) => { stopped: boolean; graph: CanvasGraph } }
const HOUR = 3600_000

export function figuresMock(source: Source) {
  const get = <T>(route: string, query = '') => source.respond(route, true, undefined, query) as T
  const mine = () => get<WorkspaceSummary[]>('/workspaces').filter((a) => a.manage)
  const records = (key: string) => get<RecordPage>(`/workspaces/${key}/records`, 'limit=2000')
  const count = (key: string, outcome: string) => records(key).rows.filter((r) => r.outcome === outcome).length
  // The server's own computation over the mock's records, so a number and the box behind it always agree.
  const input = (days: OverviewDays, apps: WorkspaceSummary[]): OverviewInput => ({ view: 'admin', username: '', days, now: new Date(), processes: apps.map(({ key, name }) => ({ key, name })),
    instances: apps.flatMap(({ key }) => records(key).rows.map((r) => ({ id: r.id, processKey: key, title: r.title, startTime: r.startedAt, endTime: r.endedAt, aiHidden: true,
      endActivityId: r.outcome === 'approved' ? 'end-approved' : r.outcome === 'rejected' ? 'end-rejected' : null, deleteReason: r.outcome === 'withdrawn' ? WITHDRAWN : null, reviewed: r.ending === 'Đã duyệt' || r.outcome === 'rejected' }))) })
  return {
    operations: () => mine().map(({ key, name }) => ({ key, name })),
    board(key: string): OperationsBoardResponse | null {
      const app = mine().find((a) => a.key === key)
      if (!app) return null
      const open = records(key).rows.filter((r) => r.outcome === 'open')
      const columns = get<WorkspaceView>(`/workspaces/${key}`).steps.map((s) => ({ id: s.id, name: s.name, kind: s.kind === 'revise' ? 'supplement' as const : 'review' as const,
        cases: open.filter((r) => r.step?.id === s.id).map((r) => { const hours = Math.floor((Date.now() - Date.parse(r.since!)) / HOUR); return { id: r.id, title: r.title, initiator: null, initiatorName: null, aiVerdict: null, startTime: r.startedAt, since: r.since, hours, overdue: hours >= 72, href: `#/ung-dung/${key}/ho-so/${r.id}` } }) }))
      return { key, name: app.name, limited: false, columns: [...columns, { id: 'auto', name: 'Hệ thống đang xử lý', kind: 'system', cases: [] }], open: open.length, overdue: columns.flatMap((c) => c.cases).filter((c) => c.overdue).length, overdueHours: 72 }
    },
    table: (days: OverviewDays): OverviewTableRow[] => summarize(input(days, mine())).table ?? [],
    lineage(days: OverviewDays, metric: string | null, process: string | null): LineageResponse | null {
      const found = metric?.startsWith('process.') ? lineageOf(input(days, mine().filter((a) => a.key === process)), metric, { process }) : null
      if (!found) return null
      const { members, ...rest } = found
      return { ...rest, computedAt: new Date().toISOString(), items: members.slice(0, LINEAGE_ITEMS), more: Math.max(0, members.length - LINEAGE_ITEMS), check: null }
    },
    processes: (): AdminProcessRow[] => mine().map(({ key, name }) => ({ key, name, version: 1, deployedAt: '2026-12-01T00:00:00Z', running: count(key, 'open'), managers: ['quan-tri-quy-trinh'], hasSpec: false, health: { deadLetters: 0, oldestReviewDays: null },
      way: wayIn(source.deployed(key).graph), stopped: source.deployed(key).stopped,
      app: { pages: get<WorkspaceView>(`/workspaces/${key}`).pages.filter((p) => !p.generated).length } })),
  }
}

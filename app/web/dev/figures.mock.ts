// SPDX-License-Identifier: Apache-2.0
// Tổng quan, Vận hành and Quản lý for the applications of the mock (?as=ql manages them): counted from the same records their
// pages list, as the server does.
import type { OperationsBoardResponse, OverviewTableRow } from '../../server/insights/types.ts'
import type { AdminProcessRow } from '../../server/workflow/types.ts'
import type { RecordPage, WorkspaceSummary, WorkspaceView } from '../../server/workspaces/types.ts'

type Source = { respond: (route: string, get: boolean, body: unknown, query: string) => unknown }
const HOUR = 3600_000

export function figuresMock(source: Source) {
  const get = <T>(route: string, query = '') => source.respond(route, true, undefined, query) as T
  const mine = () => get<WorkspaceSummary[]>('/workspaces').filter((a) => a.manage)
  const records = (key: string) => get<RecordPage>(`/workspaces/${key}/records`, 'limit=2000')
  const count = (key: string, outcome: string) => records(key).rows.filter((r) => r.outcome === outcome).length
  return {
    operations: () => mine().map(({ key, name }) => ({ key, name })),
    board(key: string): OperationsBoardResponse | null {
      const app = mine().find((a) => a.key === key)
      if (!app) return null
      const open = records(key).rows.filter((r) => r.outcome === 'open')
      const columns = get<WorkspaceView>(`/workspaces/${key}`).steps.map((s) => ({ id: s.id, name: s.name, kind: s.kind === 'revise' ? 'supplement' as const : 'review' as const,
        cases: open.filter((r) => r.step?.id === s.id).map((r) => { const hours = Math.floor((Date.now() - Date.parse(r.since!)) / HOUR); return { id: r.id, title: r.title, initiator: null, aiVerdict: null, startTime: r.startedAt, since: r.since, hours, overdue: hours >= 72 } }) }))
      return { key, name: app.name, limited: false, columns: [...columns, { id: 'auto', name: 'Hệ thống đang xử lý', kind: 'system', cases: [] }], open: open.length, overdue: columns.flatMap((c) => c.cases).filter((c) => c.overdue).length, overdueHours: 72 }
    },
    table: (): OverviewTableRow[] => mine().map(({ key, name }) => ({ key, name, running: count(key, 'open'), approved: count(key, 'approved'), rejected: count(key, 'rejected'), avgHours: 30, aiWarnRate: null })),
    processes: (): AdminProcessRow[] => mine().map(({ key, name }) => ({ key, name, version: 1, deployedAt: '2026-12-01T00:00:00Z', running: count(key, 'open'), managers: ['quan-tri-quy-trinh'], hasSpec: false, health: { deadLetters: 0, oldestReviewDays: null },
      app: { pages: get<WorkspaceView>(`/workspaces/${key}`).pages.filter((p) => !p.generated).length } })),
  }
}

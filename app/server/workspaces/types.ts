// SPDX-License-Identifier: Apache-2.0
// What /api/workspaces answers. Everything is already filtered for the viewer: a page, field or record that is absent
// here is one they may not see.
import type { FlowStep, ResolvedPage } from '../studio/app.ts'
import type { Workspace } from '../studio/workspace.ts'

// GET /api/workspaces
export type WorkspaceSummary = {
  key: string
  name: string
  subject: string
  create: string
  palette: Workspace['palette']
  waiting: number // open tasks this viewer can act on
  canStart: boolean
  manage: boolean
}
// GET /api/workspaces/:key
export type WorkspaceView = WorkspaceSummary & {
  definition: string // the definition new cases start on
  open: Workspace['open']
  steps: Pick<FlowStep, 'id' | 'name' | 'kind'>[]
  pages: ResolvedPage[]
}
export type RecordValue = string | number | boolean | null
export type RecordRow = {
  id: string // process instance
  title: string
  step: { id: string; name: string } | null // null once the case has ended
  outcome: 'open' | 'approved' | 'rejected'
  startedAt: string
  since: string | null // when the open step began
  endedAt: string | null
  mine: boolean // the viewer sent it
  taskId: string | null // set only when the viewer can act on the open step
  values: Record<string, RecordValue>
}
// GET /api/workspaces/:key/records?scope=&stage=&q=&limit=&offset=
// counts: every visible case by step id, plus 'approved' and 'rejected', before stage and q are applied.
export type RecordPage = { rows: RecordRow[]; total: number; counts: Record<string, number>; truncated: boolean }
// GET /api/workspaces/:key/records/:id
export type RecordDetail = { row: RecordRow; events: { at: string; text: string }[] }

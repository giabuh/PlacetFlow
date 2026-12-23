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
  // Present when the viewer can start a case that belongs to a register row: the start field that holds its code, and the
  // start fields copied to the row. POST /api/registers/:register/match suggests existing rows.
  record?: { register: string; code: string; fields: string[] }
}
export type RecordValue = string | number | boolean | null
export type RecordRow = {
  id: string // process instance
  title: string
  step: { id: string; name: string } | null // null once the case has ended
  // cancelled: ended without a decision (expired, ticket not used). Nobody refused it. withdrawn: its sender took it back.
  outcome: 'open' | 'approved' | 'rejected' | 'cancelled' | 'withdrawn'
  ending: string | null // how it ended, in the one word every screen uses (workflow/progress.ts endWord)
  startedAt: string
  since: string | null // when the open step began
  endedAt: string | null
  mine: boolean // the viewer sent it
  taskId: string | null // set only when the viewer can act on the open step
  values: Record<string, RecordValue>
}
// GET /api/workspaces/:key/records?scope=&stage=&q=&limit=&offset=
// counts: every visible case by step id, plus 'approved', 'rejected', 'cancelled' and 'withdrawn', before stage and q are applied.
export type RecordPage = { rows: RecordRow[]; total: number; counts: Record<string, number>; truncated: boolean }
// GET /api/workspaces/:key/measure?by=stage|month|field&field=&sum=&scope=&stage=
// Computed on the server over every case the viewer can see, with the same rules as records. sum is null unless asked for.
export type MeasureGroup = { key: string; name: string; count: number; sum: number | null }
export type MeasurePage = { groups: MeasureGroup[]; count: number; sum: number | null; truncated: boolean }
// The pages of these cases that a person may open, by case id, and the open tasks they may act on.
export type CaseLinks = { cases: Map<string, string>; tasks: Set<string> }
// GET /api/workspaces/:key/records/:id
// done: the tasks this viewer completed themselves, by id: whether a send whose answer was lost is what closed a step.
export type RecordDetail = { row: RecordRow; events: { at: string; text: string }[]; done: string[] }

// SPDX-License-Identifier: Apache-2.0
// What /api/workspaces answers. Everything is already filtered for the viewer: a page, field or record that is absent
// here is one they may not see.
import type { FlowStep, ResolvedPage } from '../studio/app.ts'
import type { Workspace } from '../studio/workspace.ts'
import type { Holder } from '../requests/holder.ts'
import type { PlannedStep } from '../workflow/types.ts'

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
  stopped?: true // takes no new case for now; those already sent go on
  // Present when the viewer can start a case that belongs to a register row: the start field that holds its code, and the
  // start fields copied to the row. POST /api/registers/:register/match suggests existing rows.
  record?: { register: string; code: string; fields: string[] }
}
export type RecordValue = string | number | boolean | null
export type RecordRow = {
  id: string // process instance
  title: string
  step: { id: string; name: string } | null // null once the case has ended
  holder: Holder | null // who has the open step, as far as the viewer may know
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
// Newest first; with scope=waiting the longest wait first. counts: every case of the scope by step id, plus 'approved', 'rejected',
// 'cancelled' and 'withdrawn', before stage and q are applied. tally: the same over every case the viewer may see, whatever the scope,
// so one answer carries a list and the figures above it.
export type RecordPage = { rows: RecordRow[]; total: number; counts: Record<string, number>; tally: RecordTally; truncated: boolean }
export type RecordTally = { all: number; waiting: number; open: number; approved: number; rejected: number; cancelled: number; withdrawn: number }
// GET /api/workspaces/:key/measure?by=stage|month|field&field=&sum=&scope=&stage=
// Computed on the server over every case the viewer can see, with the same rules as records. sum is null unless asked for.
export type MeasureGroup = { key: string; name: string; count: number; sum: number | null }
export type MeasurePage = { groups: MeasureGroup[]; count: number; sum: number | null; truncated: boolean }
// The pages of these cases that a person may open, by case id, and the open tasks they may act on.
export type CaseLinks = { cases: Map<string, string>; tasks: Set<string> }
// GET /api/workspaces/:key/records/:id
// done: the tasks this viewer completed themselves, by id: whether a send whose answer was lost is what closed a step.
// steps: what is done, where it stands and what is ahead (steps.ts), as far as this viewer may know.
// names: suppliers among the values by name, with the number behind it. paper: the newest paper of the case, for whoever "Văn bản đã cấp" shows it to.
export type RecordDetail = { row: RecordRow; events: { at: string; text: string }[]; done: string[]; steps: CaseStep[]
  sender?: string // who sent it, by name, for whoever else works on the case; absent when no name is known
  names?: Record<string, string>; paper?: { id: string; issuedAt: string; revoked: boolean }
  told?: { sender: string | null; read: boolean } } // the viewer has no part in the case: a group of theirs is told of its result
// GET /api/told: "Để bạn biết" on the home page. POST /api/told/:id/read takes one off it.
export type ToldCase = { id: string; key: string; title: string; process: string; sender: string | null; outcome: 'approved' | 'rejected'; ending: string; endedAt: string }
export type CaseStep = Omit<PlannedStep, 'by'> & { exception?: string }

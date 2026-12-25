// SPDX-License-Identifier: Apache-2.0
import type { Terms } from '../org/types.ts'
import type { Holder } from '../requests/holder.ts'
import type { VerdictBy } from '../requests/types.ts'
import type { Notice } from '../registers/automation.ts'
import type { FlowableVariable } from '../workflow/types.ts'

export type BoardNode = {
  kind: string
  name?: string
  supplement?: boolean
}

export type BoardGraph = {
  start: string | null
  nodes: Map<string, BoardNode>
  next: Map<string, string[]>
}

export type BoardColumnKind = 'review' | 'supplement' | 'system'

export type BoardColumnSpec = {
  id: string
  name: string
  kind: 'review' | 'supplement'
}

export type BoardCase = {
  id: string
  title: string | null
  initiator: string | null
  initiatorName?: string | null // null when the directory does not know them
  aiVerdict: string | null
  aiBy?: VerdictBy // with aiVerdict: who found it
  startTime: string | null
  since: string | null
  hours: number | null
  overdue: boolean
  href?: string | null // where the viewer reads the case
  holder?: Holder | null // who has the open step, as far as the viewer may know
}

export type BoardColumn = {
  id: string
  name: string
  kind: BoardColumnKind
  cases: BoardCase[]
}

export type BoardInstance = {
  id: string
  processDefinitionId?: string
  startTime?: string | null
  variables?: FlowableVariable[]
}

export type BoardTask = {
  id: string
  processInstanceId: string
  processDefinitionId?: string
  taskDefinitionKey: string
  name: string
  createTime: string
  assignee?: string | null
  category?: string | null
}

// An open request and the task it waits on; task null: an automated step is running.
export type StandingCase = { instance: BoardInstance; task: BoardTask | null; hours: number | null; late: boolean }

// GET /api/progress: the open requests of every process the viewer watches, the longest wait first.
export type ProgressRow = {
  id: string
  processKey: string
  process: string
  title: string | null
  initiator: string | null
  initiatorName: string | null
  step: string | null // null: an automated step is running
  waitsFor: 'group' | 'sender' | 'system'
  holder: Holder | null // who has it, as far as the process and the viewer's read rules tell; null when nobody of the office does
  startTime: string | null
  since: string | null
  hours: number | null
  overdue: boolean
  taskId: string | null // the viewer may do this step now
  href: string | null // where the viewer reads the case; null when they may not
  remind: string | null // the item of the bulletin a reminder about this step belongs to; null when the viewer cannot send one
}
// Of one process: the step where a group has let a case wait the longest, and how many wait there.
export type SlowestStep = { key: string; process: string; step: string; name: string; waiting: number; since: string }
export type ProgressResponse = {
  slowest: SlowestStep[] // of every process where a case waits at a group past the limit, the longest wait first, whatever is filtered
  processes: OperationsProcessResponse
  counts: { open: number; overdue: number; sender: number } // of the chosen process and step
  step: string | null // the name of the step asked for
  rows: ProgressRow[]
  total: number // of the chosen filter
  page: number
  size: number
  limited: boolean // a process has more open requests than one read gives
}

export type OperationsBoardResult = {
  columns: BoardColumn[]
  open: number
  overdue: number
  overdueHours: number
}

export type AnalyzableProcess = {
  key: string
  name: string
}

export type WatchableProcess = {
  key: string
  name: string
  doc: Document
  managers: string[]
}

export type OperationsProcessResponse = AnalyzableProcess[]

export type OperationsBoardResponse = {
  key: string
  name: string
  limited: boolean
} & OperationsBoardResult

export type OverviewView = 'requester' | 'reviewer' | 'leader' | 'admin'
export type OverviewDays = 7 | 30 | 90

export type TrailEntry = {
  step?: string
  by?: string
  byName?: string
  group?: string
  at?: string
  decision?: string
  comment?: string
}

export type OverviewInstance = {
  id: string
  processKey: string
  processDefinitionId?: string
  process?: string | null
  startTime?: string | null
  endTime?: string | null
  endActivityId?: string | null
  deleteReason?: string | null
  title?: string | null
  aiVerdict?: string | null
  aiHidden?: boolean // the viewer may not know the verdict, so no rate counts the request
  initiator?: string | null
  approvers?: string
  trail?: TrailEntry[]
  reviewed?: boolean // a review step decided on it; known even when the viewer may not read the trail
  revisions?: ({ at?: string } | null | undefined)[]
}

export type OverviewTask = {
  id: string
  name?: string
  taskDefinitionKey?: string
  processInstanceId?: string
  processKey: string
  createTime?: string
  aiVerdict?: string | null
  review: boolean
  own?: boolean // a review of a case the viewer sent: it waits for somebody else
  title?: string | null // of a supplement of the viewer's own
  process?: string | null // its name, also when it is not in the scope of the figures
}

export type OverviewDocument = {
  id: string
  process_key: string
  issuer_group: string
  holder_id: string
  issued_at?: string | null
  status?: string
  doc_type?: string | null
  template?: string | null
  doc_type_label?: string | null
  process_instance_id?: string | null
}

export type OverviewDocEvent = {
  document_id: string
  kind: string
  at?: string | null
}

export type OverviewQuotaRow = {
  don_vi: string
  han_muc?: number
  da_duyet: number
  con_lai?: number
}

export type OverviewProgressItem = {
  processInstanceId: string
  title: string | null
  process: string
  current: string | null
  holder: Holder | null
  at: number | null
  of: number | null
}

export type OverviewInput = {
  view: OverviewView
  username: string
  roles?: string[]
  days: number
  now: Date
  limited?: boolean
  terms?: Partial<Terms>
  processes?: AnalyzableProcess[]
  instances?: OverviewInstance[]
  tasks?: OverviewTask[]
  dues?: Notice[] // register rows that wait for a group of the viewer
  documents?: OverviewDocument[]
  docEvents?: OverviewDocEvent[]
  quotas?: OverviewQuotaRow[] | null
  unitLabels?: Record<string, string>
  progress?: OverviewProgressItem[] | null
  passedOver?: number // open requests on a budget of a unit the viewer heads that went past them, and are in no figure here
}

export type OverviewTrend = {
  prev: number
  pct: number | null
}

export type OverviewCard = {
  id: string
  label: string
  value: number
  note: string | null
  trend: OverviewTrend | null
}

export type OverviewTableRow = {
  key: string
  name: string
  running: number
  overdue: number // of the running, the reviews that wait longer than 3 days
  completed: number // reached an approved end, whether or not anyone had to approve
  approved: number // of those, the ones a review step decided on
  rejected: number
  approvalRate: number | null // approved out of the results a review step decided on; null when there are none
  avgHours: number | null
  avgHoursBefore: number | null // the same for the period before; null when nothing ended then, or not all of it was read
  aiWarnRate: number | null
}

// How long a finished case took, over every application together, against the period before. count: how many each average is of; those of
// the period before are null when not all of it was read.
export type OverviewSpeed = { avgHours: number | null; before: number | null; count: number; countBefore: number | null }

export type OverviewChart = {
  kind: 'lines'
  labels: string[]
  series: { id: string; label: string; values: number[] }[]
}

export type OverviewQuota = {
  code: string
  unit: string
  used: number
  limit: number | undefined
  left: number | undefined
  noUnit?: true // finance keeps a budget under a code that no unit has
}

export type OverviewActivityItem = {
  at: string
  text: string
  kind: string
  decision: string | null
  who: string | null
  title: string
  count: number
}

export type OverviewResponse = {
  view: OverviewView
  days: number
  limited: boolean
  cards: OverviewCard[]
  explain: Record<string, string>
  chart: OverviewChart | null
  progress: OverviewProgressItem[] | null
  table: OverviewTableRow[] | null
  speed: OverviewSpeed | null // of the whole organization, for the leadership
  passedOver: number
  quotas: OverviewQuota[] | null
  activity: OverviewActivityItem[]
}

export type LineageKind = 'hoSo' | 'quyetDinh' | 'viec' | 'dong' | 'vanBan' | 'phieu' | 'soChiCu'
export type LineageUnit = 'count' | 'hours' | 'percent' | 'vnd'

export type LineageSource = {
  name: string
  detail: string
}

export type LineageMember = {
  kind: LineageKind
  id: string | null
  title: string
  at: string | null | undefined
  note: string | null
  href: string | null
  locked?: true // a case the viewer may follow but not open
  holder?: Holder | null // of an open case: who has it, and since when
  since?: string | null
  with?: 'sender' | 'system' // nobody else has it: the sender adds to it, or an automatic step runs
}

export type LineageResult = {
  metric: string
  label: string
  value: number | null
  unit: LineageUnit
  period: { from: string; to: string } | null
  previous: { value: number } | null
  ratio: { counted: number; of: number } | null
  limited: boolean
  rule: string
  sources: LineageSource[]
  members: (LineageMember & { caseId?: string | null })[] // caseId: the case behind a member with no address yet
}

export type LineageResponse = Omit<LineageResult, 'members'> & {
  computedAt: string
  items: LineageMember[]
  more: number
  check: { sum: number; matches: boolean } | null
}

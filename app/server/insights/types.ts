// SPDX-License-Identifier: Apache-2.0
import type { Terms } from '../org/types.ts'
import type { VerdictBy } from '../requests/types.ts'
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
  aiVerdict: string | null
  aiBy?: VerdictBy // with aiVerdict: who found it
  startTime: string | null
  since: string | null
  hours: number | null
  overdue: boolean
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
  taskDefinitionKey: string
  name: string
  createTime: string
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
  documents?: OverviewDocument[]
  docEvents?: OverviewDocEvent[]
  quotas?: OverviewQuotaRow[] | null
  unitLabels?: Record<string, string>
  progress?: OverviewProgressItem[] | null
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
  aiWarnRate: number | null
}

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
  quotas: OverviewQuota[] | null
  activity: OverviewActivityItem[]
}

export type LineageKind = 'hoSo' | 'quyetDinh' | 'viec' | 'vanBan' | 'phieu' | 'soChiCu'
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

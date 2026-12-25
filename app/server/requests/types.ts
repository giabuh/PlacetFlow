// SPDX-License-Identifier: Apache-2.0
import type { FastifyBaseLogger } from 'fastify'
import type * as platform from '../infra/platform.ts'
import type { AuthUser } from '../infra/platform.ts'
import type { AiLogger, ChatFn, ChatMessage } from '../ai/types.ts'
import type { DeviceKind } from '../canvas/types.ts'
import type { createHopDenOutbox } from '../ekg/hop-den-outbox.ts'
import type { createImpactService } from '../ekg/service.ts'
import type { createSync } from '../ekg/sync.ts'
import type { LiveHub, RequestSeal } from '../ekg/types.ts'
import type { RecordName } from '../org/record-name.ts'
import type { TermKey, Terms } from '../org/types.ts'
import type { LinkedBlock, RuleResult, SourceRegistry, StaffStep } from '../sources/types.ts'
import type { Holder } from './holder.ts'
import type { Withdrawal } from './withdraw.ts'
import type { ApprovalTrailRow, DescribedField, DeviceInfo, EmptyField, FlowableProcessDefinition, FlowableVariable, FormProperty, PlannedStep, ScreeningConfig, StepProgress, TypedFlowableVariable } from '../workflow/types.ts'

export type IdentityLink = {
  type: string
  group?: string | null
  user?: string | null
}

export type FlowableTask = {
  id: string
  name: string
  taskDefinitionKey: string
  processInstanceId: string
  processDefinitionId: string
  assignee: string | null
  category?: string | null
  createTime?: string
  variables?: FlowableVariable[]
  groups?: string[]
  users?: string[]
}

export type FlowableProcessInstance = {
  id: string
  processDefinitionId: string
  processDefinitionKey?: string
  processDefinitionName?: string | null
}

export type FlowableHistoricInstance = {
  id?: string
  processDefinitionId: string
  processDefinitionKey?: string
  processDefinitionName?: string | null
  startTime?: string
  endTime?: string | null
  endActivityId?: string | null
  deleteReason?: string | null
  variables?: FlowableVariable[]
}

export type FlowableHistoricVarItem = {
  variable: {
    name: string
    value: unknown
  }
}

export type RevisionChange = {
  id: string
  name?: string
  before: unknown
  after: unknown
}

export type RevisionEntry = {
  at: string
  actor: string
  question: string
  comment: string
  reply?: string // what the sender answered beside the changes
  changes: RevisionChange[]
}

export type MissingField = {
  id: string
  name: string | undefined
}

export type DraftValidation = {
  values: Record<string, unknown>
  missing: MissingField[]
}

export type RequestGuidance = {
  summary: string
  nextAction: 'supplement' | 'documents' | 'done' | 'contact' | 'wait'
  label: string
  problem?: true // the summary says something the state alone does not
  holder?: Holder // who has the open step, as far as it is known
}

export type TroLyViec = 'duyet-nhanh' | 'soan-y-kien' | 'xep-viec' | 'nhac' | 'giao-tam'

export type TroLyMark = {
  viec: TroLyViec
  cau: string
  kenh?: 'mcp'
}

export type ScreeningVerdict = 'khong-du-dieu-kien' | 'khong-kha-dung' | 'can-luu-y' | 'hop-le'

// Who a verdict comes from: the rules of the process and the checks in code, or a model that read the content.
export type VerdictBy = 'luat' | 'ai'

export type ScreeningAiResult = {
  flag: boolean
  reason?: string
  aiNgoai?: boolean
  boi?: 'luat' // decided in code, no model was asked
}

export type ScreeningVerdictResult = {
  verdict: ScreeningVerdict
  review: string
  by: VerdictBy
}

export type ReviewField = {
  name: string
  free: boolean
  text: string
}

export type ReadAttachmentResult = { text: string; unreadable?: undefined } | { unreadable: string; text?: undefined }

export type ReviewInput = {
  objects: Record<string, unknown>
  vars: Record<string, unknown>
  formProps: FormProperty[]
  sources: SourceRegistry
}

export type ReviewDeps = {
  chat?: ChatFn
  readAttachment?: (key: string) => Promise<ReadAttachmentResult>
  log?: AiLogger
}

export type ScreeningLog = AiLogger & {
  info: (obj: Record<string, unknown>, msg?: string) => void
  error: (obj: Record<string, unknown>, msg?: string) => void
}

export type DeviceHeadResult = { mine: boolean } | false
export type DeviceGetHead = (key: string) => Promise<DeviceHeadResult>

export type DeviceEvidenceEntry =
  | { kind: 'photo' | 'signature'; sha256: string[] }
  | { kind: 'photo' | 'signature'; loi: string }
  | { kind: DeviceKind; value: unknown }

export type StepUpUser = {
  id?: string
  acr?: string | null
  authTime?: number | null
  sid?: string | null
}

export type RequestRow = {
  id?: number
  owner?: string
  process_instance_id: string
  process_key?: string
  title: string
  created_at?: string
  [key: string]: unknown
}

export type ProcessCatalogStep = {
  id: string
  name: string
  state: string
  who?: string // who will be asked, when it is known before sending
  when?: string // of a step only some requests pass: the rule of the process for it, without a figure
  review?: boolean // whether they decide; else they do a piece of work
}

export type ProcessCatalogField = FormProperty & {
  hint?: string
  // The value is the tax code of a supplier the sender may find by name. nameField: what takes the name of one who is not in the list.
  supplier?: import('../sources/suppliers.ts').SupplierField
}

export type ProcessCatalogItem = {
  workspace?: import('../studio/workspace.ts').Workspace
  id: string
  key: string
  name: string | null
  fields: ProcessCatalogField[]
  description: string
  department: string
  starters: string[]
  steps: ProcessCatalogStep[]
  document: string | null
  congKhai: string | null
}

export type ProcessCatalogResponse = ProcessCatalogItem[]

export type PreflightResponse = {
  missing: MissingField[]
  rule: RuleResult | null
  ai: ScreeningAiResult | null | undefined
  verdict: ScreeningVerdict
  review: string
  by: VerdictBy
  nextSteps: string[]
  blocked?: string // sending will be refused, and why: only the sender could approve it
  about?: Record<string, string> // reason -> the form field it is about; absent for a reason about data the sender does not enter
}

// GET /api/requests/suppliers
export type SuppliersResponse = import('../sources/suppliers.ts').Supplier[]

export type CreateRequestResponse = RequestRow
// POST /api/requests/sent. waiting: not known yet, for ten minutes at most. none: it became nothing and never will.
export type SentResponse = { state: 'received'; process_instance_id: string } | { state: 'gone' | 'waiting' | 'none' }

export type RequestListItem = RequestRow & {
  process: string | null
  amount: number | null // when the process says which field is the amount
  status: string
  done: boolean
  running: boolean
  comment: unknown
  taskId: string | null
  waitingSince: string | null // since when the open step waits
  overdue: boolean
  escalation: string | null
  guidance: RequestGuidance
  revisions: RevisionEntry[]
}

export type RequestsResponse = RequestListItem[]

export type TimelineSeal = RequestSeal

export type TimelineEvent = {
  at: string
  text: string
}

export type RequestTimelineResponse = {
  processInstanceId: string
  process: string | null
  processKey: string | null
  title: unknown
  status: string
  done: boolean
  running: boolean
  waitingSince: string | null
  overdue: boolean
  taskId: string | null
  documentId: string | null
  paper: { revoked: boolean; note: string } | null // the newest paper was revoked or replaces a revoked one; null: nothing happened to it
  steps: PlannedStep[]
  progress: StepProgress | null
  events: TimelineEvent[]
  seals: TimelineSeal[]
  sent: DescribedField[] | null // what the sender entered, as the case holds it now; null when the definition cannot be read
  guidance: RequestGuidance
  resend: ResendForm | null // only for a request that ended without an approval, or one whose paper was revoked
  passedOver: { steps: string[]; reason: string } | null // reviews nobody was asked for, and why the process went past them
  canWithdraw: boolean // no person has completed a step yet (withdraw.ts checks it again)
  asksMore: boolean // whoever holds the open step can send it back for more
}
// The start form of such a request as it was sent. again: the fields to be filled in anew, by name.
export type ResendForm = { definition: string; fields: { id: string; name: string; type: string; device?: DeviceKind }[]; values: Record<string, string>; again: string[] }

// Somebody reminded this person of the task (D63). by: as the person reads it, "Ban Giám đốc" or a name.
export type Reminder = { by: string; at: string }

export type TaskSummary = {
  workspace?: import('../studio/workspace.ts').Workspace
  processDefinitionId?: string
  mode?: 'staff' | 'review' | 'supplement'
  id: string
  name: string
  taskDefinitionKey: string
  createTime: string | undefined
  title: unknown
  initiator: unknown
  initiatorName: string | null // as the staff list or the record of the case has it; null: only the login is known
  amount: number | null // what the case would spend, when its process says which field that is and the step may read it
  overdue: boolean
  reminder: Reminder | null
  aiVerdict: unknown
  aiBy?: VerdictBy // with aiVerdict: who found it
  ruleWhy: string | null // the first reason why the rules failed, for whoever may read it on the case
  question: string | null // at the sender's own supplement: what they are asked
  ownRequest: boolean
  escalation: string | null
  processKey: string | null
  process: string | null
  impactLevel: string | null
  impactWhy: string | null // for a high level: what makes it so, in a few words
  impactFailed: boolean
  review: boolean | null
}

export type TasksResponse = TaskSummary[]

export type TaskWriteSummary = {
  nguon: string
  phongBan: string
  thaoTac: string
}

export type TaskStaffStep = {
  step: string | null
  fields: Array<{ id: string | null; name: string | null; value: unknown; device?: DeviceKind }>
}

export type TaskDetailResponse = {
  page?: import('../studio/enrollment/manifest.ts').TaskPage
  processDefinitionId?: string
  processInstanceId?: string
  id: string
  taskDefinitionKey: string
  name: string
  process: string | null
  processKey: string | null
  initiator: unknown
  initiatorName: string | null
  amount: number | null
  ownRequest: boolean
  ownRequestNote: string // who decides instead of the sender
  reminder: Reminder | null
  form: ProcessCatalogField[]
  details: DescribedField[]
  empty: EmptyField[] // what the sender left empty; none at the sender's own step
  ai: { verdict: unknown; review: unknown; by: VerdictBy; aiNgoai?: true } | null
  ruleReasons: unknown
  issueError: unknown
  approvedAt: string | null // when this reader approved the case, if that was their last decision on it and it is with them again
  escalation: string | null
  lastComment: unknown
  changes: RevisionChange[]
  revisions: RevisionEntry[]
  linked: LinkedBlock[]
  rule: RuleResult | null
  mode: 'review' | 'staff' | 'supplement'
  staffData: TaskStaffStep[]
  // Whether there is an amount and a paying unit, so whether GET /api/tasks/:id/impact has an answer.
  expense: boolean
  ghi: TaskWriteSummary[]
  needsPasskey: boolean
}

export type PasskeyStatusResponse = {
  registered: boolean
}

export type TaskCompleteResponse = {
  ok: true
}

export type BatchSkippedItem = {
  id: string
  message: string
  closed?: true
  refresh?: true
}

export type BatchUnconfirmedItem = {
  id: string
  message: string
}

export type TaskBatchResponse = {
  done: string[]
  skipped: BatchSkippedItem[]
  unconfirmed?: BatchUnconfirmedItem[]
}

export type HandledRequestItem = {
  processInstanceId: string
  process: string | null
  title: unknown
  initiatorName: string | null
  amount: number | null // of a request for money whose amount this person may read
  decision: string | null // this person's own last decision on it, and when
  decidedAt: string | null
  waitingFor: string | null // null once it has ended
  holder: Holder | null // who has it now, when this person may know
  withSender: boolean // it waits for its sender to supplement it
  ahead: { name: string; maybe?: true }[] // while no person has it: the steps that come, the paper last. maybe: only some cases pass it
  ending: string | null // how it ended (workflow/progress.ts endWord)
  endedAt: string | null
  escalation: string | null
  issueError: unknown // of an issuing that failed and waits for a person
  paper: 'issuing' | 'issued' | null // the system is issuing the paper now, or the case has ended with one
  href: string | null // where this person reads the case
}

// GET /api/handled?limit=&offset=&dang-chay=1 (the running ones only). The latest decision first. next: the offset of the older ones, null when there are none.
export type HandledResponse = { rows: HandledRequestItem[]; total: number; next: number | null }

export type UploadFileResponse = {
  key: string
}

export type FlowableTaskVariable = FlowableVariable & {
  scope?: string
}

export type RequestAccessCtx = {
  gw: typeof platform.gw
  bffToken: typeof platform.bffToken
  getFile: typeof platform.getFile
  log: FastifyBaseLogger
  words: () => Promise<Terms>
  w: (key: TermKey) => Promise<string>
  W: (key: TermKey) => Promise<string>
  taskForm: (svc: string, taskId: string) => Promise<FormProperty[]>
  startForm: (svc: string, processId: string) => Promise<FormProperty[]>
  deviceInfoOf: (svc: string, definitionId: string) => Promise<DeviceInfo>
  recordName: RecordName
  ekg?: ReturnType<typeof createImpactService> | null
  ekgSync?: ReturnType<typeof createSync> | null
  hopDenOutbox?: ReturnType<typeof createHopDenOutbox> | null
  live?: LiveHub | null
  resumeWithdrawal: Withdrawal['resumeWithdrawal']
  deps?: { evidenceMs?: number; [key: string]: unknown }
}

export type RequestAccess = {
  allowedTask: (svc: string, user: AuthUser, taskId: string) => Promise<FlowableTask>
  readTaskForm: (svc: string, taskId: string) => Promise<FormProperty[]>
  startableDefinition: (svc: string, user: AuthUser, processId: unknown) => Promise<FlowableProcessDefinition>
  requireLatest: (svc: string, def: Pick<FlowableProcessDefinition, 'id' | 'key'>) => Promise<void>
  completeTask: (svc: string, user: AuthUser, task: FlowableTask, values: unknown, opts?: { troLy?: TroLyMark; daXem?: string | null; reply?: string }) => Promise<void>
  ownCaseError: (vars: Record<string, unknown>, task: { id: string }) => Promise<Error>
  checkAttachment: (values: Record<string, unknown>) => void
  passkeyTask: (svc: string, task: Pick<FlowableTask, 'processDefinitionId' | 'taskDefinitionKey'>) => Promise<boolean>
  taskHasFile: (svc: string, user: AuthUser, taskId: unknown, key: string) => Promise<boolean>
}

export type { ApprovalTrailRow, ChatMessage, FlowableProcessDefinition, FlowableVariable, FormProperty, ScreeningConfig, StaffStep, TypedFlowableVariable }

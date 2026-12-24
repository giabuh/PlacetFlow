// SPDX-License-Identifier: Apache-2.0
import type { GwOptions } from '../infra/platform.ts'
import type { DeviceKind } from '../canvas/types.ts'
import type { RoleRow, UnitRow } from '../org/types.ts'
import type { SourceColumn, SourceDef, SourceRegistry } from '../sources/types.ts'

export type { DeviceKind, RoleRow, SourceColumn, SourceDef, SourceRegistry, UnitRow }

export type GwCall = (token: string, path: string, opts?: GwOptions) => Promise<unknown>

export type LogFn = (obj: Record<string, unknown>, msg?: string) => void
export type WorkflowLog = {
  info: LogFn
  warn?: LogFn
  error: LogFn
}

export type FieldMeaning = 'amount' | 'unit' | 'category' | 'vendor' | 'deadline' | 'wording' | 'vendorName'

export type TemplateCode = 'giay-xac-nhan' | 'phieu-xac-nhan-chung' | 'ban-hanh-de-cuong' | 'phieu-phe-duyet'

export type ProcessMeta = {
  description: string
  department: string
  managers: string[]
}

export type ScreeningConfig = {
  criteria: string[]
  normal: string[]
  fields: string[]
  context: string[]
  attachment: boolean
}

export type HintLine = {
  line: string
  id: string | null
  text: string
}

export type StartFormProp = {
  id: string
  type: string
  required: boolean
}

export type LookupDecl = {
  order: number
  name: string
  view: string
  column: string
  from: string
}

export type WriteFieldDecl =
  | { column: string; from: string; value?: undefined }
  | { column: string; value: string; from?: undefined }

export type WriteDecl = {
  view: string
  op: 'them' | 'sua'
  key: { column: string; from: string }
  fields: WriteFieldDecl[]
}

export type WriteTaskDecl = WriteDecl & { task: string }

export type PluginDecl = import('../plugins/types.ts').PluginPin & {
  plugin: string
  major: number
  config: Record<string, string | number>
  inputs: Record<string, string>
}

export type PluginTaskDecl = PluginDecl & { task: string }

export type DeviceInfo = {
  taskFields?: import('./task-fields.ts').TaskFields
  deviceFields: Record<string, DeviceKind>
  dateFields: string[]
  countedFields: Record<string, import('./day.ts').DayCount>
  deadlines: string[]
  passkeySteps: string[]
}

export type FormEnumValue = {
  id: string
  name?: string
}

export type FormProperty = {
  id: string
  name?: string
  type: string
  required?: boolean
  writable?: boolean
  readable?: boolean
  enumValues?: FormEnumValue[]
  device?: DeviceKind
  notPast?: true // a day from today on
  count?: import('./day.ts').DayCount // the days between two other fields: worked out, never typed
  value?: unknown
}

export type FlowableVariable = {
  name: string
  type?: string
  value: unknown
}

export type TypedFlowableVariable = {
  name: string
  type: 'string' | 'long' | 'double' | 'boolean'
  value: string | number | boolean
}

export type DescribedField = {
  id: string
  name: string | undefined
  value: unknown
  named?: string // a supplier by name, with the number the field holds behind it
  device?: DeviceKind
}

// asked: the process speaks of it, so its being empty is told to whoever decides.
export type EmptyField = { id: string; name: string | undefined; asked?: true }

export type FlowableJob = {
  id: string
  processInstanceId: string
  processDefinitionId: string
  elementId?: string | null
  elementName?: string | null
  handlerType?: string | null
  createTime?: string | null
  exceptionMessage?: string | null
  retries?: number
  [key: string]: unknown
}

export type FlowableProcessDefinition = {
  id: string
  key: string
  name?: string | null
  version: number
  deploymentId: string
  [key: string]: unknown
}

export type FlowablePage<T> = {
  data: T[]
  total: number
}

export type ProcessOutcome = 'approved' | 'rejected' | 'cancelled' | 'withdrawn'

export type FlowNode = {
  id: string
  kind: string
  name: string
  review: boolean
  supplement: boolean
  staff?: boolean
  issue: boolean
  attachedTo?: string
  duration?: string
}

export type FlowGraph = {
  start: string | null
  nodes: Map<string, FlowNode>
  next: Map<string, string[]>
  labels: Map<string, string>
}

export type FlowGraphJsonNode = {
  id: string
  kind: string
  name: string
  review: boolean
  supplement: boolean
  issue: boolean
  staff?: boolean
  attachedTo?: string
  duration?: string
}

export type FlowGraphJsonEdge = {
  from: string
  to: string
  label?: string
}

export type FlowGraphJson = {
  start: string | null
  nodes: FlowGraphJsonNode[]
  edges: FlowGraphJsonEdge[]
}

export type ApprovalTrailRow = {
  step: string
  by?: string
  byName?: string
  group?: string
  at?: string
  decision?: string
  comment?: string
  exception?: string // why it was approved although a rule failed: for whoever wrote it, never for the sender (D70)
}

export type StepState = 'done' | 'current' | 'next' | 'maybe'

export type PlannedStep = {
  id: string
  name: string
  state: StepState
  issue?: boolean
  supplement?: boolean
  by?: string
  byName?: string
  at?: string
  decision?: string
  comment?: string
  who?: string // of a step still ahead: who will be asked, and when, as far as it is known
  when?: string
}

export type StepProgress = {
  at: number
  of: number
}

export type UploadedFile = {
  name: string
  content: string
}

export type PackageXmlFile = {
  name: string
  xml: string
}

export type ProcessPackageInput = {
  bpmn: string
  dmns: string[]
}

export type UnresolvedRef = {
  kind: string
  value: string
  lookup?: string
  at?: string
  element?: string | null
  decision?: string
  message: string
}

export type BpmnValidationContext = {
  key: string
  decisions: string[]
  inputs: Set<string>
  lookupNames: string[]
  taken: Set<string>
  refOf: (name: unknown, before?: number) => { kind: string; value: string; lookup: string } | null
}

export type ValidatePackageResult = {
  key: string
  decisions: string[]
}

export type DeployPackageResult = {
  key: string
  deploymentId: string
  decisions: string[]
}

export type UnchangedPackageResult = {
  key: string
  deploymentId: string
  unchanged: true
}

export type ProcessHealth = {
  deadLetters: number
  oldestReviewDays: number | null
}

export type AdminProcessRow = {
  key: string
  name: string | null
  version: number
  deployedAt: string
  running: number
  managers: string[]
  way: string | null // who sends and who decides, on one line; null when the canvas cannot read it
  stopped: boolean // takes no new case; the open ones run on
  hasSpec: boolean
  health: ProcessHealth | null
  app?: { pages: number } // an application (it declares giaoDien), and how many pages were arranged by hand
  refusals?: string[] // why the next publication would refuse it: a write or an issue that can be reached without an approval, or a shape that allows it
  fixIn?: 'file' // with refusals: the canvas can only show it, so the BPMN file has to be corrected and uploaded again
}

export type AdminProcessesResponse = AdminProcessRow[]

export type DeployProcessResponse =
  | (UnchangedPackageResult & { specStripped: string | null; warnings: string[] })
  | (DeployPackageResult & { specStripped: string | null; warnings: string[] })

export type PreviewRole = {
  code: string
  label: string
}

export type PreviewLookup = {
  name: string
  source: { view: string; label: string; department: string }
  column: string
  from: string
}

export type PreviewRule = {
  key: string
  name: string
  purpose: 'condition' | 'approval-level' | 'other'
  picks: string
  inputs: string[]
  outputs: string[]
  rows: Array<{ when: string[]; then: string[] }>
}

export type PreviewApprovalWho =
  | { column: string; source: string }
  | { groups: string[] }
  | null

export type PreviewApproval = {
  id: string
  name: string
  kind: 'supplement' | 'review'
  who: PreviewApprovalWho
  decisions: string[]
  when: string[]
}

export type PreviewSteps = {
  info: {
    name: string
    key: string
    description: string
    department: string
    starters: PreviewRole[]
    managers: PreviewRole[]
  }
  fields: Array<{
    id: string
    label: string
    kind: string
    options: Array<{ id: string; label: string }>
    required: boolean
  }>
  lookups: PreviewLookup[]
  rules: PreviewRule[]
  approvals: PreviewApproval[]
  timers: string[]
  ai: {
    criteria: string[]
    normal: string[]
    fields: string[]
    context: string[]
    attachment: boolean
  } | null
  document: {
    template: { code: string; label: string }
    ledger: { amount: string; unit: string } | null
  }
}

export type PreviewPackageResult = {
  key: string
  name: string
  steps: PreviewSteps
}

export type PreviewProcessResponse =
  | { ok: false; problems: string[]; graph: FlowGraphJson | null }
  | {
    ok: true
    key: string
    name: string
    replaces: { version: number; running: number } | null
    specStripped: string | null
    opensInCanvas: boolean
    warnings: string[]
    steps: PreviewSteps
    graph: FlowGraphJson
  }

export type DeadLetterJob = {
  id: string
  processKey: string
  processInstanceId: string | null
  title: string | null
  elementId: string | null
  elementName: string | null
  handlerType: string | null
  createTime: string | null
  error: string | null
}

export type DeadLettersResponse = DeadLetterJob[]

export type RetryDeadLetterResponse = {
  ok: true
  id: string
  processInstanceId: string | null
  elementId: string | null
}

// SPDX-License-Identifier: Apache-2.0
import type { OrgWords, Terms } from '../org/types.ts'
import type { CongKhai, Personal } from '../workflow/cong-khai.ts'
import type { DayCount } from '../workflow/day.ts'
import type { PluginManifest } from '../plugins/types.ts'
import type { ProcessSpec } from '../builder/types.ts'
import type { SourceColumn, SourceDef, SourceRegistry } from '../sources/types.ts'
import type { FlowGraphJson, FlowGraphJsonEdge, FlowGraphJsonNode, TypedFlowableVariable } from '../workflow/types.ts'

export type CanvasFormat = 'placetflow-canvas/1'

export type NodeKind =
  | 'start'
  | 'lookup'
  | 'rule'
  | 'branch'
  | 'approval'
  | 'approvalTask'
  | 'staff'
  | 'revise'
  | 'screening'
  | 'issue'
  | 'issueTask'
  | 'write'
  | 'plugin'
  | 'end'

export type DeviceKind = 'photo' | 'signature' | 'location' | 'scan'

export type CanvasFieldType = 'string' | 'long' | 'date' | 'enum' | 'file' | DeviceKind

export type CanvasDecision = 'duyet' | 'tu-choi' | 'bo-sung'

export type CanvasOp = '==' | '!=' | '<' | '>' | '<=' | '>='

export type CanvasPoint = { x: number; y: number }
export type CanvasSize = { w: number; h: number }

export type CanvasLicence = {
  id: string
  copyright: string[]
}

export type CanvasProcessMeta = {
  key: string
  keySource: 'name' | 'imported' | 'deployed'
  name: string
  description: string
  department: string
  managers: string[]
  starters: string[] | null
  licence: CanvasLicence | null
  doc: string
  congKhai?: CongKhai
  workspace?: import('../studio/workspace.ts').Workspace
  luuTru?: number
}

export type CanvasViewOnly = {
  reasons: string[]
}

export type CanvasLookup = {
  order: number
  name: string
  view: string
  column: string
  from: string
}

export type CanvasTableType = 'string' | 'number' | 'boolean'

export type CanvasTableInput = {
  var: string
  type: CanvasTableType
  label: string
}

export type CanvasOutputValue =
  | { from: 'custom'; code: string | number | boolean; label?: string }
  | { from: 'group'; code: string; label?: string }
  | { from: 'choice'; code: string; field: string; label?: string }
  | { from: 'data'; var: string; label?: string; code?: undefined }

export type CanvasTableOutput = {
  name: string
  type: CanvasTableType
  label: string
  values?: CanvasOutputValue[]
}

export type CanvasTableRow = {
  id: string
  cells: string[]
  out: string[]
  note: string
}

export type CanvasTable = {
  key: string
  file: string
  fileId: string
  fileName: string
  name: string
  hit: 'COLLECT' | 'FIRST' | 'UNIQUE'
  role: 'reasons' | 'value' | 'branch'
  inputs: CanvasTableInput[]
  outputs: CanvasTableOutput[]
  rows: CanvasTableRow[]
}

export type CanvasScreening = {
  criteria: string[]
  normal: string[]
  fields: string[]
  context: string[]
  attachment: boolean
}

export type CanvasDocument = {
  template: string | null
  ledger: { amount: string; unit: string } | null
}

export type CanvasEnumValue = {
  id: string
  name: string
}

export type CanvasField = {
  id: string
  name: string
  type: CanvasFieldType
  required: boolean
  values?: CanvasEnumValue[]
  hint?: string
  meaning?: string
  personal?: Personal
  count?: DayCount // a number of the sender's form, counted from two of its dates
}

export type CanvasCondition = {
  var: string
  op: CanvasOp
  value?: string | number | boolean
  ref?: string
}

export type CanvasBranchRow = {
  id: string
  when: CanvasCondition[]
  reason: string
}

export type CanvasWriteField = {
  column: string
  from: string | null
  value: string | null
}

export type CanvasWriteProps = {
  view: string
  op: 'them' | 'sua'
  key: { column: string; from: string }
  fields: CanvasWriteField[]
}

export type CanvasPluginProps = import('../plugins/types.ts').PluginPin & {
  plugin: string
  major: number
  config: Record<string, string | number>
  inputs: Record<string, string>
}

export type CanvasApprovalProps = {
  groups: string[] | null
  groupFrom: string | null
  decisions: CanvasDecision[]
  exceptionNote: boolean
  confirm?: 'passkey' | null
  reads?: string[] // what this step may see of what came before it; absent means all of it
}

export type CanvasStaffProps = {
  groups: string[] | null
  groupFrom: string | null
  fields: CanvasField[]
  dispatch?: true
  reads?: string[]
}

export type CanvasNodeTimer = {
  id: string
  duration: string
  edge: string | null
}

export type CanvasBranchDmn = {
  task: string
  table: string
  flow: string
}

export type CanvasNodeParts = {
  gateway?: string
  doneFlow?: string
  toFlow?: string
  ports?: string[]
  dmn?: CanvasBranchDmn
}

export type CanvasNodeBase = {
  id: string
  name: string
  position: CanvasPoint
  size: CanvasSize
  doc: string
  parts: CanvasNodeParts
  timer: CanvasNodeTimer | null
}

export type StartNode = CanvasNodeBase & { kind: 'start'; props: { fields: CanvasField[] } }
export type LookupNode = CanvasNodeBase & { kind: 'lookup'; props: Record<string, never> }
export type RuleNode = CanvasNodeBase & { kind: 'rule'; props: { table: string } }
export type BranchNode = CanvasNodeBase & { kind: 'branch'; props: { rows: CanvasBranchRow[]; otherwise: boolean } }
export type ApprovalNode = CanvasNodeBase & { kind: 'approval'; props: CanvasApprovalProps }
export type ApprovalTaskNode = CanvasNodeBase & { kind: 'approvalTask'; props: CanvasApprovalProps }
export type StaffNode = CanvasNodeBase & { kind: 'staff'; props: CanvasStaffProps }
export type ReviseNode = CanvasNodeBase & { kind: 'revise'; props: { fields: CanvasField[] } }
export type ScreeningNode = CanvasNodeBase & { kind: 'screening'; props: Record<string, never> }
export type IssueNode = CanvasNodeBase & { kind: 'issue'; props: Record<string, never> }
export type IssueTaskNode = CanvasNodeBase & { kind: 'issueTask'; props: Record<string, never> }
export type WriteNode = CanvasNodeBase & { kind: 'write'; props: CanvasWriteProps }
export type PluginNode = CanvasNodeBase & { kind: 'plugin'; props: CanvasPluginProps }
export type EndNode = CanvasNodeBase & { kind: 'end'; props: { outcome: 'approved' | 'rejected'; tell?: string[] } } // tell: the groups that learn of it (D62)

export type CanvasNode =
  | StartNode
  | LookupNode
  | RuleNode
  | BranchNode
  | ApprovalNode
  | ApprovalTaskNode
  | StaffNode
  | ReviseNode
  | ScreeningNode
  | IssueNode
  | IssueTaskNode
  | WriteNode
  | PluginNode
  | EndNode

export type CanvasEdge = {
  id: string
  source: string
  port: string
  target: string
  label: string
}

export type CanvasNote = {
  id: string
  text: string
  position: CanvasPoint
  size: CanvasSize
  attachedTo: string | null
  linkId: string | null
}

export type CanvasGroup = {
  id: string
  name: string
  nodes: string[]
  collapsed: boolean
  auto: boolean
}

export type CanvasUnresolvedKind = 'group' | 'source' | 'column' | 'template' | 'key' | 'managers'

export type CanvasUnresolvedUse = {
  node: string | null
  path: string
}

export type CanvasUnresolved = {
  id: string
  kind: CanvasUnresolvedKind
  value: string
  lookup: string | null
  uses: CanvasUnresolvedUse[]
  mappedTo: string | null
}

export type CanvasImports = {
  unresolved: CanvasUnresolved[]
}

export type CanvasGraph = {
  format: CanvasFormat
  process: CanvasProcessMeta
  layout: 'di' | 'auto'
  viewOnly: CanvasViewOnly | null
  lookups: CanvasLookup[]
  tables: CanvasTable[]
  screening: CanvasScreening | null
  document: CanvasDocument | null
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  notes: CanvasNote[]
  groups?: CanvasGroup[]
  ungrouped?: string[]
  imports: CanvasImports | null
  dropped: string[]
}

export type CanvasFixOp =
  | { op: 'addNode'; node: CanvasNode }
  | { op: 'removeNode'; id: string }
  | { op: 'addEdge'; edge: CanvasEdge }
  | { op: 'removeEdge'; id: string }
  | { op: 'setProps'; id: string; path: string; value: unknown }
  | { op: 'setProcess'; path: string; value: unknown }
  | { op: 'setTable'; key: string; path: string; value: CanvasTable | null }

export type CanvasFix = {
  id: string
  label: string
  note?: string // what will be added and for whom, where the label cannot say it: shown before the press
  ops: CanvasFixOp[]
}

export type CanvasFinding = {
  severity: 'error' | 'warning'
  code: string
  message: string
  node?: string | null
  edge?: string
  jsonPath?: string
  port?: string
  row?: string
  field?: string
  var?: string
  table?: string
  path?: string[]
  entryId?: string
  input?: string
  config?: string
  fix?: CanvasFix
}

export type CanvasSourceColumn = SourceColumn

export type CanvasSource = SourceDef

export type CanvasSources = SourceRegistry

export type CanvasTypedVar = TypedFlowableVariable

export type CanvasDiagramNode = FlowGraphJsonNode

export type CanvasDiagramEdge = FlowGraphJsonEdge

export type CanvasDiagram = FlowGraphJson

export type CanvasRole = {
  ma: string
  ten: string
}

export type CanvasOrgUnit = {
  ma: string
  ten: string
  head: string | null
}

export type CanvasOrg = {
  roles: CanvasRole[]
  holders: Record<string, number>
  units: CanvasOrgUnit[]
  usersWithoutUnit: number
}

export type CanvasLabelCtx = {
  sources: CanvasSources
  roles: CanvasRole[] | null
  words: OrgWords
}

export type CanvasCheckCtx = {
  sources?: CanvasSources
  templates?: string[]
  plugins?: Map<string, PluginManifest>
  roles?: string[] | null
  roleList?: CanvasRole[] | null
  terms?: Partial<Terms>
  callerGroups?: string[]
  isNewKey?: boolean
}

export type CanvasDataMapEntry = {
  producers: string[]
  users: string[]
  personal: boolean
}

export type CanvasDataMap = Record<string, CanvasDataMapEntry>

export type CanvasWriteDeclField = {
  column: string
  from?: string
  value?: string | null
}

export type CanvasWriteDecl = {
  view: string
  op: 'them' | 'sua'
  key: { column: string; from: string }
  fields: CanvasWriteDeclField[]
}

export type CanvasPluginDecl = import('../plugins/types.ts').PluginPin & {
  plugin: string
  major: number
  config: Record<string, string | number>
  inputs: Record<string, string>
}

export type CanvasHiddenEntry = {
  key: string
  output: string
  file: string
  fileId: string
  fileName: string
  name: string
  reason: boolean
}

export type CanvasHiddenPlan = {
  branches: Record<string, CanvasHiddenEntry>
  remove: string[]
}

export type CanvasDmnFile = {
  name: string
  xml: string
}

export type CanvasReadPackage = {
  bpmn: string
  dmns: CanvasDmnFile[]
}

export type CanvasPackage = {
  key: string
  bpmn: string
  dmns: Record<string, string>
}

export type CanvasTryStep = {
  node: string
  port: string | null
  edge: string | null
  why: string
}

export type CanvasTryStopped = {
  node: string
  message: string
}

export type CanvasTryWalkResult = {
  path: CanvasTryStep[]
  reasons: string[]
  outcome: 'approved' | 'rejected' | 'stopped'
  stoppedAt: CanvasTryStopped | null
}

export type CanvasTryDefault = {
  lookup: string
  column: string
}

export type TryDatum = { label: string; value: string | number | boolean }
export type TryFrame = {
  node: string
  visit: number
  input: TryDatum[]
  output: TryDatum[]
  why: string
  port: string | null
  options?: { id: string; label: string }[]
  test?: { label: string; inputs: TryDatum[]; status?: 'pending' | 'sent' | 'uncertain' }
}
export type TryTrace = { id: string; frames: TryFrame[]; paused?: boolean }
export type TryRecording = {
  frames: { frame: TryFrame; writes: CanvasTypedVar[]; reasons: string[] }[]
  prefix: CanvasTryStep[]
  one?: boolean
  port?: string
}

export type CanvasTryRunInput = {
  recording?: TryRecording
  sources?: CanvasSources
  roles?: CanvasRole[] | null
  terms?: Partial<Terms>
  variables?: CanvasTypedVar[]
  choices?: Record<string, CanvasDecision | CanvasDecision[]>
  timeouts?: string[]
  staffValues?: Record<string, Record<string, unknown>>
  issueFails?: boolean
  plugins?: Map<string, PluginManifest>
  pluginPorts?: Record<string, string>
  whenAlone?: (groups: string[]) => Promise<string> // what happens when a step's only approver is the sender ('' when somebody else can decide)
}

export type CanvasTemplateItem = {
  id: string
  name: string
  description: string
}

export type CanvasAssistantNote = {
  node: string | null
  code: string
  params: Record<string, unknown>
}

// Route response shapes
export type CanvasProcessResponse = {
  graph: CanvasGraph
  diagram: CanvasDiagram
  version: number
  running: number
  bundled: boolean
}

export type CanvasCheckResponse = {
  graph: CanvasGraph
  findings: CanvasFinding[]
  dataMap: CanvasDataMap
  keyStatus: string
  replaces: { version: number; running: number; stopped?: true } | null
  renamed: { from: string; to: string } | null
}

export type CanvasOpenResponse = {
  graph: CanvasGraph
  diagram: CanvasDiagram
}

export type CanvasTemplatesResponse = CanvasTemplateItem[]

export type CanvasRemapResponse = {
  graph: CanvasGraph
}

export type CanvasFromSpecResponse = {
  graph: CanvasGraph
  notes: CanvasAssistantNote[]
  aiCriteria: string[]
}

export type CanvasTryResponse = CanvasTryWalkResult & {
  trace?: TryTrace
  defaults: CanvasTryDefault[]
}

export type CanvasTryBatchItem =
  | CanvasTryResponse
  | { error: { message: string; findings: CanvasFinding[] } }

export type CanvasTryBatchResponse = {
  results: CanvasTryBatchItem[]
}

export type CanvasReadinessResponse = {
  units: number
  unitsWithoutHead: CanvasRole[]
  usersWithoutUnit: number
  rolesWithoutHolder: CanvasRole[]
  myGroups: string[]
  canManageOrg: boolean
}

export type NhapNote = {
  step: number
  kind?: string
  code: string
  params: Record<string, unknown>
}

export type NhapSummary = {
  fields: { id: string; name: string; type: string }[]
  lookups: { view: string; name: string }[]
  rules: number
  approvals: { name: string }[]
}

export type NhapSaveResponse = {
  nhap: string | null
  ten: string
  phan: 1 | 2 | 3
  kept: NhapSummary
  notes: NhapNote[]
  failed: boolean
  complete: boolean
  findings?: CanvasFinding[] | { severity: 'error'; message: string }[]
  keyStatus?: string
  steps?: { id: string; name: string }[]
}

export type NhapListResponse = {
  items: { id: string; ten: string; capNhat: string }[]
}

export type NhapDetailResponse = {
  spec: ProcessSpec
  notes: NhapNote[]
  aiCriteria: string[]
  ghi: CanvasWriteProps[]
}

export type NhapDeleteResponse = {
  ok: true
}

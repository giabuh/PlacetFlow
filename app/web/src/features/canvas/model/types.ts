// SPDX-License-Identifier: Apache-2.0
import type {
  ApprovalNode,
  ApprovalTaskNode,
  BranchNode,
  CanvasApprovalProps,
  CanvasAssistantNote,
  CanvasBranchDmn,
  CanvasBranchRow,
  CanvasCondition,
  CanvasDataMap,
  CanvasDataMapEntry,
  CanvasDecision,
  CanvasDiagram,
  CanvasDocument,
  CanvasEdge,
  CanvasEnumValue,
  CanvasField,
  CanvasFieldType,
  CanvasFinding,
  CanvasFix,
  CanvasFixOp,
  CanvasFormat,
  CanvasGraph,
  CanvasGroup,
  CanvasImports,
  CanvasLicence,
  CanvasLookup,
  CanvasNode,
  CanvasNodeBase,
  CanvasNodeParts,
  CanvasNodeTimer,
  CanvasNote,
  CanvasOp,
  CanvasOutputValue,
  CanvasPluginProps,
  CanvasPoint,
  CanvasProcessMeta,
  CanvasScreening,
  CanvasSize,
  CanvasStaffProps,
  CanvasTable,
  CanvasTableInput,
  CanvasTableOutput,
  CanvasTableRow,
  CanvasTableType,
  CanvasTryDefault,
  CanvasTryResponse,
  CanvasTryStep,
  CanvasTryStopped,
  CanvasTryWalkResult,
  CanvasUnresolved,
  CanvasUnresolvedKind,
  CanvasUnresolvedUse,
  CanvasViewOnly,
  CanvasWriteField,
  CanvasWriteProps,
  DeviceKind,
  EndNode,
  IssueNode,
  IssueTaskNode,
  LookupNode,
  NodeKind,
  PluginNode,
  ReviseNode,
  RuleNode,
  ScreeningNode,
  StaffNode,
  StartNode,
  WriteNode,
} from '../../../../../server/canvas/types.ts'
import type {
  CatalogPlugin,
  ProcessSpec,
  ProposalNote,
  ProposalPart,
  ProposedWrite,
  SuggestResponse,
} from '../../../../../server/builder/types.ts'
import type { CanvasReadinessResponse } from '../../../../../server/canvas/types.ts'
import type { TermKey, Terms } from '../../../core/terms.ts'

export type {
  ApprovalNode,
  ApprovalTaskNode,
  BranchNode,
  CanvasApprovalProps,
  CanvasAssistantNote,
  CanvasBranchDmn,
  CanvasBranchRow,
  CanvasCondition,
  CanvasDataMap,
  CanvasDataMapEntry,
  CanvasDecision,
  CanvasDiagram,
  CanvasDocument,
  CanvasEdge,
  CanvasEnumValue,
  CanvasField,
  CanvasFieldType,
  CanvasFinding,
  CanvasFix,
  CanvasFixOp,
  CanvasFormat,
  CanvasGraph,
  CanvasGroup,
  CanvasImports,
  CanvasLicence,
  CanvasLookup,
  CanvasNode,
  CanvasNodeBase,
  CanvasNodeParts,
  CanvasNodeTimer,
  CanvasNote,
  CanvasOp,
  CanvasOutputValue,
  CanvasPluginProps,
  CanvasPoint,
  CanvasProcessMeta,
  CanvasScreening,
  CanvasSize,
  CanvasStaffProps,
  CanvasTable,
  CanvasTableInput,
  CanvasTableOutput,
  CanvasTableRow,
  CanvasTableType,
  CanvasTryDefault,
  CanvasTryResponse,
  CanvasTryStep,
  CanvasTryStopped,
  CanvasTryWalkResult,
  CanvasUnresolved,
  CanvasUnresolvedKind,
  CanvasUnresolvedUse,
  CanvasViewOnly,
  CanvasWriteField,
  CanvasWriteProps,
  CatalogPlugin,
  DeviceKind,
  EndNode,
  IssueNode,
  IssueTaskNode,
  LookupNode,
  NodeKind,
  PluginNode,
  ProcessSpec,
  ProposalNote,
  ProposalPart,
  ProposedWrite,
  ReviseNode,
  RuleNode,
  ScreeningNode,
  StaffNode,
  StartNode,
  SuggestResponse,
  TermKey,
  Terms,
  WriteNode,
}

export type WordsLike = {
  t: (key: TermKey) => string
  T: (key: TermKey) => string
}

export type CanvasCatalogColumn = {
  id?: string
  nhan?: string
  kieu?: string
  thu_tu?: number | null | unknown
  gia_tri?: Record<string, string | unknown>
}

export type CanvasCatalogSource = {
  view: string
  nhan?: string
  phong_ban?: string
  ca_nhan?: boolean
  cot_nhom_duyet?: string[] | null
  cot?: Record<string, CanvasCatalogColumn | undefined>
}

export type CanvasCatalogRole = {
  ma: string
  ten: string
  phong_ban?: string | null
  nobody?: boolean // nobody holds it; known once the organization was read
}

export type CanvasCatalogTemplate = {
  code?: string
  ma?: string
  label?: string | null
  ten?: string | null
  title?: string | null
}

export type CanvasCatalog = {
  sources?: CanvasCatalogSource[]
  roles?: CanvasCatalogRole[] | null
  templates?: CanvasCatalogTemplate[]
  plugins?: CatalogPlugin[]
  org?: CanvasReadinessResponse | null // read after the rest; null when it could not be
}

export type GraphOp =
  | { op: 'addNode'; node: CanvasNode }
  | { op: 'removeNode'; id: string }
  | { op: 'addEdge'; edge: CanvasEdge }
  | { op: 'removeEdge'; id: string }
  | { op: 'setProps'; id: string; path: string; value: unknown }
  | { op: 'setProcess'; path: string; value: unknown }
  | { op: 'setTable'; key: string; path: string; value: unknown }

export type FoldedCanvasNode = CanvasNode & { group?: CanvasGroup }
export type FoldedCanvasGraph = Omit<CanvasGraph, 'nodes'> & { nodes: FoldedCanvasNode[] }

export type Rect = { x: number; y: number; w: number; h: number }
export type Box = { x0: number; y0: number; x1: number; y1: number }
export type Viewport = { x: number; y: number; zoom: number }
export type ViewportSize = { width: number; height: number }

export type CanvasBox = {
  id: string
  x: number
  y: number
  w: number
  h: number
  members?: string[]
}

export type ShownBox = {
  id: string
  kind: string
  x: number
  y: number
  w: number
  h: number
}

export type OutcomeCopy = {
  id: string
  endId: string
  edgeId: string
  x: number
  y: number
  w: number
  h: number
}

export type EdgeGeo = {
  id?: string
  sx: number
  sy: number
  tx: number
  ty: number
  mid?: number | null
  sourceId?: string
  targetId?: string
  back?: boolean
  drop?: boolean
}

export type EdgeLane =
  | { kind: 'bezier'; merge?: boolean; laneY?: undefined }
  | { kind: 'drop'; laneY?: undefined }
  | { kind: 'lane' | 'back'; laneY: number; ds?: number; dt?: number }

export type EdgeRoute = {
  kind: 'bezier' | 'drop' | 'lane' | 'back'
  path: string
  mid: CanvasPoint
  laneY?: number
}

export type RuleCondition = {
  var: string
  op?: CanvasOp
  value?: string | number | boolean
  ref?: string
  raw?: string
}

export type RuleThenValue = string | { raw: string }

export type PlainRule = {
  id: string
  when: RuleCondition[]
  then: Record<string, RuleThenValue>
}

export type AvailableVarChoice = {
  value: string | number | boolean
  label: string
}

export type AvailableVar = {
  id: string
  label: string
  kind: string
  group: string
  choices?: AvailableVarChoice[]
}

export type SummaryLine = {
  icon: string
  text: string
  muted: boolean
}

export type BlockSummary = {
  lines: SummaryLine[]
  more: number
}

export type BoardOverlay =
  | { mode: 'data'; variable: string }
  | { mode: 'try'; visited?: Iterable<string>; edges?: Iterable<string>; chips?: Record<string, string>; current?: string | null }
  | { mode: 'path'; path: string[] }
  | { mode: 'reveal'; shown?: Iterable<string> }
  | { mode: 'coverage'; uncovered?: Iterable<string> }

export type TryFieldInput = {
  id: string
  label: string
  kind: string
  required: boolean
  values?: CanvasEnumValue[]
  sample?: string
}

export type TryLookupColumnInput = {
  id: string
  label: string
  kind: string
  names?: Record<string, string | unknown>
}

export type TryLookupInput = {
  name: string
  label: string
  ownRecord: boolean
  keyable: boolean
  columns: TryLookupColumnInput[]
}

export type TryApprovalInput = {
  id: string
  name: string
  decisions: CanvasDecision[]
}

export type TryStaffInput = {
  id: string
  name: string
  fields: TryFieldInput[]
}

export type TryTimedInput = {
  id: string
  name: string
}

export type TryPluginInput = {
  sample?: CatalogPlugin['tryResult']
  id: string
  name: string
  ports: { value: string; label: string }[]
}

export type TryInputs = {
  fields: TryFieldInput[]
  lookups: TryLookupInput[]
  approvals: TryApprovalInput[]
  staff: TryStaffInput[]
  timed: TryTimedInput[]
  hasIssue: boolean
  plugins: TryPluginInput[]
}

export type TryLookedEntry = {
  found: boolean
  columns?: Record<string, unknown>
}

export type TryState = {
  values: Record<string, unknown>
  looked: Record<string, TryLookedEntry>
  useOwnRecord: boolean
  readKeys: Record<string, string>
  choices: Record<string, CanvasDecision | CanvasDecision[]>
  staffValues: Record<string, Record<string, unknown>>
  timeouts: string[]
  issueFails: boolean
  pluginPorts: Record<string, string>
}

export type PathViewStep = {
  node: string
  name: string
  port: string | null
  portLabel: string
  why: string
  edge: string | null
  group?: string
  members?: PathViewStep[]
}

export type PathView = {
  visited: Set<string>
  edges: Set<string>
  chips: Record<string, string>
  steps: PathViewStep[]
}

export type ScenarioExpected = {
  edges: string[]
  end: string | null
  stoppedAt: string | null
}

export type ScenarioChip = {
  label: string
  value: string
}

export type Scenario = {
  id: string
  name: string
  chips: ScenarioChip[]
  state: TryState
  expected: ScenarioExpected
  hand: boolean
}

export type UncoveredReason = 'capped' | 'needs-hand' | 'data-change' | 'unreachable'

export type UncoveredEdge = {
  edge: string
  reason: UncoveredReason
}

export type StorageLike = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

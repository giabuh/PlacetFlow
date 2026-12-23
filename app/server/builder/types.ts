// SPDX-License-Identifier: Apache-2.0
import type { RoleRow } from '../org/types.ts'
import type { PluginManifest } from '../plugins/types.ts'
import type { SourceColumn as RawSourceColumn, SourceDef as RawSourceDef, SourceRegistry as RawSourceRegistry } from '../sources/types.ts'

export type SourceColumn = Omit<RawSourceColumn, 'thu_tu' | 'gia_tri'> & {
  thu_tu?: number
  gia_tri?: Record<string, string>
}
export type CatalogRole = RoleRow
export type SourceDef = Omit<RawSourceDef, 'view' | 'nhan' | 'cot'> & {
  view: string
  nhan: string
  cot: Record<string, SourceColumn>
}
export type SourceRegistry = Record<string, SourceDef>
export type { RawSourceRegistry }

export type SpecFieldType = 'string' | 'long' | 'date' | 'enum' | 'file'

export type SpecEnumValue = {
  id: string
  name: string
}

export type SpecField = {
  id: string
  name: string
  type: SpecFieldType
  required: boolean
  values?: SpecEnumValue[]
}

export type SpecLookup = {
  name: string
  view: string
  column: string
  from: string
  missingOk?: true
}

export type SpecOp = '==' | '!=' | '<' | '>' | '<=' | '>='

export type SpecCondition =
  | { var: string; op: SpecOp; value: string | number | boolean; ref?: never }
  | { var: string; op: SpecOp; ref: string; value?: never }

export type SpecRule = {
  when: SpecCondition[]
  reason: string
}

export type SpecRoutingCase = {
  when: SpecCondition[]
  value: string
  reason: string
}

export type SpecRouting = {
  cases: SpecRoutingCase[]
  default: string
}

export type SpecFlowCondition = {
  var: string
  value: string | number | boolean | string[]
}

export type SpecDecision = 'duyet' | 'tu-choi' | 'bo-sung'

export type SpecApproval = {
  id: string
  name: string
  group?: string[]
  groupFrom?: string
  decisions: SpecDecision[]
  onlyIf?: SpecFlowCondition
  escalateIf?: SpecFlowCondition
}

export type SpecAi = {
  criteria: string[]
  normal?: string[]
  fields: string[]
  context: string[]
  attachment?: true
}

export type SpecLedger = {
  amount: string
  unit: string
}

export type SpecDocument = {
  template: string
  stepName?: string
  ledger?: SpecLedger
}

export type ProcessSpec = {
  specVersion: number
  key: string
  name: string
  description?: string
  department?: string
  managers: string[]
  starterGroups: string[]
  openToAll?: true
  nextFieldNo: number
  nextStepNo: number
  fields: SpecField[]
  lookups: SpecLookup[]
  rules: SpecRule[]
  routing?: SpecRouting
  approvals: SpecApproval[]
  supplementName?: string
  ai?: SpecAi
  document?: SpecDocument
}

export type SpecValidationError = {
  step: number
  field: string
  message: string
}

export type CatalogPlugin = Pick<
  PluginManifest,
  'id' | 'version' | 'title' | 'description' | 'egress'
> & import('../plugins/types.ts').PluginContract & { operation?: string; pluginTitle?: string }

export type CatalogTemplate = {
  code: string
  label: string | null
  title?: string | null
}

export type BuilderCatalog = {
  sources: SourceDef[]
  roles: CatalogRole[]
  plugins?: CatalogPlugin[]
  templates: CatalogTemplate[]
}

export type CatalogResponse = {
  sources: SourceDef[]
  roles: CatalogRole[]
  plugins: CatalogPlugin[]
  templates: Array<{ code: string; label: string | null; title: string | null }>
}

export type BuildResult = {
  bpmn: string
  dmns: Record<string, string>
}

export type PackageFile = {
  name: string
  xml: string
}

export type DmnInput = {
  label: string
  typeRef: string
  text: string
}

export type DmnOutputValue =
  | { from: 'custom'; code: string | number | boolean; label?: string; field?: never; var?: never }
  | { from: 'group'; code: string; label?: string; field?: never; var?: never }
  | { from: 'choice'; code: string; field: string; label?: string; var?: never }
  | { from: 'data'; var: string; label?: string; code?: never; field?: never }

export type DmnOutput = {
  name: string
  typeRef: string
  label?: string
  values?: DmnOutputValue[]
}

export type DmnRow = {
  cells: string[]
  out: string[]
  note?: string
}

export type DmnDecision = {
  decisionId: string
  name: string
  hit: string
  inputs: DmnInput[]
  outputs: DmnOutput[]
  rows: DmnRow[]
}

export type DmnFileInput = {
  id: string
  name: string
  licence?: string[]
  decisions: DmnDecision[]
}

export type DmnTableInput = {
  id: string
  name: string
  decisionId: string
  hit: string
  inputs: DmnInput[]
  outputs: DmnOutput[]
  rows: DmnRow[]
}

export type ProposalPart = 1 | 2 | 3

export type ProposalNoteKind = 'dropped' | 'repaired' | 'check' | 'fill'

export type ProposalNote = {
  step: number
  kind: ProposalNoteKind
  code: string
  params: Record<string, unknown>
}

export type ProposedWriteField = {
  column: string
  from: string | null
  value: string | null
}

export type ProposedWrite = {
  view: string
  op: 'them' | 'sua'
  key: { column: string; from: string }
  fields: ProposedWriteField[]
}

export type RepairPartResult = {
  spec: ProcessSpec
  notes: ProposalNote[]
  aiCriteria?: string[]
  ghi?: ProposedWrite[]
  triedNeverSet: string[]
}

export type ProposePartResult = {
  part: ProposalPart
  status: 'ok' | 'failed'
  spec: ProcessSpec
  notes: ProposalNote[]
  openErrors: number
  triedNeverSet: string[]
  aiCriteria?: string[]
  ghi?: ProposedWrite[]
  aiNgoai?: true
}

export type SuggestResponse = Omit<ProposePartResult, 'triedNeverSet'>

export type TryFieldError = {
  field: string
  message: string
}

export type TryVariable = {
  name: string
  type: 'string' | 'long' | 'double' | 'boolean'
  value: string | number | boolean
}

export type TryStep = {
  id: string
  name: string
  group: string
}

export type ProcessDefinitionSummary = {
  id: string
  key: string
  managedBy?: string
  version: number
  [key: string]: unknown
}

export type DeployCheckedResult =
  | { conflict: { message: string; version: number | null } }
  | { key: string; version: number | null }

export type KeyStatusResult =
  | { status: 'new'; current: null }
  | { status: 'yours' | 'other'; current: ProcessDefinitionSummary }

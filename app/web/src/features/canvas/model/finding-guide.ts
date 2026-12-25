// SPDX-License-Identifier: Apache-2.0
// Novice-friendly guidance, draft-derived compatible data suggestions, permission impact notes,
// and data-identity target resolution for "Việc cần làm". Pure and deterministic (no AI/Ollama required).
import { T, t } from '../../../core/terms.ts'
import { MANAGER_CODES } from './fixes.ts'
import { branchWord, columnLabel, kindWord, labelOf, nodeLabel, sourceLabel, STALE, UNNAMED_FIELD } from './labels.ts'
import { labelCtx } from './label-ctx.ts'
import { KEY_MEANING, columnFitsKey, fieldFitsKey } from './lookup-key.ts'
import { byOrder, columnsIn } from '../forms/lookup-columns.ts'
import { keyOf, sourceIn } from '../forms/lookup-options.ts'
import type { BranchNode, CanvasBranchRow, CanvasCatalog, CanvasCatalogColumn, CanvasCatalogSource, CanvasField, CanvasFinding, CanvasFix, CanvasGraph, CanvasLookup, CanvasNode, CanvasTable, CanvasUnresolved, LookupNode, ReviseNode, RuleNode, StaffNode, StartNode } from './types.ts'

export type FindingSuggestion = {
  value: string
  label: string
  source: string
  exact: boolean
}

export type CompatibleLookupInfo = {
  lookup: CanvasLookup | null
  fields: FindingSuggestion[]
  key: (CanvasCatalogColumn & { id: string }) | null | undefined
  sourceName: string
  keyLabel: string
  currentFromLabel: string
  isPersonal: boolean
  missingHint: string
}

export type FindingCard = {
  stepLabel: string
  title: string
  shortTitle: string
  summary: string
  actionLabel: string
  suggestions: FindingSuggestion[]
  missingHint: string
  sharedNote: string
  technical: { summary: string; message: string }
}

export type FindingTarget =
  | { kind: 'missing'; reason: string; message: string }
  | { kind: 'lookup'; nodeId: string; lookupName: string; control: 'view' | 'del' | 'from' | 'add'; missingLookup: boolean; sharedCount: number; title: string; detail: string; suggestions: FindingSuggestion[]; missingHint: string; sharedNote: string }
  | { kind: 'process'; section: 'managers' | 'starters' | 'name'; title: string; detail: string }
  | { kind: 'approval'; nodeId: string; section: 'from' | 'result' | 'who' | 'groups' | 'reads'; title: string; detail: string }
  | { kind: 'revise'; nodeId: string; fieldId: string; title: string; detail: string }
  | { kind: 'field'; nodeId: string; fieldId: string; focusPart: string; title: string; detail: string }
  | { kind: 'edge'; edgeId: string; nodeId: string }
  | { kind: 'info'; message: string }
  | { kind: 'name'; nodeId: string; title: string; detail: string }
  | { kind: 'timer'; nodeId: string; focusPart: 'toggle' | 'duration'; title: string; detail: string }
  | { kind: 'node'; nodeId: string; edgeId?: string; port?: string }
  | { kind: 'branch'; nodeId: string; rowId: string; varName: string; focusPart: string; title: string; detail: string }
  | { kind: 'rule'; nodeId: string; tableKey: string; rowId: string; varName: string; focusPart: string; title: string; detail: string }
  | { kind: 'screening'; nodeId: string; fieldId?: string; varName: string; title: string; detail: string }
  | { kind: 'issue'; nodeId: string; focusPart: 'template'; title: string; detail: string }
  | { kind: 'write'; nodeId: string; varName: string; fieldName?: string; title: string; detail: string }
  | { kind: 'plugin'; nodeId: string; input: string; config: string; title: string; detail: string }
  | { kind: 'import'; entryId: string }

export const LOOKUP_CODES = new Set(['lookup-key-match', 'lookup-source', 'lookup-key-column', 'lookup-from', 'lookup-privacy', 'lookup-duplicate'])
export const APPROVAL_GROUP_CODES = new Set(['approval-group-missing', 'approval-group-both', 'group-column', 'approver-result-invalid', 'group-may-be-empty'])
export const READ_CODES = new Set(['read-missing', 'read-later'])
export const PROCESS_NAME_CODES = new Set(['process-name', 'system-key', 'key-taken'])
export const RULE_TABLE_CODES = new Set([
  'cell-value',
  'cell-value-gone',
  'value-group-gone',
  'value-choice-gone',
  'value-data-gone',
  'output-twice',
  'reasons-count',
  'reasons-shape',
  'value-hit',
  'table-row-size',
  'table-cell',
  'table-no-otherwise',
  'rule-table',
])
export const BRANCH_CODES = new Set(['branch-empty', 'branch-value', 'branch-otherwise', 'row-shadowed', 'branch-not-compilable', 'row-repeat-var'])
export const FORM_FIELD_CODES = new Set([
  'title-field',
  'file-field-id',
  'attachment-field-type',
  'reserved-field',
  'staff-field-start',
  'approved-change',
  'revise-field',
  'field-meaning-duplicate',
  'field-meaning-amount',
  'field-meaning-type',
  'field-meaning-pair',
  'count-dates',
  'ledger-amount',
])
export const EDGE_PORT_PATH_CODES = new Set([
  'start-incoming',
  'port-open',
  'port-multi',
  'unreachable',
  'dead-end',
  'outcome-against',
  'auto-cycle',
  'revise-entry',
  'start-count',
  'human-name-dup',
  'issue-count',
  'screening-count',
  'timer-kind',
  'timer-duration',
  'id-collision',
])
export const ISSUE_LEDGER_CODES = new Set(['template-missing', 'template-unknown', 'ledger-template', 'ledger-lookup', 'ledger-unit', 'ledger-bgd', 'issue-path', 'issue-stale-note', 'no-recheck'])
export const WRITE_CODES = new Set(['write-setup', 'write-path'])
export const PLUGIN_CODES = new Set(['plugin-missing', 'plugin-major', 'plugin-operation', 'plugin-ports', 'plugin-input', 'plugin-config'])
const PLUGIN_GUIDE: Record<string, [string, string, string]> = {
  'plugin-missing': ['Cài hoặc bật lại tiện ích, hoặc thay khối', 'Tiện ích chưa cài', 'Mở khối'],
  'plugin-major': ['Thay khối bằng bản tiện ích đang cài', 'Tiện ích khác bản', 'Mở khối'],
  'plugin-operation': ['Chọn lại thao tác từ bản tiện ích đã cài', 'Thiếu thao tác', 'Mở khối'],
  'plugin-ports': ['Kiểm tra các kết quả của thao tác', 'Kết quả không khớp', 'Mở khối'],
  'plugin-input': ['Chọn mục dữ liệu gửi cho tiện ích', 'Thiếu dữ liệu gửi đi', 'Chọn dữ liệu gửi đi'],
  'plugin-config': ['Hoàn tất thiết lập của tiện ích', 'Thiết lập tiện ích chưa đúng', 'Mở thiết lập tiện ích'],
}
export const SYSTEM_CODES = new Set(['table-count', 'file-size', 'view-only', 'shape'])

const SHARED_RULE_OR_BRANCH = new Set(['choice-gone', 'kind-mismatch', 'text-unsafe'])
const UNSAFE_BRANCH_VALUE = /["'\\$#{}]/
const PORT_LABELS: Record<string, string> = { duyet: 'Đường “Duyệt”', 'tu-choi': 'Đường “Từ chối”', 'bo-sung': 'Đường “Yêu cầu bổ sung”', issued: 'Đường “Đã cấp”', failed: 'Đường “Cấp lỗi”', timer: 'Đường “Hết giờ”', otherwise: 'Trường hợp “Còn lại”', out: 'Đường ra' }
const UNRESOLVED_KIND_LABEL: Record<string, string> = { group: 'nhóm thay thế', source: 'nguồn dữ liệu thay thế', column: 'cột dữ liệu thay thế', template: 'mẫu thay thế', key: 'mã mới', managers: 'nhóm quản lý thay thế' }

export const findingKey = (f: Partial<CanvasFinding>): string => `${f.code ?? ''}|${f.node ?? ''}|${f.var ?? ''}|${f.field ?? ''}|${f.row ?? ''}|${f.edge ?? ''}|${f.port ?? ''}|${f.table ?? ''}|${f.entryId ?? ''}|${f.jsonPath ?? ''}`

const nodeById = (graph: CanvasGraph | null | undefined, id: string | null | undefined): CanvasNode | null => (id ? (graph?.nodes ?? []).find((n) => n.id === id) ?? null : null)
const tableLabelOf = (table: CanvasTable | null | undefined): string => (table?.name?.trim() ? table.name.trim() : 'Bảng quy tắc chưa đặt tên')
const fieldLabelOf = (field: CanvasField | null | undefined): string => (field?.name?.trim() ? field.name.trim() : UNNAMED_FIELD)

function portDisplay(graph: CanvasGraph | null | undefined, node: CanvasNode | null, port: string | undefined): string {
  if (!port) return 'Đường ra'
  if (node?.kind === 'branch') {
    const idx = (node.props?.rows ?? []).findIndex((r) => r.id === port)
    if (idx >= 0) return branchWord(idx)
  }
  return PORT_LABELS[port] ?? 'Đường ra'
}

// First lookup block in flow order from `start` (BFS), else first lookup block in the graph.
function lookupNodesInOrder(graph: CanvasGraph | null | undefined): LookupNode[] {
  const nodes = graph?.nodes ?? []
  const lookups = nodes.filter((n): n is LookupNode => n.kind === 'lookup')
  if (lookups.length <= 1) return lookups
  const start = nodes.find((n) => n.kind === 'start')
  if (!start) return lookups
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const out = new Map<string, string[]>()
  for (const e of graph!.edges ?? []) {
    if (!out.has(e.source)) out.set(e.source, [])
    out.get(e.source)!.push(e.target)
  }
  const seen = new Set([start.id])
  const queue = [start.id]
  const ordered: LookupNode[] = []
  while (queue.length) {
    const id = queue.shift()!
    const n = byId.get(id)
    if (n?.kind === 'lookup') ordered.push(n)
    for (const next of out.get(id) ?? []) {
      if (!seen.has(next)) { seen.add(next); queue.push(next) }
    }
  }
  for (const l of lookups) if (!ordered.includes(l)) ordered.push(l)
  return ordered
}

// Compatible data items currently present in the draft for lookup `lookupName`, each carrying name and source.
export function compatibleLookupFields(graph: CanvasGraph | null | undefined, catalog: CanvasCatalog | null | undefined, lookupName: string | undefined): CompatibleLookupInfo {
  const sorted = byOrder(graph?.lookups ?? []) as CanvasLookup[]
  const idx = sorted.findIndex((l) => l.name === lookupName)
  if (idx < 0) return { lookup: null, fields: [], key: null, sourceName: '', keyLabel: '', currentFromLabel: '', isPersonal: false, missingHint: '' }
  const l = sorted[idx]
  const ctx = labelCtx(catalog)
  const source = sourceIn(catalog!, l.view) as CanvasCatalogSource | undefined
  const key = keyOf(catalog!, l.view) as (CanvasCatalogColumn & { id: string }) | undefined
  const sourceName = sourceLabel(ctx, l.view)
  const keyLabel = key ? columnLabel(ctx, l.view, key.id) : ''
  const isPersonal = source?.ca_nhan !== false
  const startFields = graph?.nodes?.find((n): n is StartNode => n.kind === 'start')?.props?.fields ?? []
  const currentFromLabel = l.from ? labelOf(graph!, ctx, l.from) : STALE

  const usedSameView = new Set(sorted.slice(0, idx).filter((x) => x.view === l.view).map((x) => x.from))
  const needsMeaning = Boolean(key && KEY_MEANING[key.id])
  const fields: FindingSuggestion[] = []
  if (isPersonal && !usedSameView.has('initiator')) {
    fields.push({ value: 'initiator', label: T('nguoiGui'), source: 'Mặc định hệ thống', exact: true })
  }
  if (!isPersonal) {
    for (const f of startFields) {
      if (needsMeaning && f.id === 'title' && !f.meaning) continue
      if (f.required && f.type !== 'file' && fieldFitsKey(f, key) && !usedSameView.has(f.id)) {
        const exact = Boolean(needsMeaning && f.meaning === KEY_MEANING[key!.id])
        fields.push({ value: f.id, label: f.name?.trim() ? f.name : UNNAMED_FIELD, source: `Biểu mẫu ${t('nguoiGui')}`, exact })
      }
    }
  }
  // Evaluate upstream lookup health strictly in execution order so a chain A -> B -> C excludes B when A is broken.
  const healthyLookups = new Set<string>()
  const fromSender = new Set(['initiator'])
  for (let p = 0; p < idx; p++) {
    const prev = sorted[p]
    const prevSrc = sourceIn(catalog!, prev.view) as CanvasCatalogSource | undefined
    const prevKey = keyOf(catalog!, prev.view) as (CanvasCatalogColumn & { id: string }) | undefined
    const prevPersonal = prevSrc?.ca_nhan !== false
    const keyCol = prev.column && prevSrc?.cot?.[prev.column]
    const keyColOk = !keyCol || keyCol.thu_tu === 1
    let healthy = Boolean(prevSrc && prevKey && prev.from && keyColOk)
    if (healthy && prevPersonal && !fromSender.has(prev.from)) healthy = false
    if (healthy && prev.from !== 'initiator') {
      const sf = startFields.find((f) => f.id === prev.from && f.required && f.type !== 'file')
      if (sf) {
        healthy = fieldFitsKey(sf, prevKey)
      } else {
        // Longest declared lookup name wins (same rule as server rules.ts).
        const candidates = sorted
          .slice(0, p)
          .filter((e) => e.order < prev.order && prev.from.startsWith(`${e.name}_`))
          .sort((a, b) => b.name.length - a.name.length)
        let matched = false
        for (const earlier of candidates) {
          const col = (columnsIn(sourceIn(catalog!, earlier.view)) as (CanvasCatalogColumn & { id: string })[]).find((c) => `${earlier.name}_${c.id}` === prev.from)
          if (!col) continue
          matched = true
          healthy = healthyLookups.has(earlier.name) && columnFitsKey(col, prevKey)
          break
        }
        if (!matched) healthy = false
      }
    }
    if (!healthy) continue
    healthyLookups.add(prev.name)
    const sameSource = prev.view === l.view
    const traced = fromSender.has(prev.from)
    for (const c of columnsIn(prevSrc) as (CanvasCatalogColumn & { id: string })[]) {
      const value = `${prev.name}_${c.id}`
      if (traced) fromSender.add(value)
      if ((traced || !isPersonal) && !sameSource && columnFitsKey(c, key) && !usedSameView.has(value)) {
        fields.push({ value, label: columnLabel(ctx, prev.view, c.id), source: sourceLabel(ctx, prev.view), exact: true })
      }
    }
  }
  // Exact meaning / key-column matches come first.
  fields.sort((a, b) => Number(b.exact) - Number(a.exact))

  let missingHint = ''
  if (!fields.length && key) {
    if (key.id === 'don_vi') {
      missingHint = `Bản nháp hiện chưa có mục ${keyLabel} tương thích. Hãy bổ sung nguồn "Hồ sơ nhân viên" (cột ${T('donVi')}) lên trước bước tra này, hoặc thêm mục ${T('donVi')} (kiểu Chữ, bắt buộc, ý nghĩa ${T('donVi')} chịu chi) trong Biểu mẫu ${t('nguoiGui')}.`
    } else {
      const needKind = kindWord(key.kieu === 'text' ? 'string' : key.kieu!)
      missingHint = `Bản nháp hiện chưa có mục "${keyLabel}" (${needKind}) tương thích. Hãy thêm mục "${keyLabel}" bắt buộc vào Biểu mẫu ${t('nguoiGui')} hoặc thêm nguồn dữ liệu có cột "${keyLabel}" phía trên.`
    }
  }
  return { lookup: l, fields, key, sourceName, keyLabel, currentFromLabel, isPersonal, missingHint }
}

// Permission consequence explanation when a quick fix changes who can manage or submit once deployed.
export function fixImpact(finding: Pick<CanvasFinding, 'code'> | null | undefined, fix: Pick<CanvasFix, 'id' | 'label' | 'note'> | null | undefined): string {
  if (!fix) return ''
  if (fix.note) return fix.note
  if (finding?.code === 'starters-empty' || fix.id === 'starters') {
    return `Tác động quyền khi đưa vào sử dụng: chọn “${fix.label}” sẽ cho phép mọi tài khoản đã đăng nhập tạo ${t('deNghi')} này. Bạn có thể hoàn tác thay đổi này trong bản nháp.`
  }
  if (MANAGER_CODES.includes(finding?.code!) || fix.id === 'managers') {
    return `Tác động quyền khi đưa vào sử dụng: chọn “${fix.label}” sẽ cho phép sửa và đưa ${t('quyTrinh')} vào sử dụng với nhóm của bạn. Bạn có thể hoàn tác thay đổi này trong bản nháp.`
  }
  return ''
}

const lowerFirst = (s: string): string => (s ? s.charAt(0).toLowerCase() + s.slice(1) : '')

function isBranchTarget(finding: CanvasFinding, graph: CanvasGraph | null | undefined): boolean {
  if (BRANCH_CODES.has(finding.code)) return true
  if (!finding.table && (SHARED_RULE_OR_BRANCH.has(finding.code) || finding.code === 'undefined-var')) {
    return nodeById(graph, finding.node)?.kind === 'branch'
  }
  return false
}

function isRuleTableTarget(finding: CanvasFinding, graph: CanvasGraph | null | undefined): boolean {
  if (RULE_TABLE_CODES.has(finding.code)) return true
  if (SHARED_RULE_OR_BRANCH.has(finding.code)) {
    if (finding.table) return true
    const n = nodeById(graph, finding.node)
    if (n?.kind === 'branch') return false
    return n?.kind === 'rule' || !finding.node
  }
  if (finding.code === 'undefined-var') {
    return nodeById(graph, finding.node)?.kind === 'rule'
  }
  return false
}

// Resolves a rule-table finding to { table, ruleNode, status } strictly by data identity (table key -> rule node -> row id).
function locateRuleTable(finding: CanvasFinding, graph: CanvasGraph | null | undefined): { table: CanvasTable | null; ruleNode: RuleNode | null; status: string } {
  const nodes = graph?.nodes ?? []
  const tables = graph?.tables ?? []
  const ruleForKey = (key: string): RuleNode | null => {
    const exact = finding.node ? nodes.find((n): n is RuleNode => n.id === finding.node && n.kind === 'rule' && n.props?.table === key) : null
    return exact ?? nodes.find((n): n is RuleNode => n.kind === 'rule' && n.props?.table === key) ?? null
  }
  if (finding.code === 'rule-table') {
    const ruleNode = nodes.find((n): n is RuleNode => n.id === finding.node && n.kind === 'rule') ?? null
    return { table: null, ruleNode, status: ruleNode ? 'broken-table' : 'node-deleted' }
  }
  if (finding.table) {
    const table = tables.find((x) => x.key === finding.table) ?? null
    if (!table) return { table: null, ruleNode: null, status: 'table-deleted' }
    const ruleNode = ruleForKey(table.key)
    if (!ruleNode) return { table, ruleNode: null, status: 'rule-node-deleted' }
    if (finding.row && !(table.rows ?? []).some((r) => r.id === finding.row)) return { table, ruleNode, status: 'row-deleted' }
    return { table, ruleNode, status: 'ok' }
  }
  const directNode = finding.node ? nodes.find((n): n is RuleNode => n.id === finding.node && n.kind === 'rule') ?? null : null
  if (directNode) {
    const table = tables.find((x) => x.key === directNode.props?.table) ?? null
    if (!table) return { table: null, ruleNode: directNode, status: 'table-deleted' }
    if (finding.row && !(table.rows ?? []).some((r) => r.id === finding.row)) return { table, ruleNode: directNode, status: 'row-deleted' }
    return { table, ruleNode: directNode, status: 'ok' }
  }
  if (finding.node) return { table: null, ruleNode: null, status: 'node-deleted' }
  const candidates = tables.filter((x) => {
    if (x.role === 'branch') return false
    if ((finding.code === 'reasons-shape' || finding.code === 'text-unsafe') && x.role !== 'reasons') return false
    if (finding.code === 'value-hit' && x.role !== 'value') return false
    if (!ruleForKey(x.key)) return false
    if (finding.row && !(x.rows ?? []).some((r) => r.id === finding.row)) return false
    if (finding.var && !(x.inputs ?? []).some((i) => i.var === finding.var) && !(x.outputs ?? []).some((o) => o.name === finding.var)) return false
    return true
  })
  if (candidates.length === 1) {
    const table = candidates[0]
    return { table, ruleNode: ruleForKey(table.key), status: 'ok' }
  }
  return { table: null, ruleNode: null, status: candidates.length > 1 ? 'ambiguous-legacy' : 'row-deleted' }
}

function locateFormField(finding: CanvasFinding, graph: CanvasGraph | null | undefined): { node: StartNode | StaffNode | ReviseNode | null; field: CanvasField | null; status: string } {
  const nodes = graph?.nodes ?? []
  const formNode = finding.node
    ? nodes.find((n) => n.id === finding.node) ?? null
    : nodes.find((n) => n.kind === 'start') ?? null
  if (!formNode || !['start', 'staff', 'revise'].includes(formNode.kind)) {
    return { node: null, field: null, status: 'node-deleted' }
  }
  const fields = (formNode as StartNode | StaffNode | ReviseNode).props?.fields ?? []
  if (finding.field) {
    const found = fields.find((f) => f.id === finding.field) ?? null
    if (!found) return { node: formNode as StartNode | StaffNode | ReviseNode, field: null, status: 'field-deleted' }
    return { node: formNode as StartNode | StaffNode | ReviseNode, field: found, status: 'ok' }
  }
  // Legacy finding without `field` (or `field-meaning-pair`): choose exact unambiguous field or open builder on form.
  if (finding.code === 'field-meaning-pair') {
    const candidate = fields.find((f) => f.id !== 'title' && f.type !== 'file' && !f.meaning) ?? fields[0] ?? null
    return { node: formNode as StartNode | StaffNode | ReviseNode, field: candidate, status: 'ok' }
  }
  if (finding.code === 'field-meaning-amount') {
    const bad = fields.filter((f) => f.meaning === 'amount' && !(f.type === 'long' && f.required))
    if (bad.length === 1) return { node: formNode as StartNode | StaffNode | ReviseNode, field: bad[0], status: 'ok' }
    return { node: formNode as StartNode | StaffNode | ReviseNode, field: null, status: bad.length > 1 ? 'ambiguous' : 'field-deleted' }
  }
  if (finding.code === 'field-meaning-type') {
    const bad = fields.filter((f) => f.meaning && f.meaning !== 'amount' && !['string', 'enum'].includes(f.type))
    if (bad.length === 1) return { node: formNode as StartNode | StaffNode | ReviseNode, field: bad[0], status: 'ok' }
    return { node: formNode as StartNode | StaffNode | ReviseNode, field: null, status: bad.length > 1 ? 'ambiguous' : 'field-deleted' }
  }
  if (finding.code === 'field-meaning-duplicate') {
    const seen = new Set<string>()
    const dups: CanvasField[] = []
    for (const f of fields) {
      if (!f.meaning) continue
      if (seen.has(f.meaning)) dups.push(f)
      seen.add(f.meaning)
    }
    if (dups.length === 1) return { node: formNode as StartNode | StaffNode | ReviseNode, field: dups[0], status: 'ok' }
    return { node: formNode as StartNode | StaffNode | ReviseNode, field: null, status: dups.length > 1 ? 'ambiguous' : 'field-deleted' }
  }
  if (finding.code === 'ledger-amount') {
    const ledgerAmt = finding.var || graph?.document?.ledger?.amount || ''
    const found = ledgerAmt ? fields.find((f) => f.id === ledgerAmt) ?? null : null
    if (found) return { node: formNode as StartNode | StaffNode | ReviseNode, field: found, status: 'ok' }
    return { node: formNode as StartNode | StaffNode | ReviseNode, field: fields[0] ?? null, status: 'ok' }
  }
  return { node: formNode as StartNode | StaffNode | ReviseNode, field: fields[0] ?? null, status: 'ok' }
}

function formFocusPart(finding: CanvasFinding, field: CanvasField | null): string {
  switch (finding.code) {
    case 'field-meaning-amount':
    case 'ledger-amount':
      return field?.type === 'long' ? 'required' : 'type'
    case 'title-field':
      return field?.type === 'string' ? 'required' : 'type'
    case 'field-meaning-type':
    case 'attachment-field-type':
      return 'type'
    case 'field-meaning-duplicate':
    case 'field-meaning-pair':
      return 'meaning'
    case 'file-field-id':
    case 'reserved-field':
    case 'staff-field-start':
      return 'delete'
    default:
      return 'name'
  }
}

function ruleFocusPart(finding: CanvasFinding, table: CanvasTable | null): string {
  switch (finding.code) {
    case 'cell-value-gone': return 'out'
    case 'text-unsafe': return 'out'
    case 'cell-value':
    case 'choice-gone': return 'cond-value'
    case 'kind-mismatch': return 'cond-var'
    case 'undefined-var': return 'cond-var'
    case 'table-no-otherwise': return table?.hit === 'UNIQUE' ? 'hit' : 'rest'
    case 'value-hit': return 'hit'
    case 'reasons-shape':
    case 'reasons-count': return 'role'
    case 'value-group-gone':
    case 'value-choice-gone':
    case 'value-data-gone': return 'output-edit'
    case 'output-twice': return 'output-label'
    case 'table-cell':
    case 'table-row-size': return 'cell'
    default: return 'row'
  }
}

function branchFocusPart(finding: CanvasFinding, row: CanvasBranchRow | null): string {
  switch (finding.code) {
    case 'branch-empty': return 'add'
    case 'branch-otherwise': return 'otherwise'
    case 'branch-value':
    case 'choice-gone':
    case 'kind-mismatch': return 'cond-value'
    case 'row-repeat-var': return 'cond-repeat-var'
    case 'branch-not-compilable':
    case 'row-shadowed':
    case 'undefined-var': return 'cond-var'
    case 'text-unsafe': {
      if (finding.var) return 'cond-value'
      const hasUnsafeCond = (row?.when ?? []).some((c) => typeof c.value === 'string' && (!c.value.trim() || UNSAFE_BRANCH_VALUE.test(c.value) || c.value.includes('; ')))
      return hasUnsafeCond ? 'cond-value' : 'reason'
    }
    default: return 'cond-var'
  }
}

function locateUnresolved(finding: CanvasFinding, graph: CanvasGraph | null | undefined): { entry: CanvasUnresolved | null; status: string } {
  const unmapped = (graph?.imports?.unresolved ?? []).filter((u) => u.mappedTo === null)
  if (finding.entryId) {
    const entry = unmapped.find((u) => u.id === finding.entryId) ?? null
    return { entry, status: entry ? 'ok' : 'resolved-or-deleted' }
  }
  if (unmapped.length === 1) return { entry: unmapped[0], status: 'ok' }
  return { entry: null, status: unmapped.length > 1 ? 'ambiguous' : 'resolved-or-deleted' }
}

const makeCard = (partial: Partial<FindingCard>, technical: { summary: string; message: string }): FindingCard => ({
  stepLabel: '',
  title: '',
  shortTitle: '',
  summary: '',
  actionLabel: 'Đi tới',
  suggestions: [],
  missingHint: '',
  sharedNote: '',
  technical,
  ...partial,
})

// Plain-language card copy and metadata for one finding. Unknown codes preserve finding.message verbatim.
export function describeFinding(finding: CanvasFinding, graph: CanvasGraph | null | undefined, catalog: CanvasCatalog | null | undefined): FindingCard {
  const ctx = labelCtx(catalog)
  const blockName = finding.node && graph ? nodeLabel(graph, ctx, finding.node) : ''
  const locatorParts = [
    finding.code ? `Mã: ${finding.code}` : '',
    finding.node ? `node="${finding.node}"` : '',
    finding.var ? `var="${finding.var}"` : '',
    finding.field ? `field="${finding.field}"` : '',
    finding.row ? `row="${finding.row}"` : '',
    finding.table ? `table="${finding.table}"` : '',
    finding.edge ? `edge="${finding.edge}"` : '',
    finding.port ? `port="${finding.port}"` : '',
    finding.entryId ? `entryId="${finding.entryId}"` : '',
    finding.jsonPath ? `jsonPath="${finding.jsonPath}"` : '',
  ].filter(Boolean)
  const technical = { summary: locatorParts.join(' · '), message: finding.message }

  if (LOOKUP_CODES.has(finding.code)) {
    const info = compatibleLookupFields(graph, catalog, finding.var)
    const lookups = lookupNodesInOrder(graph)
    const sharedNote = lookups.length > 1 ? `Cấu hình nguồn dùng chung ở ${lookups.length} bước Tra dữ liệu.` : ''
    if (!info.lookup) {
      return makeCard({
        stepLabel: 'Tra dữ liệu',
        title: 'Kiểm tra lại nguồn dữ liệu vừa thay đổi',
        shortTitle: finding.message,
        summary: 'Nguồn dữ liệu này không còn khớp bản nháp hiện tại. Hãy mở Nguồn dữ liệu hoặc chờ hệ thống kiểm tra lại.',
        actionLabel: 'Mở Nguồn dữ liệu',
        sharedNote,
      }, technical)
    }
    const { sourceName, key, keyLabel, currentFromLabel, fields, missingHint } = info
    const stepLabel = `Bước: Tra dữ liệu · ${sourceName}`
    if (finding.code === 'lookup-key-match') {
      const isUnit = key?.id === 'don_vi'
      const isBudget = isUnit && (info.lookup.view === 'dinh_muc_con_lai' || info.lookup.view === 'ekg_ngan_sach' || /ngân sách|định mức/i.test(sourceName))
      const needText = isUnit ? `${t('donVi')} chịu chi` : lowerFirst(keyLabel || 'giá trị để tra')
      const title = isBudget && info.lookup.view === 'dinh_muc_con_lai'
        ? `Chọn ${t('donVi')} để tra ngân sách`
        : isUnit
          ? `Chọn ${t('donVi')} để tra ${sourceName}`
          : `Chọn ${lowerFirst(keyLabel || 'giá trị')} để tra ${sourceName}`
      const shortTitle = isUnit
        ? `Chọn ${t('donVi')} cho “${sourceName}”`
        : `Chọn ${lowerFirst(keyLabel || 'giá trị')} cho nguồn “${sourceName}”`
      const actionLabel = isUnit ? `Chọn mục ${t('donVi')}` : `Chọn ${lowerFirst(keyLabel || 'mục tra')}`
      return makeCard({
        stepLabel,
        title,
        shortTitle,
        summary: `Nguồn ${sourceName} cần ${needText}. Bước này đang dùng ${currentFromLabel}.`,
        actionLabel,
        suggestions: fields,
        missingHint,
        sharedNote,
      }, technical)
    }
    if (finding.code === 'lookup-from') {
      return makeCard({
        stepLabel,
        title: `Chọn lại giá trị để tra “${sourceName}”`,
        shortTitle: `Chọn lại giá trị tra cho “${sourceName}”`,
        summary: `Giá trị đang dùng để tra nguồn ${sourceName} không còn hợp lệ hoặc chưa bắt buộc trước bước này.`,
        actionLabel: 'Chọn mục tra',
        suggestions: fields,
        missingHint,
        sharedNote,
      }, technical)
    }
    if (finding.code === 'lookup-privacy') {
      return makeCard({
        stepLabel,
        title: `Chỉ tra “${sourceName}” theo ${t('nguoiGui')}`,
        shortTitle: `Đổi nguồn cá nhân “${sourceName}” về ${t('nguoiGui')}`,
        summary: `Nguồn ${sourceName} chứa dữ liệu cá nhân nên phải tra theo ${t('nguoiGui')}.`,
        actionLabel: 'Mở ô Tra theo',
        suggestions: fields,
        sharedNote,
      }, technical)
    }
    if (finding.code === 'lookup-source' || finding.code === 'lookup-key-column') {
      return makeCard({
        stepLabel,
        title: `Chọn lại nguồn “${sourceName}”`,
        shortTitle: `Kiểm tra nguồn “${sourceName}”`,
        summary: finding.message,
        actionLabel: 'Chọn lại nguồn',
        sharedNote,
      }, technical)
    }
    return makeCard({
      stepLabel,
      title: `Bỏ nguồn tra trùng lặp “${sourceName}”`,
      shortTitle: `Trùng nguồn tra “${sourceName}”`,
      summary: finding.message,
      actionLabel: 'Xem nguồn trùng',
      sharedNote,
    }, technical)
  }

  if (finding.code === 'starters-empty' || ((finding.code === 'group-unknown' || finding.code === 'org-role-no-holder') && !finding.node)) {
    return makeCard({
      stepLabel: `Thông tin ${t('quyTrinh')} · Ai được gửi`,
      title: `Chọn ai được phép gửi ${t('deNghi')}`,
      shortTitle: `Chọn ai được phép gửi ${t('deNghi')}`,
      summary: finding.code === 'starters-empty'
        ? `Đang chọn “Chọn nhóm” nhưng chưa chọn nhóm nào nên chưa ai tạo được ${t('deNghi')} này.`
        : finding.message,
      actionLabel: 'Chọn nhóm được gửi',
    }, technical)
  }

  if (MANAGER_CODES.includes(finding.code)) {
    return makeCard({
      stepLabel: `Thông tin ${t('quyTrinh')} · Nhóm quản lý cấu hình`,
      title: finding.code === 'managers-admin' ? 'Đổi sang nhóm nghiệp vụ quản lý cấu hình' : `Chọn nhóm quản lý cấu hình ${t('quyTrinh')}`,
      shortTitle: 'Chọn nhóm quản lý cấu hình',
      summary: finding.code === 'managers-empty'
        ? `Cần ít nhất một nhóm phụ trách sửa và đưa ${t('quyTrinh')} này vào sử dụng.`
        : finding.message,
      actionLabel: 'Chọn nhóm quản lý',
    }, technical)
  }

  if (APPROVAL_GROUP_CODES.has(finding.code) || ((finding.code === 'group-unknown' || finding.code === 'org-role-no-holder') && finding.node)) {
    const step = blockName || 'bước duyệt'
    if (nodeById(graph, finding.node)?.kind === 'end') return makeCard({ stepLabel: `Khi có kết quả: ${step}`, title: finding.message, shortTitle: `Kiểm tra nhóm được báo khi “${step}”`, summary: finding.message, actionLabel: 'Chọn nhóm được báo' }, technical)
    const isMissing = finding.code === 'approval-group-missing'
    if (isMissing && nodeById(graph, finding.node)?.kind === 'staff') return makeCard({ stepLabel: `Bước: ${step}`, title: `Chọn ai làm bước “${step}”`, shortTitle: `Chọn ai làm bước “${step}”`, summary: 'Bước này chưa có nhóm nào nhận việc.', actionLabel: 'Chọn nhóm' }, technical)
    return makeCard({
      stepLabel: `Bước duyệt: ${step}`,
      title: isMissing ? `Chọn nhóm duyệt cho “${step}”` : finding.message,
      shortTitle: isMissing ? `Chọn nhóm duyệt cho “${step}”` : `Kiểm tra ${t('nguoiDuyet')} ở “${step}”`,
      summary: isMissing ? 'Bước này chưa có nhóm cố định hoặc cột dữ liệu xác định ai nhận việc duyệt.' : finding.message,
      actionLabel: 'Chọn nhóm duyệt',
    }, technical)
  }

  if (READ_CODES.has(finding.code)) {
    const step = blockName || 'bước này'
    return makeCard({
      stepLabel: `Bước: ${step}`,
      title: `Chọn lại các mục “${step}” được xem`,
      shortTitle: `Mục được xem không còn dùng được · ${step}`,
      summary: finding.message,
      actionLabel: 'Mở danh sách được xem',
    }, technical)
  }

  if (FORM_FIELD_CODES.has(finding.code)) {
    const loc = locateFormField(finding, graph)
    const formStep = loc.node?.kind === 'start'
      ? `Biểu mẫu ${t('nguoiGui')}`
      : loc.node?.kind === 'revise'
        ? `Bước bổ sung: ${blockName || 'Trả lại sửa'}`
        : `Biểu mẫu bước: ${blockName || 'Điền thêm thông tin'}`
    const fName = loc.field ? fieldLabelOf(loc.field) : ''
    const stepLabel = fName ? `${formStep} · ${fName}` : formStep
    if (finding.code === 'field-meaning-amount' || finding.code === 'ledger-amount') {
      const needWhat = loc.field?.type === 'long' ? 'đánh dấu Bắt buộc' : 'đổi sang kiểu Số và đánh dấu Bắt buộc'
      return makeCard({
        stepLabel,
        title: fName ? `Chỉnh mục “${fName}” thành Số bắt buộc` : 'Chỉnh mục Số tiền thành Số bắt buộc',
        shortTitle: fName ? `Mục “${fName}” cần kiểu Số và bắt buộc` : 'Mục Số tiền cần kiểu Số và bắt buộc',
        summary: fName
          ? `Hệ thống cần mục “${fName}” ở kiểu Số và Bắt buộc để tính tác động ngân sách khi duyệt. Hãy mở mục này và ${needWhat}.`
          : finding.message,
        actionLabel: 'Mở mục biểu mẫu',
      }, technical)
    }
    if (finding.code === 'field-meaning-duplicate') {
      return makeCard({
        stepLabel,
        title: fName ? `Đổi hoặc bỏ ý nghĩa bị trùng ở mục “${fName}”` : finding.message,
        shortTitle: fName ? `Trùng ý nghĩa · ${fName}` : 'Trùng ý nghĩa mục biểu mẫu',
        summary: `${finding.message}. Mỗi ý nghĩa chỉ gắn cho một mục để hệ thống đọc đúng giá trị của ${t('hoSo')}.`,
        actionLabel: 'Sửa mục',
      }, technical)
    }
    if (finding.code === 'field-meaning-type') {
      return makeCard({
        stepLabel,
        title: fName ? `Đổi kiểu dữ liệu của mục “${fName}”` : finding.message,
        shortTitle: fName ? `Sai kiểu mục · ${fName}` : finding.message,
        summary: `${finding.message}. Nếu để sai kiểu, hệ thống và sổ ngân sách không đọc được giá trị này khi chạy.`,
        actionLabel: 'Sửa mục',
      }, technical)
    }
    if (finding.code === 'field-meaning-pair') {
      return makeCard({
        stepLabel,
        title: `Gắn đủ cặp ý nghĩa Số tiền và ${T('donVi')} chịu chi`,
        shortTitle: `Thiếu cặp ý nghĩa Số tiền & ${T('donVi')}`,
        summary: `Cần đủ cả hai mục có ý nghĩa Số tiền và ${T('donVi')} chịu chi để ${t('nguoiDuyet')} thấy tác động ngân sách trước khi bấm duyệt.`,
        actionLabel: 'Mở biểu mẫu',
      }, technical)
    }
    if (finding.code === 'title-field') {
      return makeCard({
        stepLabel,
        title: `Đặt mục “${fName || 'Tiêu đề'}” thành Chữ và bắt buộc`,
        shortTitle: `Mục “${fName || 'Tiêu đề'}” phải là Chữ bắt buộc`,
        summary: `Mọi ${t('deNghi')} cần có tiêu đề dạng chữ và bắt buộc để hiển thị trong ${t('hopViec')}.`,
        actionLabel: 'Sửa mục',
      }, technical)
    }
    if (finding.code === 'file-field-id' || finding.code === 'attachment-field-type') {
      return makeCard({
        stepLabel,
        title: fName ? `Chỉnh lại mục tệp đính kèm “${fName}”` : 'Chỉnh lại mục tệp đính kèm',
        shortTitle: fName ? `Lỗi mục tệp · ${fName}` : 'Lỗi mục tệp đính kèm',
        summary: `${finding.message}. Nếu không sửa, ${t('nguoiGui')} không đính kèm được tài liệu lên ${t('hoSo')}.`,
        actionLabel: 'Mở mục biểu mẫu',
      }, technical)
    }
    if (finding.code === 'staff-field-start' || finding.code === 'reserved-field') {
      return makeCard({
        stepLabel,
        title: fName ? `Mục “${fName}” đang trùng mã nội bộ` : finding.message,
        shortTitle: fName ? `Trùng mã mục · ${fName}` : finding.message,
        summary: `${finding.message}. Giữ nguyên sẽ làm dữ liệu bước sau ghi đè dữ liệu hệ thống hoặc dữ liệu ${t('nguoiGui')} nhập.`,
        actionLabel: 'Mở mục biểu mẫu',
      }, technical)
    }
    if (finding.code === 'approved-change') {
      return makeCard({
        stepLabel,
        title: fName ? `Mục “${fName}” sửa được sau khi đã duyệt` : 'Có mục sửa được sau khi đã duyệt',
        shortTitle: fName ? `Sửa sau duyệt · ${fName}` : 'Sửa sau duyệt',
        summary: finding.message,
        actionLabel: 'Mở mục biểu mẫu',
      }, technical)
    }
    if (finding.code === 'revise-field') {
      return makeCard({
        stepLabel,
        title: fName ? `Bỏ mục “${fName}” khỏi bước bổ sung` : finding.message,
        shortTitle: fName ? `Mục bổ sung không khớp · ${fName}` : 'Mục bổ sung không còn khớp biểu mẫu',
        summary: `${finding.message}. Khi trả lại ${t('hoSo')}, ${t('nguoiGui')} chỉ sửa được mục đang có trên biểu mẫu nộp ban đầu.`,
        actionLabel: 'Mở danh sách mục',
      }, technical)
    }
  }

  if (EDGE_PORT_PATH_CODES.has(finding.code)) {
    const node = nodeById(graph, finding.node)
    const step = blockName || 'khối trên sơ đồ'
    if (finding.code === 'start-incoming') {
      return makeCard({
        stepLabel: 'Đường nối · Bước bắt đầu',
        title: 'Xóa đường nối đi ngược về bước bắt đầu',
        shortTitle: 'Bước bắt đầu không được có đường nối vào',
        summary: `Không thể nối ngược lại bước nộp ${t('hoSo')} ban đầu; muốn cho sửa lại hãy nối tới bước “Trả lại ${t('nguoiGui')} sửa”.`,
        actionLabel: 'Xem đường nối',
      }, technical)
    }
    if (finding.code === 'port-open') {
      const pName = portDisplay(graph, node, finding.port)
      return makeCard({
        stepLabel: `Bước: ${step} · ${pName}`,
        title: `Nối tiếp ${lowerFirst(pName)} của bước “${step}”`,
        shortTitle: `${pName} chưa nối · ${step}`,
        summary: `Nếu chưa nối tiếp, ${t('hoSo')} đi qua ${lowerFirst(pName)} sẽ bị kẹt giữa chừng và không thể kết thúc.`,
        actionLabel: 'Tới bước này',
      }, technical)
    }
    if (finding.code === 'port-multi') {
      const pName = portDisplay(graph, node, finding.port)
      return makeCard({
        stepLabel: `Bước: ${step} · ${pName}`,
        title: `Bỏ bớt đường nối thừa từ ${lowerFirst(pName)} ở “${step}”`,
        shortTitle: `${pName} nối nhiều nơi · ${step}`,
        summary: `Mỗi đường chỉ dẫn tới một bước tiếp theo, nếu không ${t('hoSo')} không biết đi lối nào.`,
        actionLabel: 'Tới bước này',
      }, technical)
    }
    if (finding.code === 'unreachable') {
      return makeCard({
        stepLabel: `Bước: ${step}`,
        title: `Nối bước “${step}” với bước phía trước, hoặc xóa đi`,
        shortTitle: `Chưa nối với bước nào · ${step}`,
        summary: `Chưa có đường nào từ bước bắt đầu đi tới “${step}”, nên bước này sẽ không bao giờ chạy.`,
        actionLabel: 'Tới bước này',
      }, technical)
    }
    if (finding.code === 'dead-end') {
      return makeCard({
        stepLabel: `Bước: ${step}`,
        title: `Nối bước “${step}” tới một bước Kết quả`,
        shortTitle: `Chưa đi tới Kết quả · ${step}`,
        summary: `${T('hoSo')} đi qua “${step}” hiện không có lối ra tới kết thúc Được duyệt hoặc Từ chối.`,
        actionLabel: 'Tới bước này',
      }, technical)
    }
    if (finding.code === 'outcome-against') {
      const refused = finding.message.startsWith('Bấm "Từ chối"')
      return makeCard({
        stepLabel: `Bước: ${step} · ${refused ? 'Từ chối' : 'Duyệt'}`,
        title: `“${refused ? 'Từ chối' : 'Duyệt'}” ở “${step}” đang dẫn tới kết quả ${refused ? 'được duyệt' : 'bị từ chối'}`,
        shortTitle: `${refused ? 'Từ chối mà lại được duyệt' : 'Duyệt mà lại bị từ chối'} · ${step}`,
        summary: `${finding.message}.`,
        actionLabel: 'Xem đường đi',
      }, technical)
    }
    if (finding.code === 'auto-cycle') {
      return makeCard({
        stepLabel: `Vòng lặp tự động · ${step}`,
        title: 'Ngắt vòng lặp chỉ gồm các bước tự động',
        shortTitle: `Vòng lặp tự động · ${step}`,
        summary: `${finding.message}.`,
        actionLabel: 'Xem đường lặp',
      }, technical)
    }
    if (finding.code === 'revise-entry') {
      return makeCard({
        stepLabel: `Bước bổ sung: ${step}`,
        title: `Nối “${step}” từ đường “Yêu cầu bổ sung”`,
        shortTitle: `Đường vào bước bổ sung · ${step}`,
        summary: `Bước trả lại sửa nên được nối từ đường “Yêu cầu bổ sung” của bước duyệt, để ${t('nguoiGui')} chỉ phải sửa khi được yêu cầu.`,
        actionLabel: 'Xem đường nối',
      }, technical)
    }
    if (finding.code === 'start-count') {
      return makeCard({
        stepLabel: 'Bước bắt đầu',
        title: finding.node ? 'Xóa khối bắt đầu bị thừa' : 'Thêm một khối bắt đầu vào sơ đồ',
        shortTitle: finding.node ? 'Thừa khối bắt đầu' : 'Thiếu khối bắt đầu',
        summary: `Mỗi ${t('quyTrinh')} chỉ có đúng một bước nộp ${t('hoSo')} ban đầu.`,
        actionLabel: finding.node ? 'Tới khối thừa' : 'Xem hướng dẫn',
      }, technical)
    }
    if (finding.code === 'human-name-dup') {
      return makeCard({
        stepLabel: `Bước: ${step}`,
        title: `Đặt tên riêng cho bước “${step}”`,
        shortTitle: `Trùng tên bước · ${step}`,
        summary: `Hai bước có cùng tên sẽ khiến ${t('nguoiDuyet')} và nhật ký kiểm tra khó phân biệt bước nào đang xử lý.`,
        actionLabel: 'Đổi tên bước',
      }, technical)
    }
    if (finding.code === 'timer-kind' || finding.code === 'timer-duration') {
      return makeCard({
        stepLabel: `Hạn xử lý · ${step}`,
        title: finding.code === 'timer-kind' ? `Tắt hẹn giờ ở bước “${step}”` : `Sửa thời hạn xử lý ở bước “${step}”`,
        shortTitle: `Lỗi hẹn giờ · ${step}`,
        summary: `${finding.message}.`,
        actionLabel: 'Sửa hạn xử lý',
      }, technical)
    }
    return makeCard({
      stepLabel: `Bước: ${step}`,
      title: finding.message,
      shortTitle: `${step} · ${finding.message}`,
      summary: finding.message,
      actionLabel: 'Tới bước này',
    }, technical)
  }

  if (isBranchTarget(finding, graph)) {
    const branchNode = nodeById(graph, finding.node)
    const step = blockName || 'Chia trường hợp'
    const rowIdx = finding.row && branchNode ? ((branchNode as BranchNode).props?.rows ?? []).findIndex((r) => r.id === finding.row) : -1
    const rowLabel = rowIdx >= 0 ? branchWord(rowIdx) : ''
    const stepLabel = rowLabel ? `Bước chia trường hợp: ${step} · ${rowLabel}` : `Bước chia trường hợp: ${step}`
    if (finding.code === 'branch-otherwise') {
      return makeCard({
        stepLabel,
        title: `Thêm trường hợp Còn lại cho “${step}”`,
        shortTitle: `Thiếu trường hợp Còn lại · ${step}`,
        summary: `Các điều kiện hiện tại chưa phủ hết mọi tình huống, cần thêm trường hợp “Còn lại” để ${t('hoSo')} không bị kẹt.`,
        actionLabel: 'Thêm trường hợp Còn lại',
      }, technical)
    }
    if (finding.code === 'choice-gone') {
      return makeCard({
        stepLabel,
        title: `Chọn lại giá trị cho ${rowLabel ? lowerFirst(rowLabel) : 'trường hợp'} ở “${step}”`,
        shortTitle: rowLabel ? `Giá trị đã xoá · ${step} (${rowLabel})` : `Giá trị đã xoá · ${step}`,
        summary: finding.message,
        actionLabel: 'Chọn lại giá trị',
      }, technical)
    }
    if (finding.code === 'row-shadowed') {
      return makeCard({
        stepLabel,
        title: `${rowLabel || 'Một trường hợp'} ở “${step}” bị trường hợp trên che mất`,
        shortTitle: rowLabel ? `${rowLabel} bị che · ${step}` : `Trường hợp bị che · ${step}`,
        summary: finding.message,
        actionLabel: 'Mở trường hợp',
      }, technical)
    }
    if (finding.code === 'text-unsafe') {
      return makeCard({
        stepLabel,
        title: `Sửa ký tự không hợp lệ ở ${rowLabel ? lowerFirst(rowLabel) : 'trường hợp'} “${step}”`,
        shortTitle: rowLabel ? `Ký tự không hợp lệ · ${step} (${rowLabel})` : `Ký tự không hợp lệ · ${step}`,
        summary: finding.message,
        actionLabel: 'Sửa nội dung',
      }, technical)
    }
    return makeCard({
      stepLabel,
      title: finding.message,
      shortTitle: rowLabel ? `${rowLabel} · ${step}` : `Kiểm tra trường hợp · ${step}`,
      summary: finding.message,
      actionLabel: 'Mở trường hợp',
    }, technical)
  }

  if (isRuleTableTarget(finding, graph)) {
    const loc = locateRuleTable(finding, graph)
    const tName = loc.table ? tableLabelOf(loc.table) : ''
    const rowIdx = finding.row && loc.table ? (loc.table.rows ?? []).findIndex((r) => r.id === finding.row) : -1
    const rowLabel = rowIdx >= 0 ? `Quy tắc ${rowIdx + 1}` : ''
    const stepLabel = tName
      ? (rowLabel ? `Bảng quy tắc: ${tName} · ${rowLabel}` : `Bảng quy tắc: ${tName}`)
      : (blockName ? `Bảng quy tắc: ${blockName}` : 'Bảng quy tắc')
    if (finding.code === 'table-no-otherwise') {
      return makeCard({
        stepLabel,
        title: tName ? `Thêm dòng Còn lại cho bảng “${tName}”` : finding.message,
        shortTitle: tName ? `Thiếu dòng Còn lại · ${tName}` : finding.message,
        summary: finding.message,
        actionLabel: 'Mở dòng Còn lại',
      }, technical)
    }
    if (finding.code === 'choice-gone' || finding.code === 'cell-value-gone') {
      return makeCard({
        stepLabel,
        title: tName && rowLabel ? `Chọn lại giá trị ở ${lowerFirst(rowLabel)} của bảng “${tName}”` : finding.message,
        shortTitle: tName ? `${rowLabel ? `${rowLabel} · ` : ''}${tName}` : finding.message,
        summary: finding.message,
        actionLabel: 'Chọn lại giá trị',
      }, technical)
    }
    if (finding.code === 'text-unsafe' || finding.code === 'table-cell' || finding.code === 'table-row-size') {
      return makeCard({
        stepLabel,
        title: tName && rowLabel ? `Sửa ${lowerFirst(rowLabel)} trong bảng “${tName}”` : finding.message,
        shortTitle: tName ? `${rowLabel ? `${rowLabel} · ` : ''}${tName}` : finding.message,
        summary: finding.message,
        actionLabel: 'Mở quy tắc',
      }, technical)
    }
    return makeCard({
      stepLabel,
      title: finding.message,
      shortTitle: tName ? `${rowLabel ? `${rowLabel} · ` : ''}${tName}` : finding.message,
      summary: finding.message,
      actionLabel: rowLabel ? 'Mở quy tắc' : 'Mở bảng quy tắc',
    }, technical)
  }

  if (finding.code === 'undefined-var') {
    const varLabel = finding.var && graph ? labelOf(graph, ctx, finding.var) : ''
    const step = blockName || 'bước này'
    return makeCard({
      stepLabel: `Dữ liệu theo đường đi · ${step}`,
      title: varLabel ? `Đảm bảo có “${varLabel}” trước bước “${step}”` : finding.message,
      shortTitle: varLabel ? `Thiếu “${varLabel}” ở ${step}` : finding.message,
      summary: `${finding.message}. Hãy đặt mục thành bắt buộc hoặc bổ sung bước tạo dữ liệu trên mọi đường dẫn tới đây.`,
      actionLabel: 'Tới bước dùng dữ liệu',
    }, technical)
  }

  if (finding.code === 'stale-screening') {
    const step = blockName || 'bước duyệt'
    return makeCard({
      stepLabel: `Kiểm tra lại sau bổ sung · ${step}`,
      title: `Kiểm tra lại ${t('hoSo')} đã sửa trước “${step}”`,
      shortTitle: `Chưa kiểm tra lại sau bổ sung · ${step}`,
      summary: `Sau khi ${t('nguoiGui')} sửa bổ sung, ${t('hoSo')} đi thẳng tới “${step}” với kết quả kiểm tra cũ. Hãy nối bước sửa về bước tra dữ liệu hoặc bước kiểm tra đầu tiên.`,
      actionLabel: 'Xem đường đi',
    }, technical)
  }

  if (finding.code === 'stale-check') {
    const step = blockName || 'bước duyệt'
    return makeCard({
      stepLabel: `Kiểm tra lại sau bổ sung · ${step}`,
      title: `Tra và kiểm tra lại trước “${step}”`,
      shortTitle: `Chưa kiểm tra lại sau bổ sung · ${step}`,
      summary: `Sau khi ${t('nguoiGui')} sửa bổ sung, ${t('hoSo')} đi thẳng tới “${step}” với kết quả cũ. Hãy cho ${t('hoSo')} quay lại bước Tra dữ liệu hoặc Kiểm tra quy tắc.`,
      actionLabel: 'Xem đường đi',
    }, technical)
  }

  if (finding.code === 'screening-config') {
    const step = blockName || 'Nhận xét trước khi duyệt'
    return makeCard({
      stepLabel: `Bước: ${step}`,
      title: 'Chọn lại dữ liệu cho bước nhận xét',
      shortTitle: 'Bước nhận xét đọc dữ liệu đã xoá',
      summary: finding.message,
      actionLabel: 'Mở bước nhận xét',
    }, technical)
  }

  if (ISSUE_LEDGER_CODES.has(finding.code)) {
    const step = blockName || `Cấp ${t('vanBan')}`
    if (finding.code === 'template-missing' || finding.code === 'template-unknown') {
      return makeCard({
        stepLabel: `Bước: ${step}`,
        title: `Chọn mẫu ${t('vanBan')} cho bước “${step}”`,
        shortTitle: `Chọn mẫu ${t('vanBan')} · ${step}`,
        summary: `Chưa có mẫu ${t('vanBan')} hợp lệ nên hệ thống không thể tạo và cấp ${t('vanBan')} sau khi duyệt.`,
        actionLabel: `Chọn mẫu ${t('vanBan')}`,
      }, technical)
    }
    if (finding.code === 'ledger-template') {
      return makeCard({
        stepLabel: `Sổ định mức · ${step}`,
        title: 'Đổi mẫu thành “Phiếu phê duyệt” để dùng sổ định mức',
        shortTitle: 'Sổ định mức cần mẫu Phiếu phê duyệt',
        summary: finding.message,
        actionLabel: `Chọn mẫu ${t('vanBan')}`,
      }, technical)
    }
    if (finding.code === 'ledger-lookup') {
      return makeCard({
        stepLabel: `Sổ định mức · ${step}`,
        title: 'Thêm nguồn “Định mức ngân sách còn lại”',
        shortTitle: 'Thiếu nguồn Định mức còn lại',
        summary: `${finding.message}. Cần tra định mức trước khi trừ sổ định mức lúc cấp phiếu.`,
        actionLabel: 'Mở Nguồn dữ liệu',
      }, technical)
    }
    if (finding.code === 'ledger-unit') {
      return makeCard({
        stepLabel: `Sổ định mức · ${step}`,
        title: `Kiểm tra cột ${T('donVi')} của nguồn định mức`,
        shortTitle: `Sai cột ${T('donVi')} sổ định mức`,
        summary: finding.message,
        actionLabel: 'Mở Nguồn dữ liệu',
      }, technical)
    }
    if (finding.code === 'ledger-bgd') {
      return makeCard({
        stepLabel: `Sổ định mức · ${step}`,
        title: `Cần bước duyệt của Ban Giám đốc trước “${step}”`,
        shortTitle: 'Thiếu bước duyệt Ban Giám đốc',
        summary: finding.message,
        actionLabel: 'Tới bước cấp phiếu',
      }, technical)
    }
    if (finding.code === 'issue-path') {
      return makeCard({
        stepLabel: `Bước: ${step}`,
        title: `Đặt bước duyệt trước “${step}” trên mọi đường đi`,
        shortTitle: `Đường tới ${step} chưa qua duyệt`,
        summary: finding.message,
        actionLabel: 'Xem đường đi',
      }, technical)
    }
    if (finding.code === 'issue-stale-note') {
      return makeCard({
        stepLabel: `Bước: ${step}`,
        title: `Bật ô ghi lý do duyệt ngoại lệ trước “${step}”`,
        shortTitle: `Thiếu ô ghi lý do ngoại lệ trước ${step}`,
        summary: finding.message,
        actionLabel: 'Tới bước cấp phiếu',
      }, technical)
    }
    return makeCard({
      stepLabel: `Bước: ${step}`,
      title: `Kiểm tra lại dữ liệu trước bước “${step}”`,
      shortTitle: `Chưa kiểm tra lại trước ${step}`,
      summary: finding.message,
      actionLabel: 'Tới bước cấp phiếu',
    }, technical)
  }

  if (WRITE_CODES.has(finding.code)) {
    const step = blockName || 'Ghi dữ liệu'
    return makeCard({
      stepLabel: `Ghi dữ liệu: ${step}`,
      title: finding.code === 'write-setup' ? `Hoàn tất cấu hình nguồn ghi ở “${step}”` : `Đặt “${step}” sau bước duyệt và chỉ dẫn tới Được duyệt`,
      shortTitle: finding.code === 'write-setup' ? `Thiếu cấu hình ghi · ${step}` : `Vị trí bước ghi · ${step}`,
      summary: finding.message,
      actionLabel: finding.code === 'write-setup' ? 'Mở thiết lập ghi' : 'Tới bước ghi',
    }, technical)
  }

  if (PLUGIN_CODES.has(finding.code)) {
    const step = blockName || 'Tiện ích'
    const [title, short, action] = PLUGIN_GUIDE[finding.code]
    return makeCard({ stepLabel: `Tiện ích: ${step}`, title: `${title} ở “${step}”`, shortTitle: `${short} · ${step}`, summary: finding.message, actionLabel: action }, technical)
  }

  if (finding.code === 'unresolved') {
    const loc = locateUnresolved(finding, graph)
    const u = loc.entry
    const pickWord = u ? (UNRESOLVED_KIND_LABEL[u.kind] ?? 'giá trị thay thế') : 'giá trị thay thế'
    return makeCard({
      stepLabel: 'Gói đã nạp · Cần ghép giá trị',
      title: u ? `Chọn ${pickWord} cho “${u.value}”` : 'Chọn giá trị thay thế cho mục gói đã nạp',
      shortTitle: u ? `Ghép “${u.value}”` : 'Mục gói nhập chưa ghép',
      summary: finding.message,
      actionLabel: u?.kind === 'group' ? 'Chọn nhóm thay thế' : 'Ghép mục nhập',
    }, technical)
  }

  if (finding.code === 'org-unit-no-head' || finding.code === 'org-user-no-unit') {
    const step = blockName || 'bước duyệt'
    return makeCard({
      stepLabel: `Cơ cấu tổ chức · ${step}`,
      title: finding.code === 'org-unit-no-head' ? `Một số ${t('donVi')} chưa có nhóm trưởng` : `Một số tài khoản chưa thuộc ${t('donVi')} nào`,
      shortTitle: finding.code === 'org-unit-no-head' ? `${T('donVi')} chưa có nhóm trưởng · ${step}` : `Tài khoản thiếu ${t('donVi')} · ${step}`,
      summary: finding.message,
      actionLabel: 'Tới bước duyệt',
    }, technical)
  }

  if (SYSTEM_CODES.has(finding.code)) {
    const labelMap: Record<string, { title: string; short: string; action: string }> = {
      'table-count': { title: 'Vượt quá giới hạn 9 bảng quy tắc', short: 'Quá 9 bảng quy tắc', action: 'Xem hướng dẫn' },
      'file-size': { title: 'Tệp quy trình vượt quá 256 KB', short: 'Tệp vượt quá 256 KB', action: 'Xem hướng dẫn' },
      'view-only': { title: 'Bản này chỉ xem, không sửa được ở đây', short: 'Chỉ xem được', action: 'Xem hướng dẫn' },
      shape: { title: blockName ? `Dữ liệu ở bước “${blockName}” chưa hợp lệ` : 'Bản thiết kế có dữ liệu chưa hợp lệ', short: blockName ? `Lỗi cấu trúc · ${blockName}` : 'Lỗi cấu trúc bản nháp', action: finding.node ? 'Tới bước này' : 'Xem hướng dẫn' },
    }
    const info = labelMap[finding.code]
    return makeCard({
      stepLabel: blockName ? `Hệ thống · ${blockName}` : 'Hệ thống',
      title: info.title,
      shortTitle: info.short,
      summary: finding.message,
      actionLabel: info.action,
    }, technical)
  }

  // A page of the application (model/app-workspace.ts), not a block of the board.
  if (finding.code?.startsWith('app-')) return makeCard({ stepLabel: 'Giao diện ứng dụng', title: finding.message, shortTitle: finding.message, actionLabel: 'Mở trang' }, technical)

  if (finding.code === 'not-found-unhandled') {
    return makeCard({
      stepLabel: blockName ? `Bước: ${blockName}` : '',
      title: 'Chưa xử lý khi không tìm thấy dữ liệu',
      shortTitle: blockName ? `Chưa xử lý không tìm thấy dữ liệu · ${blockName}` : 'Chưa xử lý không tìm thấy dữ liệu',
      summary: finding.message,
      actionLabel: 'Đi tới',
    }, technical)
  }

  return makeCard({
    stepLabel: blockName ? `Khối: ${blockName}` : '',
    title: finding.message,
    shortTitle: finding.message,
    summary: '',
    actionLabel: 'Đi tới',
  }, technical)
}

// Resolves a finding to its exact UI destination strictly by data identity (code + table/row/field/edge/port/entryId/var/node...), never by label or index.
export function resolveFindingTarget(finding: CanvasFinding, graph: CanvasGraph | null | undefined, catalog: CanvasCatalog | null | undefined): FindingTarget {
  const guide = describeFinding(finding, graph, catalog)

  if (LOOKUP_CODES.has(finding.code)) {
    const lookups = lookupNodesInOrder(graph)
    if (!lookups.length) {
      return {
        kind: 'missing',
        reason: 'no-lookup-node',
        message: 'Không còn khối Tra dữ liệu trên sơ đồ. Hãy thêm khối Tra dữ liệu hoặc kiểm tra lại bản nháp.',
      }
    }
    const control = finding.code === 'lookup-source' || finding.code === 'lookup-key-column'
      ? 'view'
      : finding.code === 'lookup-duplicate'
        ? 'del'
        : 'from'
    const exists = (graph?.lookups ?? []).some((l) => l.name === finding.var)
    return {
      kind: 'lookup',
      nodeId: lookups[0].id,
      lookupName: finding.var ?? '',
      control,
      missingLookup: !exists,
      sharedCount: lookups.length,
      title: guide.title,
      detail: guide.summary,
      suggestions: guide.suggestions,
      missingHint: guide.missingHint,
      sharedNote: guide.sharedNote,
    }
  }

  if (MANAGER_CODES.includes(finding.code)) {
    return { kind: 'process', section: 'managers', title: guide.title, detail: guide.summary }
  }

  if (finding.code === 'starters-empty' || ((finding.code === 'group-unknown' || finding.code === 'org-role-no-holder') && !finding.node)) {
    return { kind: 'process', section: 'starters', title: guide.title, detail: guide.summary }
  }

  if (PROCESS_NAME_CODES.has(finding.code)) {
    return { kind: 'process', section: 'name', title: guide.title, detail: guide.summary }
  }

  if (APPROVAL_GROUP_CODES.has(finding.code) || ((finding.code === 'group-unknown' || finding.code === 'org-role-no-holder') && finding.node)) {
    const exists = (graph?.nodes ?? []).some((n) => n.id === finding.node)
    if (!exists) {
      return { kind: 'missing', reason: 'node-deleted', message: 'Bước cần sửa không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.' }
    }
    const section = finding.code === 'group-column'
      ? 'from'
      : finding.code === 'approver-result-invalid'
        ? 'result'
        : finding.code === 'approval-group-both'
          ? 'who'
          : 'groups'
    return { kind: 'approval', nodeId: finding.node!, section, title: guide.title, detail: guide.summary }
  }

  if (READ_CODES.has(finding.code)) {
    if (!nodeById(graph, finding.node)) return { kind: 'missing', reason: 'node-deleted', message: 'Bước cần sửa không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.' }
    return { kind: 'approval', nodeId: finding.node!, section: 'reads', title: guide.title, detail: guide.summary }
  }

  if (FORM_FIELD_CODES.has(finding.code)) {
    const loc = locateFormField(finding, graph)
    if (loc.status === 'node-deleted') {
      return { kind: 'missing', reason: 'node-deleted', message: 'Bước chứa biểu mẫu cần sửa không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.' }
    }
    if (loc.status === 'field-deleted') {
      return { kind: 'missing', reason: 'field-deleted', message: 'Mục biểu mẫu cần sửa không còn trong bản nháp hiện tại. Hãy kiểm tra lại bản nháp.' }
    }
    if (loc.status === 'ambiguous') {
      return { kind: 'missing', reason: 'ambiguous-legacy', message: 'Thông báo chưa ghi rõ mục biểu mẫu nào bị lỗi. Hãy kiểm tra lại bản nháp để xác định đúng mục.' }
    }
    if (loc.node!.kind === 'revise') {
      return { kind: 'revise', nodeId: loc.node!.id, fieldId: loc.field?.id ?? '', title: guide.title, detail: guide.summary }
    }
    return {
      kind: 'field',
      nodeId: loc.node!.id,
      fieldId: loc.field?.id ?? '',
      focusPart: formFocusPart(finding, loc.field),
      title: guide.title,
      detail: guide.summary,
    }
  }

  if (EDGE_PORT_PATH_CODES.has(finding.code)) {
    if (finding.code === 'start-incoming') {
      const edge = (graph?.edges ?? []).find((e) => e.id === finding.edge) ?? null
      if (!edge) return { kind: 'missing', reason: 'edge-deleted', message: 'Đường nối cần sửa không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.' }
      return { kind: 'edge', edgeId: edge.id, nodeId: edge.target }
    }
    if (finding.code === 'start-count' && !finding.node) {
      return { kind: 'info', message: `Sơ đồ chưa có bước bắt đầu. Hãy kéo khối “${T('nguoiGui')} nộp ${t('hoSo')}” từ cột trái vào bảng vẽ.` }
    }
    const node = nodeById(graph, finding.node)
    if (!node) {
      return { kind: 'missing', reason: 'node-deleted', message: 'Bước cần sửa không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.' }
    }
    if ((finding.code === 'port-open' || finding.code === 'port-multi') && finding.port && node.kind === 'branch') {
      const hasPort = finding.port === 'otherwise' ? Boolean(node.props?.otherwise) : (node.props?.rows ?? []).some((r) => r.id === finding.port)
      if (!hasPort) {
        return { kind: 'missing', reason: 'port-deleted', message: 'Trường hợp hoặc kết quả cần nối không còn trong bản nháp hiện tại. Hãy kiểm tra lại bản nháp.' }
      }
    }
    if (finding.code === 'revise-entry' && finding.edge && !(graph?.edges ?? []).some((e) => e.id === finding.edge)) {
      return { kind: 'missing', reason: 'edge-deleted', message: 'Đường nối tới bước bổ sung không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.' }
    }
    if (finding.code === 'human-name-dup') {
      return { kind: 'name', nodeId: node.id, title: guide.title, detail: guide.summary }
    }
    if (finding.code === 'timer-kind' || finding.code === 'timer-duration') {
      return { kind: 'timer', nodeId: node.id, focusPart: finding.code === 'timer-kind' ? 'toggle' : 'duration', title: guide.title, detail: guide.summary }
    }
    return { kind: 'node', nodeId: node.id, ...(finding.edge ? { edgeId: finding.edge } : {}), ...(finding.port ? { port: finding.port } : {}) }
  }

  if (isBranchTarget(finding, graph)) {
    const branchNode = nodeById(graph, finding.node)
    if (!branchNode || branchNode.kind !== 'branch') {
      return { kind: 'missing', reason: 'node-deleted', message: 'Bước chia trường hợp cần sửa không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.' }
    }
    const rows = branchNode.props?.rows ?? []
    const row = finding.row ? rows.find((r) => r.id === finding.row) ?? null : null
    if (finding.row && !row) {
      const step = nodeLabel(graph!, labelCtx(catalog), branchNode.id)
      return { kind: 'missing', reason: 'row-deleted', message: `Trường hợp cần sửa ở bước “${step}” không còn trong bản nháp hiện tại. Hãy kiểm tra lại bản nháp.` }
    }
    return {
      kind: 'branch',
      nodeId: branchNode.id,
      rowId: row?.id ?? '',
      varName: finding.var ?? '',
      focusPart: branchFocusPart(finding, row),
      title: guide.title,
      detail: guide.summary,
    }
  }

  if (isRuleTableTarget(finding, graph)) {
    const loc = locateRuleTable(finding, graph)
    if (loc.status === 'broken-table' && loc.ruleNode) {
      return { kind: 'node', nodeId: loc.ruleNode.id }
    }
    if (loc.status === 'row-deleted') {
      const tName = loc.table ? tableLabelOf(loc.table) : ''
      return {
        kind: 'missing',
        reason: 'row-deleted',
        message: tName
          ? `Quy tắc cần sửa trong bảng “${tName}” không còn trong bản nháp hiện tại. Hãy kiểm tra lại bản nháp.`
          : 'Quy tắc cần sửa không còn trong bản nháp hiện tại. Hãy kiểm tra lại bản nháp.',
      }
    }
    if (loc.status === 'table-deleted') {
      return { kind: 'missing', reason: 'table-deleted', message: 'Bảng quy tắc cần sửa không còn trong bản nháp hiện tại. Hãy kiểm tra lại bản nháp.' }
    }
    if (loc.status === 'rule-node-deleted') {
      const tName = loc.table ? tableLabelOf(loc.table) : ''
      return { kind: 'missing', reason: 'rule-node-deleted', message: `Bảng “${tName}” không còn gắn với khối quy tắc nào trên sơ đồ. Hãy kiểm tra lại bản nháp.` }
    }
    if (loc.status === 'ambiguous-legacy') {
      return { kind: 'missing', reason: 'ambiguous-legacy', message: 'Thông báo cũ chưa ghi rõ bảng quy tắc nào bị lỗi. Hãy kiểm tra lại bản nháp để xác định đúng bảng và dòng.' }
    }
    if (loc.status !== 'ok' || !loc.ruleNode || !loc.table) {
      return { kind: 'missing', reason: 'node-deleted', message: 'Bước quy tắc cần sửa không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.' }
    }
    return {
      kind: 'rule',
      nodeId: loc.ruleNode.id,
      tableKey: loc.table.key,
      rowId: finding.row ?? '',
      varName: finding.var ?? '',
      focusPart: ruleFocusPart(finding, loc.table),
      title: guide.title,
      detail: guide.summary,
    }
  }

  if (finding.code === 'undefined-var') {
    const node = nodeById(graph, finding.node)
    if (!node) return { kind: 'missing', reason: 'node-deleted', message: 'Bước dùng dữ liệu không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.' }
    if (node.kind === 'lookup') {
      const l = (graph?.lookups ?? []).find((x) => x.from === finding.var)
      return { kind: 'lookup', nodeId: node.id, lookupName: l?.name ?? '', control: 'from', missingLookup: !l, sharedCount: lookupNodesInOrder(graph).length, title: guide.title, detail: guide.summary, suggestions: [], missingHint: '', sharedNote: '' }
    }
    if (node.kind === 'approval' || node.kind === 'approvalTask' || node.kind === 'staff') {
      return { kind: 'approval', nodeId: node.id, section: 'from', title: guide.title, detail: guide.summary }
    }
    if (node.kind === 'screening') {
      return { kind: 'screening', nodeId: node.id, varName: finding.var ?? '', title: guide.title, detail: guide.summary }
    }
    if (node.kind === 'write') {
      return { kind: 'write', nodeId: node.id, varName: finding.var ?? '', title: guide.title, detail: guide.summary }
    }
    return { kind: 'node', nodeId: node.id }
  }

  if (finding.code === 'screening-config') {
    const screenNode = (finding.node ? nodeById(graph, finding.node) : null) ?? (graph?.nodes ?? []).find((n) => n.kind === 'screening') ?? null
    if (!screenNode) return { kind: 'missing', reason: 'node-deleted', message: 'Bước nhận xét không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.' }
    return { kind: 'screening', nodeId: screenNode.id, fieldId: finding.field ?? '', varName: finding.var ?? '', title: guide.title, detail: guide.summary }
  }

  if (ISSUE_LEDGER_CODES.has(finding.code)) {
    if (finding.code === 'ledger-lookup') {
      const lookups = lookupNodesInOrder(graph)
      if (!lookups.length) return { kind: 'info', message: 'Hãy thêm bước “Tra dữ liệu” rồi thêm nguồn “Định mức ngân sách còn lại”.' }
      return { kind: 'lookup', nodeId: lookups[0].id, lookupName: '', control: 'add', missingLookup: false, sharedCount: lookups.length, title: guide.title, detail: guide.summary, suggestions: [], missingHint: '', sharedNote: '' }
    }
    if (finding.code === 'ledger-unit') {
      const lookups = lookupNodesInOrder(graph)
      const dm = (finding.var ? (graph?.lookups ?? []).find((l) => l.name === finding.var) : null)
        ?? (graph?.lookups ?? []).find((l) => l.view === 'dinh_muc_con_lai' || l.view === 'api.dinh_muc_con_lai')
      if (lookups.length) {
        return { kind: 'lookup', nodeId: lookups[0].id, lookupName: dm?.name ?? '', control: dm ? 'from' : 'add', missingLookup: false, sharedCount: lookups.length, title: guide.title, detail: guide.summary, suggestions: [], missingHint: '', sharedNote: '' }
      }
      return { kind: 'info', message: 'Hãy thêm khối “Tra dữ liệu” với nguồn “Định mức ngân sách còn lại” rồi kiểm tra lại bản nháp.' }
    }
    const issueNode = (finding.node ? nodeById(graph, finding.node) : null) ?? (graph?.nodes ?? []).find((n) => n.kind === 'issue' || n.kind === 'issueTask') ?? null
    if (finding.code === 'template-missing' || finding.code === 'template-unknown' || finding.code === 'ledger-template') {
      if (!issueNode) {
        return { kind: 'info', message: `Bản nháp chưa có bước Cấp ${t('vanBan')}. Hãy thêm bước này hoặc kiểm tra lại bản nháp.` }
      }
      return { kind: 'issue', nodeId: issueNode.id, focusPart: 'template', title: guide.title, detail: guide.summary }
    }
    if (!issueNode) return { kind: 'missing', reason: 'node-deleted', message: `Bước Cấp ${t('vanBan')} không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.` }
    return { kind: 'node', nodeId: issueNode.id }
  }

  if (WRITE_CODES.has(finding.code)) {
    const writeNode = nodeById(graph, finding.node)
    if (!writeNode || writeNode.kind !== 'write') {
      return { kind: 'missing', reason: 'node-deleted', message: 'Bước Ghi dữ liệu không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.' }
    }
    if (finding.code === 'write-setup') {
      return { kind: 'write', nodeId: writeNode.id, varName: finding.var ?? '', fieldName: finding.field ?? '', title: guide.title, detail: guide.summary }
    }
    return { kind: 'node', nodeId: writeNode.id }
  }

  if (PLUGIN_CODES.has(finding.code)) {
    const node = nodeById(graph, finding.node)
    if (!node || node.kind !== 'plugin') return { kind: 'missing', reason: 'node-deleted', message: 'Bước tiện ích không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.' }
    return { kind: 'plugin', nodeId: node.id, input: finding.input ?? '', config: finding.config ?? '', title: guide.title, detail: guide.summary }
  }

  if (finding.code === 'unresolved') {
    const loc = locateUnresolved(finding, graph)
    if (loc.status === 'ambiguous') {
      return { kind: 'missing', reason: 'ambiguous-legacy', message: 'Thông báo cũ chưa ghi rõ mục nhập gói nào cần ghép. Hãy kiểm tra lại bản nháp.' }
    }
    if (!loc.entry) {
      return { kind: 'missing', reason: 'entry-resolved', message: 'Mục nhập gói này đã được ghép hoặc không còn trong bản nháp. Hãy kiểm tra lại bản nháp.' }
    }
    return { kind: 'import', entryId: loc.entry.id }
  }

  if (SYSTEM_CODES.has(finding.code)) {
    if (finding.code === 'shape' && finding.node) {
      const node = nodeById(graph, finding.node)
      if (!node) return { kind: 'missing', reason: 'node-deleted', message: 'Bước có lỗi cấu trúc không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.' }
      return { kind: 'node', nodeId: node.id }
    }
    const infoText = finding.code === 'table-count'
      ? 'Bản nháp đang vượt quá 9 bảng quy tắc (tính cả các bước chia trường hợp nhiều điều kiện). Hãy gộp bớt bảng quy tắc hoặc đơn giản hóa điều kiện chia trường hợp.'
      : finding.code === 'file-size'
        ? `Tệp ${t('quyTrinh')} vượt quá giới hạn 256 KB. Hãy rút gọn bớt quy tắc lặp lại hoặc mô tả dài rồi kiểm tra lại bản nháp.`
        : finding.code === 'view-only'
          ? `Bản ${t('quyTrinh')} này chỉ xem được, không sửa được ở đây.`
          : `${finding.message}. Hãy kiểm tra lại bản nháp hoặc hoàn tác thao tác vừa thực hiện.`
    return { kind: 'info', message: infoText }
  }

  if (finding.node) {
    const exists = (graph?.nodes ?? []).some((n) => n.id === finding.node)
    if (!exists) {
      return { kind: 'missing', reason: 'node-deleted', message: 'Bước cần sửa không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.' }
    }
    return { kind: 'node', nodeId: finding.node }
  }

  return { kind: 'process', section: 'name', title: '', detail: '' }
}

// SPDX-License-Identifier: Apache-2.0
// Novice-friendly guidance, draft-derived compatible data suggestions, permission impact notes,
// and data-identity target resolution for "Việc cần làm". Pure and deterministic (no AI/Ollama required).
import { T, t } from '../../../core/terms.js'
import { MANAGER_CODES } from './fixes.js'
import { branchWord, columnLabel, kindWord, labelOf, nodeLabel, sourceLabel, STALE, UNNAMED_FIELD } from './labels.js'
import { labelCtx } from './label-ctx.js'
import { KEY_MEANING, columnFitsKey, fieldFitsKey } from './lookup-key.js'
import { byOrder, columnsIn } from '../forms/lookup-columns.js'
import { keyOf, sourceIn } from '../forms/lookup-options.js'

export const LOOKUP_CODES = new Set(['lookup-key-match', 'lookup-source', 'lookup-key-column', 'lookup-from', 'lookup-privacy', 'lookup-duplicate'])
export const APPROVAL_GROUP_CODES = new Set(['approval-group-missing', 'approval-group-both', 'group-column', 'approver-result-invalid', 'group-may-be-empty'])
export const PROCESS_NAME_CODES = new Set(['process-name', 'system-key', 'key-taken'])
export const RULE_TABLE_CODES = new Set([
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
export const BRANCH_CODES = new Set(['branch-otherwise', 'row-shadowed', 'branch-not-compilable', 'row-repeat-var'])
const SHARED_RULE_OR_BRANCH = new Set(['choice-gone', 'kind-mismatch', 'text-unsafe'])
const UNSAFE_BRANCH_VALUE = /["'\\$#{}]/

export const findingKey = (f) => `${f.code ?? ''}|${f.node ?? ''}|${f.var ?? ''}|${f.field ?? ''}|${f.row ?? ''}|${f.edge ?? ''}|${f.port ?? ''}|${f.table ?? ''}`

const nodeById = (graph, id) => (id ? (graph?.nodes ?? []).find((n) => n.id === id) ?? null : null)
const tableLabelOf = (table) => (table?.name?.trim() ? table.name.trim() : 'Bảng luật chưa đặt tên')

// First lookup block in flow order from `start` (BFS), else first lookup block in the graph.
function lookupNodesInOrder(graph) {
  const nodes = graph?.nodes ?? []
  const lookups = nodes.filter((n) => n.kind === 'lookup')
  if (lookups.length <= 1) return lookups
  const start = nodes.find((n) => n.kind === 'start')
  if (!start) return lookups
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const out = new Map()
  for (const e of graph.edges ?? []) {
    if (!out.has(e.source)) out.set(e.source, [])
    out.get(e.source).push(e.target)
  }
  const seen = new Set([start.id])
  const queue = [start.id]
  const ordered = []
  while (queue.length) {
    const id = queue.shift()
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
export function compatibleLookupFields(graph, catalog, lookupName) {
  const sorted = byOrder(graph?.lookups ?? [])
  const idx = sorted.findIndex((l) => l.name === lookupName)
  if (idx < 0) return { lookup: null, fields: [], key: null, sourceName: '', keyLabel: '', currentFromLabel: '', isPersonal: false, missingHint: '' }
  const l = sorted[idx]
  const ctx = labelCtx(catalog)
  const source = sourceIn(catalog, l.view)
  const key = keyOf(catalog, l.view)
  const sourceName = sourceLabel(ctx, l.view)
  const keyLabel = key ? columnLabel(ctx, l.view, key.id) : ''
  const isPersonal = source?.ca_nhan !== false
  const startFields = graph?.nodes?.find((n) => n.kind === 'start')?.props?.fields ?? []
  const currentFromLabel = l.from ? labelOf(graph, ctx, l.from) : STALE

  const usedSameView = new Set(sorted.slice(0, idx).filter((x) => x.view === l.view).map((x) => x.from))
  const needsMeaning = Boolean(key && KEY_MEANING[key.id])
  const fields = []
  if (isPersonal && !usedSameView.has('initiator')) {
    fields.push({ value: 'initiator', label: T('nguoiGui'), source: 'Mặc định hệ thống', exact: true })
  }
  if (!isPersonal) {
    for (const f of startFields) {
      if (needsMeaning && f.id === 'title' && !f.meaning) continue
      if (f.required && f.type !== 'file' && fieldFitsKey(f, key) && !usedSameView.has(f.id)) {
        const exact = Boolean(needsMeaning && f.meaning === KEY_MEANING[key.id])
        fields.push({ value: f.id, label: f.name?.trim() ? f.name : UNNAMED_FIELD, source: `Biểu mẫu ${t('nguoiGui')}`, exact })
      }
    }
  }
  // Evaluate upstream lookup health strictly in execution order so a chain A -> B -> C excludes B when A is broken.
  const healthyLookups = new Set()
  const fromSender = new Set(['initiator'])
  for (let p = 0; p < idx; p++) {
    const prev = sorted[p]
    const prevSrc = sourceIn(catalog, prev.view)
    const prevKey = keyOf(catalog, prev.view)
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
        // Longest declared lookup name wins (same rule as server rules.js).
        const candidates = sorted
          .slice(0, p)
          .filter((e) => e.order < prev.order && prev.from.startsWith(`${e.name}_`))
          .sort((a, b) => b.name.length - a.name.length)
        let matched = false
        for (const earlier of candidates) {
          const col = columnsIn(sourceIn(catalog, earlier.view)).find((c) => `${earlier.name}_${c.id}` === prev.from)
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
    for (const c of columnsIn(prevSrc)) {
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
      const needKind = kindWord(key.kieu === 'text' ? 'string' : key.kieu)
      missingHint = `Bản nháp hiện chưa có mục "${keyLabel}" (${needKind}) tương thích. Hãy thêm mục "${keyLabel}" bắt buộc vào Biểu mẫu ${t('nguoiGui')} hoặc thêm nguồn dữ liệu có cột "${keyLabel}" phía trên.`
    }
  }
  return { lookup: l, fields, key, sourceName, keyLabel, currentFromLabel, isPersonal, missingHint }
}

// Permission consequence explanation when a quick fix changes who can manage or submit once deployed.
export function fixImpact(finding, fix) {
  if (!fix) return ''
  if (finding?.code === 'starters-empty' || fix.id === 'starters') {
    return `Tác động quyền khi triển khai: chọn “${fix.label}” sẽ cho phép mọi tài khoản đã đăng nhập tạo ${t('deNghi')} này. Bạn có thể hoàn tác thay đổi này trong bản nháp.`
  }
  if (MANAGER_CODES.includes(finding?.code) || fix.id === 'managers') {
    return `Tác động quyền khi triển khai: chọn “${fix.label}” sẽ cấp quyền sửa và triển khai ${t('quyTrinh')} cho nhóm của bạn. Bạn có thể hoàn tác thay đổi này trong bản nháp.`
  }
  return ''
}

const lowerFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : '')

function isBranchTarget(finding, graph) {
  if (BRANCH_CODES.has(finding.code)) return true
  if (!finding.table && (SHARED_RULE_OR_BRANCH.has(finding.code) || finding.code === 'undefined-var')) {
    return nodeById(graph, finding.node)?.kind === 'branch'
  }
  return false
}

function isRuleTableTarget(finding, graph) {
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
function locateRuleTable(finding, graph) {
  const nodes = graph?.nodes ?? []
  const tables = graph?.tables ?? []
  const ruleForKey = (key) => {
    const exact = finding.node ? nodes.find((n) => n.id === finding.node && n.kind === 'rule' && n.props?.table === key) : null
    return exact ?? nodes.find((n) => n.kind === 'rule' && n.props?.table === key) ?? null
  }
  if (finding.code === 'rule-table') {
    const ruleNode = nodes.find((n) => n.id === finding.node && n.kind === 'rule') ?? null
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
  // Legacy findings without `table`: resolve via `finding.node` if it is a rule node, or unique structural match.
  const directNode = finding.node ? nodes.find((n) => n.id === finding.node && n.kind === 'rule') ?? null : null
  if (directNode) {
    const table = tables.find((x) => x.key === directNode.props?.table) ?? null
    if (!table) return { table: null, ruleNode: directNode, status: 'table-deleted' }
    if (finding.row && !(table.rows ?? []).some((r) => r.id === finding.row)) return { table, ruleNode: directNode, status: 'row-deleted' }
    return { table, ruleNode: directNode, status: 'ok' }
  }
  if (finding.node) return { table: null, ruleNode: null, status: 'node-deleted' }
  // Legacy finding with neither `table` nor `node`: only auto-resolve if structurally unambiguous.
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

function ruleFocusPart(finding, table) {
  switch (finding.code) {
    case 'cell-value-gone': return 'out'
    case 'text-unsafe': return 'out'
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

function branchFocusPart(finding, row) {
  switch (finding.code) {
    case 'branch-otherwise': return 'otherwise'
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

// Plain-language card copy and metadata for one finding. Unknown codes preserve finding.message verbatim.
export function describeFinding(finding, graph, catalog) {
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
  ].filter(Boolean)
  const technical = { summary: locatorParts.join(' · '), message: finding.message }

  if (LOOKUP_CODES.has(finding.code)) {
    const info = compatibleLookupFields(graph, catalog, finding.var)
    const lookups = lookupNodesInOrder(graph)
    const sharedNote = lookups.length > 1 ? `Cấu hình nguồn dùng chung ở ${lookups.length} bước Tra dữ liệu.` : ''
    if (!info.lookup) {
      return {
        stepLabel: 'Tra dữ liệu',
        title: 'Kiểm tra lại nguồn dữ liệu vừa thay đổi',
        shortTitle: finding.message,
        summary: 'Nguồn dữ liệu này không còn khớp bản nháp hiện tại. Hãy mở Nguồn dữ liệu hoặc chờ hệ thống kiểm tra lại.',
        actionLabel: 'Mở Nguồn dữ liệu',
        suggestions: [],
        missingHint: '',
        sharedNote,
        technical,
      }
    }
    const { sourceName, key, keyLabel, currentFromLabel, fields, missingHint } = info
    const stepLabel = `Bước: Tra dữ liệu · ${sourceName}`
    if (finding.code === 'lookup-key-match') {
      const isUnit = key?.id === 'don_vi'
      const isBudget = isUnit && (info.lookup.view === 'dinh_muc_con_lai' || info.lookup.view === 'ekg_ngan_sach' || /ngân sách|định mức/i.test(sourceName))
      const needText = isUnit ? `${t('donVi')} chịu chi` : lowerFirst(keyLabel || 'khóa tra cứu')
      const title = isBudget && info.lookup.view === 'dinh_muc_con_lai'
        ? `Chọn ${t('donVi')} để tra ngân sách`
        : isUnit
          ? `Chọn ${t('donVi')} để tra ${sourceName}`
          : `Chọn ${lowerFirst(keyLabel || 'giá trị')} để tra ${sourceName}`
      const shortTitle = isUnit
        ? `Chọn ${t('donVi')} cho “${sourceName}”`
        : `Chọn ${lowerFirst(keyLabel || 'giá trị')} cho nguồn “${sourceName}”`
      const actionLabel = isUnit ? `Chọn mục ${t('donVi')}` : `Chọn ${lowerFirst(keyLabel || 'mục tra')}`
      return {
        stepLabel,
        title,
        shortTitle,
        summary: `Nguồn ${sourceName} cần ${needText}. Bước này đang dùng ${currentFromLabel}.`,
        actionLabel,
        suggestions: fields,
        missingHint,
        sharedNote,
        technical,
      }
    }
    if (finding.code === 'lookup-from') {
      return {
        stepLabel,
        title: `Chọn lại giá trị để tra “${sourceName}”`,
        shortTitle: `Chọn lại giá trị tra cho “${sourceName}”`,
        summary: `Giá trị đang dùng để tra nguồn ${sourceName} không còn hợp lệ hoặc chưa bắt buộc trước bước này.`,
        actionLabel: 'Chọn mục tra',
        suggestions: fields,
        missingHint,
        sharedNote,
        technical,
      }
    }
    if (finding.code === 'lookup-privacy') {
      return {
        stepLabel,
        title: `Chỉ tra “${sourceName}” theo ${t('nguoiGui')}`,
        shortTitle: `Đổi nguồn cá nhân “${sourceName}” về ${t('nguoiGui')}`,
        summary: `Nguồn ${sourceName} chứa dữ liệu cá nhân nên phải tra theo ${t('nguoiGui')}.`,
        actionLabel: 'Mở ô Tra theo',
        suggestions: fields,
        missingHint: '',
        sharedNote,
        technical,
      }
    }
    if (finding.code === 'lookup-source' || finding.code === 'lookup-key-column') {
      return {
        stepLabel,
        title: `Chọn lại nguồn “${sourceName}”`,
        shortTitle: `Kiểm tra nguồn “${sourceName}”`,
        summary: finding.message,
        actionLabel: 'Chọn lại nguồn',
        suggestions: [],
        missingHint: '',
        sharedNote,
        technical,
      }
    }
    return {
      stepLabel,
      title: `Bỏ nguồn tra trùng lặp “${sourceName}”`,
      shortTitle: `Trùng nguồn tra “${sourceName}”`,
      summary: finding.message,
      actionLabel: 'Xem nguồn trùng',
      suggestions: [],
      missingHint: '',
      sharedNote,
      technical,
    }
  }

  if (finding.code === 'starters-empty' || ((finding.code === 'group-unknown' || finding.code === 'org-role-no-holder') && !finding.node)) {
    return {
      stepLabel: `Thông tin ${t('quyTrinh')} · Ai được gửi`,
      title: `Chọn ai được phép gửi ${t('deNghi')}`,
      shortTitle: `Chọn ai được phép gửi ${t('deNghi')}`,
      summary: finding.code === 'starters-empty'
        ? `Đang chọn “Các nhóm sau” nhưng chưa đánh dấu nhóm nào nên chưa ai tạo được ${t('deNghi')} này.`
        : finding.message,
      actionLabel: 'Chọn nhóm được gửi',
      suggestions: [],
      missingHint: '',
      sharedNote: '',
      technical,
    }
  }

  if (MANAGER_CODES.includes(finding.code)) {
    return {
      stepLabel: `Thông tin ${t('quyTrinh')} · Nhóm quản lý cấu hình`,
      title: finding.code === 'managers-admin' ? 'Đổi sang nhóm nghiệp vụ quản lý cấu hình' : `Chọn nhóm quản lý cấu hình ${t('quyTrinh')}`,
      shortTitle: 'Chọn nhóm quản lý cấu hình',
      summary: finding.code === 'managers-empty'
        ? `Cần ít nhất một nhóm phụ trách chỉnh sửa và triển khai ${t('quyTrinh')} này.`
        : finding.message,
      actionLabel: 'Chọn nhóm quản lý',
      suggestions: [],
      missingHint: '',
      sharedNote: '',
      technical,
    }
  }

  if (APPROVAL_GROUP_CODES.has(finding.code) || ((finding.code === 'group-unknown' || finding.code === 'org-role-no-holder') && finding.node)) {
    const step = blockName || 'bước duyệt'
    const isMissing = finding.code === 'approval-group-missing'
    return {
      stepLabel: `Bước duyệt: ${step}`,
      title: isMissing ? `Chọn nhóm duyệt cho “${step}”` : finding.message,
      shortTitle: isMissing ? `Chọn nhóm duyệt cho “${step}”` : `Kiểm tra ${t('nguoiDuyet')} ở “${step}”`,
      summary: isMissing ? 'Bước này chưa có nhóm cố định hoặc cột dữ liệu xác định ai nhận việc duyệt.' : finding.message,
      actionLabel: 'Chọn nhóm duyệt',
      suggestions: [],
      missingHint: '',
      sharedNote: '',
      technical,
    }
  }

  if (isBranchTarget(finding, graph)) {
    const branchNode = nodeById(graph, finding.node)
    const step = blockName || 'Rẽ nhánh'
    const rowIdx = finding.row && branchNode ? (branchNode.props?.rows ?? []).findIndex((r) => r.id === finding.row) : -1
    const rowLabel = rowIdx >= 0 ? branchWord(rowIdx) : ''
    const stepLabel = rowLabel ? `Bước rẽ nhánh: ${step} · ${rowLabel}` : `Bước rẽ nhánh: ${step}`
    if (finding.code === 'branch-otherwise') {
      return {
        stepLabel,
        title: `Thêm nhánh Còn lại cho “${step}”`,
        shortTitle: `Thiếu nhánh Còn lại · ${step}`,
        summary: `Các điều kiện hiện tại chưa phủ hết mọi tình huống, cần thêm nhánh “Còn lại” để ${t('hoSo')} không bị kẹt.`,
        actionLabel: 'Thêm nhánh Còn lại',
        suggestions: [],
        missingHint: '',
        sharedNote: '',
        technical,
      }
    }
    if (finding.code === 'choice-gone') {
      return {
        stepLabel,
        title: `Chọn lại giá trị cho ${rowLabel ? lowerFirst(rowLabel) : 'nhánh'} ở “${step}”`,
        shortTitle: rowLabel ? `Giá trị đã xoá · ${step} (${rowLabel})` : `Giá trị đã xoá · ${step}`,
        summary: finding.message,
        actionLabel: 'Chọn lại giá trị',
        suggestions: [],
        missingHint: '',
        sharedNote: '',
        technical,
      }
    }
    if (finding.code === 'row-shadowed') {
      return {
        stepLabel,
        title: `${rowLabel || 'Một nhánh'} ở “${step}” bị nhánh trên che mất`,
        shortTitle: rowLabel ? `${rowLabel} bị che · ${step}` : `Nhánh bị che · ${step}`,
        summary: finding.message,
        actionLabel: 'Mở nhánh',
        suggestions: [],
        missingHint: '',
        sharedNote: '',
        technical,
      }
    }
    if (finding.code === 'text-unsafe') {
      return {
        stepLabel,
        title: `Sửa ký tự không hợp lệ ở ${rowLabel ? lowerFirst(rowLabel) : 'nhánh'} “${step}”`,
        shortTitle: rowLabel ? `Ký tự không hợp lệ · ${step} (${rowLabel})` : `Ký tự không hợp lệ · ${step}`,
        summary: finding.message,
        actionLabel: 'Sửa nội dung',
        suggestions: [],
        missingHint: '',
        sharedNote: '',
        technical,
      }
    }
    return {
      stepLabel,
      title: finding.message,
      shortTitle: rowLabel ? `${rowLabel} · ${step}` : `Kiểm tra nhánh · ${step}`,
      summary: finding.message,
      actionLabel: 'Mở nhánh',
      suggestions: [],
      missingHint: '',
      sharedNote: '',
      technical,
    }
  }

  if (isRuleTableTarget(finding, graph)) {
    const loc = locateRuleTable(finding, graph)
    const tName = loc.table ? tableLabelOf(loc.table) : ''
    const rowIdx = finding.row && loc.table ? (loc.table.rows ?? []).findIndex((r) => r.id === finding.row) : -1
    const rowLabel = rowIdx >= 0 ? `Quy tắc ${rowIdx + 1}` : ''
    const stepLabel = tName
      ? (rowLabel ? `Bảng luật: ${tName} · ${rowLabel}` : `Bảng luật: ${tName}`)
      : (blockName ? `Bảng luật: ${blockName}` : 'Bảng luật')
    if (finding.code === 'table-no-otherwise') {
      return {
        stepLabel,
        title: tName ? `Thêm dòng Còn lại cho bảng “${tName}”` : finding.message,
        shortTitle: tName ? `Thiếu dòng Còn lại · ${tName}` : finding.message,
        summary: finding.message,
        actionLabel: 'Mở dòng Còn lại',
        suggestions: [],
        missingHint: '',
        sharedNote: '',
        technical,
      }
    }
    if (finding.code === 'choice-gone' || finding.code === 'cell-value-gone') {
      return {
        stepLabel,
        title: tName && rowLabel ? `Chọn lại giá trị ở ${lowerFirst(rowLabel)} của bảng “${tName}”` : finding.message,
        shortTitle: tName ? `${rowLabel ? `${rowLabel} · ` : ''}${tName}` : finding.message,
        summary: finding.message,
        actionLabel: 'Chọn lại giá trị',
        suggestions: [],
        missingHint: '',
        sharedNote: '',
        technical,
      }
    }
    if (finding.code === 'text-unsafe' || finding.code === 'table-cell' || finding.code === 'table-row-size') {
      return {
        stepLabel,
        title: tName && rowLabel ? `Sửa ${lowerFirst(rowLabel)} trong bảng “${tName}”` : finding.message,
        shortTitle: tName ? `${rowLabel ? `${rowLabel} · ` : ''}${tName}` : finding.message,
        summary: finding.message,
        actionLabel: 'Mở quy tắc',
        suggestions: [],
        missingHint: '',
        sharedNote: '',
        technical,
      }
    }
    return {
      stepLabel,
      title: finding.message,
      shortTitle: tName ? `${rowLabel ? `${rowLabel} · ` : ''}${tName}` : finding.message,
      summary: finding.message,
      actionLabel: rowLabel ? 'Mở quy tắc' : 'Mở bảng luật',
      suggestions: [],
      missingHint: '',
      sharedNote: '',
      technical,
    }
  }

  if (finding.code === 'not-found-unhandled') {
    return {
      stepLabel: blockName ? `Bước: ${blockName}` : '',
      title: 'Chưa xử lý khi không tìm thấy dữ liệu',
      shortTitle: blockName ? `Chưa xử lý không tìm thấy dữ liệu · ${blockName}` : 'Chưa xử lý không tìm thấy dữ liệu',
      summary: finding.message,
      actionLabel: 'Đi tới',
      suggestions: [],
      missingHint: '',
      sharedNote: '',
      technical,
    }
  }

  return {
    stepLabel: blockName ? `Khối: ${blockName}` : '',
    title: finding.message,
    shortTitle: finding.message,
    summary: '',
    actionLabel: 'Đi tới',
    suggestions: [],
    missingHint: '',
    sharedNote: '',
    technical,
  }
}

// Resolves a finding to its exact UI destination strictly by data identity (code + table/row/var/node/field...), never by label or index.
export function resolveFindingTarget(finding, graph, catalog) {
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
    return {
      kind: 'process',
      section: 'managers',
      title: guide.title,
      detail: guide.summary,
    }
  }

  if (finding.code === 'starters-empty' || ((finding.code === 'group-unknown' || finding.code === 'org-role-no-holder') && !finding.node)) {
    return {
      kind: 'process',
      section: 'starters',
      title: guide.title,
      detail: guide.summary,
    }
  }

  if (PROCESS_NAME_CODES.has(finding.code)) {
    return {
      kind: 'process',
      section: 'name',
      title: guide.title,
      detail: guide.summary,
    }
  }

  if (APPROVAL_GROUP_CODES.has(finding.code) || ((finding.code === 'group-unknown' || finding.code === 'org-role-no-holder') && finding.node)) {
    const exists = (graph?.nodes ?? []).some((n) => n.id === finding.node)
    if (!exists) {
      return {
        kind: 'missing',
        reason: 'node-deleted',
        message: 'Bước cần sửa không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.',
      }
    }
    const section = finding.code === 'group-column'
      ? 'from'
      : finding.code === 'approver-result-invalid'
        ? 'result'
        : finding.code === 'approval-group-both'
          ? 'who'
          : 'groups'
    return {
      kind: 'approval',
      nodeId: finding.node,
      section,
      title: guide.title,
      detail: guide.summary,
    }
  }

  if (isBranchTarget(finding, graph)) {
    const branchNode = nodeById(graph, finding.node)
    if (!branchNode || branchNode.kind !== 'branch') {
      return {
        kind: 'missing',
        reason: 'node-deleted',
        message: 'Bước rẽ nhánh cần sửa không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.',
      }
    }
    const rows = branchNode.props?.rows ?? []
    const row = finding.row ? rows.find((r) => r.id === finding.row) ?? null : null
    if (finding.row && !row) {
      const step = nodeLabel(graph, labelCtx(catalog), branchNode.id)
      return {
        kind: 'missing',
        reason: 'row-deleted',
        message: `Nhánh cần sửa ở bước “${step}” không còn trong bản nháp hiện tại. Hãy kiểm tra lại bản nháp.`,
      }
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
          ? `Dòng luật cần sửa trong bảng “${tName}” không còn trong bản nháp hiện tại. Hãy kiểm tra lại bản nháp.`
          : 'Dòng luật cần sửa không còn trong bản nháp hiện tại. Hãy kiểm tra lại bản nháp.',
      }
    }
    if (loc.status === 'table-deleted') {
      return {
        kind: 'missing',
        reason: 'table-deleted',
        message: 'Bảng luật cần sửa không còn trong bản nháp hiện tại. Hãy kiểm tra lại bản nháp.',
      }
    }
    if (loc.status === 'rule-node-deleted') {
      const tName = loc.table ? tableLabelOf(loc.table) : ''
      return {
        kind: 'missing',
        reason: 'rule-node-deleted',
        message: `Bảng “${tName}” không còn gắn với khối quy tắc nào trên sơ đồ. Hãy kiểm tra lại bản nháp.`,
      }
    }
    if (loc.status === 'ambiguous-legacy') {
      return {
        kind: 'missing',
        reason: 'ambiguous-legacy',
        message: 'Thông báo cũ chưa ghi rõ bảng luật nào bị lỗi. Hãy kiểm tra lại bản nháp để xác định đúng bảng và dòng.',
      }
    }
    if (loc.status !== 'ok' || !loc.ruleNode || !loc.table) {
      return {
        kind: 'missing',
        reason: 'node-deleted',
        message: 'Bước quy tắc cần sửa không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.',
      }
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

  if (finding.node) {
    const exists = (graph?.nodes ?? []).some((n) => n.id === finding.node)
    if (!exists) {
      return {
        kind: 'missing',
        reason: 'node-deleted',
        message: 'Bước cần sửa không còn trên sơ đồ. Hãy kiểm tra lại bản nháp.',
      }
    }
    return { kind: 'node', nodeId: finding.node }
  }

  return { kind: 'process', section: 'name', title: '', detail: '' }
}

// SPDX-License-Identifier: Apache-2.0
// Novice-friendly guidance, draft-derived compatible data suggestions, permission impact notes,
// and data-identity target resolution for "Việc cần làm". Pure and deterministic (no AI/Ollama required).
import { T, t } from '../../../core/terms.js'
import { MANAGER_CODES } from './fixes.js'
import { columnLabel, kindWord, labelOf, nodeLabel, sourceLabel, STALE, UNNAMED_FIELD } from './labels.js'
import { labelCtx } from './label-ctx.js'
import { KEY_MEANING, columnFitsKey, fieldFitsKey } from './lookup-key.js'
import { byOrder, columnsIn } from '../forms/lookup-columns.js'
import { keyOf, sourceIn } from '../forms/lookup-options.js'

export const LOOKUP_CODES = new Set(['lookup-key-match', 'lookup-source', 'lookup-key-column', 'lookup-from', 'lookup-privacy', 'lookup-duplicate'])
export const APPROVAL_GROUP_CODES = new Set(['approval-group-missing', 'approval-group-both', 'group-column', 'approver-result-invalid', 'group-may-be-empty'])
export const PROCESS_NAME_CODES = new Set(['process-name', 'system-key', 'key-taken'])

export const findingKey = (f) => `${f.code ?? ''}|${f.node ?? ''}|${f.var ?? ''}|${f.field ?? ''}|${f.row ?? ''}|${f.edge ?? ''}|${f.port ?? ''}|${f.table ?? ''}`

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
  // Skip columns from an earlier lookup whose own `from` does not fit its key (otherwise we'd suggest a broken source).
  const lookupHealthy = (prev, prevIdx) => {
    const prevKey = keyOf(catalog, prev.view)
    if (!prevKey || !prev.from) return false
    if (prev.from === 'initiator') return true
    const sf = startFields.find((f) => f.id === prev.from && f.required && f.type !== 'file')
    if (sf) return fieldFitsKey(sf, prevKey)
    for (const earlier of sorted.slice(0, prevIdx)) {
      if (!prev.from.startsWith(`${earlier.name}_`)) continue
      const col = columnsIn(sourceIn(catalog, earlier.view)).find((c) => `${earlier.name}_${c.id}` === prev.from)
      if (col) return columnFitsKey(col, prevKey)
    }
    return false
  }
  const fromSender = new Set(['initiator'])
  for (let p = 0; p < idx; p++) {
    const prev = sorted[p]
    const prevSrc = sourceIn(catalog, prev.view)
    const sameSource = prev.view === l.view
    const traced = fromSender.has(prev.from)
    const healthy = lookupHealthy(prev, p)
    for (const c of columnsIn(prevSrc)) {
      const value = `${prev.name}_${c.id}`
      if (traced) fromSender.add(value)
      if (healthy && (traced || !isPersonal) && !sameSource && columnFitsKey(c, key) && !usedSameView.has(value)) {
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
    return `Tác động quyền khi triển khai: chọn “${fix.label}” sẽ cho phép mọi tài khoản đã đăng nhập tạo ${t('deNghi')} này. Bạn vẫn có thể Hoàn tác.`
  }
  if (MANAGER_CODES.includes(finding?.code) || fix.id === 'managers') {
    return `Tác động quyền khi triển khai: chọn “${fix.label}” sẽ cấp quyền sửa và triển khai ${t('quyTrinh')} cho nhóm của bạn. Bạn vẫn có thể Hoàn tác.`
  }
  return ''
}

const lowerFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : '')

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

// Resolves a finding to its exact UI destination strictly by data identity (code + var/node/field...), never by label or index.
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

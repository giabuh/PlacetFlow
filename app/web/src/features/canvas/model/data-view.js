// SPDX-License-Identifier: Apache-2.0
// Reads of the data map for the Inspector's Dữ liệu tab and the data-map picker.
import { columnsIn } from '../forms/lookup-columns.js'

const INTERNAL = new Set(['initiator', 'decision', 'comment', 'exceptionNote', 'lastApprover', 'lastApproverGroup', 'approvalTrail', 'approvers',
  'supplementBefore', 'supplementChanges', 'revisionHistory', 'ruleOk', 'ruleReasons', 'aiVerdict', 'aiReview', 'issued',
  'documentId', 'issueError', 'workerError'])
const internal = (name) => INTERNAL.has(name) || name.endsWith('_by') || name.endsWith('_found')

export const variablesOf = (dataMap) => Object.keys(dataMap ?? {}).sort().map((name) => ({ name, personal: dataMap[name].personal }))

export function blockData(dataMap, nodeId) {
  const of = (role) => variablesOf(dataMap).filter((v) => dataMap[v.name][role].includes(nodeId)).map((v) => v.name)
  return { produces: of('producers'), uses: of('users') }
}

// Variables some block before this one writes, sorted by name.
export function reviewerSees(graph, dataMap, nodeId) {
  const before = new Set()
  const stack = [nodeId]
  while (stack.length) {
    const at = stack.pop()
    for (const e of graph.edges) if (e.target === at && !before.has(e.source)) { before.add(e.source); stack.push(e.source) }
  }
  return variablesOf(dataMap).filter((v) => !internal(v.name) && dataMap[v.name].producers.some((p) => before.has(p))).map((v) => v.name)
}

// Plain Vietnamese words for the variables the engine fills itself (kept consistent with server/canvas/try.js labelsOf).
const SYSTEM_WORDS = {
  initiator: 'Người gửi', quanLyNhom: 'Nhóm quản lý quy trình', moTa: 'Mô tả quy trình', phongBan: 'Phòng ban phụ trách',
  decision: 'Kết quả duyệt', comment: 'Ý kiến người duyệt', lastApprover: 'Người duyệt gần nhất', lastApproverGroup: 'Nhóm duyệt gần nhất',
  approvalTrail: 'Lịch sử duyệt', approvers: 'Những người đã duyệt', exceptionNote: 'Ghi chú ngoại lệ',
  supplementBefore: 'Hồ sơ trước khi bổ sung', supplementChanges: 'Phần đã bổ sung', revisionHistory: 'Lịch sử sửa hồ sơ',
  ruleOk: 'Đạt quy tắc sàng lọc', ruleReasons: 'Lý do không đạt quy tắc', aiVerdict: 'Kết luận của AI', aiReview: 'Nhận xét của AI',
  issued: 'Đã cấp văn bản', documentId: 'Mã văn bản đã cấp', issueError: 'Lỗi khi cấp văn bản', workerError: 'Lỗi hệ thống',
  documentTemplate: 'Mẫu văn bản', ledgerAmount: 'Số tiền ghi sổ', ledgerUnit: 'Đơn vị ghi sổ',
  screeningRule: 'Cấu hình sàng lọc AI: bảng quy tắc', screeningCriteria: 'Cấu hình sàng lọc AI: tiêu chí',
  screeningNormal: 'Cấu hình sàng lọc AI: mô tả hồ sơ bình thường', screeningFields: 'Cấu hình sàng lọc AI: các ô được xem xét',
  screeningContext: 'Cấu hình sàng lọc AI: dữ liệu tra cứu kèm theo', screeningAttachment: 'Cấu hình sàng lọc AI: tệp đính kèm',
  lyDoChuyenCap: 'Lý do chuyển cấp',
}
const OUTPUT_WORDS = { capDuyet: 'Cấp duyệt', reason: 'Lý do' }
const LOOKUP_CONFIG = /^lookup_\d+_(.+)$/

const fieldOf = (graph, name) => {
  for (const n of graph.nodes) {
    if (n.kind !== 'start' && n.kind !== 'staff' && n.kind !== 'revise') continue
    const f = (n.props.fields ?? []).find((x) => x.id === name)
    if (f) return f
  }
  return null
}
const outputOf = (graph, name) => graph.tables.flatMap((t) => t.outputs ?? []).find((o) => o.name === name)

// True for variables the engine fills itself; false for form fields, lookup columns and table outputs.
export function isSystem(graph, name) {
  if (fieldOf(graph, name) || outputOf(graph, name)) return false
  return Object.hasOwn(SYSTEM_WORDS, name) || name.endsWith('_by') || name.endsWith('_found') || LOOKUP_CONFIG.test(name)
}

export function labelOf(graph, catalog, name) {
  const field = fieldOf(graph, name)
  if (field) return field.name || name
  const sources = catalog?.sources ?? []
  const sourceName = (l) => sources.find((s) => s.view === l.view)?.nhan ?? l.name
  // Longest lookup name first: only a guard for imported names that break the letters-only rule (`cb_dv` beside `cb`).
  for (const l of [...graph.lookups].sort((a, b) => b.name.length - a.name.length)) {
    if (!name.startsWith(`${l.name}_`)) continue
    const source = sources.find((s) => s.view === l.view)
    const col = columnsIn(source).find((c) => c.id === name.slice(l.name.length + 1))
    if (source && col) return `${source.nhan} · ${col.nhan || col.id}`
  }
  const out = outputOf(graph, name)
  if (out) return out.label || OUTPUT_WORDS[name] || name
  if (Object.hasOwn(SYSTEM_WORDS, name)) return SYSTEM_WORDS[name]
  if (name.endsWith('_by')) {
    const node = graph.nodes.find((n) => n.id === name.slice(0, -3))
    if (node) return `Người xử lý: ${node.name || node.id}`
  }
  if (name.endsWith('_found')) {
    const l = graph.lookups.find((x) => x.name === name.slice(0, -6))
    return `${l ? sourceName(l) : name.slice(0, -6)}: có dữ liệu`
  }
  const cfg = LOOKUP_CONFIG.exec(name)
  if (cfg) {
    const l = graph.lookups.find((x) => x.name === cfg[1])
    return `Cấu hình tra cứu: ${l ? sourceName(l) : cfg[1]}`
  }
  return OUTPUT_WORDS[name] ?? name
}

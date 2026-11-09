// SPDX-License-Identifier: Apache-2.0
// Bản sao số (spec 10, C4), pure part: the groups and words of the twin, the visible set with its cap, the summary line.
// Task 5 (the showcase) reuses kindLabel, groupOf and edgeLabel.
import { t, T } from '../../core/terms.js'
import { money } from '../../core/format.js'

export const MAX_DRAWN = 300
export const SKELETON_MAX = 150
export const PERMISSION_LINE = 'Bạn thấy những gì quyền của bạn cho phép xem.'
export const NOTHING_NEW = 'Mọi mục liên quan đã có trên hình'
export const FULL_MESSAGE = `Hình đã có ${MAX_DRAWN} mục, hãy thu gọn trước khi thêm`

// Token classes only (design.test.js bans colour literals). `bar` paints the strip on the left of a drawn node.
export const GROUPS = [
  { name: 'tổ chức', fill: 'fill-blue-tint', stroke: 'stroke-blue', bar: 'fill-blue', classes: 'fill-blue-tint stroke-blue', kinds: ['Organization', 'Unit', 'Person', 'Role'] },
  { name: 'quy trình', fill: 'fill-paper', stroke: 'stroke-violet', bar: 'fill-violet', classes: 'fill-paper stroke-violet', kinds: ['Process', 'Step', 'Rule', 'Policy', 'Clause'] },
  { name: 'tiền', fill: 'fill-amber-tint', stroke: 'stroke-amber', bar: 'fill-amber', classes: 'fill-amber-tint stroke-amber', kinds: ['Budget', 'Request', 'Decision', 'Document'] },
  { name: 'bên ngoài', fill: 'fill-green-tint', stroke: 'stroke-green', bar: 'fill-green', classes: 'fill-green-tint stroke-green', kinds: ['Vendor', 'Category'] },
  { name: 'dữ liệu', fill: 'fill-paper', stroke: 'stroke-steel', bar: 'fill-steel', classes: 'fill-paper stroke-steel', kinds: ['DataSource', 'Record'] },
]
const DATA = GROUPS[4]
export const groupOf = (kind) => {
  const g = GROUPS.find((x) => x.kinds.includes(kind)) ?? DATA
  return { name: g.name, classes: g.classes, fill: g.fill, stroke: g.stroke, bar: g.bar }
}
// The groups drawn when the page opens: what a reader takes in at once. Processes and data sources are a click away.
export const DEFAULT_GROUPS = ['tổ chức', 'tiền', 'bên ngoài']

// How many nodes of each group there are, in GROUPS order, with the group's classes for its filter button.
export function groupCounts(nodes) {
  const by = new Map(GROUPS.map((g) => [g.name, 0]))
  for (const n of nodes) { const name = groupOf(n.kind).name; by.set(name, by.get(name) + 1) }
  return GROUPS.map((g) => ({ name: g.name, classes: g.classes, count: by.get(g.name) }))
}

// What is drawn: the nodes of a group that is on, and every pinned node (opened by the user) whatever its group; an edge
// only when both its ends are drawn. on: a Set of group names.
export function visibleGraph({ nodes, edges }, on, pinned = new Set()) {
  const keep = nodes.filter((n) => on.has(groupOf(n.kind).name) || pinned.has(n.key))
  const keys = new Set(keep.map((n) => n.key))
  return { nodes: keep, edges: edges.filter((e) => keys.has(e.src) && keys.has(e.dst)) }
}

export const CORE_KINDS = new Set(['Organization', 'Unit', 'Process', 'Policy'])

// Neo4j progressive view: starts with the core hubs (Organization, Unit, Process, Policy) plus any node the user has
// expanded (and its direct neighbours). Unexpanded neighbours are folded into their hub's `+N` count until clicked.
export function compactGraph({ nodes, edges }, expanded = new Set(), pinned = new Set()) {
  const hasCore = nodes.some((n) => CORE_KINDS.has(n.kind))
  if (!hasCore || nodes.length <= 14) return { nodes, edges }
  const open = new Set(expanded)
  const shownKeys = new Set()
  for (const n of nodes) {
    if (CORE_KINDS.has(n.kind) || open.has(n.key) || pinned.has(n.key)) shownKeys.add(n.key)
  }
  for (const e of edges) {
    if (open.has(e.src)) shownKeys.add(e.dst)
    if (open.has(e.dst)) shownKeys.add(e.src)
  }
  const hiddenByKey = new Map()
  for (const e of edges) {
    if (shownKeys.has(e.src) && !shownKeys.has(e.dst)) hiddenByKey.set(e.src, (hiddenByKey.get(e.src) ?? 0) + 1)
    if (shownKeys.has(e.dst) && !shownKeys.has(e.src)) hiddenByKey.set(e.dst, (hiddenByKey.get(e.dst) ?? 0) + 1)
  }
  const outNodes = nodes.filter((n) => shownKeys.has(n.key)).map((n) => ({
    ...n,
    an: (n.an ?? 0) + (hiddenByKey.get(n.key) ?? 0),
  }))
  const outEdges = edges.filter((e) => shownKeys.has(e.src) && shownKeys.has(e.dst))
  return { nodes: outNodes, edges: outEdges }
}

// Per-kind filter counts for the active groups.
export function kindCounts(nodes) {
  const counts = new Map()
  for (const n of nodes) counts.set(n.kind, (counts.get(n.kind) ?? 0) + 1)
  return [...counts.entries()].map(([kind, count]) => ({
    kind,
    label: kindLabel(kind),
    group: groupOf(kind),
    count,
  }))
}

// The classes of a drawn node: exactly one stroke colour (Tailwind orders same-property utilities by name, not by class
// order, so a state colour next to the group colour would lose). Selection and pulse also thicken the line, which
// stays visible without animation.
export function nodeClasses(kind, { selected = false, pulsing = false } = {}) {
  const g = groupOf(kind)
  const stroke = pulsing ? 'stroke-red' : selected ? 'stroke-charcoal' : g.stroke
  return [g.fill, stroke, selected || pulsing ? 'stroke-2' : 'stroke-1', pulsing ? 'animate-pulse motion-reduce:animate-none' : ''].filter(Boolean).join(' ')
}

// Words come from t()/T() at call time: the organization's terms are known only after startup.
const KIND_LABELS = () => ({
  Organization: 'Tổ chức', Unit: T('donVi'), Person: 'Người', Role: 'Vai trò', Process: T('quyTrinh'), Step: 'Bước', Rule: 'Luật',
  DataSource: 'Nguồn dữ liệu', Request: T('deNghi'), Decision: 'Quyết định', Document: T('vanBan'), Budget: 'Ngân sách',
  Vendor: 'Nhà cung cấp', Category: 'Loại chi', Record: 'Bản ghi', Policy: 'Quy chế', Clause: 'Điều',
})
export const kindLabel = (kind) => KIND_LABELS()[kind] ?? kind

const EDGE_LABELS = () => ({
  memberOf: 'thuộc', subOrganizationOf: 'trực thuộc', hasRole: 'giữ vai trò', hasStep: 'có bước', reviewedBy: 'duyệt bởi',
  usesRule: 'dùng luật', readsSource: 'đọc nguồn', ofProcess: `theo ${t('quyTrinh')}`, submittedBy: 'gửi bởi', chargedTo: 'tính vào',
  pays: 'trả cho', inCategory: 'loại chi', atStep: 'đang ở bước', on: 'về', by: 'do', issuedFor: 'cấp cho', ofUnit: `của ${t('donVi')}`,
  fromSource: 'từ nguồn', ownedBy: 'quản lý bởi', sameAs: 'là cùng', suppliedBy: 'cung cấp bởi', hasClause: 'có điều', enforcedBy: 'thực thi bởi',
})
export const edgeLabel = (kind) => EDGE_LABELS()[kind] ?? kind

const PROP_LABELS = () => ({
  code: 'Mã', key: 'Mã định danh', version: 'Phiên bản', expense: 'Chi tiêu', process: T('quyTrinh'), id: 'Mã bước', review: 'Cách duyệt',
  unit: T('donVi'), position: 'Chức vụ', view: 'Nguồn', department: 'Phòng ban', amount: 'Số tiền', year: 'Năm', category: 'Loại chi',
  submittedAt: 'Gửi lúc', status: 'Trạng thái', sentBack: 'Số lần trả về', decidedAt: 'Quyết định lúc', title: 'Tiêu đề', decision: 'Quyết định',
  at: 'Lúc', step: 'Bước', issuedAt: 'Cấp lúc', revoked: 'Đã thu hồi', template: 'Mẫu', limit: 'Hạn mức', headThreshold: 'Ngưỡng trưởng phòng',
  name: 'Tên', purchasedAt: 'Mua ngày', expiresAt: 'Hết hạn', ma: 'Mã', policy: 'Quy chế', ref: 'Điều khoản',
})
export const propLabel = (name) => PROP_LABELS()[name] ?? name
const MONEY = new Set(['amount', 'limit', 'headThreshold'])
export function propValue(name, value) {
  if (value === null || value === undefined || value === '') return '—'
  if (MONEY.has(name) && typeof value === 'number') return money(value)
  if (typeof value === 'boolean') return value ? 'Có' : 'Không'
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

// The visible set: what the skeleton drew plus what the user added. Adding the links of a node is all or nothing: past
// the cap nothing is added and `refused` says so.
export function addLinks(shown, centre, links, max = MAX_DRAWN) {
  const have = new Set(shown.nodes.map((n) => n.key))
  const fresh = []
  for (const l of links) if (!have.has(l.key) && !fresh.some((n) => n.key === l.key)) fresh.push({ key: l.key, kind: l.kind, label: l.label, an: 0 })
  if (have.size + fresh.length > max) return { nodes: shown.nodes, edges: shown.edges, refused: true }
  const seen = new Set(shown.edges.map((e) => `${e.src}|${e.dst}|${e.kind}`))
  const edges = [...shown.edges]
  for (const l of links) {
    const e = l.huong === 'vao' ? { src: l.key, dst: centre, kind: l.canh } : { src: centre, dst: l.key, kind: l.canh }
    if (!seen.has(`${e.src}|${e.dst}|${e.kind}`)) { seen.add(`${e.src}|${e.dst}|${e.kind}`); edges.push(e) }
  }
  return { nodes: [...shown.nodes, ...fresh], edges, refused: false }
}

export const summaryLine = (nodes, edges, limited) =>
  `${nodes} mục, ${edges} liên kết.${limited ? ` Chỉ hiện ${SKELETON_MAX} mục đầu của khung.` : ''}`

// Name of the downloaded file, as the route's Content-Disposition.
export const exportName = (dang, ngay, today) => `ban-sao-${ngay || today}${dang === 'ngsi' ? '.ngsi' : ''}.jsonld`

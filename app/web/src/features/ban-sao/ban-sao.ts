// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Bản sao số (spec 10, C4), pure part: the groups and words of the twin, the visible set with its cap, the summary line.
// Task 5 (the showcase) reuses kindLabel, groupOf and edgeLabel.
import { t, T } from '../../core/terms.ts'
import { money } from '../../core/format.ts'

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

export function formatPropValue(name, value, nodes = []) {
  if ((name === 'unit' || name === 'department') && typeof value === 'string' && value) {
    const u = nodes.find((n) => n.kind === 'Unit' && (n.key === `Unit:${value}` || n.props?.code === value))
    if (u) return `${u.label} (${value})`
  }
  return propValue(name, value)
}

const SOURCE_REFS = {
  ns_can_bo: 'Danh sách nhân sự nội bộ',
  ns_lien_he: 'Danh bạ liên hệ nhân sự',
  ns_don_vi: 'Danh mục cơ cấu tổ chức',
  ns_ngan_sach: 'Bảng phân bổ ngân sách',
  dm_don_vi: 'Danh mục cơ cấu tổ chức',
  dm_ncc: 'Danh mục nhà cung cấp',
  dm_loai_chi: 'Danh mục khoản mục chi',
  ts_tai_san: 'Sổ quản lý tài sản',
  cntt_tai_khoan: 'Hệ thống tài khoản CNTT',
}

export function sourceLabel(nguon) {
  if (!nguon?.kind && !nguon?.ref) return 'Hệ thống nội bộ'
  if (nguon.ref && SOURCE_REFS[nguon.ref]) return SOURCE_REFS[nguon.ref]
  if (nguon.kind === 'view') return 'Bảng dữ liệu nội bộ'
  if (nguon.kind === 'bpmn') return `Sơ đồ ${t('quyTrinh')} BPMN`
  if (nguon.kind === 'dmn') return 'Bảng luật quyết định DMN'
  if (nguon.kind === 'engine') return 'Nhật ký vận hành tự động'
  if (nguon.kind === 'keycloak') return 'Hệ thống định danh tập trung (SSO)'
  return 'Dữ liệu hệ thống'
}

export function linkGroupTitle(canh, huong) {
  const dir = huong === 'vao' ? 'vao' : 'ra'
  const map = {
    'memberOf:ra': `${T('donVi')} công tác`,
    'memberOf:vao': `Nhân sự thuộc ${t('donVi')}`,
    'subOrganizationOf:ra': 'Trực thuộc tổ chức',
    'subOrganizationOf:vao': `${T('donVi')} trực thuộc`,
    'hasRole:ra': 'Vai trò & quyền hạn đảm nhiệm',
    'hasRole:vao': 'Nhân sự giữ vai trò này',
    'by:vao': 'Lịch sử ra quyết định phê duyệt',
    'by:ra': T('nguoiDuyet'),
    'submittedBy:vao': `${T('deNghi')} đã khởi tạo`,
    'submittedBy:ra': T('nguoiGui'),
    'ofUnit:vao': `Ngân sách & ${t('deNghi')} của ${t('donVi')}`,
    'ofUnit:ra': `${T('donVi')} chủ quản`,
    'chargedTo:vao': 'Khoản chi tính vào ngân sách này',
    'chargedTo:ra': 'Tính vào ngân sách',
    'pays:vao': `${T('deNghi')} thanh toán cho nhà cung cấp`,
    'pays:ra': 'Thanh toán cho nhà cung cấp',
    'inCategory:vao': `${T('deNghi')} thuộc loại chi này`,
    'inCategory:ra': 'Thuộc loại chi',
    'ofProcess:vao': `${T('deNghi')} theo ${t('quyTrinh')} này`,
    'ofProcess:ra': `Chạy theo ${t('quyTrinh')}`,
    'hasStep:ra': `Các bước trong ${t('quyTrinh')}`,
    'hasStep:vao': `Thuộc ${t('quyTrinh')}`,
    'reviewedBy:ra': 'Vai trò phụ trách duyệt bước này',
    'reviewedBy:vao': `Bước ${t('quyTrinh')} được giao duyệt`,
    'usesRule:ra': 'Bảng luật áp dụng',
    'usesRule:vao': 'Bước sử dụng luật này',
    'readsSource:ra': 'Nguồn dữ liệu tham chiếu',
    'readsSource:vao': 'Được đọc bởi',
    'on:ra': `Áp dụng cho ${t('deNghi')}`,
    'on:vao': `Quyết định trên ${t('deNghi')} này`,
    'issuedFor:ra': `Cấp cho ${t('deNghi')}`,
    'issuedFor:vao': `${T('vanBan')} chứng nhận đã cấp`,
    'sameAs:ra': 'Bản ghi liên thông (cùng thực thể)',
    'sameAs:vao': 'Bản ghi liên thông (cùng thực thể)',
    'hasClause:ra': 'Các điều khoản quy chế',
    'hasClause:vao': 'Thuộc quy chế',
    'enforcedBy:ra': 'Thực thi tự động bởi',
    'enforcedBy:vao': 'Thực thi điều khoản quy chế',
  }
  if (map[`${canh}:${dir}`]) return map[`${canh}:${dir}`]
  const name = edgeLabel(canh)
  return dir === 'vao' ? `${name} (từ)` : name
}

// Executive summary & cross-graph reference insights for the selected node card.
export function nodeInsights(panel, shown = { nodes: [], edges: [] }) {
  if (!panel?.node) return { kpis: [], highlights: [] }
  const { node, links = [], total = 0, limited = false } = panel
  const nodesByKey = new Map(shown.nodes.map((n) => [n.key, n]))
  const kpis = []
  const highlights = []

  const decisions = links.filter((l) => l.kind === 'Decision')
  const requests = links.filter((l) => l.kind === 'Request')
  const roles = links.filter((l) => l.kind === 'Role' && l.canh === 'hasRole')
  const people = links.filter((l) => l.kind === 'Person')
  const records = links.filter((l) => l.kind === 'Record' && l.canh === 'sameAs')

  if (decisions.length) {
    const approved = decisions.filter((l) => l.label.startsWith('Duyệt')).length
    const returned = decisions.filter((l) => l.label.startsWith('Yêu cầu') || l.label.startsWith('Trả')).length
    const rejected = decisions.filter((l) => l.label.startsWith('Từ chối')).length
    const estTotal = limited && node.kind === 'Person' && requests.length === 0 ? Math.max(decisions.length, total - (links.length - decisions.length)) : decisions.length
    const parts = [`Duyệt: ${approved}`]
    if (returned) parts.push(`Yêu cầu bổ sung: ${returned}`)
    if (rejected) parts.push(`Từ chối: ${rejected}`)
    kpis.push({
      label: 'Quyết định đã xử lý',
      value: String(estTotal),
      sub: estTotal > decisions.length ? `${parts.join(' · ')} (trong ${decisions.length} mục gần nhất)` : parts.join(' · '),
    })
  }

  if (requests.length) {
    const estReq = limited && decisions.length === 0 ? Math.max(requests.length, total - (links.length - requests.length)) : requests.length
    kpis.push({
      label: node.kind === 'Person' ? `${T('deNghi')} đã gửi` : `${T('deNghi')} liên quan`,
      value: String(estReq),
      sub: estReq > requests.length ? `Hiển thị ${requests.length} mục mới nhất` : 'Đang lưu vết trên đồ thị',
    })
  }

  if (node.kind === 'Person') {
    const unitLink = links.find((l) => l.kind === 'Unit' && l.canh === 'memberOf')
    const unitCode = node.props?.unit
    const unitNode = (unitLink && nodesByKey.get(unitLink.key)) || shown.nodes.find((n) => n.kind === 'Unit' && (n.key === `Unit:${unitCode}` || n.props?.code === unitCode))
    if (roles.length) {
      kpis.push({
        label: 'Vai trò đảm nhiệm',
        value: String(roles.length),
        sub: roles.map((r) => r.label).join(', '),
      })
    }
    if (unitNode || unitLink) {
      const uLabel = unitNode?.label ?? unitLink?.label
      const uKey = unitNode?.key ?? unitLink?.key
      const pos = node.props?.position ? `${node.props.position} tại ${uLabel}` : uLabel
      highlights.push({ title: `Vị trí tại ${t('donVi')}`, text: pos, targetKey: uKey, targetLabel: uLabel })
      const budgets = shown.edges
        .filter((e) => e.kind === 'ofUnit' && e.dst === uKey)
        .map((e) => nodesByKey.get(e.src))
        .filter((n) => n?.kind === 'Budget')
      if (budgets.length) {
        const bText = budgets.map((b) => `${b.label}${b.props?.limit ? ` (Hạn mức: ${money(b.props.limit)})` : ''}`).join(' · ')
        highlights.push({ title: `Ngân sách ${t('donVi')} liên quan`, text: bText, targetKey: budgets[0].key, targetLabel: budgets[0].label })
      }
    }
    const roleKeys = new Set(roles.map((r) => r.key))
    for (const e of shown.edges) if (e.kind === 'hasRole' && e.src === node.key) roleKeys.add(e.dst)
    if (roleKeys.size) {
      const stepEdges = shown.edges.filter((e) => e.kind === 'reviewedBy' && roleKeys.has(e.dst))
      const stepItems = []
      for (const se of stepEdges) {
        const stepNode = nodesByKey.get(se.src)
        if (!stepNode) continue
        const procEdge = shown.edges.find((pe) => pe.kind === 'hasStep' && pe.dst === stepNode.key)
        const procNode = procEdge ? nodesByKey.get(procEdge.src) : null
        stepItems.push({ step: stepNode, proc: procNode })
      }
      if (stepItems.length) {
        const byStep = new Map()
        for (const { step, proc } of stepItems) {
          const list = byStep.get(step.label) ?? []
          if (proc && !list.includes(proc.label)) list.push(proc.label)
          byStep.set(step.label, list)
        }
        const summary = [...byStep.entries()].map(([sName, procs]) => (procs.length ? `${sName} (${procs.join(', ')})` : sName)).join(' · ')
        highlights.push({
          title: `Thẩm quyền trong ${t('quyTrinh')}`,
          text: summary,
          targetKey: stepItems[0].proc?.key ?? stepItems[0].step.key,
          targetLabel: stepItems[0].proc?.label ?? stepItems[0].step.label,
        })
      }
      for (const rKey of roleKeys) {
        const rNode = nodesByKey.get(rKey) ?? roles.find((r) => r.key === rKey)
        if (!rNode || rKey === 'Role:nhan-vien') continue
        const holders = shown.edges.filter((e) => e.kind === 'hasRole' && e.dst === rKey).length
        const reviewsStep = shown.edges.some((e) => e.kind === 'reviewedBy' && e.dst === rKey)
        if (holders === 1 && reviewsStep) {
          highlights.push({
            title: 'Cảnh báo nhân sự trọng yếu (Key-person)',
            text: `Là người duy nhất giữ vai trò “${rNode.label}” trên đồ thị — nếu vắng mặt sẽ chặn bước duyệt của vai trò này.`,
            tone: 'warn',
            targetKey: rKey,
            targetLabel: rNode.label,
          })
        }
      }
    }
    if (!highlights.some((h) => h.title.startsWith('Thẩm quyền')) && requests.length) {
      highlights.push({
        title: 'Vai trò vận hành',
        text: `Nhân sự trực tiếp khởi tạo ${t('deNghi')} nghiệp vụ (${requests.length}${limited ? '+' : ''} ${t('deNghi')} đã ghi nhận).`,
      })
    }
    if (records.length) {
      highlights.push({
        title: 'Liên thông danh tính tự động',
        text: `Đã đối sánh trùng khớp với ${records.map((r) => r.label).join(', ')}.`,
        targetKey: records[0].key,
        targetLabel: records[0].label,
      })
    }
  } else if (node.kind === 'Unit') {
    const budgets = links.filter((l) => l.kind === 'Budget')
    if (people.length) kpis.push({ label: 'Nhân sự trực thuộc', value: String(people.length), sub: 'Nhân sự trong biên chế' })
    if (budgets.length) {
      const bNodes = budgets.map((b) => nodesByKey.get(b.key)).filter(Boolean)
      const totalLimit = bNodes.reduce((s, b) => s + (Number(b.props?.limit) || 0), 0)
      kpis.push({ label: 'Ngân sách phân bổ', value: String(budgets.length), sub: totalLimit ? `Tổng hạn mức: ${money(totalLimit)}` : budgets.map((b) => b.label).join(', ') })
    }
  } else if (node.kind === 'Role') {
    const steps = links.filter((l) => l.kind === 'Step' && l.canh === 'reviewedBy')
    kpis.push({ label: 'Nhân sự nắm giữ', value: String(people.length), sub: people.length === 0 ? 'Đang khuyết nhân sự!' : people.length === 1 ? 'Chỉ có 1 người nắm giữ' : people.map((p) => p.label).join(', ') })
    if (steps.length) {
      kpis.push({ label: 'Bước phụ trách duyệt', value: String(steps.length), sub: steps.map((s) => s.label).join(', ') })
    }
  }

  return { kpis, highlights }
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

// SPDX-License-Identifier: Apache-2.0
// The graph-structure rules of the graph checks (spec §6.1): ports, reachability, cycles, branches, fields and counts.
import { portsOf, sortCanonical, HUMAN, AUTOMATIC, ISSUE, TIMER_KINDS, isDmnReadable, varKind, hiddenPlan } from './model.js'
import { DURATION, RESERVED } from '../workflow/validate.js'
import { NOT_FIELD_IDS } from '../builder/spec.js'

const nameOf = (n) => n.name || n.id
const PORT_NAME = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung', issued: 'Đã cấp', failed: 'Cấp lỗi', timer: 'Hết giờ', otherwise: 'Còn lại' }
// Findings name a port the way the card shows it, never by its internal id.
export const portText = (n, port, text) => {
  if (port === 'out') return `Bước "${nameOf(n)}" ${text.startsWith('chưa') ? 'chưa nối tới bước tiếp theo' : 'nối tới nhiều bước'}`
  const row = n.kind === 'branch' ? n.props.rows.findIndex((r) => r.id === port) : -1
  return `${row >= 0 ? `Nhánh ${row + 1}` : `Cổng "${PORT_NAME[port] ?? port}"`} của bước "${nameOf(n)}" ${text}`
}
export const condEq = (a, b) => a.var === b.var && a.op === b.op && a.value === b.value && a.ref === b.ref
const kindOfValue = (v) => typeof v

// Strongly connected components (Tarjan) over node ids; `succ` maps id -> [id].
function components(ids, succ) {
  const index = new Map(), low = new Map(), onStack = new Set(), stack = [], out = []
  const visit = (v) => {
    index.set(v, index.size); low.set(v, index.get(v)); stack.push(v); onStack.add(v)
    for (const w of succ.get(v) ?? []) {
      if (!index.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))) }
      else if (onStack.has(w)) low.set(v, Math.min(low.get(v), index.get(w)))
    }
    if (low.get(v) !== index.get(v)) return
    const comp = []
    let w
    do { w = stack.pop(); onStack.delete(w); comp.push(w) } while (w !== v)
    out.push(comp)
  }
  for (const v of ids) if (!index.has(v)) visit(v)
  return out
}

export function structureFindings(graph, ctx) {
  const g = sortCanonical(graph)
  const { nodes, edges } = g
  const out = []
  const add = (severity, code, message, keys = {}) => out.push({ severity, code, message, ...keys })
  const err = (code, message, keys) => add('error', code, message, keys)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const order = new Map(nodes.map((n, i) => [n.id, i]))
  const of = (kind) => nodes.filter((n) => n.kind === kind)
  const starts = of('start')
  const start = starts[0]
  const outEdges = new Map(nodes.map((n) => [n.id, edges.filter((e) => e.source === n.id)]))
  const next = (id) => (outEdges.get(id) ?? []).map((e) => e.target).filter((t) => byId.has(t))

  if (starts.length !== 1) {
    if (starts.length === 0) err('start-count', 'Quy trình cần đúng một bước Người gửi nộp hồ sơ')
    for (const n of starts.slice(1)) err('start-count', 'Quy trình cần đúng một bước Người gửi nộp hồ sơ', { node: n.id })
  }
  for (const e of edges) if (byId.get(e.target)?.kind === 'start') err('start-incoming', 'Bước Người gửi nộp hồ sơ không được có luồng vào', { edge: e.id })

  for (const [code, bad, text] of [['port-open', (c) => c === 0, 'chưa nối tới đâu'], ['port-multi', (c) => c > 1, 'nối tới nhiều nơi']]) {
    for (const n of nodes) for (const port of portsOf(n)) {
      if (bad(outEdges.get(n.id).filter((e) => e.port === port).length)) err(code, portText(n, port, text), { node: n.id, port })
    }
  }

  // BFS from the start, keeping parents so the issue-path finding can show the way.
  const bfs = (stopAt) => {
    const parent = new Map([[start.id, null]])
    const queue = [start.id]
    while (queue.length) {
      const id = queue.shift()
      if (id !== start.id && stopAt?.(byId.get(id))) continue
      for (const t of next(id)) if (!parent.has(t)) { parent.set(t, id); queue.push(t) }
    }
    return parent
  }
  if (start) {
    const seen = bfs()
    for (const n of nodes) if (!seen.has(n.id)) err('unreachable', `Bước "${nameOf(n)}" không đi tới được từ bước Người gửi nộp hồ sơ`, { node: n.id })
  }
  const toEnd = new Set(of('end').map((n) => n.id))
  for (let changed = true; changed;) {
    changed = false
    for (const n of nodes) if (!toEnd.has(n.id) && next(n.id).some((t) => toEnd.has(t))) { toEnd.add(n.id); changed = true }
  }
  for (const n of nodes) if (n.kind !== 'end' && !toEnd.has(n.id)) err('dead-end', `Bước "${nameOf(n)}" không đi tới được bước Kết quả nào`, { node: n.id })

  const auto = nodes.filter((n) => AUTOMATIC.has(n.kind) || ISSUE.has(n.kind)).map((n) => n.id)
  const autoSet = new Set(auto)
  const succ = new Map(auto.map((id) => [id, next(id).filter((t) => autoSet.has(t))]))
  const cycles = components(auto, succ)
    .filter((c) => c.length > 1 || succ.get(c[0]).includes(c[0]))
    .map((c) => c.sort((a, b) => order.get(a) - order.get(b)))
    .sort((a, b) => order.get(a[0]) - order.get(b[0]))
  for (const c of cycles) err('auto-cycle', `Vòng lặp chỉ gồm các bước tự động: ${c.map((id) => nameOf(byId.get(id))).join(' → ')}`, { node: c[0], path: c })

  const branches = of('branch')
  const startFields = start?.props.fields ?? []
  const requiredEnum = (f) => f.type === 'enum' && f.required
  const domainOf = (branch, x) => {
    const sf = startFields.find((f) => f.id === x)
    if (sf) return requiredEnum(sf) ? sf.values.map((v) => v.id) : null
    if (x === 'decision') {
      const from = [...new Set(edges.filter((e) => e.target === branch.id).map((e) => e.source))].map((id) => byId.get(id))
      return from.length && from.every((n) => n?.kind === 'approvalTask') ? from.flatMap((n) => n.props.decisions) : null
    }
    const decl = of('staff').flatMap((n) => n.props.fields).filter((f) => f.id === x)
    return decl.length && decl.every(requiredEnum) ? decl.flatMap((f) => f.values.map((v) => v.id)) : null
  }
  const covered = (n) => {
    const { rows } = n.props
    const x = rows[0]?.when[0]?.var
    if (!rows.every((r) => r.when.length === 1 && r.when[0].var === x && r.when[0].op === '==' && typeof r.when[0].value === 'string')) return false
    const domain = domainOf(n, x)
    const lits = new Set(rows.map((r) => r.when[0].value))
    return !!domain?.length && domain.every((v) => lits.has(v))
  }
  for (const n of branches) if (!n.props.otherwise && !covered(n)) err('branch-otherwise', `Rẽ nhánh "${nameOf(n)}" cần dòng "Còn lại"`, { node: n.id })

  for (const n of branches) n.props.rows.forEach((r, j) => {
    const earlier = n.props.rows.slice(0, j).find((p) => p.when.every((c) => r.when.some((d) => condEq(c, d))))
    if (earlier) add('warning', 'row-shadowed', `Dòng "${r.id}" của rẽ nhánh "${nameOf(n)}" không bao giờ được chọn vì dòng "${earlier.id}" phía trên khớp trước`, { node: n.id, row: r.id })
  })

  const kind = (v) => varKind(g, ctx.sources, v)
  for (const n of branches) for (const r of n.props.rows) {
    const bad = new Set()
    for (const c of r.when) {
    const k = kind(c.var)
    const other = 'ref' in c ? kind(c.ref) : kindOfValue(c.value)
    const ordered = c.op !== '==' && c.op !== '!='
    if ((k && other && k !== other) || (ordered && (k === 'boolean' || other === 'boolean'))) bad.add(c.var)
    }
    for (const v of bad) err('kind-mismatch', `So sánh "${v}" với giá trị sai kiểu`, { node: n.id, row: r.id, var: v })
  }
  for (const t of g.tables) for (const i of t.inputs) {
    const k = kind(i.var)
    if (k && k !== i.type) err('kind-mismatch', `Cột "${i.var}" của bảng "${t.name}" khai báo kiểu ${i.type} nhưng dữ liệu có kiểu ${k}`, { var: i.var })
  }

  const plan = hiddenPlan(g)
  const hidden = branches.filter((n) => plan.branches[n.id])
  for (const n of hidden) for (const r of n.props.rows) {
    const vars = [...new Set(r.when.flatMap((c) => ('ref' in c ? [c.var, c.ref] : [c.var])))]
    for (const v of vars) if (!isDmnReadable(g, v)) err('branch-not-compilable', `Dòng "${r.id}" của rẽ nhánh "${nameOf(n)}" cần bảng luật ẩn nhưng đọc "${v}", biến bảng luật không đọc được`, { node: n.id, row: r.id, var: v })
  }
  for (const n of hidden) for (const r of n.props.rows) {
    const vars = r.when.map((c) => c.var)
    for (const v of new Set(vars.filter((x, i) => vars.indexOf(x) !== i))) err('row-repeat-var', `Dòng "${r.id}" so sánh "${v}" hai lần`, { node: n.id, row: r.id, var: v })
  }

  const names = new Set()
  for (const n of nodes.filter((x) => HUMAN.has(x.kind))) {
    const name = n.name.trim()
    if (names.has(name)) err('human-name-dup', `Tên bước "${name || n.id}" bị trùng`, { node: n.id })
    names.add(name)
  }
  for (const [code, kinds, text] of [['issue-count', ISSUE, 'Cấp văn bản'], ['screening-count', new Set(['screening']), 'Sàng lọc']]) {
    for (const n of nodes.filter((x) => kinds.has(x.kind)).slice(1)) err(code, `Chỉ được có một bước ${text}`, { node: n.id })
  }
  for (const n of nodes) if (n.timer && !TIMER_KINDS.has(n.kind)) err('timer-kind', `Bước "${nameOf(n)}" không đặt hẹn giờ được`, { node: n.id })
  for (const n of nodes) if (n.timer && !DURATION.test(n.timer.duration)) err('timer-duration', `Thời hạn hẹn giờ của bước "${nameOf(n)}" không hợp lệ`, { node: n.id })

  const startIds = new Map(startFields.map((f) => [f.id, f]))
  for (const n of of('staff')) for (const f of n.props.fields) if (startIds.has(f.id)) err('staff-field-start', `Mục "${f.id}" của bước "${nameOf(n)}" trùng mã một mục của biểu mẫu gửi`, { node: n.id, field: f.id })
  for (const n of of('revise')) for (const f of n.props.fields) if (startIds.get(f.id)?.type !== f.type) err('revise-field', `Mục "${f.id}" của bước Trả lại người gửi sửa phải là một mục của biểu mẫu gửi, cùng kiểu`, { node: n.id, field: f.id })
  for (const f of startFields) {
    const at = { node: start.id, field: f.id }
    if (f.id === 'title' && (f.type !== 'string' || f.required !== true)) err('title-field', 'Mục tiêu đề phải là chữ và bắt buộc', at)
    if (f.type === 'file' && f.id !== 'attachment') err('file-field-id', 'Mục tệp đính kèm phải có mã attachment', at)
    if (f.id === 'attachment' && f.type !== 'file') err('attachment-field-type', 'Mục attachment phải là tệp đính kèm', at)
  }
  const lookupNames = g.lookups.map((l) => l.name)
  const staffRevise = new Set(['decision', 'comment', 'exceptionNote'])
  for (const n of nodes.filter((x) => x.kind === 'start' || x.kind === 'staff' || x.kind === 'revise')) for (const f of n.props.fields) {
    const bad = RESERVED.test(f.id) || NOT_FIELD_IDS.has(f.id) || lookupNames.some((l) => f.id.startsWith(`${l}_`)) || (n.kind !== 'start' && staffRevise.has(f.id))
    if (bad) err('reserved-field', `Mục "${f.id}" của bước "${nameOf(n)}" dùng tên dành riêng của hệ thống`, { node: n.id, field: f.id })
  }

  if (g.tables.filter((t) => t.role !== 'branch').length + Object.keys(plan.branches).length > 9) err('table-count', 'Tối đa 9 bảng luật, kể cả bảng ẩn của rẽ nhánh')

  const fieldIds = new Set(nodes.flatMap((n) => n.props.fields ?? []).map((f) => f.id))
  for (const n of nodes.filter((x) => HUMAN.has(x.kind))) {
    if (lookupNames.includes(n.id) || fieldIds.has(n.id) || lookupNames.some((l) => n.id.startsWith(`${l}_`))) err('id-collision', `Mã bước "${n.id}" trùng tên nguồn dữ liệu hoặc mã một mục`, { node: n.id })
  }

  if (!of('screening').length) add('warning', 'no-screening', 'Quy trình chưa có bước Sàng lọc: không có thẻ luật và không duyệt hàng loạt được')

  for (const t of of('revise')) {
    const e = edges.find((x) => {
      const src = byId.get(x.source)
      if (x.target !== t.id || !src) return false
      const row = src.kind === 'branch' ? src.props.rows.find((r) => r.id === x.port) : null
      const viaRow = row && row.when.length === 1 && condEq(row.when[0], { var: 'decision', op: '==', value: 'bo-sung', ref: undefined })
      return !(src.kind === 'approval' && x.port === 'bo-sung') && !viaRow
    })
    if (e) add('warning', 'revise-entry', `Bước Bổ sung "${nameOf(t)}" được nối từ một cổng khác "Yêu cầu bổ sung"`, { node: t.id, edge: e.id })
  }

  if (start) {
    const parent = bfs((n) => n.kind === 'approval' || n.kind === 'approvalTask')
    for (const n of nodes) {
      if (!ISSUE.has(n.kind) || !parent.has(n.id)) continue
      const path = []
      for (let id = n.id; id !== null; id = parent.get(id)) path.unshift(id)
      err('issue-path', 'Có đường tới bước Cấp văn bản mà không qua bước duyệt nào', { node: n.id, path })
    }
  }

  for (const n of nodes) {
    if (!['approval', 'approvalTask', 'staff'].includes(n.kind)) continue
    if (n.props.groupFrom === null && !n.props.groups?.length) err('approval-group-missing', `Bước "${nameOf(n)}" chưa chọn nhóm`, { node: n.id })
    if (n.props.groupFrom !== null && n.props.groups?.length) err('approval-group-both', `Bước "${nameOf(n)}" chọn cả nhóm cố định lẫn nhóm theo dữ liệu: hãy chọn một`, { node: n.id })
  }
  const tables = new Map(g.tables.map((t) => [t.key, t]))
  for (const n of of('rule')) {
    const t = tables.get(n.props.table)
    if (!t || t.role === 'branch') err('rule-table', `Bước "${nameOf(n)}" trỏ tới bảng luật không có`, { node: n.id })
  }
  for (const u of g.imports?.unresolved ?? []) if (u.mappedTo === null) err('unresolved', u.kind === 'group' ? `Nhóm duyệt "${u.value}" của gói đã nạp chưa có trong đơn vị này: hãy chọn nhóm thay thế`
    : `${u.kind === 'source' ? 'Nguồn dữ liệu' : 'Giá trị'} "${u.value}" của gói đã nạp chưa có trong đơn vị này: hãy chọn giá trị thay thế`)
  return out
}

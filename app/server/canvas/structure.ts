// SPDX-License-Identifier: Apache-2.0
import { resolveOperation } from '../plugins/operations.ts'
// The graph-structure rules of the graph checks (spec §6.1): ports, reachability, cycles, branches, fields and counts.
import { portsOf, sortCanonical, HUMAN, AUTOMATIC, ISSUE, TIMER_KINDS, isDmnReadable, varKind, hiddenPlan } from './model.ts'
import { DURATION, RESERVED } from '../workflow/validate.ts'
import { DEVICE_KINDS } from '../workflow/bpmn.ts'
import { switchProblems } from '../workflow/cong-khai.ts'
import { EDITED, againstText, answersAgainst, openWays, rewrites, rewriteText, unapprovedText, unapprovedWays, writeUses, type Against, type Out } from '../workflow/approved-way.ts'
import { NOT_FIELD_IDS } from '../builder/spec.ts'
import { wordsFrom } from '../org/terms.ts'
import { isChoiceOutput, hasCatchAll, valueOfCell } from './output-values.ts'
import { labelsOf, nodeLabel, kindTitle, kindWord, branchWord, UNNAMED_FIELD } from './labels.ts'
import type { TermKey, Terms } from '../org/types.ts'
import type { PluginManifest } from '../plugins/types.ts'
import type {
  ApprovalNode,
  ApprovalTaskNode,
  BranchNode,
  CanvasCheckCtx,
  CanvasCondition,
  CanvasField,
  CanvasFinding,
  CanvasGraph,
  CanvasLabelCtx,
  CanvasNode,
  CanvasRole,
  CanvasSources,
  CanvasTable,
  CanvasTableOutput,
  DeviceKind,
  NodeKind,
  ReviseNode,
  StaffNode,
  StartNode,
} from './types.ts'

// The label ctx labels.ts reads, from a check ctx: sources, the org's role objects (roleList, null when unknown) and its terms.
export const labelCtx = (ctx?: { sources?: CanvasSources; roleList?: CanvasRole[] | null; terms?: Partial<Terms> }): CanvasLabelCtx => ({ sources: ctx?.sources ?? {}, roles: ctx?.roleList ?? null, words: wordsFrom(ctx?.terms) })
// The name of a table a designer sees: its own name, else a plain phrase. Never its key.
export const tableLabel = (t: { name?: string }): string => (t.name?.trim() ? t.name : 'Bảng quy tắc chưa đặt tên')
const PORT_NAME: Record<string, string> = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung', issued: 'Đã cấp', failed: 'Cấp lỗi', timer: 'Hết giờ', otherwise: 'Còn lại' }
// Findings name a port the way the card shows it, never by its internal id.
export const portText = (graph: CanvasGraph, lc: CanvasLabelCtx, n: CanvasNode, port: string, text: string): string => (port === 'out'
  ? `Bước "${nodeLabel(graph, lc, n.id)}" ${text}`
  : `${wayName(graph, lc, n, port)} ${text}`)
export const wayName = (graph: CanvasGraph, lc: CanvasLabelCtx, n: CanvasNode, port: string): string => {
  const step = `bước "${nodeLabel(graph, lc, n.id)}"`
  if (port === 'out') return step
  const row = n.kind === 'branch' ? n.props.rows.findIndex((r) => r.id === port) : -1
  return `${row >= 0 ? branchWord(row) : PORT_NAME[port] ? `Đường "${PORT_NAME[port]}"` : 'Một đường ra'} của ${step}`
}
export const condEq = (a: CanvasCondition, b: CanvasCondition): boolean => a.var === b.var && a.op === b.op && a.value === b.value && a.ref === b.ref
const kindOfValue = (v: unknown): string => typeof v
const UNRESOLVED_KIND = (word: (k: TermKey) => string): Record<string, string> => ({ source: 'Nguồn dữ liệu', column: 'Cột dữ liệu', template: `Mẫu ${word('vanBan')}`, key: `Tên ${word('quyTrinh')}`, managers: 'Nhóm quản lý' })

// Strongly connected components (Tarjan) over node ids; `succ` maps id -> [id].
function components(ids: string[], succ: Map<string, string[]>): string[][] {
  const index = new Map<string, number>(), low = new Map<string, number>(), onStack = new Set<string>(), stack: string[] = [], out: string[][] = []
  const visit = (v: string): void => {
    index.set(v, index.size); low.set(v, index.get(v)!); stack.push(v); onStack.add(v)
    for (const w of succ.get(v) ?? []) {
      if (!index.has(w)) { visit(w); low.set(v, Math.min(low.get(v)!, low.get(w)!)) }
      else if (onStack.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!))
    }
    if (low.get(v) !== index.get(v)) return
    const comp: string[] = []
    let w: string
    do { w = stack.pop()!; onStack.delete(w); comp.push(w) } while (w !== v)
    out.push(comp)
  }
  for (const v of ids) if (!index.has(v)) visit(v)
  return out
}

// The ways out of a step for a case whose last approval was answered `decision` (approved-way.ts).
export function waysOf(g: CanvasGraph): (id: string, decision?: string) => Out[] {
  const byId = new Map(g.nodes.map((n) => [n.id, n]))
  const outEdges = new Map(g.nodes.map((n) => [n.id, g.edges.filter((e) => e.source === n.id && byId.has(e.target))]))
  return (id, decision) => {
    const n = byId.get(id)!
    const open = n.kind === 'branch' && decision !== undefined ? openWays(n.props.rows, decision) : null
    return outEdges.get(id)!.filter((e) => !open || open.has(e.port)).flatMap((e): Out[] => {
      if (n.kind === 'revise' && e.port !== 'timer') return [{ to: e.target, answer: EDITED }]
      if (n.kind !== 'approval' && n.kind !== 'approvalTask') return [{ to: e.target }]
      const answers = e.port === 'timer' ? [null] : n.kind === 'approval' ? [e.port] : n.props.decisions
      return answers.map((answer) => ({ to: e.target, answer }))
    })
  }
}

// The answers that end against themselves (approved-way.ts), for the finding and for the fixes that must not make one.
export function againstIn(g: CanvasGraph): Against[] {
  const start = g.nodes.find((n) => n.kind === 'start')
  const byId = new Map(g.nodes.map((n) => [n.id, n]))
  return start ? answersAgainst(start.id, waysOf(g), (id) => { const n = byId.get(id)!; return n.kind === 'end' ? n.props.outcome : null }) : []
}

export function structureFindings(graph: CanvasGraph, ctx: CanvasCheckCtx): CanvasFinding[] {
  const g = sortCanonical(graph)
  const { nodes, edges } = g
  const out: CanvasFinding[] = []
  const lc = labelCtx(ctx)
  const label = labelsOf(g, lc)
  const nameOf = (n: CanvasNode): string => nodeLabel(g, lc, n.id)
  const word = (key: TermKey): string => lc.words.t(key)
  const startTitle = kindTitle(lc, 'start')
  const kindText = (kind: string): string => UNRESOLVED_KIND(word)[kind] ?? 'Giá trị'
  const fieldName = (f: CanvasField): string => (f.name?.trim() ? f.name : UNNAMED_FIELD)
  const add = (severity: 'error' | 'warning', code: string, message: string, keys: Partial<CanvasFinding> = {}): number => out.push({ severity, code, message, ...keys })
  const err = (code: string, message: string, keys?: Partial<CanvasFinding>): number => add('error', code, message, keys)
  const warn = (code: string, message: string, keys?: Partial<CanvasFinding>): number => add('warning', code, message, keys)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const order = new Map(nodes.map((n, i) => [n.id, i]))
  const of = <K extends NodeKind>(kind: K): Extract<CanvasNode, { kind: K }>[] => nodes.filter((n): n is Extract<CanvasNode, { kind: K }> => n.kind === kind)
  const starts = of('start')
  const start = starts[0]
  const outEdges = new Map(nodes.map((n) => [n.id, edges.filter((e) => e.source === n.id)]))
  const next = (id: string): string[] => (outEdges.get(id) ?? []).map((e) => e.target).filter((t) => byId.has(t))

  if (starts.length !== 1) {
    const one = `${lc.words.T('quyTrinh')} cần đúng một bước "${startTitle}"`
    if (starts.length === 0) err('start-count', `${one}: hãy thêm bước này ở đầu`)
    for (const n of starts.slice(1)) err('start-count', `${one}: hãy xoá bước thừa`, { node: n.id })
  }
  for (const e of edges) if (byId.get(e.target)?.kind === 'start') err('start-incoming', `Có đường nối quay về bước "${startTitle}", nơi ${word('hoSo')} mới bắt đầu: hãy xoá đường nối này`, { edge: e.id })

  for (const [code, bad, text] of [['port-open', (c: number) => c === 0, `chưa nối tiếp nên ${word('hoSo')} sẽ dừng ở đây: hãy nối tới một bước`], ['port-multi', (c: number) => c > 1, 'nối tới nhiều bước: hãy chỉ giữ một đường']] as [string, (c: number) => boolean, string][]) {
    for (const n of nodes) for (const port of portsOf(n)) {
      if (bad(outEdges.get(n.id)!.filter((e) => e.port === port).length)) err(code, portText(g, lc, n, port, text), { node: n.id, port })
    }
  }

  const reached = (): Set<string> => {
    const seen = new Set([start.id])
    for (const id of seen) for (const t of next(id)) seen.add(t)
    return seen
  }
  const waysFrom = waysOf(g)
  // The end steps a step leads to, whatever the way.
  const endsFrom = (id: string): Extract<CanvasNode, { kind: 'end' }>[] => {
    const seen = new Set([id])
    const queue = [id]
    while (queue.length) for (const t of next(queue.shift()!)) if (!seen.has(t)) { seen.add(t); queue.push(t) }
    return [...seen].map((x) => byId.get(x)!).filter((n): n is Extract<CanvasNode, { kind: 'end' }> => n.kind === 'end')
  }
  if (start) {
    for (const a of againstIn(g)) {
      err('outcome-against', againstText(a, (id) => nameOf(byId.get(id)!), word('hoSo')), { node: a.step, port: byId.get(a.step)!.kind === 'approval' ? a.answer : 'out', path: a.path })
    }
    const seen = reached()
    for (const n of nodes) if (!seen.has(n.id)) err('unreachable', `Không ${word('hoSo')} nào tới được bước "${nameOf(n)}": hãy nối một bước phía trước tới đây, hoặc xoá bước này`, { node: n.id })
  }
  const toEnd = new Set(of('end').map((n) => n.id))
  for (let changed = true; changed;) {
    changed = false
    for (const n of nodes) if (!toEnd.has(n.id) && next(n.id).some((t) => toEnd.has(t))) { toEnd.add(n.id); changed = true }
  }
  for (const n of nodes) if (n.kind !== 'end' && !toEnd.has(n.id)) err('dead-end', `${lc.words.T('hoSo')} tới bước "${nameOf(n)}" sẽ không bao giờ kết thúc: hãy nối tiếp tới một bước "${kindTitle(lc, 'end')}"`, { node: n.id })

  const auto = nodes.filter((n) => AUTOMATIC.has(n.kind) || ISSUE.has(n.kind)).map((n) => n.id)
  const autoSet = new Set(auto)
  const succ = new Map(auto.map((id) => [id, next(id).filter((t) => autoSet.has(t))]))
  const cycles = components(auto, succ)
    .filter((c) => c.length > 1 || succ.get(c[0])!.includes(c[0]))
    .map((c) => c.sort((a, b) => order.get(a)! - order.get(b)!))
    .sort((a, b) => order.get(a[0])! - order.get(b[0])!)
  for (const c of cycles) err('auto-cycle', `${lc.words.T('hoSo')} sẽ chạy vòng mãi qua các bước tự động ${c.map((id) => nameOf(byId.get(id)!)).join(' → ')}: hãy bỏ một đường nối, hoặc thêm một bước có người xử lý`, { node: c[0], path: c })

  const branches = of('branch')
  const startFields = start?.props.fields ?? []
  const requiredEnum = (f: CanvasField): boolean => f.type === 'enum' && f.required
  // Every row of the producing table picks a listed value and a catch-all exists, so no other value can come out.
  const closedCells = (o: CanvasTableOutput): boolean => {
    const t = g.tables.find((x) => x.role === 'value' && x.outputs.includes(o))!
    const i = t.outputs.indexOf(o)
    return hasCatchAll(t) && t.rows.every((r) => valueOfCell(o, r.out[i]) !== null)
  }
  const domainOf = (branch: BranchNode, x: string): (string | number | boolean)[] | null => {
    const sf = startFields.find((f) => f.id === x)
    if (sf) return requiredEnum(sf) ? sf.values!.map((v) => v.id) : null
    if (x === 'decision') {
      const from = [...new Set(edges.filter((e) => e.target === branch.id).map((e) => e.source))].map((id) => byId.get(id))
      return from.length && from.every((n): n is ApprovalTaskNode => n?.kind === 'approvalTask') ? from.flatMap((n) => n.props.decisions) : null
    }
    // A Lựa chọn output with only fixed values; a data value can be any group, so it has no closed list.
    const out = g.tables.filter((t) => t.role === 'value').flatMap((t) => t.outputs).find((o) => o.name === x && isChoiceOutput(o))
    if (out) return out.values!.length && out.values!.every((v) => v.from !== 'data') && closedCells(out) ? out.values!.map((v) => v.code!) : null
    const decl = of('staff').flatMap((n) => n.props.fields).filter((f) => f.id === x)
    return decl.length && decl.every(requiredEnum) ? decl.flatMap((f) => f.values!.map((v) => v.id)) : null
  }
  const covered = (n: BranchNode): boolean => {
    const { rows } = n.props
    const x = rows[0]?.when[0]?.var
    if (!rows.every((r) => r.when.length === 1 && r.when[0].var === x && r.when[0].op === '==' && typeof r.when[0].value === 'string')) return false
    const domain = domainOf(n, x)
    const lits = new Set(rows.map((r) => r.when[0].value!))
    return !!domain?.length && domain.every((v) => lits.has(v))
  }
  for (const n of branches) if (!n.props.rows.length) err('branch-empty', `Bước "${nameOf(n)}" chưa có trường hợp nào: hãy thêm một trường hợp hoặc xoá bước này`, { node: n.id })
  for (const n of branches) n.props.rows.forEach((r, j) => { for (const c of r.when) if (c.value === '') err('branch-value', `${branchWord(j)} của bước "${nameOf(n)}" chưa có giá trị để so với "${label(c.var)}": hãy điền giá trị`, { node: n.id, row: r.id, var: c.var }) })
  for (const n of branches) if (!n.props.otherwise && !covered(n)) err('branch-otherwise', `${lc.words.T('hoSo')} không khớp trường hợp nào ở bước "${nameOf(n)}" sẽ không có đường đi: hãy thêm dòng "Còn lại"`, { node: n.id })

  for (const n of branches) n.props.rows.forEach((r, j) => {
    const at = n.props.rows.slice(0, j).findIndex((p) => p.when.every((c) => r.when.some((d) => condEq(c, d))))
    if (at >= 0) add('warning', 'row-shadowed', `${branchWord(j)} của bước "${nameOf(n)}" không bao giờ được chọn vì ${branchWord(at).toLowerCase()} phía trên khớp trước: hãy đổi thứ tự hoặc xoá trường hợp này`, { node: n.id, row: r.id })
  })

  const kind = (v: string) => varKind(g, ctx.sources!, v)
  for (const n of branches) for (const r of n.props.rows) {
    const bad = new Set<string>()
    for (const c of r.when) {
    if (c.value === '') continue // said as branch-value
    const k = kind(c.var)
    const other = 'ref' in c ? kind(c.ref!) : kindOfValue(c.value)
    const ordered = c.op !== '==' && c.op !== '!='
    if ((k && other && k !== other) || (ordered && (k === 'boolean' || other === 'boolean'))) bad.add(c.var)
    }
    for (const v of bad) err('kind-mismatch', `"${label(v)}" đang được so với một giá trị khác loại: hãy chọn lại giá trị`, { node: n.id, row: r.id, var: v })
  }
  // The choices a variable can hold, when closed: an enum field's, or a Lựa chọn output's fixed values.
  const choicesOf = (v: string): Set<string | number | boolean> | null => {
    const sets: ((string | number | boolean)[] | null)[] = [...startFields, ...of('staff').flatMap((n) => n.props.fields)].filter((f) => f.id === v && f.type === 'enum').map((f) => f.values!.map((x) => x.id))
    for (const o of g.tables.filter((t) => t.role === 'value').flatMap((t) => t.outputs)) if (o.name === v && isChoiceOutput(o)) sets.push(o.values.some((x) => x.from === 'data') ? null : o.values.map((x) => x.code!))
    return sets.length && !sets.includes(null) ? new Set((sets as (string | number | boolean)[][]).flat()) : null
  }
  for (const n of branches) n.props.rows.forEach((r) => {
    for (const c of r.when) {
      const known = (c.op === '==' || c.op === '!=') && typeof c.value === 'string' && c.value !== '' ? choicesOf(c.var) : null
      if (known && !known.has(c.value as string)) err('choice-gone', `Bước "${nameOf(n)}" đang chọn một giá trị đã bị xoá khỏi "${label(c.var)}": hãy chọn lại`, { node: n.id, row: r.id, var: c.var })
    }
  })
  const tableAt = (t: CanvasTable): { node?: string; table: string } => {
    const n = nodes.find((x) => (x.kind === 'rule' && x.props.table === t.key) || (x.kind === 'branch' && x.parts?.dmn?.table === t.key))
    return { ...(n ? { node: n.id } : {}), table: t.key }
  }
  for (const t of g.tables.filter((x) => x.role !== 'branch')) t.inputs.forEach((i, col) => {
    const known = choicesOf(i.var)
    if (!known) return
    t.rows.forEach((r, k) => {
      const m = /^(?:==|!=)\s*"(.*)"$/.exec(r.cells[col] ?? '')
      if (m && !known.has(m[1])) err('choice-gone', `Quy tắc ${k + 1} của bảng "${tableLabel(t)}" so với một lựa chọn đã bị xoá khỏi "${label(i.var)}": hãy chọn lại`, { ...tableAt(t), row: r.id, var: i.var })
    })
  })
  for (const t of g.tables) for (const i of t.inputs) {
    const k = kind(i.var)
    if (k && k !== i.type) err('kind-mismatch', `Cột "${label(i.var)}" của bảng "${tableLabel(t)}" đang so theo kiểu ${kindWord(i.type)} nhưng dữ liệu là kiểu ${kindWord(k)}: hãy xoá cột này rồi thêm lại`, { ...tableAt(t), var: i.var })
  }

  const plan = hiddenPlan(g)
  const hidden = branches.filter((n) => plan.branches[n.id])
  for (const n of hidden) n.props.rows.forEach((r, j) => {
    const vars = [...new Set(r.when.flatMap((c) => ('ref' in c ? [c.var, c.ref!] : [c.var])))]
    for (const v of vars) if (!isDmnReadable(g, v)) err('branch-not-compilable', `${branchWord(j)} của bước "${nameOf(n)}" có nhiều điều kiện nên cần so sánh "${label(v)}", nhưng dữ liệu này không dùng được ở đây: hãy tách thành nhiều bước chia trường hợp`, { node: n.id, row: r.id, var: v })
  })
  for (const n of hidden) n.props.rows.forEach((r, j) => {
    const vars = r.when.map((c) => c.var)
    for (const v of new Set(vars.filter((x, i) => vars.indexOf(x) !== i))) err('row-repeat-var', `${branchWord(j)} của bước "${nameOf(n)}" so sánh "${label(v)}" hai lần: hãy chỉ giữ một điều kiện cho mục này`, { node: n.id, row: r.id, var: v })
  })

  const names = new Set<string>()
  for (const n of nodes.filter((x) => HUMAN.has(x.kind))) {
    const name = n.name.trim()
    if (names.has(name)) err('human-name-dup', `Có hai bước cùng tên "${nameOf(n)}": hãy đặt tên khác để phân biệt`, { node: n.id })
    names.add(name)
  }
  for (const [code, kinds, text] of [['issue-count', ISSUE, kindTitle(lc, 'issue')], ['screening-count', new Set(['screening']), kindTitle(lc, 'screening')]] as [string, Set<string>, string][]) {
    for (const n of nodes.filter((x) => kinds.has(x.kind)).slice(1)) err(code, `Chỉ được có một bước "${text}": hãy xoá bước thừa`, { node: n.id })
  }
  for (const n of nodes) if (n.timer && !TIMER_KINDS.has(n.kind)) err('timer-kind', `Bước "${nameOf(n)}" không đặt hạn xử lý được: hãy tắt hạn ở bước này`, { node: n.id })
  for (const n of nodes) if (n.timer && !DURATION.test(n.timer.duration)) err('timer-duration', `Hạn xử lý của bước "${nameOf(n)}" chưa đúng: hãy đặt lại số phút, giờ hoặc ngày`, { node: n.id })

  const startIds = new Map(startFields.map((f) => [f.id, f]))
  for (const n of of('staff')) for (const f of n.props.fields) if (startIds.has(f.id)) err('staff-field-start', `Mục "${fieldName(f)}" của bước "${nameOf(n)}" trùng với một mục của biểu mẫu nộp ${word('hoSo')}: hãy xoá rồi thêm lại mục này`, { node: n.id, field: f.id })
  for (const n of of('revise')) for (const f of n.props.fields) if (startIds.get(f.id)?.type !== f.type) err('revise-field', `Mục "${fieldName(f)}" của bước "${nameOf(n)}" không còn khớp với biểu mẫu nộp ${word('hoSo')}: hãy bỏ mục này khỏi bước`, { node: n.id, field: f.id })
  for (const f of startFields) {
    const at = { node: start.id, field: f.id }
    if (f.id === 'title' && (f.type !== 'string' || f.required !== true)) err('title-field', 'Mục tiêu đề phải là chữ và bắt buộc', at)
    if (f.type === 'file' && f.id !== 'attachment') err('file-field-id', `Mục tệp "${fieldName(f)}" không phải mục tệp đính kèm của hệ thống: hãy xoá rồi thêm lại mục Tệp đính kèm`, at)
    if (f.id === 'attachment' && f.type !== 'file') err('attachment-field-type', `Mục "${fieldName(f)}" là mục tệp đính kèm của hệ thống nên phải thuộc loại Tệp`, at)
  }
  // A device field or a date keeps one kind per id across the start, revise and staff forms, and never takes the attachment's id.
  const kindsOf = new Map<string, Set<string>>()
  for (const n of nodes.filter((x): x is StartNode | StaffNode | ReviseNode => x.kind === 'start' || x.kind === 'staff' || x.kind === 'revise')) for (const f of n.props.fields) {
    if (DEVICE_KINDS.includes(f.type as DeviceKind) && f.id === 'attachment') err('device-field-id', `Mục "${fieldName(f)}" trùng mã với mục tệp đính kèm: hãy xoá rồi thêm lại mục này`, { node: n.id, field: f.id })
    const seen = kindsOf.get(f.id) ?? new Set<string>()
    kindsOf.set(f.id, seen.add(f.type))
    if (seen.size > 1 && [...seen].some((t) => t === 'date' || DEVICE_KINDS.includes(t as DeviceKind))) err('device-field-kind', `Mục "${fieldName(f)}" của bước "${nameOf(n)}" trùng mã với một mục khác kiểu ở biểu mẫu khác: hãy xoá rồi thêm lại mục này`, { node: n.id, field: f.id })
  }
  // A number counted from two dates needs both of them in the same form.
  for (const f of startFields) if (f.count) {
    const day = (id: string): boolean => startFields.some((x) => x.id === id && x.type === 'date')
    if (f.type !== 'long' || !day(f.count.from) || !day(f.count.to) || f.count.from === f.count.to) err('count-dates', `Mục "${fieldName(f)}" tính từ hai ngày: hãy chọn đủ hai mục ngày khác nhau của biểu mẫu`, { node: nodes.find((x) => x.kind === 'start')!.id, field: f.id })
  }
  const lookupNames = g.lookups.map((l) => l.name)
  const staffRevise = new Set(['decision', 'comment', 'exceptionNote'])
  for (const n of nodes.filter((x): x is StartNode | StaffNode | ReviseNode => x.kind === 'start' || x.kind === 'staff' || x.kind === 'revise')) for (const f of n.props.fields) {
    const bad = RESERVED.test(f.id) || NOT_FIELD_IDS.has(f.id) || lookupNames.some((l) => f.id.startsWith(`${l}_`)) || (n.kind !== 'start' && staffRevise.has(f.id))
    if (bad) err('reserved-field', `Mục "${fieldName(f)}" của bước "${nameOf(n)}" dùng tên dành riêng của hệ thống: hãy xoá rồi thêm lại mục này`, { node: n.id, field: f.id })
  }

  // The four switches (spec 2026-12-05 dich-vu-cong-khai, section 11): one rule set shared with the package validator.
  const personal = Object.fromEntries(startFields.filter((f) => f.personal).map((f) => [f.id, f.personal]))
  const staffNodes = nodes.filter((x): x is StaffNode => x.kind === 'staff')
  const dispatched = staffNodes.filter((x) => x.props.dispatch === true)
  for (const p of switchProblems({
    congKhai: g.process.congKhai, luuTru: g.process.luuTru,
    caNhan: Object.keys(personal).length ? personal : undefined,
    hangCho: dispatched.length ? Object.fromEntries(dispatched.map((x) => [x.id, x.props.groupFrom ? { from: x.props.groupFrom } : { groups: x.props.groups ?? ['x'] }])) : undefined,
    starters: g.process.starters,
    startFields: startFields.map((f) => ({ id: f.id, type: f.type, hint: f.hint })),
    dispatched: dispatched.map((x) => x.id),
    blocks: [...new Set(nodes.flatMap((x) => (x.kind === 'approval' || x.kind === 'approvalTask' ? ['approval', ...(x.props.confirm === 'passkey' ? ['passkey'] : [])]
      : x.kind === 'issue' || x.kind === 'issueTask' ? ['issue'] : ['revise', 'write', 'screening'].includes(x.kind) ? [x.kind] : [])))],
    otherFieldIds: nodes.filter((x): x is StaffNode | ReviseNode => x.kind === 'staff' || x.kind === 'revise').flatMap((x) => x.props.fields.map((f) => f.id)),
  })) (p.severity === 'error' ? err : warn)(p.code, p.message, { ...(p.field && { field: p.field }), ...(p.field && { node: nodes.find((x) => x.kind === 'start')?.id }) })

  if (g.tables.filter((t) => t.role !== 'branch').length + Object.keys(plan.branches).length > 9) err('table-count', 'Tối đa 9 bảng quy tắc, kể cả bảng quy tắc tự tạo cho các bước chia trường hợp nhiều điều kiện: hãy gộp bớt bảng')

  const fieldIds = new Set(nodes.flatMap((n) => (n.props as { fields?: CanvasField[] }).fields ?? []).map((f) => f.id))
  for (const n of nodes.filter((x) => HUMAN.has(x.kind))) {
    if (lookupNames.includes(n.id) || fieldIds.has(n.id) || lookupNames.some((l) => n.id.startsWith(`${l}_`))) err('id-collision', `Bước "${nameOf(n)}" có mã nội bộ trùng với một dữ liệu khác: hãy dùng gợi ý sửa để đổi`, { node: n.id })
  }

  for (const t of of('revise')) {
    const e = edges.find((x) => {
      const src = byId.get(x.source)
      if (x.target !== t.id || !src) return false
      const row = src.kind === 'branch' ? src.props.rows.find((r) => r.id === x.port) : null
      const viaRow = row && row.when.length === 1 && condEq(row.when[0], { var: 'decision', op: '==', value: 'bo-sung', ref: undefined })
      return !(src.kind === 'approval' && x.port === 'bo-sung') && !viaRow
    })
    if (e) add('warning', 'revise-entry', `Bước "${nameOf(t)}" nên được nối từ đường "Yêu cầu bổ sung" của bước duyệt, nhưng đang nối từ đường khác: hãy nối lại`, { node: t.id, edge: e.id })
  }

  if (start) {
    // A paper is issued and a department's data changed only once the last approval on the way approved.
    const guarded = nodes.filter((n) => ISSUE.has(n.kind) || n.kind === 'write')
    const wrong = unapprovedWays(start.id, waysFrom, guarded.map((n) => n.id))
    for (const n of guarded) {
      const code = n.kind === 'write' ? 'write-path' : 'issue-path'
      const place = `Bước "${nameOf(n)}" phải nằm sau bước duyệt và chỉ dẫn tới kết quả được duyệt`
      const ways = wrong.get(n.id) ?? []
      for (const { passed, path } of ways) err(code, passed ? unapprovedText(passed, n.id, (id) => nameOf(byId.get(id)!))
        : n.kind === 'write' ? place : `Có đường tới bước "${kindTitle(lc, 'issue')}" mà không qua bước duyệt nào: hãy thêm một bước duyệt ở trước`, { node: n.id, path })
      // A write block also leads only to "Được duyệt" (spec luồng ghi §4).
      if (n.kind === 'write' && !ways.length && endsFrom(n.id).some((e) => e.props.outcome !== 'approved')) err(code, place, { node: n.id })
      // The start's own fields have their own finding (staff-field-start).
      const used = n.kind === 'write' ? writeUses([n.props.key.from, ...n.props.fields.map((f) => f.from)].filter((v) => v !== null), g.lookups) : null // a paper may print any value
      const fieldsOf = (id: string): string[] => { const x = byId.get(id)!; return x.kind === 'staff' || x.kind === 'revise' ? x.props.fields.map((f) => f.id) : [] }
      for (const r of rewrites(nodes.map((x) => x.id), waysFrom, fieldsOf, n.id)) if (!used || used.has(r.field)) {
        const field = (byId.get(r.step) as StaffNode).props.fields.find((f) => f.id === r.field)!
        warn('approved-change', rewriteText(r, fieldName(field), n.id, (id) => nameOf(byId.get(id)!)), { node: r.step, field: r.field })
      }
    }
  }

  for (const n of nodes) {
    if (!['approval', 'approvalTask', 'staff'].includes(n.kind)) continue
    if ((n as ApprovalNode | ApprovalTaskNode | StaffNode).props.groupFrom === null && !(n as ApprovalNode | ApprovalTaskNode | StaffNode).props.groups?.length) err('approval-group-missing', `Bước "${nameOf(n)}" chưa chọn ai xử lý nên ${word('hoSo')} tới đây sẽ không ai nhận: hãy chọn một nhóm`, { node: n.id })
    if ((n as ApprovalNode | ApprovalTaskNode | StaffNode).props.groupFrom !== null && (n as ApprovalNode | ApprovalTaskNode | StaffNode).props.groups?.length) err('approval-group-both', `Bước "${nameOf(n)}" chọn cả nhóm cố định lẫn nhóm theo dữ liệu: hãy chọn một`, { node: n.id })
  }
  const tables = new Map(g.tables.map((t) => [t.key, t]))
  for (const n of of('rule')) {
    const t = tables.get(n.props.table)
    if (!t || t.role === 'branch') err('rule-table', `Bảng quy tắc của bước "${nameOf(n)}" không còn: hãy chọn bảng khác hoặc xoá bước này`, { node: n.id, ...(n.props.table ? { table: n.props.table } : {}) })
  }
  // A plugin block against the enabled manifests (ctx.plugins: topic → manifest). Draft saves; the codes below block deploy.
  const installed = [...(ctx?.plugins ?? new Map<string, PluginManifest>()).values()]
  const formFields = [...startFields, ...of('staff').flatMap((n) => n.props.fields)]
  const asLong = (f: CanvasField): boolean => f.type === 'long'
  for (const n of of('plugin')) {
    const { plugin: id, major, config, inputs } = n.props
    const pkg = ctx?.plugins?.get(`plugin.${id}.v${major}`)
    const m = resolveOperation(pkg, n.props)
    const at = { node: n.id }
    if (!m) {
      const other = installed.find((x) => x.id === id)
      if (pkg) err('plugin-operation', `Bước "${nameOf(n)}" dùng thao tác hoặc phiên bản không có trong tiện ích đã cài. Chọn lại thao tác.`, at)
      else if (other) err('plugin-major', `Bước "${nameOf(n)}" dùng tiện ích "${id}" bản ${major}, nhưng hệ thống đang cài bản ${Number(other.version.split('.')[0])}: hãy thay khối này bằng khối của bản đang cài`, at)
      else err('plugin-missing', `Bước "${nameOf(n)}" dùng tiện ích "${id}" chưa được cài hoặc đã bị tắt: bản nháp vẫn lưu được nhưng chưa đưa vào sử dụng được`, at)
      continue
    }
    if (pkg?.schema === 2 && (n.parts.ports?.length !== m.ports.length || !m.ports.every((port) => n.parts.ports?.includes(port.id)))) {
      err('plugin-ports', `Kết quả của bước "${nameOf(n)}" không khớp với thao tác đã chọn: hãy chọn lại thao tác`, at)
    }
    for (const r of m.reads) {
      const f = formFields.find((x) => x.id === inputs[r.id])
      if (!Object.hasOwn(inputs, r.id)) err('plugin-input', `Bước "${nameOf(n)}" chưa chọn dữ liệu gửi đi cho "${r.label}"`, { ...at, input: r.id })
      else if (f && DEVICE_KINDS.includes(f.type as DeviceKind)) err('plugin-input-device', `Dữ liệu "${r.label}" của bước "${nameOf(n)}" không được lấy từ mục ảnh, chữ ký, vị trí hay mã quét "${fieldName(f)}": hãy chọn mục khác`, { ...at, input: r.id })
      else if (!f) err('plugin-input', `Dữ liệu "${r.label}" của bước "${nameOf(n)}" đang lấy từ một mục không còn trong biểu mẫu: hãy chọn lại`, { ...at, input: r.id })
      else if (asLong(f) !== (r.type === 'long') || f.type === 'file') err('plugin-input', `Dữ liệu "${r.label}" của bước "${nameOf(n)}" cần kiểu ${r.type === 'long' ? 'số' : 'chữ'} nhưng mục "${fieldName(f)}" khác kiểu: hãy chọn mục khác`, { ...at, input: r.id })
    }
    for (const k of Object.keys(inputs)) if (!m.reads.some((r) => r.id === k)) err('plugin-input', `Bước "${nameOf(n)}" gửi một dữ liệu "${k}" mà tiện ích không đọc`, { ...at, input: k })
    for (const c of m.config) {
      const v = Object.hasOwn(config, c.id) ? config[c.id] : undefined
      const none = v === undefined || v === ''
      const ok = c.type === 'long' ? Number.isSafeInteger(v) : c.type === 'enum' ? c.options!.some((o) => o.value === v) : typeof v === 'string'
      if (none ? c.required === true : !ok) err('plugin-config', `Thiết lập "${c.label}" của bước "${nameOf(n)}" ${none ? 'còn trống: hãy điền' : 'chưa đúng: hãy chọn lại'}`, { ...at, config: c.id })
    }
    for (const k of Object.keys(config)) if (!m.config.some((c) => c.id === k)) err('plugin-config', `Bước "${nameOf(n)}" có thiết lập "${k}" mà tiện ích không có`, { ...at, config: k })
  }
  for (const u of g.imports?.unresolved ?? []) if (u.mappedTo === null) err('unresolved', u.kind === 'group' ? `Nhóm duyệt "${u.value}" của gói đã nạp chưa có trong ${word('donVi')} này: hãy chọn nhóm thay thế`
    : `${kindText(u.kind)} "${u.value}" của gói đã nạp chưa có trong ${word('donVi')} này: hãy chọn ${kindText(u.kind).toLowerCase()} thay thế`, { entryId: u.id })
  return out
}

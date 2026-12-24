// SPDX-License-Identifier: Apache-2.0
import { resolveOperation } from '../plugins/operations.ts'
// The flow rules of the graph checks (spec §6.2, §6.3) and the data map (§6.5): must-analyses over the edges, solved
// to a fixpoint, with witness paths for what may be undefined or stale.
import { portsOf, HUMAN, ISSUE, effectiveExceptionNote, hiddenPlan, isReading, sortCanonical } from './model.ts'
import { labelCtx, tableLabel } from './structure.ts'
import { hasCatchAll } from './output-values.ts'
import { HEAD } from './sentences.ts'
import { bienSinhRa } from '../workflow/cong-khai.ts'
import { labelsOf, nodeLabel, kindTitle, sourceLabel } from './labels.ts'
import { mayStayEmpty } from './lookup-key.ts'
import type {
  ApprovalNode,
  ApprovalTaskNode,
  BranchNode,
  CanvasCheckCtx,
  CanvasCondition,
  CanvasDataMap,
  CanvasEdge,
  CanvasFinding,
  CanvasGraph,
  CanvasLookup,
  CanvasNode,
  CanvasSources,
  CanvasTable,
  PluginNode,
  ReviseNode,
  RuleNode,
  StaffNode,
  StartNode,
  WriteNode,
} from './types.ts'

const APPROVALS = new Set(['approval', 'approvalTask'])
const REVISE_GEN = ['revisionHistory', 'supplementChanges', 'decision', 'exceptionNote', 'aiVerdict', 'aiReview', 'ruleReasons',
  'issueError', 'workerError', 'ruleOk']
const CODES = ['undefined-var', 'table-no-otherwise', 'stale-screening', 'stale-check', 'issue-stale-note', 'no-recheck', 'group-may-be-empty', 'not-found-unhandled', 'read-missing', 'read-later']
// Freshness facts share the variable lattice; '#' never appears in a variable name.
const R = '#R', F = '#F', L = '#L', LK = '#LK', RK = '#RK', G = (l: string): string => `#G:${l}`

// Where nothing is screened, what makes a step up to date again: each lookup and each rule table the case had passed.
const again = (n: CanvasNode): string | null => (n.kind === 'lookup' ? '#A:' : n.kind === 'rule' ? `#A:${n.props.table}` : null)
const rechecks = (g: CanvasGraph): string[] => (g.nodes.some((n) => n.kind === 'screening') ? [] : [...new Set(g.nodes.flatMap((n) => again(n) ?? []))])

const reasonsOf = (graph: CanvasGraph): CanvasTable | null => graph.tables.find((t) => t.role === 'reasons') ?? null
const startOf = (graph: CanvasGraph): StartNode | undefined => graph.nodes.find((n): n is StartNode => n.kind === 'start')
const tableOf = (graph: CanvasGraph, node: RuleNode): CanvasTable | undefined => graph.tables.find((t) => t.key === node.props.table)
const lookupGen = (l: CanvasLookup, sources: CanvasSources): string[] => [`${l.name}_found`, ...Object.keys(sources[l.view]?.cot ?? {}).map((c) => `${l.name}_${c}`)]
const isFound = (c: CanvasCondition, l: string, value: boolean): boolean => c.var === `${l}_found` && c.op === '==' && c.value === value
// The lookup whose source column `v` is (`<l>_<c>`, c a column of the source, not `found`); the longest name wins.
const columnLookup = (graph: CanvasGraph, v: string, sources: CanvasSources): CanvasLookup | undefined => graph.lookups
  .filter((l) => v.startsWith(`${l.name}_`) && Object.hasOwn(sources[l.view]?.cot ?? {}, v.slice(l.name.length + 1)))
  .sort((a, b) => b.name.length - a.name.length)[0]

// The head of the sender's own unit: no row found means the sender is in no unit.
const ofUnit = (l: CanvasLookup, v: string): boolean => l.from === 'initiator' && HEAD.test(v.slice(l.name.length + 1))

export function genOf(graph: CanvasGraph, node: CanvasNode, port: string, ctx?: CanvasCheckCtx): Set<string> {
  const gen = new Set<string>()
  if (port === 'timer') return gen
  const add = (...vars: string[]): void => { for (const v of vars) gen.add(v) }
  const { props } = node
  switch (node.kind) {
    case 'start': {
      add('initiator', ...(props as StartNode['props']).fields.filter((f) => f.required).map((f) => f.id), 'quanLyNhom')
      const fields = (props as StartNode['props']).fields
      // A blank optional personal field is skipped by the intake, so only required ones always have their derived variables.
      add(...bienSinhRa(Object.fromEntries(fields.filter((f) => f.personal && f.required).map((f) => [f.id, f.personal!])), graph.nodes.some((n) => n.kind === 'staff' && n.props.dispatch === true)).map((v) => v.name))
      if (graph.process.description) add('moTa')
      if (graph.process.department) add('phongBan')
      for (const l of graph.lookups) add(`lookup_${l.order}_${l.name}`)
      if (reasonsOf(graph)) add('screeningRule')
      const { document: doc, screening: s } = graph
      if (doc) add('documentTemplate', ...(doc.ledger ? ['ledgerAmount', 'ledgerUnit'] : []))
      if (s) {
        add('screeningCriteria')
        if (s.normal.length) add('screeningNormal')
        if (s.fields.length) add('screeningFields')
        if (s.context.length) add('screeningContext')
        if (s.attachment) add('screeningAttachment')
      }
      break
    }
    case 'lookup':
      for (const l of graph.lookups) add(...lookupGen(l, ctx?.sources ?? {}))
      break
    case 'rule': {
      const t = tableOf(graph, node)
      if (t?.hit === 'COLLECT') add(t.key)
      else if (t && hasCatchAll(t)) add(...t.outputs.map((o) => o.name))
      break
    }
    case 'branch': {
      const entry = hiddenPlan(graph).branches[node.id]
      if (entry) add(entry.output, ...(entry.reason ? ['lyDoChuyenCap'] : []))
      break
    }
    case 'approval': case 'approvalTask':
      add('decision', 'comment', 'lastApprover', 'lastApproverGroup', 'approvalTrail', 'approvers', `${node.id}_by`)
      if (effectiveExceptionNote(graph, node.id)) add('exceptionNote')
      if (port === 'bo-sung') add('supplementBefore')
      break
    case 'staff':
      add(...(props as StaffNode['props']).fields.filter((f) => f.required).map((f) => f.id), `${node.id}_by`)
      break
    case 'revise':
      add(...(props as ReviseNode['props']).fields.map((f) => f.id), `${node.id}_by`, ...REVISE_GEN)
      break
    case 'screening':
      add('ruleOk', 'ruleReasons', 'aiVerdict', 'aiReview')
      break
    case 'issue':
      if (port === 'issued') add('issued', 'documentId')
      else if (port === 'failed') add('issued', 'issueError')
      break
    case 'issueTask':
      add('issued')
      break
    case 'plugin':
      add(`pl_${node.id}_port`, ...(resolveOperation(ctx?.plugins?.get(`plugin.${node.props.plugin}.v${node.props.major}`), node.props)?.writes ?? []).map((w) => `pl_${node.id}_${w.id}`))
      break
  }
  return gen
}

export function usesOf(graph: CanvasGraph, node: CanvasNode, ctx?: CanvasCheckCtx): { var: string; optionalOk: boolean }[] {
  const uses = new Map<string, boolean>()
  const use = (v: string | null | undefined, optionalOk = false): void => { if (typeof v === 'string' && v && !uses.has(v)) uses.set(v, optionalOk) }
  const reasons = reasonsOf(graph)
  const { props } = node
  switch (node.kind) {
    case 'branch':
      for (const r of (props as BranchNode['props']).rows) for (const c of r.when) { use(c.var); use(c.ref) }
      break
    case 'rule':
      for (const i of tableOf(graph, node)?.inputs ?? []) use(i.var)
      break
    case 'lookup':
      for (const l of graph.lookups) use(l.from)
      break
    case 'approval': case 'approvalTask': case 'staff':
      use((props as ApprovalNode['props'] | StaffNode['props']).groupFrom)
      break
    case 'screening':
      for (const f of graph.screening?.fields ?? []) use(f, true)
      for (const l of graph.screening?.context ?? []) use(`${l}_found`)
      use(reasons?.key)
      break
    case 'write':
      use((props as WriteNode['props']).key.from)
      // A new row may leave a column empty; an edit with no value would clear the department's.
      for (const f of (props as WriteNode['props']).fields) use(f.from, (props as WriteNode['props']).op === 'them')
      break
    case 'plugin':
      for (const v of Object.values((props as PluginNode['props']).inputs)) use(v)
      break
    case 'issue': case 'issueTask':
      use(reasons?.key)
      use('lastApprover')
      use(graph.document?.ledger?.amount)
      use(graph.document?.ledger?.unit)
      break
  }
  return [...uses].map(([v, optionalOk]) => ({ var: v, optionalOk }))
}

// Greatest fixpoint of IN(n) = ∩ transfer(IN(source), source, port) over incoming edges. An unreached node has no
// entry, which stands for ⊤. Transfers only remove facts as their input shrinks, so the worklist terminates.
function solve(g: CanvasGraph, transfer: (IN: Set<string>, node: CanvasNode, port: string) => Set<string>): Map<string, Set<string>> {
  const start = startOf(g)
  const IN = new Map<string, Set<string>>()
  if (!start) return IN
  const byId = new Map(g.nodes.map((n) => [n.id, n]))
  IN.set(start.id, new Set())
  const queue = [start.id]
  while (queue.length) {
    const id = queue.shift()!
    for (const e of g.edges) {
      if (e.source !== id || e.target === start.id || !byId.has(e.target)) continue
      const out = transfer(IN.get(id)!, byId.get(id)!, e.port)
      const cur = IN.get(e.target)
      const next = cur ? new Set([...cur].filter((x) => out.has(x))) : out
      if (cur && next.size === cur.size) continue
      IN.set(e.target, next)
      if (!queue.includes(e.target)) queue.push(e.target)
    }
  }
  return IN
}

// Shortest path from any of `from` to `to` over the edges `follow` allows; node ids, the source first.
function witness(g: CanvasGraph, from: string[], to: string, follow: (e: CanvasEdge) => boolean): string[] | null {
  const parent = new Map<string, string | null>(from.map((id) => [id, null]))
  const queue = [...from]
  while (queue.length) {
    const id = queue.shift()!
    for (const e of g.edges) {
      if (e.source !== id || !follow(e)) continue
      if (e.target === to) {
        const path = [to]
        for (let at: string | null = id; at !== null; at = parent.get(at)!) path.unshift(at)
        return path
      }
      if (parent.has(e.target)) continue
      parent.set(e.target, id)
      queue.push(e.target)
    }
  }
  return null
}

function freshness(g: CanvasGraph): (IN: Set<string>, n: CanvasNode, port: string) => Set<string> {
  const reasons = reasonsOf(g)
  const notes = new Map(g.nodes.filter((n) => APPROVALS.has(n.kind)).map((n) => [n.id, effectiveExceptionNote(g, n.id)]))
  const all = rechecks(g)
  const passed = new Map(g.nodes.filter((n) => n.kind === 'revise').map((n) => { const before = ancestors(g, n.id); return [n.id, g.nodes.flatMap((x) => (before.has(x.id) ? again(x) ?? [] : []))] }))
  return (IN, n, port) => {
    const s = new Set(IN)
    const set = (k: string, v: boolean): void => { if (v) s.add(k); else s.delete(k) }
    if (n.kind === 'start') return new Set([R, F, ...all])
    if (n.kind === 'revise') { set(R, false); set(F, false); for (const k of passed.get(n.id)!) set(k, false) }
    if (all.length && again(n)) set(again(n)!, true)
    if (n.kind === 'rule' && reasons && n.props.table === reasons.key) { set(R, true); set(RK, true) }
    if (n.kind === 'screening') set(F, reasons ? IN.has(R) : true)
    if (HUMAN.has(n.kind)) set(L, port !== 'timer' && notes.get(n.id) === true)
    if (APPROVALS.has(n.kind)) { set(LK, false); set(RK, false) }
    if (n.kind === 'lookup') { set(LK, true); for (const l of g.lookups) set(G(l.name), false) }
    if (n.kind === 'branch') {
      const { rows } = n.props
      const row = rows.find((r) => r.id === port)
      for (const l of g.lookups) {
        if (row?.when.some((c) => isFound(c, l.name, true))) set(G(l.name), true)
        if (port === 'otherwise' && rows.length === 1 && rows[0].when.length === 1 && isFound(rows[0].when[0], l.name, false)) set(G(l.name), true)
      }
    }
    return s
  }
}

function handlesNotFound(g: CanvasGraph, node: CanvasNode, l: string): boolean {
  if (node.kind === 'branch') return node.props.rows.some((r) => r.when.some((c) => isFound(c, l, false)))
  if (node.kind !== 'rule') return false
  const t = tableOf(g, node)
  const i = t?.inputs.findIndex((x) => x.var === `${l}_found`) ?? -1
  return i >= 0 && t!.rows.some((r) => r.cells[i]?.trim() === '== false')
}

function ancestors(g: CanvasGraph, id: string): Set<string> {
  const seen = new Set<string>()
  const queue = [id]
  while (queue.length) {
    const at = queue.shift()!
    for (const e of g.edges) if (e.target === at && !seen.has(e.source)) { seen.add(e.source); queue.push(e.source) }
  }
  return seen
}

// The reads of a step that name nothing: `missing` is in no step at all, `later` only in steps the case has not passed.
// A field on one of two branches that meet again counts as passed, and so does an optional one: seeing a blank does no harm.
export function badReads(g: CanvasGraph, node: CanvasNode, ctx?: CanvasCheckCtx): { missing: string[]; later: string[] } {
  const out = { missing: [] as string[], later: [] as string[] }
  if (!isReading(node) || !node.props.reads?.length) return out
  const before = ancestors(g, node.id)
  const wired = g.nodes.some((n) => n.kind === 'start' && before.has(n.id)) // an unconnected step has its own finding
  const writes = new Map(g.nodes.map((n) => [n.id, new Set([...((n.props as { fields?: { id: string }[] }).fields ?? []).map((f) => f.id), ...portsOf(n).flatMap((p) => [...genOf(g, n, p, ctx)])])]))
  for (const id of node.props.reads) {
    // The variables every approval form shares open nothing; what earlier approvals said is approvalTrail.
    if (['decision', 'comment', 'exceptionNote'].includes(id)) { out.missing.push(id); continue }
    // Columns of a source that is not here yet cannot be judged; the lookup has its own finding.
    if (g.lookups.some((l) => id.startsWith(`${l.name}_`) && !ctx?.sources?.[l.view])) continue
    const from = g.nodes.filter((n) => writes.get(n.id)!.has(id))
    if (!from.length) out.missing.push(id)
    else if (wired && !from.some((n) => (n.id === node.id && id !== 'approvalTrail') || before.has(n.id))) out.later.push(id)
  }
  return out
}

export function flowFindings(graph: CanvasGraph, ctx?: CanvasCheckCtx): CanvasFinding[] {
  const g = sortCanonical(graph)
  const sources = ctx?.sources ?? {}
  const byId = new Map(g.nodes.map((n) => [n.id, n]))
  const at = new Map(g.nodes.map((n, i) => [n.id, i]))
  const start = startOf(g)
  const reasons = reasonsOf(g)
  const findings: CanvasFinding[] = []
  const report = (severity: 'error' | 'warning', code: string, node: CanvasNode, message: string, extra: Partial<CanvasFinding> = {}): number => findings.push({ severity, code, message, node: node.id, ...extra })
  const lc = labelCtx(ctx)
  const label = labelsOf(g, lc)
  const nameOf = (n: CanvasNode): string => nodeLabel(g, lc, n.id)

  const defined = solve(g, (IN, n, port) => new Set([...IN, ...genOf(g, n, port, ctx)]))
  const noOtherwise = new Set<string>()
  const optional = new Set((start?.props.fields ?? []).map((f) => f.id))
  for (const n of g.nodes) {
    const IN = defined.get(n.id)
    if (!IN) continue
    const missing = new Set<string>()
    if (n.kind === 'lookup') {
      const known = new Set(IN)
      for (const l of g.lookups) {
        if (typeof l.from === 'string' && l.from && !known.has(l.from) && !(mayStayEmpty(l.column) && optional.has(l.from))) missing.add(l.from)
        for (const v of lookupGen(l, sources)) known.add(v)
      }
    } else {
      for (const u of usesOf(g, n, ctx)) if (!IN.has(u.var) && !(u.optionalOk && optional.has(u.var))) missing.add(u.var)
    }
    for (const v of missing) {
      // A value table that can fall through without a "Còn lại" row: say that, not just that the output is missing.
      const t = g.tables.find((x) => x.role === 'value' && x.hit !== 'COLLECT' && !hasCatchAll(x) && x.outputs.some((o) => o.name === v) && g.nodes.some((r) => r.kind === 'rule' && r.props.table === x.key))
      if (t) {
        if (!noOtherwise.has(`${t.key}:${v}`)) {
          noOtherwise.add(`${t.key}:${v}`)
          report('error', 'table-no-otherwise', n, `Bảng "${tableLabel(t)}" chưa có dòng Còn lại: ${lc.words.t('hoSo')} không khớp quy tắc nào sẽ không có "${label(v)}".`, { var: v, table: t.key })
        }
        continue
      }
      const path = witness(g, [start!.id], n.id, (e) => byId.has(e.source) && !genOf(g, byId.get(e.source)!, e.port, ctx).has(v))
      report('error', 'undefined-var', n, `"${label(v)}" có thể chưa có giá trị khi tới bước "${nameOf(n)}"`, { var: v, ...(path ? { path } : {}) })
    }
  }

  const screened = g.nodes.some((n) => n.kind === 'screening')
  const checks = rechecks(g)
  const transfer = freshness(g)
  const fresh = solve(g, transfer)
  const revises = g.nodes.filter((n) => n.kind === 'revise' && fresh.has(n.id)).map((n) => n.id)
  const staleEdge = (e: CanvasEdge, fact = F): boolean => byId.has(e.source) && fresh.has(e.source) && !transfer(fresh.get(e.source)!, byId.get(e.source)!, e.port).has(fact)
  for (const n of g.nodes) {
    const IN = fresh.get(n.id)
    if (!IN) continue
    const isIssue = ISSUE.has(n.kind)
    const old = APPROVALS.has(n.kind) || isIssue ? checks.filter((k) => !IN.has(k)) : []
    if (old.length) {
      const path = witness(g, revises, n.id, (e) => staleEdge(e, old[0]))
      const todo = [old.includes('#A:') && 'tra dữ liệu', old.some((k) => k !== '#A:') && 'kiểm tra quy tắc'].filter(Boolean).join(' rồi ')
      report('error', 'stale-check', n, `Sau bước "${kindTitle(lc, 'revise')}", ${lc.words.t('hoSo')} tới "${nameOf(n)}" với kết quả cũ: hãy nối về bước ${todo}`, path ? { path } : {})
    }
    if (screened && (APPROVALS.has(n.kind) || isIssue) && !IN.has(F)) {
      // A screening reached with a stale rule leaves no screening-free path, so fall back to any stale edges.
      const path = witness(g, revises, n.id, (e) => byId.get(e.source)?.kind !== 'screening')
        ?? witness(g, revises, n.id, (e) => staleEdge(e))
      report('error', 'stale-screening', n, `Sau bước "${kindTitle(lc, 'revise')}", ${lc.words.t('hoSo')} tới "${nameOf(n)}" mà chưa được kiểm tra lại: hãy nối về bước tra dữ liệu hoặc bước kiểm tra đầu tiên`,
        path ? { path } : {})
    }
    if (isIssue && !IN.has(L)) report('error', 'issue-stale-note', n, `Bước duyệt cuối cùng trước "${nameOf(n)}" phải có ô "Ghi lý do khi duyệt ngoại lệ": hãy bật ô này ở bước duyệt đó`)
    if (isIssue && ((g.lookups.length && !IN.has(LK)) || (reasons && !IN.has(RK)))) {
      report('warning', 'no-recheck', n, `Dữ liệu có thể đã đổi trong lúc chờ duyệt mà không được kiểm tra lại trước "${nameOf(n)}": hãy thêm bước tra dữ liệu và quy tắc ngay trước bước này`)
    }
    const from = (APPROVALS.has(n.kind) || n.kind === 'staff') && typeof (n as ApprovalNode | ApprovalTaskNode | StaffNode).props.groupFrom === 'string' ? columnLookup(g, (n as ApprovalNode | ApprovalTaskNode | StaffNode).props.groupFrom!, sources) : null
    if (from && !IN.has(G(from.name))) {
      report('warning', 'group-may-be-empty', n, `${ofUnit(from, (n as ApprovalNode).props.groupFrom!) ? `Nếu ${lc.words.t('nguoiGui')} chưa thuộc ${lc.words.t('donVi')} nào` : `Khi không tìm thấy dữ liệu "${sourceLabel(lc, from.view)}"`}, bước "${nameOf(n)}" không có ai nhận việc và ${lc.words.t('hoSo')} dừng lại: hãy chọn một nhóm nhận thay`,
        { var: `${from.name}_found` })
    }
  }

  for (const n of g.nodes) {
    if (!defined.has(n.id)) continue
    if (n.kind !== 'branch' && !(n.kind === 'rule' && reasons && n.props.table === reasons.key)) continue
    const reads = usesOf(g, n, ctx).map((u) => u.var)
    const before = [...ancestors(g, n.id)].filter((id) => id !== n.id && byId.has(id)).map((id) => byId.get(id)!)
    for (const l of g.lookups) {
      if (!reads.some((v) => columnLookup(g, v, sources) === l)) continue
      if (handlesNotFound(g, n, l.name) || before.some((b) => handlesNotFound(g, b, l.name))) continue
      report('warning', 'not-found-unhandled', n, `Khi không tìm thấy dữ liệu "${sourceLabel(lc, l.view)}", ${lc.words.t('hoSo')} vẫn đi tiếp qua bước "${nameOf(n)}" mà không ai được báo: hãy thêm một quy tắc cho trường hợp này`,
        { var: `${l.name}_found` })
    }
  }

  for (const n of g.nodes) {
    const { missing, later } = badReads(g, n, ctx)
    if (missing.length) report('error', 'read-missing', n, `Bước "${nameOf(n)}" cho xem ${missing.length} mục không còn trong ${lc.words.t('quyTrinh')}: hãy chọn lại các mục được xem`)
    for (const v of later) report('error', 'read-later', n, `Bước "${nameOf(n)}" cho xem "${label(v)}", nhưng mục này chưa được nhập trước khi tới bước đó: hãy bỏ mục này khỏi danh sách được xem`, { var: v })
  }

  const rank = (f: CanvasFinding): [number, number, string] => [CODES.indexOf(f.code), at.get(f.node as string)!, f.var ?? '']
  return findings.sort((a, b) => {
    const [x, y] = [rank(a), rank(b)]
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (x[i] as number) < (y[i] as number) ? -1 : 1
    return 0
  })
}

export function dataMapOf(graph: CanvasGraph, ctx?: CanvasCheckCtx): CanvasDataMap {
  const g = sortCanonical(graph)
  const map = new Map<string, { producers: Set<string>; users: Set<string> }>()
  const entry = (v: string): { producers: Set<string>; users: Set<string> } => {
    if (!map.has(v)) map.set(v, { producers: new Set(), users: new Set() })
    return map.get(v)!
  }
  for (const n of g.nodes) {
    for (const port of portsOf(n)) for (const v of genOf(g, n, port, ctx)) entry(v).producers.add(n.id)
    for (const u of usesOf(g, n, ctx)) entry(u.var).users.add(n.id)
  }
  const sources = ctx?.sources ?? {}
  const out: CanvasDataMap = {}
  for (const v of [...map.keys()].sort()) {
    const l = columnLookup(g, v, sources)
    out[v] = { producers: [...map.get(v)!.producers], users: [...map.get(v)!.users], personal: Boolean(l) && sources[l!.view]?.ca_nhan !== false }
  }
  return out
}

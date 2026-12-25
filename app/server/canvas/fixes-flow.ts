// SPDX-License-Identifier: Apache-2.0
// Quick fixes for the flow-check findings (spec §10.1, plan Decisions 4–5): graph surgery on witness paths. Each
// returns { label, ops } or null; withFix adds the id. Ops are plain §10.1 ops against the same graph.
import { PREFIX, HUMAN, ISSUE, nextId, partId, usedIds, isSimpleRow, effectiveExceptionNote, sortCanonical } from './model.ts'
import { labelCtx } from './structure.ts'
import { nodeLabel, sourceLabel } from './labels.ts'
import { casesOf, splitName } from './sentences.ts'
import type { FixHelpers, FixResult } from './fixes.ts'
import type {
  ApprovalNode,
  ApprovalTaskNode,
  CanvasCheckCtx,
  CanvasEdge,
  CanvasField,
  CanvasFinding,
  CanvasFixOp,
  CanvasGraph,
  CanvasNode,
  CanvasOutputValue,
  CanvasPoint,
  CanvasTable,
  StartNode,
} from './types.ts'

type FlowFixFn = (f: CanvasFinding, g: CanvasGraph, ctx: CanvasCheckCtx | undefined, helpers: FixHelpers, used: Set<string>) => FixResult

const APPROVALS = new Set(['approval', 'approvalTask'])
const reasonsOf = (g: CanvasGraph): CanvasTable | null => g.tables.find((t) => t.role === 'reasons') ?? null
const byIdOf = (g: CanvasGraph): Map<string, CanvasNode> => new Map(g.nodes.map((n) => [n.id, n]))
// A step's name for a message or a new block's name: its own, else its kind's title. Never its id.
const nameOf = (g: CanvasGraph, ctx: CanvasCheckCtx | undefined, n: CanvasNode): string => nodeLabel(g, labelCtx(ctx), n.id)
// Not fixes.ts `edgeTo` (always a fresh id, empty label) or `hop` (local to insertOps): these fixes keep old ids and labels.
const addEdge = (id: string, source: string, port: string, target: string, label = ''): CanvasFixOp => ({ op: 'addEdge', edge: { id, source, port, target, label } })
const isReasonsRule = (g: CanvasGraph, n: CanvasNode): boolean => n.kind === 'rule' && n.props.table === reasonsOf(g)?.key
const toward = (from: CanvasPoint, to: CanvasPoint, f: number): CanvasPoint => ({ x: Math.round(from.x + (to.x - from.x) * f), y: Math.round(from.y + (to.y - from.y) * f) })

// Greatest fixpoint of one must-fact: IN(start) = false, IN(n) = AND of transfer(IN(source), source, port) over the
// incoming edges of reached sources. Returns { IN, out(edge) }. The transfers passed here copy flow.ts
// `freshness` (L, LK, RK), since those findings carry no witness path: change them together.
function mustFact(g: CanvasGraph, transfer: (v: boolean, n: CanvasNode, port: string) => boolean): { IN: Map<string, boolean>; out: (e: CanvasEdge) => boolean } {
  const byId = byIdOf(g)
  const start = g.nodes.find((n) => n.kind === 'start')
  const IN = new Map<string, boolean>()
  const out = (e: CanvasEdge): boolean => transfer(IN.get(e.source)!, byId.get(e.source)!, e.port)
  if (!start) return { IN, out }
  IN.set(start.id, false)
  const queue = [start.id]
  while (queue.length) {
    const id = queue.shift()!
    for (const e of g.edges) {
      if (e.source !== id || e.target === start.id || !byId.has(e.target)) continue
      const v = out(e)
      const cur = IN.get(e.target)
      if (cur !== undefined && (cur === false || v === true)) continue
      IN.set(e.target, v)
      if (!queue.includes(e.target)) queue.push(e.target)
    }
  }
  return { IN, out }
}

// The first path start -> target in BFS over edge order, as node ids.
function pathTo(g: CanvasGraph, from: string, to: string): string[] | null {
  const parent = new Map<string, string | null>([[from, null]])
  const queue = [from]
  while (queue.length) {
    const id = queue.shift()!
    if (id === to) {
      const path: string[] = []
      for (let at: string | null = id; at !== null; at = parent.get(at)!) path.unshift(at)
      return path
    }
    for (const e of g.edges) if (e.source === id && !parent.has(e.target)) { parent.set(e.target, id); queue.push(e.target) }
  }
  return null
}

// Same as flow.ts `ancestors`, which is not exported.
const reachesBack = (g: CanvasGraph, id: string): Set<string> => {
  const seen = new Set<string>()
  const queue = [id]
  while (queue.length) {
    const at = queue.shift()!
    for (const e of g.edges) if (e.target === at && !seen.has(e.source)) { seen.add(e.source); queue.push(e.source) }
  }
  return seen
}

function undefinedVar(f: CanvasFinding, g: CanvasGraph, ctx: CanvasCheckCtx | undefined, { insertOps, newBlock }: FixHelpers, used: Set<string>): FixResult {
  const start = g.nodes.find((n): n is StartNode => n.kind === 'start')
  const field = start?.props.fields.find((x) => x.id === f.var)
  if (field && !field.required) {
    return { label: 'Đặt mục thành bắt buộc', ops: [{ op: 'setProps', id: start!.id, path: 'props.fields', value: start!.props.fields.map((x) => (x === field ? { ...x, required: true } : x)) }] }
  }
  const path = f.path
  if (!Array.isArray(path) || path.length < 2) return null
  const lastEdge = g.edges.find((e) => e.source === path.at(-2) && e.target === path.at(-1))
  if (!lastEdge) return null
  const sources = ctx?.sources ?? {}
  const isLookupVar = g.lookups.some((l) => f.var === `${l.name}_found`
    || (f.var!.startsWith(`${l.name}_`) && Object.hasOwn(sources[l.view]?.cot ?? {}, f.var!.slice(l.name.length + 1))))
  if (isLookupVar) return { label: 'Chèn bước Tra dữ liệu ở đây', ops: insertOps(g, used, lastEdge, [newBlock(g, used, 'lookup', { x: 0, y: 0 })]) }
  const reasons = reasonsOf(g)
  const node = g.nodes.find((n) => n.id === f.node)
  if (reasons && node?.kind === 'screening' && f.var === reasons.key) {
    return { label: 'Thêm bước quy tắc trước bước nhận xét', ops: insertOps(g, used, lastEdge, [newBlock(g, used, 'rule', { x: 0, y: 0 }, { table: reasons.key })]) }
  }
  return null
}

// Decision 5: the Revise's way out loops back to the recheck entry. With a reasons table, the Screening is fresh only
// after a reasons Rule, so without one between the entry and the Screening the loop would not clear the finding.
function staleScreening(f: CanvasFinding, g: CanvasGraph): FixResult {
  const byId = byIdOf(g)
  const revise = byId.get(f.path?.[0] as string)
  const start = g.nodes.find((n) => n.kind === 'start')
  const screen = g.nodes.find((n) => n.kind === 'screening')
  if (revise?.kind !== 'revise' || !start || !screen) return null
  const outEdge = g.edges.find((e) => e.source === revise.id && e.port === 'out')
  const path = (pathTo(g, start.id, screen.id) ?? []).map((id) => byId.get(id)!)
  const at = path.findIndex((n) => n.kind === 'lookup' || n.kind === 'screening' || isReasonsRule(g, n))
  const entry = path[at]
  if (!outEdge || !entry || outEdge.target === entry.id) return null
  if (reasonsOf(g) && !path.slice(at).some((n) => isReasonsRule(g, n))) return null
  return { label: 'Chèn bước kiểm tra lại', ops: [{ op: 'removeEdge', id: outEdge.id }, addEdge(outEdge.id, revise.id, 'out', entry.id, outEdge.label)] }
}

// The same where nothing is screened: back to the first lookup or rule on the way to the step.
function staleCheck(f: CanvasFinding, g: CanvasGraph): FixResult {
  const byId = byIdOf(g)
  const revise = byId.get(f.path?.[0] as string)
  const start = g.nodes.find((n) => n.kind === 'start')
  if (revise?.kind !== 'revise' || !start) return null
  const outEdge = g.edges.find((e) => e.source === revise.id && e.port === 'out')
  const entry = (pathTo(g, start.id, f.node as string) ?? []).map((id) => byId.get(id)!).find((n) => n.kind === 'lookup' || n.kind === 'rule')
  if (!outEdge || !entry || outEdge.target === entry.id) return null
  return { label: 'Chèn bước kiểm tra lại', ops: [{ op: 'removeEdge', id: outEdge.id }, addEdge(outEdge.id, revise.id, 'out', entry.id, outEdge.label)] }
}

// The finding has no witness path: walk back from the Issue over the edges that arrive without a fresh note, up to the
// human blocks they leave. Every one must be an approval left by a non-timer port, so the note fixes all of them.
function issueStaleNote(f: CanvasFinding, g: CanvasGraph): FixResult {
  const byId = byIdOf(g)
  const issue = byId.get(f.node as string)
  if (!issue || !ISSUE.has(issue.kind)) return null
  const L = mustFact(g, (v, n, port) => (n.kind === 'start' ? false
    : HUMAN.has(n.kind) ? port !== 'timer' && APPROVALS.has(n.kind) && effectiveExceptionNote(g, n.id) : v))
  const fix = new Set<string>()
  const seen = new Set([issue.id])
  const queue = [issue.id]
  while (queue.length) {
    const at = queue.shift()!
    for (const e of g.edges) {
      if (e.target !== at || !L.IN.has(e.source) || L.out(e)) continue
      const src = byId.get(e.source)!
      if (HUMAN.has(src.kind)) {
        if (!APPROVALS.has(src.kind) || e.port === 'timer') return null
        fix.add(src.id)
      } else if (src.kind === 'start') return null
      else if (!seen.has(src.id)) { seen.add(src.id); queue.push(src.id) }
    }
  }
  if (!fix.size) return null
  return { label: 'Thêm ô ghi lý do duyệt ngoại lệ', ops: [...fix].map((id) => ({ op: 'setProps', id, path: 'props.exceptionNote', value: true })) }
}

// Decision 5, second paragraph: Lookup -> Rule (reasons) on every edge into the Issue that arrives without them.
function noRecheck(f: CanvasFinding, g: CanvasGraph, ctx: CanvasCheckCtx | undefined, { insertOps, newBlock }: FixHelpers, used: Set<string>): FixResult {
  const issue = g.nodes.find((n) => n.id === f.node)
  const reasons = reasonsOf(g)
  if (!issue || !ISSUE.has(issue.kind) || (!g.lookups.length && !reasons)) return null
  const fact = (test: (n: CanvasNode) => boolean) => mustFact(g, (v, n) => (n.kind === 'start' || APPROVALS.has(n.kind) ? false : test(n) ? true : v))
  const LK = fact((n) => n.kind === 'lookup')
  const RK = fact((n) => isReasonsRule(g, n))
  const stale = g.edges.filter((e) => e.target === issue.id && LK.IN.has(e.source)
    && ((g.lookups.length && !LK.out(e)) || (reasons && !RK.out(e))))
  if (!stale.length) return null
  const blocks = (): CanvasNode[] => [
    ...(g.lookups.length ? [newBlock(g, used, 'lookup', { x: 0, y: 0 })] : []),
    ...(reasons ? [newBlock(g, used, 'rule', { x: 0, y: 0 }, { table: reasons.key })] : []),
  ]
  return { label: 'Chèn bước kiểm tra lại', ops: stale.flatMap((e) => insertOps(g, used, e, blocks())) }
}

// The directors stand in where the data names nobody. The offer says so before it is taken: who, for which case, what is added.
const STAND_IN = 'ban-giam-doc'
function groupMayBeEmpty(f: CanvasFinding, g: CanvasGraph, ctx: CanvasCheckCtx | undefined, { newBlock, freshEdge }: FixHelpers, used: Set<string>): FixResult {
  const a = g.nodes.find((n): n is ApprovalNode | ApprovalTaskNode => n.id === f.node && APPROVALS.has(n.kind))
  const l = typeof f.var === 'string' && f.var.endsWith('_found') ? f.var.slice(0, -'_found'.length) : null
  if (!a || !l) return null
  const lc = labelCtx(ctx)
  const taken = new Set(g.nodes.map((n) => n.name))
  const named = <N extends CanvasNode>(n: N, name: string): N => {
    n.name = name
    for (let i = 2; taken.has(n.name); i++) n.name = `${name} ${i}`
    taken.add(n.name)
    return n
  }
  const missing = { var: `${l}_found`, op: '==' as const, value: false }
  const rows = [{ id: 'r1', when: [missing], reason: '' }]
  const branch = named(newBlock(g, used, 'branch', { x: a.position.x - 280, y: a.position.y }, { rows, otherwise: true }), splitName(rows, g, lc))
  const groups = ctx?.roles == null || ctx.roles.includes(STAND_IN) ? [STAND_IN] : null
  const who = groups && (lc.roles?.find((r) => r.ma === STAND_IN)?.ten || 'Ban Giám đốc')

  // The stand-in has approved: where the case then meets an approval of the same group, it goes on past it, unless that step reads
  // more than the stand-in does. A split before it is copied when only some of its cases change, so a case that comes another way
  // keeps its approval. A person's step in between ends the walk: what they enter is new to the group.
  const passed: ApprovalNode[] = [], copies: CanvasNode[] = [], links: CanvasFixOp[] = [], met = new Map<string, string>()
  const again = (n: CanvasNode): n is ApprovalNode => n.kind === 'approval' && n.id !== a.id && !n.props.groupFrom && !!groups && n.props.groups?.length === 1 && n.props.groups[0] === STAND_IN
    && (!a.props.reads || !!n.props.reads?.every((x) => a.props.reads!.includes(x))) && !JSON.stringify(g).includes(`"${n.id}_by"`)
  const past = (id: string): string => {
    if (met.has(id)) return met.get(id)!
    met.set(id, id)
    const n = g.nodes.find((x) => x.id === id)!, out = g.edges.filter((e) => e.source === id)
    const go = (to: string): string => { met.set(id, to); return to }
    if (again(n)) {
      const on = out.find((e) => e.port === 'duyet')
      if (!on) return id
      passed.push(n)
      return go(past(on.target))
    }
    if (n.kind !== 'branch' && n.kind !== 'rule' && n.kind !== 'lookup') return id
    const to = out.map((e) => past(e.target))
    if (to.every((x, i) => x === out[i]!.target)) return id
    if (n.kind === 'branch' && new Set(to).size === 1 && n.props.rows.every((r) => !r.reason)) return go(to[0]!)
    const copy = named(newBlock(g, used, n.kind, { x: n.position.x, y: n.position.y + 160 }, structuredClone(n.props) as object), nodeLabel(g, lc, n.id))
    copies.push(copy)
    out.forEach((e, i) => links.push(addEdge(freshEdge(used), copy.id, e.port, to[i]!, e.label)))
    return go(copy.id)
  }
  met.set(a.id, branch.id) // a way back to A now runs to the split
  const onward = new Map(g.edges.filter((e) => e.source === a.id).map((e) => [e.id, a.kind === 'approval' && e.port === 'duyet' ? past(e.target) : e.target === a.id ? branch.id : e.target]))

  const { decisions, reads } = a.props
  const a2 = named(newBlock(g, used, a.kind, { x: a.position.x, y: a.position.y + 160 }, {
    groups, groupFrom: null, decisions: [...decisions], exceptionNote: a.props.exceptionNote || passed.some((n) => n.props.exceptionNote), confirm: a.props.confirm ?? passed.find((n) => n.props.confirm)?.props.confirm ?? null,
    ...(reads && { reads: [...reads] }),
  }), who ? `${who} duyệt thay` : 'Duyệt thay')
  if (a.timer) a2.timer = { id: partId(a2.id, 'Timer', used), duration: a.timer.duration, edge: null }
  const into = g.edges.filter((e) => e.target === a.id)
  const added = [branch, a2, ...copies], quoted = (list: CanvasNode[]): string => list.map((n) => `“${n.name || nodeLabel(g, lc, n.id)}”`).join(', ')
  const when = casesOf(g, lc)([missing])
  return {
    label: who ? `${who} duyệt thay` : 'Thêm người duyệt thay',
    note: `Khi ${when}, ${who ? `${who} duyệt thay` : 'một nhóm bạn chọn sẽ duyệt thay'}. Các ${lc.words.t('hoSo')} khác vẫn qua bước “${nameOf(g, ctx, a)}”. Sẽ thêm ${added.length} bước: ${quoted(added)}.`
      + (passed.length ? ` Đã duyệt thay thì không phải duyệt lại ở ${quoted(passed)}.` : ''),
    ops: [
      ...added.map((node): CanvasFixOp => ({ op: 'addNode', node })),
      ...into.flatMap((e): CanvasFixOp[] => [{ op: 'removeEdge', id: e.id }, addEdge(e.id, e.source, e.port, branch.id, e.label)]),
      addEdge(freshEdge(used), branch.id, 'r1', a2.id), addEdge(freshEdge(used), branch.id, 'otherwise', a.id),
      ...g.edges.filter((e) => e.source === a.id).map((e) => addEdge(freshEdge(used), a2.id, e.port, onward.get(e.id)!, e.label)),
      ...links,
    ],
  }
}

function notFoundUnhandled(f: CanvasFinding, g: CanvasGraph, ctx: CanvasCheckCtx | undefined): FixResult {
  const reasons = reasonsOf(g)
  const l = g.lookups.find((x) => f.var === `${x.name}_found`)
  const node = g.nodes.find((n) => n.id === f.node)
  if (!reasons || !l || !node || !reasons.outputs.length) return null
  // The row only helps where the reasons Rule runs at or before the block.
  const before = reachesBack(g, node.id)
  if (!g.nodes.some((n) => isReasonsRule(g, n) && (n.id === node.id || before.has(n.id)))) return null
  const v = `${l.name}_found`
  // The table is shared: every reasons Rule then reads `<l>_found`, so each must run after a Lookup on every way in.
  const looked = mustFact(g, (x, n) => (n.kind === 'start' ? false : n.kind === 'lookup' ? true : x))
  if (g.nodes.some((n) => isReasonsRule(g, n) && looked.IN.get(n.id) === false)) return null
  const t = structuredClone(reasons)
  if (!t.inputs.some((i) => i.var === v)) {
    t.inputs.push({ var: v, type: 'boolean', label: '' })
    for (const r of t.rows) r.cells.push('-')
  }
  const col = t.inputs.findIndex((i) => i.var === v)
  const nhan = String(sourceLabel(labelCtx(ctx), l.view)).replaceAll('; ', '').replace(/["\\$#{}]/g, '')
  const reason = `"Không tìm thấy dữ liệu ${nhan}"`
  // Cells read as the reader stores them: `== false`, as handlesNotFound and the bundled tables have it.
  t.rows.push({ id: nextId(new Set(t.rows.map((r) => r.id)), 'r'), cells: t.inputs.map((_, i) => (i === col ? '== false' : '-')), out: t.outputs.map((_, i) => (i ? '""' : reason)), note: '' })
  return { label: 'Thêm quy tắc báo khi không tìm thấy', ops: [{ op: 'setTable', key: t.key, path: '', value: t }] }
}

// The "Còn lại" row a value table needs so every case gets an output.
function tableNoOtherwise(f: CanvasFinding, g: CanvasGraph): FixResult {
  const t = structuredClone(g.tables.find((x) => x.key === f.table && x.role === 'value') ?? null)
  if (!t) return null
  if (t.hit === 'UNIQUE') t.hit = 'FIRST' // the catch-all overlaps every row
  t.rows.push({ id: nextId(new Set(t.rows.map((r) => r.id)), 'r'), cells: t.inputs.map(() => '-'), out: t.outputs.map(() => '""'), note: '' })
  return { label: 'Thêm dòng Còn lại', ops: [{ op: 'setTable', key: t.key, path: '', value: t }] }
}

// A data value whose column still exists but is missing from the table's inputs: add it, any row matching.
function valueDataGone(f: CanvasFinding, g: CanvasGraph, ctx: CanvasCheckCtx | undefined): FixResult {
  const t = structuredClone(g.tables.find((x) => x.key === f.table && x.role === 'value') ?? null)
  const v = t?.outputs.flatMap((o) => o.values ?? []).find((x): x is Extract<CanvasOutputValue, { from: 'data' }> => x.from === 'data' && x.var === f.var)
  const l = g.lookups.find((x) => f.var!.startsWith(`${x.name}_`) && (ctx?.sources?.[x.view]?.cot_nhom_duyet ?? []).includes(f.var!.slice(x.name.length + 1)))
  if (!v || !l || t!.inputs.some((i) => i.var === f.var)) return null
  t!.inputs.push({ var: f.var!, type: 'string', label: v.label ?? '' })
  for (const r of t!.rows) r.cells.push('-')
  return { label: 'Thêm cột dữ liệu này vào bảng', ops: [{ op: 'setTable', key: t!.key, path: '', value: t }] }
}

function idCollision(f: CanvasFinding, g: CanvasGraph, ctx: CanvasCheckCtx | undefined): FixResult {
  const n = g.nodes.find((x) => x.id === f.node)
  // No op writes `imports`, so a rename would leave its uses pointing at the old id.
  if (!n || (g.imports?.unresolved ?? []).some((u) => u.uses.some((x) => x.node === n.id))) return null
  const taken = usedIds(g)
  for (const l of g.lookups) taken.add(l.name)
  for (const x of g.nodes) for (const fd of (x.props as { fields?: CanvasField[] }).fields ?? []) taken.add(fd.id)
  const id = nextId(taken, PREFIX[n.kind])
  const rename = (v: string): string => (v === n.id ? id : v)
  const notes = g.notes.filter((x) => x.attachedTo === n.id)
  return {
    label: `Đổi mã nội bộ của bước "${nameOf(g, ctx, n)}"`,
    ops: [
      { op: 'removeNode', id: n.id },
      { op: 'addNode', node: { ...structuredClone(n), id, timer: n.timer ? { ...n.timer, edge: null } : null } },
      // addEdge on the timer port sets timer.edge again.
      ...g.edges.filter((e) => e.source === n.id || e.target === n.id).map((e) => addEdge(e.id, rename(e.source), e.port, rename(e.target), e.label)),
      // removeNode clears the link; the shape wants it back with the attachment.
      ...notes.flatMap((x): CanvasFixOp[] => [{ op: 'setProps', id: x.id, path: 'attachedTo', value: id }, { op: 'setProps', id: x.id, path: 'linkId', value: x.linkId }]),
    ],
  }
}

// Rows with several simple conditions become a chain of one-condition branches, so no hidden table is needed.
function branchNotCompilable(f: CanvasFinding, g: CanvasGraph, ctx: CanvasCheckCtx | undefined, { newBlock, freshEdge }: FixHelpers, used: Set<string>): FixResult {
  const n = g.nodes.find((x) => x.id === f.node)
  if (n?.kind !== 'branch' || !n.props.otherwise) return null
  const { rows } = n.props
  // COMPARE-simple: a quoted string, an integer or a boolean, no ref.
  if (!rows.every((r) => r.reason === '' && r.when.length && r.when.every((c) => isSimpleRow({ when: [c], reason: '' })))) return null
  const byId = byIdOf(g)
  const portEdge = (p: string): CanvasEdge | undefined => g.edges.find((e) => e.source === n.id && e.port === p)
  const exits = [...rows.map((r) => portEdge(r.id)), portEdge('otherwise')]
  if (exits.some((e) => !e || !byId.has(e.target))) return null
  const names = new Set(g.nodes.map((x) => x.name))
  // chain[i][j] = the block for row i, condition j; chain[0][0] is N itself.
  const chain = rows.map((r, i) => r.when.map((c, j) => {
    if (!i && !j) return n
    const b = newBlock(g, used, 'branch', toward(n.position, byId.get(exits[i]!.target)!.position, (j + 1) / (r.when.length + 1)),
      { rows: [{ id: 'r1', when: [c], reason: '' }], otherwise: true })
    b.name = `${nameOf(g, ctx, n)} (2)`
    for (let k = 3; names.has(b.name); k++) b.name = `${nameOf(g, ctx, n)} (${k})`
    names.add(b.name)
    return b
  }))
  const ops: CanvasFixOp[] = [
    ...exits.map((e): CanvasFixOp => ({ op: 'removeEdge', id: e!.id })),
    { op: 'setProps', id: n.id, path: 'props.rows', value: [{ id: 'r1', when: [rows[0].when[0]], reason: '' }] },
    { op: 'setProps', id: n.id, path: 'props.otherwise', value: true },
    ...chain.flat().filter((b) => b !== n).map((node): CanvasFixOp => ({ op: 'addNode', node })),
  ]
  chain.forEach((row, i) => row.forEach((b, j) => {
    const last = j === row.length - 1
    ops.push(last ? addEdge(exits[i]!.id, b.id, 'r1', exits[i]!.target, exits[i]!.label) : addEdge(freshEdge(used), b.id, 'r1', row[j + 1].id))
    const next = chain[i + 1]?.[0]
    const other = exits.at(-1)!
    // The last row's blocks all fall through to the old target; only the first keeps the old edge id.
    ops.push(next ? addEdge(freshEdge(used), b.id, 'otherwise', next.id) : addEdge(j ? freshEdge(used) : other.id, b.id, 'otherwise', other.target, other.label))
  }))
  return { label: 'Tách thành các bước chia trường hợp nối tiếp', ops }
}

const FIXES: Record<string, FlowFixFn> = {
  'undefined-var': undefinedVar,
  'stale-screening': staleScreening,
  'stale-check': staleCheck,
  'issue-stale-note': issueStaleNote,
  'no-recheck': noRecheck,
  'group-may-be-empty': groupMayBeEmpty,
  'not-found-unhandled': notFoundUnhandled,
  'table-no-otherwise': tableNoOtherwise,
  'value-data-gone': valueDataGone,
  'id-collision': idCollision,
  'branch-not-compilable': branchNotCompilable,
}

export function flowFix(finding: CanvasFinding, graph: CanvasGraph, ctx: CanvasCheckCtx | undefined, helpers: FixHelpers): FixResult {
  if (!Object.hasOwn(FIXES, finding.code)) return null
  const g = sortCanonical(graph)
  return FIXES[finding.code](finding, g, ctx, helpers, usedIds(g)) ?? null
}

// SPDX-License-Identifier: Apache-2.0
// Quick fixes (spec §10.1): each fixable finding gets one `fix: { id, label, ops }` of plain graph ops against the same graph.
import { NODE_SIZE, PREFIX, ISSUE, nextId, partId, usedIds, isReading, sortCanonical } from './model.ts'
import { againstIn, condEq, labelCtx, wayName } from './structure.ts'
import { kindTitle, labelOf, nodeLabel, UNNAMED_FIELD } from './labels.ts'
import { flowFix } from './fixes-flow.ts'
import { badReads } from './flow.ts'
import { endFor, joinOf, openWayTo, wrongEdges } from './fixes-join.ts'
import type {
  BranchNode,
  CanvasCheckCtx,
  CanvasEdge,
  CanvasField,
  CanvasFinding,
  CanvasFixOp,
  CanvasGraph,
  CanvasLabelCtx,
  CanvasNode,
  CanvasPoint,
  CanvasScreening,
  EndNode,
  NodeKind,
  ReviseNode,
  StaffNode,
  StartNode,
} from './types.ts'

export type FixResult = { label: string; ops: CanvasFixOp[] } | null
type NodePropsOf<K extends Exclude<NodeKind, 'start'>> = Partial<Extract<CanvasNode, { kind: K }>['props']>
export type FixHelpers = {
  insertOps: typeof insertOps
  newBlock: <K extends Exclude<NodeKind, 'start'>>(graph: CanvasGraph, used: Set<string>, kind: K, position: CanvasPoint, props?: NodePropsOf<K>) => Extract<CanvasNode, { kind: K }>
  freshEdge: typeof freshEdge
}

const TITLE: Record<string, string> = {
  lookup: 'Tra dữ liệu', rule: 'Quy tắc', branch: 'Chia trường hợp', approval: 'Duyệt', approvalTask: 'Duyệt (một cổng)', staff: 'Điền thêm thông tin',
  revise: 'Trả lại người gửi sửa', screening: 'Sàng lọc AI', issue: 'Cấp văn bản', issueTask: 'Cấp văn bản (một cổng)', write: 'Ghi vào dữ liệu phòng ban', plugin: 'Plugin', end: 'Kết quả',
}
const PROPS: Record<string, () => Record<string, unknown>> = {
  lookup: () => ({}), rule: () => ({ table: '' }), branch: () => ({ rows: [], otherwise: true }),
  approval: () => ({ groups: null, groupFrom: null, decisions: ['duyet', 'tu-choi'], exceptionNote: false, confirm: null }),
  staff: () => ({ groups: null, groupFrom: null, fields: [] }), revise: () => ({ fields: [] }), screening: () => ({}),
  write: () => ({ view: '', op: 'them', key: { column: '', from: '' }, fields: [] }),
  plugin: () => ({ plugin: '', major: 1, config: {}, inputs: {} }),
  end: () => ({ outcome: 'approved' }),
}
PROPS.approvalTask = PROPS.approval
PROPS.issue = PROPS.issueTask = () => ({})
const SCREENING = (): CanvasScreening => ({ criteria: [], normal: [], fields: [], context: [], attachment: false })

const lowerFirst = (s: string): string => s[0].toLowerCase() + s.slice(1)
const round = (p: CanvasPoint): CanvasPoint => ({ x: Math.round(p.x), y: Math.round(p.y) })

// A new block with the P4 defaults; `used` gets its ids. Names come from the graph's nodes only, so a caller making two blocks of
// one kind must add the first to a graph copy. Rule, issue and screening come without P4's side ops (table, document, screening).
export function newBlock<K extends Exclude<NodeKind, 'start'>>(
  graph: CanvasGraph,
  used: Set<string>,
  kind: K,
  position: CanvasPoint,
  props: NodePropsOf<K> = {},
  lc: CanvasLabelCtx | null = null,
): Extract<CanvasNode, { kind: K }> {
  const id = nextId(used, PREFIX[kind])
  used.add(id)
  // With a label ctx the title speaks the org's words; without one, the default words.
  const title = lc ? kindTitle(lc, kind) : TITLE[kind]
  const taken = new Set(graph.nodes.map((n) => n.name))
  let name = title
  for (let n = 2; taken.has(name); n++) name = `${title} ${n}`
  const parts = kind === 'approval' ? { gateway: partId(id, 'Gw', used), doneFlow: partId(id, 'Done', used) }
    : kind === 'issue' ? { gateway: partId(id, 'Gw', used), toFlow: partId(id, 'Done', used) }
    : kind === 'plugin' ? { gateway: partId(id, 'Gw', used), toFlow: partId(id, 'Done', used), ports: [] } : {}
  return { id, kind, name, position: round(position), size: { ...NODE_SIZE }, doc: '', props: { ...PROPS[kind](), ...props }, parts, timer: null } as Extract<CanvasNode, { kind: K }>
}

export const freshEdge = (used: Set<string>): string => { const id = nextId(used, PREFIX.edge); used.add(id); return id }

// Decision 4: blocks placed evenly on the segment source -> target, the edge id kept on the first hop.
export function insertOps(graph: CanvasGraph, used: Set<string>, edge: CanvasEdge, blocks: CanvasNode[]): CanvasFixOp[] {
  const from = graph.nodes.find((n) => n.id === edge.source)
  const to = graph.nodes.find((n) => n.id === edge.target)
  if (!from || !to || !blocks.length) throw new Error('fix: nothing to insert on')
  const k = blocks.length
  blocks.forEach((b, i) => {
    b.position = round({ x: from.position.x + ((to.position.x - from.position.x) * (i + 1)) / (k + 1), y: from.position.y + ((to.position.y - from.position.y) * (i + 1)) / (k + 1) })
  })
  const hop = (source: string, port: string, target: string, id: string, label: string): CanvasFixOp => ({ op: 'addEdge', edge: { id, source, port, target, label } })
  const fresh = (): string => freshEdge(used)
  return [
    { op: 'removeEdge', id: edge.id },
    ...blocks.map((node): CanvasFixOp => ({ op: 'addNode', node })),
    hop(edge.source, edge.port, blocks[0].id, edge.id, edge.label),
    ...blocks.slice(1).map((b, i) => hop(blocks[i].id, 'out', b.id, fresh(), '')),
    hop(blocks[k - 1].id, 'out', edge.target, fresh(), ''),
  ]
}

const edgeTo = (used: Set<string>, source: string, port: string, target: string): CanvasFixOp => ({ op: 'addEdge', edge: { id: freshEdge(used), source, port, target, label: '' } })
const makes = (ctx: CanvasCheckCtx): Parameters<typeof joinOf>[4] => ({ newBlock: (g, u, kind, at, props) => newBlock(g, u, kind, at, props, labelCtx(ctx)), freshEdge })
const moveTo = (e: CanvasEdge, target: string): CanvasFixOp[] => [{ op: 'removeEdge', id: e.id }, { op: 'addEdge', edge: { ...e, target } }]
const smallest = (taken: Set<string>, make: (n: number) => string): string => { for (let n = 2; ; n++) if (!taken.has(make(n))) return make(n) }

const BUILDERS: Record<string, (f: CanvasFinding, g: CanvasGraph, ctx: CanvasCheckCtx, used?: Set<string>) => FixResult> = {
  'start-count'(f, g, ctx) {
    const starts = sortCanonical(g).nodes.filter((n) => n.kind === 'start')
    if (!starts.slice(1).some((n) => n.id === f.node)) return null
    return { label: `Xoá khối "${kindTitle(labelCtx(ctx), 'start')}" thừa`, ops: [{ op: 'removeNode', id: f.node! }] }
  },
  'port-open'(f, g, ctx, used) {
    const n = g.nodes.find((x) => x.id === f.node)
    if (!n || !f.port) return null
    const to = joinOf(g, used!, n, f.port, makes(ctx))
    if (!to) return null
    return { label: to.made ? `Thêm "${to.name}" và nối tới đó` : `Nối tới "${to.name}"`, ops: [...to.ops, edgeTo(used!, n.id, f.port, to.id)] }
  },
  // An answer that ends against itself: its ways into the wrong end go to the right one.
  'outcome-against'(f, g, ctx, used) {
    const n = g.nodes.find((x) => x.id === f.node)
    const wrong = n?.kind === 'approval' ? wrongEdges(g, n.id, f.port!) : []
    if (!wrong.length) return null
    const end = endFor(g, used!, f.port === 'duyet' ? 'approved' : 'rejected', n!, makes(ctx))
    return { label: end.made ? `Thêm "${end.name}" và nối tới đó` : `Nối tới "${end.name}"`, ops: [...end.ops, ...wrong.flatMap((e) => moveTo(e, end.id))] }
  },
  unreachable(f, g, ctx, used) {
    const n = g.nodes.find((x) => x.id === f.node)
    if (!n) return null
    // An end is joined to the way that is meant for it; one that a step already leads to waits for that step.
    if (n.kind === 'end') {
      const way = openWayTo(g, n)
      if (way) return { label: `Nối từ ${lowerFirst(wayName(g, labelCtx(ctx), way.node, way.port))} tới "${nodeLabel(g, labelCtx(ctx), n.id)}"`, ops: [edgeTo(used!, way.node.id, way.port, n.id)] }
      if (g.edges.some((e) => e.target === n.id)) return null
      // Or it is the end an answer should have gone to instead of the one drawn.
      const a = againstIn(g).find((x) => (x.answer === 'duyet') === (n.props.outcome === 'approved') && wrongEdges(g, x.step, x.answer).length)
      if (a) return { label: `Nối từ ${lowerFirst(wayName(g, labelCtx(ctx), g.nodes.find((x) => x.id === a.step)!, a.answer))} tới "${nodeLabel(g, labelCtx(ctx), n.id)}"`, ops: wrongEdges(g, a.step, a.answer).flatMap((e) => moveTo(e, n.id)) }
    }
    const ops: CanvasFixOp[] = [{ op: 'removeNode', id: n.id }]
    const last = (test: (x: CanvasNode) => boolean): boolean => test(n) && !g.nodes.some((o) => o.id !== n.id && test(o))
    if (g.document !== null && last((x) => ISSUE.has(x.kind))) ops.push({ op: 'setProcess', path: 'document', value: null })
    if (g.screening !== null && last((x) => x.kind === 'screening')) ops.push({ op: 'setProcess', path: 'screening', value: null })
    const key = n.kind === 'rule' ? n.props.table : null
    if (key && g.tables.some((t) => t.key === key) && !g.nodes.some((o) => o.id !== n.id && ((o.props as { table?: string }).table === key || o.parts?.dmn?.table === key))) {
      ops.push({ op: 'setTable', key, path: '', value: null })
    }
    return { label: 'Xoá bước này', ops }
  },
  'branch-otherwise'(f, g, ctx, used) {
    const n = g.nodes.find((x) => x.id === f.node)
    if (n?.kind !== 'branch' || n.props.otherwise) return null
    const to = joinOf(g, used!, n, 'otherwise', makes(ctx))
    if (!to) return null
    return { label: `Thêm dòng "Còn lại" và nối tới "${to.name}"`, ops: [{ op: 'setProps', id: n.id, path: 'props.otherwise', value: true }, ...to.ops, edgeTo(used!, n.id, 'otherwise', to.id)] }
  },
  'row-shadowed'(f, g) {
    const n = g.nodes.find((x) => x.id === f.node)
    const rows = (n as BranchNode | undefined)?.props.rows
    const j = rows?.findIndex((r) => r.id === f.row)
    if (!(j! > 0)) return null
    const at = rows!.slice(0, j).findIndex((p) => p.when.every((c) => rows![j!].when.some((d) => condEq(c, d))))
    if (at < 0) return null
    // Equal conditions would only swap the two rows' roles, so there is nothing to fix.
    if (rows![at].when.every((c) => rows![j!].when.some((d) => condEq(c, d))) && rows![j!].when.every((c) => rows![at].when.some((d) => condEq(c, d)))) return null
    const value = [...rows!.slice(0, at), rows![j!], ...rows!.slice(at, j), ...rows!.slice(j! + 1)]
    return { label: 'Đưa dòng lên trên', ops: [{ op: 'setProps', id: n!.id, path: 'props.rows', value }] }
  },
  'human-name-dup'(f, g, ctx) {
    const humans = sortCanonical(g).nodes.filter((n) => ['approval', 'approvalTask', 'staff', 'revise'].includes(n.kind))
    const me = humans.find((n) => n.id === f.node)
    if (!me) return null
    const key = me.name.trim()
    const dups = humans.filter((n) => n.name.trim() === key).slice(1)
    if (!dups.some((n) => n.id === me.id)) return null
    const taken = new Set(g.nodes.map((n) => n.name.trim()))
    const names = new Map<string, string>()
    for (const n of dups) { const name = smallest(taken, (i) => `${key || nodeLabel(g, labelCtx(ctx), n.id)} (${i})`); taken.add(name); names.set(n.id, name) }
    return { label: `Đổi tên thành "${names.get(me.id)}"`, ops: dups.map((n) => ({ op: 'setProps', id: n.id, path: 'name', value: names.get(n.id) })) }
  },
  'staff-field-start'(f, g, ctx) {
    const n = g.nodes.find((x) => x.id === f.node)
    const fields = (n as StartNode | StaffNode | ReviseNode | undefined)?.props.fields
    if (!fields?.some((x) => x.id === f.field)) return null
    const taken = new Set([...g.nodes.flatMap((x) => ((x.props as { fields?: CanvasField[] }).fields ?? []).map((y) => y.id)), ...g.lookups.map((l) => l.name), ...g.nodes.map((x) => x.id)])
    const id = smallest(taken, (i) => `${f.field}${i}`)
    return { label: `Tạo lại mã riêng cho mục "${fields.find((x) => x.id === f.field)!.name?.trim() || UNNAMED_FIELD}"`, ops: [{ op: 'setProps', id: n!.id, path: 'props.fields', value: fields.map((x) => (x.id === f.field ? { ...x, id } : x)) }] }
  },
  'revise-field'(f, g, ctx) {
    const n = g.nodes.find((x) => x.id === f.node)
    const start = sortCanonical(g).nodes.find((x): x is StartNode => x.kind === 'start')
    if (n?.kind !== 'revise' || !start) return null
    // Same type too, since that is what the check asks for.
    const value = n.props.fields.filter((x) => start.props.fields.some((s) => s.id === x.id && s.type === x.type))
    return { label: `Bỏ mục không có ở bước "${kindTitle(labelCtx(ctx), 'start')}"`, ops: [{ op: 'setProps', id: n.id, path: 'props.fields', value }] }
  },
  'reserved-field'(f, g, ctx) {
    const n = g.nodes.find((x) => x.id === f.node)
    if (!(n as StartNode | StaffNode | ReviseNode | undefined)?.props.fields?.some((x) => x.id === f.field)) return null
    return { label: `Bỏ mục "${(n as StartNode | StaffNode | ReviseNode).props.fields.find((x) => x.id === f.field)!.name?.trim() || UNNAMED_FIELD}"`, ops: [{ op: 'setProps', id: n!.id, path: 'props.fields', value: (n as StartNode | StaffNode | ReviseNode).props.fields.filter((x) => x.id !== f.field) }] }
  },
  // Both only shorten the list: an empty one still hides everything, dropping it would show everything.
  'read-missing'(f, g, ctx) {
    const n = g.nodes.find((x) => x.id === f.node)
    if (!isReading(n) || !n.props.reads) return null
    const { missing } = badReads(g, n, ctx)
    return { label: 'Bỏ các mục không còn khỏi danh sách được xem', ops: [{ op: 'setProps', id: n.id, path: 'props.reads', value: n.props.reads.filter((id) => !missing.includes(id)) }] }
  },
  'read-later'(f, g, ctx) {
    const n = g.nodes.find((x) => x.id === f.node)
    if (!isReading(n) || !n.props.reads?.includes(f.var!)) return null
    return { label: `Bỏ "${labelOf(g, labelCtx(ctx), f.var!)}" khỏi danh sách được xem`, ops: [{ op: 'setProps', id: n.id, path: 'props.reads', value: n.props.reads.filter((id) => id !== f.var) }] }
  },
  'no-screening'(f, g, ctx, used) {
    const c = sortCanonical(g)
    const byId = new Map(c.nodes.map((n) => [n.id, n]))
    const start = c.nodes.find((n) => n.kind === 'start')
    if (!start) return null
    const seen = new Set([start.id])
    const queue = [start.id]
    let target: string | null = null
    while (queue.length && !target) {
      const id = queue.shift()!
      for (const e of c.edges.filter((x) => x.source === id && byId.has(x.target))) {
        if (seen.has(e.target)) continue
        seen.add(e.target)
        if (!target && ['approval', 'approvalTask'].includes(byId.get(e.target)!.kind)) target = e.target
        queue.push(e.target)
      }
    }
    const edge = target && c.edges.find((e) => e.target === target && seen.has(e.source) && byId.has(e.source))
    if (!edge) return null
    const block = newBlock(g, used!, 'screening', { x: 0, y: 0 }, {}, labelCtx(ctx))
    const ops = insertOps(g, used!, edge, [block])
    if (g.screening === null) ops.push({ op: 'setProcess', path: 'screening', value: SCREENING() })
    return { label: `Chèn bước "${kindTitle(labelCtx(ctx), 'screening')}"`, ops }
  },
  'lookup-privacy'(f, g, ctx) {
    if (!g.lookups.some((l) => l.name === f.var)) return null
    return { label: `Tra theo ${labelCtx(ctx).words.t('nguoiGui')}`, ops: [{ op: 'setProcess', path: 'lookups', value: g.lookups.map((l) => (l.name === f.var ? { ...l, from: 'initiator' } : l)) }] }
  },
  // Only a personal source is keyed by the sender; a shared one keyed by something else has no single right value to offer.
  'lookup-key-match'(f, g, ctx) {
    const l = g.lookups.find((x) => x.name === f.var)
    if (!l || ctx.sources?.[l.view]?.ca_nhan === false) return null
    return BUILDERS['lookup-privacy'](f, g, ctx)
  },
}

export function withFix(finding: CanvasFinding, graph: CanvasGraph, ctx: CanvasCheckCtx): CanvasFinding {
  try {
    const used = usedIds(graph)
    const lc = labelCtx(ctx)
    const helpers: FixHelpers = { insertOps, newBlock: (g, u, k, p, props) => newBlock(g, u, k, p, props, lc), freshEdge }
    const made = Object.hasOwn(BUILDERS, finding.code) ? BUILDERS[finding.code](finding, graph, ctx, used) : flowFix(finding, graph, ctx, helpers)
    if (!made?.ops?.length) return finding
    return { ...finding, fix: { id: `${finding.code}:${finding.node ?? ''}:${finding.port ?? finding.row ?? finding.field ?? finding.var ?? ''}`, label: made.label, ops: made.ops } }
  } catch {
    return finding
  }
}

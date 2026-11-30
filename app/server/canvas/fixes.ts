// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Quick fixes (spec §10.1): each fixable finding gets one `fix: { id, label, ops }` of plain graph ops against the same graph.
import { NODE_SIZE, PREFIX, ISSUE, nextId, partId, usedIds, sortCanonical } from './model.ts'
import { condEq, labelCtx } from './structure.ts'
import { kindTitle, nodeLabel, UNNAMED_FIELD } from './labels.ts'
import { flowFix } from './fixes-flow.ts'

const TITLE = {
  lookup: 'Tra dữ liệu', rule: 'Quy tắc tính', branch: 'Rẽ nhánh', approval: 'Duyệt', approvalTask: 'Duyệt (một cổng)', staff: 'Nhập thông tin',
  revise: 'Trả lại người gửi sửa', screening: 'Sàng lọc AI', issue: 'Cấp văn bản', issueTask: 'Cấp văn bản (một cổng)', write: 'Ghi vào dữ liệu phòng ban', plugin: 'Plugin', end: 'Kết quả',
}
const PROPS = {
  lookup: () => ({}), rule: () => ({ table: '' }), branch: () => ({ rows: [], otherwise: true }),
  approval: () => ({ groups: null, groupFrom: null, decisions: ['duyet', 'tu-choi'], exceptionNote: false, confirm: null }),
  staff: () => ({ groups: null, groupFrom: null, fields: [] }), revise: () => ({ fields: [] }), screening: () => ({}),
  write: () => ({ view: '', op: 'them', key: { column: '', from: '' }, fields: [] }),
  plugin: () => ({ plugin: '', major: 1, config: {}, inputs: {} }),
  end: () => ({ outcome: 'approved' }),
}
PROPS.approvalTask = PROPS.approval
PROPS.issue = PROPS.issueTask = () => ({})
const SCREENING = () => ({ criteria: [], normal: [], fields: [], context: [], attachment: false })

const round = (p) => ({ x: Math.round(p.x), y: Math.round(p.y) })

// A new block with the P4 defaults; `used` gets its ids. Names come from the graph's nodes only, so a caller making two blocks of
// one kind must add the first to a graph copy. Rule, issue and screening come without P4's side ops (table, document, screening).
export function newBlock(graph, used, kind, position, props = {}, lc = null) {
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
  return { id, kind, name, position: round(position), size: { ...NODE_SIZE }, doc: '', props: { ...PROPS[kind](), ...props }, parts, timer: null }
}

export const freshEdge = (used) => { const id = nextId(used, PREFIX.edge); used.add(id); return id }

// Decision 4: blocks placed evenly on the segment source -> target, the edge id kept on the first hop.
export function insertOps(graph, used, edge, blocks) {
  const from = graph.nodes.find((n) => n.id === edge.source)
  const to = graph.nodes.find((n) => n.id === edge.target)
  if (!from || !to || !blocks.length) throw new Error('fix: nothing to insert on')
  const k = blocks.length
  blocks.forEach((b, i) => {
    b.position = round({ x: from.position.x + ((to.position.x - from.position.x) * (i + 1)) / (k + 1), y: from.position.y + ((to.position.y - from.position.y) * (i + 1)) / (k + 1) })
  })
  const hop = (source, port, target, id, label) => ({ op: 'addEdge', edge: { id, source, port, target, label } })
  const fresh = () => freshEdge(used)
  return [
    { op: 'removeEdge', id: edge.id },
    ...blocks.map((node) => ({ op: 'addNode', node })),
    hop(edge.source, edge.port, blocks[0].id, edge.id, edge.label),
    ...blocks.slice(1).map((b, i) => hop(blocks[i].id, 'out', b.id, fresh(), '')),
    hop(blocks[k - 1].id, 'out', edge.target, fresh(), ''),
  ]
}

// The first rejected end in node order, or ops that add one near `near`.
export function rejectedEnd(graph, used, near) {
  const found = sortCanonical(graph).nodes.find((n) => n.kind === 'end' && n.props.outcome === 'rejected')
  if (found) return { id: found.id, ops: [] }
  const node = newBlock(graph, used, 'end', { x: near.x + 320, y: near.y + 140 }, { outcome: 'rejected' })
  node.name = 'Từ chối'
  return { id: node.id, ops: [{ op: 'addNode', node }] }
}

const edgeTo = (used, source, port, target) => ({ op: 'addEdge', edge: { id: freshEdge(used), source, port, target, label: '' } })
const smallest = (taken, make) => { for (let n = 2; ; n++) if (!taken.has(make(n))) return make(n) }

const BUILDERS = {
  'start-count'(f, g, ctx) {
    const starts = sortCanonical(g).nodes.filter((n) => n.kind === 'start')
    if (!starts.slice(1).some((n) => n.id === f.node)) return null
    return { label: `Xoá khối "${kindTitle(labelCtx(ctx), 'start')}" thừa`, ops: [{ op: 'removeNode', id: f.node }] }
  },
  'port-open'(f, g, ctx, used) {
    const n = g.nodes.find((x) => x.id === f.node)
    if (!n || !f.port) return null
    const end = rejectedEnd(g, used, n.position)
    return { label: 'Nối tới Kết quả · Từ chối', ops: [...end.ops, edgeTo(used, n.id, f.port, end.id)] }
  },
  unreachable(f, g) {
    const n = g.nodes.find((x) => x.id === f.node)
    if (!n) return null
    const ops = [{ op: 'removeNode', id: n.id }]
    const last = (test) => test(n) && !g.nodes.some((o) => o.id !== n.id && test(o))
    if (g.document !== null && last((x) => ISSUE.has(x.kind))) ops.push({ op: 'setProcess', path: 'document', value: null })
    if (g.screening !== null && last((x) => x.kind === 'screening')) ops.push({ op: 'setProcess', path: 'screening', value: null })
    const key = n.kind === 'rule' ? n.props.table : null
    if (key && g.tables.some((t) => t.key === key) && !g.nodes.some((o) => o.id !== n.id && (o.props.table === key || o.parts?.dmn?.table === key))) {
      ops.push({ op: 'setTable', key, path: '', value: null })
    }
    return { label: 'Xoá bước này', ops }
  },
  'branch-otherwise'(f, g, ctx, used) {
    const n = g.nodes.find((x) => x.id === f.node)
    if (n?.kind !== 'branch' || n.props.otherwise) return null
    const end = rejectedEnd(g, used, n.position)
    return { label: 'Thêm dòng Còn lại → Kết quả · Từ chối', ops: [{ op: 'setProps', id: n.id, path: 'props.otherwise', value: true }, ...end.ops, edgeTo(used, n.id, 'otherwise', end.id)] }
  },
  'row-shadowed'(f, g) {
    const n = g.nodes.find((x) => x.id === f.node)
    const rows = n?.props.rows
    const j = rows?.findIndex((r) => r.id === f.row)
    if (!(j > 0)) return null
    const at = rows.slice(0, j).findIndex((p) => p.when.every((c) => rows[j].when.some((d) => condEq(c, d))))
    if (at < 0) return null
    // Equal conditions would only swap the two rows' roles, so there is nothing to fix.
    if (rows[at].when.every((c) => rows[j].when.some((d) => condEq(c, d))) && rows[j].when.every((c) => rows[at].when.some((d) => condEq(c, d)))) return null
    const value = [...rows.slice(0, at), rows[j], ...rows.slice(at, j), ...rows.slice(j + 1)]
    return { label: 'Đưa dòng lên trên', ops: [{ op: 'setProps', id: n.id, path: 'props.rows', value }] }
  },
  'human-name-dup'(f, g, ctx) {
    const humans = sortCanonical(g).nodes.filter((n) => ['approval', 'approvalTask', 'staff', 'revise'].includes(n.kind))
    const me = humans.find((n) => n.id === f.node)
    if (!me) return null
    const key = me.name.trim()
    const dups = humans.filter((n) => n.name.trim() === key).slice(1)
    if (!dups.some((n) => n.id === me.id)) return null
    const taken = new Set(g.nodes.map((n) => n.name.trim()))
    const names = new Map()
    for (const n of dups) { const name = smallest(taken, (i) => `${key || nodeLabel(g, labelCtx(ctx), n.id)} (${i})`); taken.add(name); names.set(n.id, name) }
    return { label: `Đổi tên thành "${names.get(me.id)}"`, ops: dups.map((n) => ({ op: 'setProps', id: n.id, path: 'name', value: names.get(n.id) })) }
  },
  'staff-field-start'(f, g, ctx) {
    const n = g.nodes.find((x) => x.id === f.node)
    const fields = n?.props.fields
    if (!fields?.some((x) => x.id === f.field)) return null
    const taken = new Set([...g.nodes.flatMap((x) => (x.props.fields ?? []).map((y) => y.id)), ...g.lookups.map((l) => l.name), ...g.nodes.map((x) => x.id)])
    const id = smallest(taken, (i) => `${f.field}${i}`)
    return { label: `Tạo lại mã riêng cho mục "${fields.find((x) => x.id === f.field).name?.trim() || UNNAMED_FIELD}"`, ops: [{ op: 'setProps', id: n.id, path: 'props.fields', value: fields.map((x) => (x.id === f.field ? { ...x, id } : x)) }] }
  },
  'revise-field'(f, g, ctx) {
    const n = g.nodes.find((x) => x.id === f.node)
    const start = sortCanonical(g).nodes.find((x) => x.kind === 'start')
    if (n?.kind !== 'revise' || !start) return null
    // Same type too, since that is what the check asks for.
    const value = n.props.fields.filter((x) => start.props.fields.some((s) => s.id === x.id && s.type === x.type))
    return { label: `Bỏ mục không có ở bước "${kindTitle(labelCtx(ctx), 'start')}"`, ops: [{ op: 'setProps', id: n.id, path: 'props.fields', value }] }
  },
  'reserved-field'(f, g, ctx) {
    const n = g.nodes.find((x) => x.id === f.node)
    if (!n?.props.fields?.some((x) => x.id === f.field)) return null
    return { label: `Bỏ mục "${n.props.fields.find((x) => x.id === f.field).name?.trim() || UNNAMED_FIELD}"`, ops: [{ op: 'setProps', id: n.id, path: 'props.fields', value: n.props.fields.filter((x) => x.id !== f.field) }] }
  },
  'no-screening'(f, g, ctx, used) {
    const c = sortCanonical(g)
    const byId = new Map(c.nodes.map((n) => [n.id, n]))
    const start = c.nodes.find((n) => n.kind === 'start')
    if (!start) return null
    const seen = new Set([start.id])
    const queue = [start.id]
    let target = null
    while (queue.length && !target) {
      const id = queue.shift()
      for (const e of c.edges.filter((x) => x.source === id && byId.has(x.target))) {
        if (seen.has(e.target)) continue
        seen.add(e.target)
        if (!target && ['approval', 'approvalTask'].includes(byId.get(e.target).kind)) target = e.target
        queue.push(e.target)
      }
    }
    const edge = target && c.edges.find((e) => e.target === target && seen.has(e.source) && byId.has(e.source))
    if (!edge) return null
    const block = newBlock(g, used, 'screening', { x: 0, y: 0 }, {}, labelCtx(ctx))
    const ops = insertOps(g, used, edge, [block])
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

export function withFix(finding, graph, ctx) {
  try {
    const used = usedIds(graph)
    const lc = labelCtx(ctx)
    const helpers = { insertOps, rejectedEnd, newBlock: (g, u, k, p, props) => newBlock(g, u, k, p, props, lc), freshEdge }
    const made = Object.hasOwn(BUILDERS, finding.code) ? BUILDERS[finding.code](finding, graph, ctx, used) : flowFix(finding, graph, ctx, helpers)
    if (!made?.ops?.length) return finding
    return { ...finding, fix: { id: `${finding.code}:${finding.node ?? ''}:${finding.port ?? finding.row ?? finding.field ?? finding.var ?? ''}`, label: made.label, ops: made.ops } }
  } catch {
    return finding
  }
}

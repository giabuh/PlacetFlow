// SPDX-License-Identifier: Apache-2.0
// Copy and paste of blocks (spec 2026-11-11 §3). copyOf and pasteOps are pure; the clipboard itself is module state backed by
// localStorage, so a copy survives switching process in the same browser. Not the system clipboard.
import { groupsOf } from './groups.ts'
import { KINDS, NODE_SIZE, PREFIX, baseOf, nextId, partId, usedIds } from './contract.ts'
import type { CanvasEdge, CanvasGraph, CanvasGroup, CanvasLookup, CanvasNode, CanvasPoint, CanvasSize, CanvasTable, GraphOp, NodeKind } from './types.ts'

export type ClipboardPayload = {
  v: 1
  from?: string
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  tables: CanvasTable[]
  lookups?: CanvasLookup[]
  groups?: CanvasGroup[]
  // What each read of a copied step was in the process it came from (meaningOf).
  reads?: Record<string, string>
}

export type PasteResult = {
  ops: GraphOp[]
  ids: string[]
  error?: string
  unresolved?: string[]
  lostReads?: string[] // what a pasted step no longer shows, in words
}

export const KEY = 'placetflow.canvas.clipboard'
export const START_NOTICE = 'Không sao chép được khối bắt đầu'
const PUSH = 40
let held: ClipboardPayload | null = null

// The stored value is untrusted (another tab, an old build, a hand edit): anything off the shape is dropped.
const obj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x)
const text = (x: unknown): x is string => typeof x === 'string'
const list = (x: unknown, max: number): x is unknown[] => Array.isArray(x) && x.length <= max
export function valid(p: unknown): p is ClipboardPayload {
  if (!obj(p) || p.v !== 1 || !list(p.nodes, 500) || !p.nodes.length || !list(p.edges, 2000) || !list(p.tables, 200)) return false
  const ids = new Set<string>()
  for (const n of p.nodes) {
    if (!obj(n) || !text(n.id) || ids.has(n.id) || !KINDS.includes(n.kind as NodeKind) || n.kind === 'start' || !obj(n.props) || !obj(n.parts)) return false
    if (!obj(n.position) || !Number.isFinite(n.position.x) || !Number.isFinite(n.position.y)) return false
    if (n.size !== undefined && !(obj(n.size) && Number.isFinite(n.size.w) && Number.isFinite(n.size.h))) return false
    if (n.timer !== null && !obj(n.timer)) return false
    if (n.kind === 'staff' && !(Array.isArray(n.props.fields) && n.props.fields.every((f) => obj(f) && text(f.id)))) return false
    if (n.props.reads !== undefined && !(Array.isArray(n.props.reads) && n.props.reads.every(text))) return false
    if (n.kind === 'plugin' && !(obj(n.props.inputs) && Object.values(n.props.inputs).every(text))) return false
    if (n.kind === 'branch' && !(Array.isArray(n.props.rows) && n.props.rows.every((row) => obj(row) && Array.isArray(row.when) && row.when.every(obj)))) return false
    if (n.kind === 'write' && !(obj(n.props.key) && Array.isArray(n.props.fields) && n.props.fields.every(obj))) return false
    ids.add(n.id)
  }
  if (!p.edges.every((e) => obj(e) && text(e.id) && text(e.port) && ids.has(e.source as string) && ids.has(e.target as string))) return false
  if (!p.tables.every((t) => obj(t) && text(t.key) && Array.isArray(t.inputs) && t.inputs.every(obj)
    && Array.isArray(t.outputs) && t.outputs.every((o) => obj(o) && (o.values == null || (Array.isArray(o.values) && o.values.every(obj)))))) return false
  if (p.lookups !== undefined && !(list(p.lookups, 200) && p.lookups.every((l) => obj(l) && text(l.name)))) return false
  if (p.reads !== undefined && !(obj(p.reads) && Object.values(p.reads).every(text))) return false
  return p.groups === undefined || (list(p.groups, 200) && p.groups.every((g) => obj(g) && Array.isArray(g.nodes) && g.nodes.every((m) => ids.has(m as string))))
}

export function setClipboard(payload: ClipboardPayload | null): void {
  held = payload
  try { localStorage.setItem(KEY, JSON.stringify(payload)) } catch { /* private window or no storage: the in-app copy still works */ }
}
export function getClipboard(): ClipboardPayload | null {
  if (held) return held
  try {
    const p = JSON.parse(localStorage.getItem(KEY)!)
    if (valid(p)) held = p
    else if (p !== null) localStorage.removeItem(KEY)
  } catch {
    try { localStorage.removeItem(KEY) } catch { /* nothing to drop */ }
  }
  return held
}
export const clearClipboard = (): void => {
  held = null
  try { localStorage.removeItem(KEY) } catch { /* nothing to clear */ }
}

const readsIn = (nodes: CanvasNode[]): string[] => nodes.flatMap((n) => (n.kind === 'approval' || n.kind === 'approvalTask' || n.kind === 'staff') ? n.props.reads ?? [] : [])
const LOOKED_UP = 'dữ liệu tra cứu'
const lookupOf = (graph: Pick<CanvasGraph, 'lookups'>, id: string): CanvasLookup | undefined => [...graph.lookups].sort((a, b) => b.name.length - a.name.length).find((l) => id.startsWith(`${l.name}_`))
// Ids such as "muc1" repeat in every process, so an id alone does not say it is the same field.
function meaningOf(graph: CanvasGraph, id: string): string {
  const field = graph.nodes.flatMap((n) => (n.kind === 'start' || n.kind === 'staff') ? n.props.fields ?? [] : []).find((f) => f.id === id)
  const lookup = field ? undefined : lookupOf(graph, id)
  return field?.name ?? (lookup ? `${LOOKED_UP} ${flat(lookup)}` : id)
}

// The payload for the blocks in `ids`, or null when none can be copied (the start block never is).
export function copyOf(graph: CanvasGraph, ids: string[]): ClipboardPayload | null {
  const want = new Set(ids)
  const nodes = graph.nodes.filter((n) => want.has(n.id) && n.kind !== 'start')
  if (!nodes.length) return null
  const have = new Set(nodes.map((n) => n.id))
  const tables = new Set(nodes.filter((n) => n.kind === 'rule').map((n) => n.props.table))
  const groups = groupsOf(graph).filter((g) => !g.auto && g.nodes.every((m) => have.has(m)))
  const seen = readsIn(nodes)
  return structuredClone({
    v: 1, from: graph.process.key, nodes,
    edges: graph.edges.filter((e) => have.has(e.source) && have.has(e.target)),
    tables: graph.tables.filter((t) => tables.has(t.key)),
    ...(nodes.some((n) => n.kind === 'lookup') && { lookups: graph.lookups }),
    ...(groups.length && { groups }),
    ...(seen.length && { reads: Object.fromEntries(seen.map((id) => [id, meaningOf(graph, id)])) }),
  })
}

const flat = (l: CanvasLookup): string => JSON.stringify({ ...l, order: 0 })
const reads = (payload: ClipboardPayload, name: string): boolean => JSON.stringify([payload.tables, payload.nodes]).includes(`${name}_`) // variables read `<lookup>_<column>`

// Ops that paste the payload with its top-left corner at `at`: { ops, ids } (ids are the new blocks, for the selection), or
// { ops: [], ids: [], error } when the paste is refused. One op list, so one undo step.
export function pasteOps(graph: CanvasGraph, payload: ClipboardPayload, at: CanvasPoint): PasteResult {
  const used = usedIds(graph)
  const ops: GraphOp[] = []

  // Another process: the lookups the copied blocks read are added when missing, refused when the name exists with another
  // configuration. The same process already has them.
  const same = !!graph.process.key && payload.from === graph.process.key
  const lookups = [...graph.lookups]
  let order = Math.max(0, ...graph.lookups.map((l) => l.order ?? 0))
  for (const l of same ? [] : (payload.lookups ?? []).filter((x) => reads(payload, x.name))) {
    const mine = graph.lookups.find((x) => x.name === l.name)
    if (!mine) lookups.push({ ...structuredClone(l), order: ++order })
    else if (flat(mine) !== flat(l)) return { ops: [], ids: [], error: `Quy trình này đã có nguồn tra "${l.name}" khác cấu hình` }
  }
  if (lookups.length > graph.lookups.length) ops.push({ op: 'setProcess', path: 'lookups', value: lookups })

  // Same process: a rule block keeps its table, so a pasted chain shares it. Otherwise (or when the table is gone) the table
  // is added under a new key, renamed on a name clash.
  const keyOf = new Map<string, string>()
  const keys = new Set(graph.tables.map((t) => t.key))
  const files = new Set(graph.tables.map((t) => t.file))
  const names = new Set(graph.tables.map((t) => t.name))
  const base = baseOf(graph.process.key || 'moi')
  for (const t of payload.tables) {
    if (same && keys.has(t.key)) continue
    let m = 1
    while (files.has(`t${m}`) || keys.has(`${base}_t${m}`)) m++
    const key = `${base}_t${m}`
    keys.add(key)
    files.add(`t${m}`)
    const name = names.has(t.name) ? `${t.name} (bản sao)` : t.name
    names.add(name)
    keyOf.set(t.key, key)
    ops.push({ op: 'setTable', key, path: '', value: { ...structuredClone(t), key, file: `t${m}`, fileId: `${base}T${m}`, name, fileName: t.fileName === t.name ? name : t.fileName } })
  }

  // Placement: relative layout kept, top-left at `at`, pushed right and down while it covers a block.
  const size = (n: { size?: CanvasSize }): CanvasSize => n.size ?? NODE_SIZE
  const minX = Math.min(...payload.nodes.map((n) => n.position.x))
  const minY = Math.min(...payload.nodes.map((n) => n.position.y))
  const covers = (dx: number, dy: number): boolean => payload.nodes.some((n) => graph.nodes.some((b) => n.position.x + dx < b.position.x + size(b).w && n.position.x + dx + size(n).w > b.position.x
    && n.position.y + dy < b.position.y + size(b).h && n.position.y + dy + size(n).h > b.position.y))
  let dx = Math.round(at.x - minX)
  let dy = Math.round(at.y - minY)
  for (let i = 0; i < 200 && covers(dx, dy); i++) { dx += PUSH; dy += PUSH }

  const idOf = new Map<string, string>()
  const fields = new Set(graph.nodes.flatMap((n) => (n.kind === 'start' || n.kind === 'staff') ? (n.props.fields ?? []).map((f) => f.id) : []))
  const takenFields = new Set([...fields, ...used, ...payload.nodes.flatMap((n) => n.kind === 'staff' ? n.props.fields.map((f) => f.id) : [])])
  const fieldIds = new Map<string, string>()
  const unresolved = new Set<string>()
  const nodeOps = payload.nodes.map((src) => {
    const node = structuredClone(src)
    node.id = nextId(used, PREFIX[src.kind])
    used.add(node.id)
    idOf.set(src.id, node.id)
    node.position = { x: src.position.x + dx, y: src.position.y + dy }
    for (const k of ['gateway', 'doneFlow', 'toFlow'] as const) if (node.parts?.[k]) node.parts[k] = partId(node.id, k === 'gateway' ? 'Gw' : 'Done', used)
    // A branch's hidden decision table is rebuilt from its rows when the process is saved.
    if (node.parts) delete node.parts.dmn
    // The timer's edge comes back only if that edge was copied (addEdge sets it).
    if (node.timer) node.timer = { ...node.timer, id: partId(node.id, 'Timer', used), edge: null }
    if (node.kind === 'staff') for (const field of node.props.fields) {
      const old = field.id
      if (fields.has(old) || used.has(old)) field.id = nextId(takenFields, 'muc')
      takenFields.add(field.id)
      fields.add(field.id)
      fieldIds.set(old, field.id)
    }
    if (node.kind === 'rule' && keyOf.has(node.props.table)) node.props.table = keyOf.get(node.props.table)!
    return { op: 'addNode' as const, node }
  })
  // Resolve after assigning every ID so consumers can precede producers in the array.
  // Only rewrite typed references. Never search/replace labels, constants or code.
  function reference(value: string): string {
    if (typeof value !== 'string') return value
    if (fieldIds.has(value)) return fieldIds.get(value)!
    for (const src of payload.nodes) {
      if (src.kind === 'plugin' && value.startsWith('pl_' + src.id + '_')) return 'pl_' + idOf.get(src.id)! + value.slice(3 + src.id.length)
      if (value === src.id + '_by') return idOf.get(src.id)! + '_by'
    }
    return value
  }
  // A read stays when what it names was pasted along, or when this is the process it was copied from and it still means the same
  // there (two drafts of one template share a key). Any other would open a field nobody chose. The list may end empty, never absent.
  const home = (payload.from ?? '') === (graph.process.key ?? '')
  const lostReads = new Set<string>()
  function kept(id: string): boolean {
    if (id === 'approvalTrail' || reference(id) !== id || fieldIds.has(id)) return true
    const lookup = lookupOf({ lookups: payload.lookups ?? [] }, id)
    if (id === 'title' ? fields.has(id) : lookup ? lookups.some((l) => l.name === lookup.name && flat(l) === flat(lookup)) : home && payload.reads?.[id] === meaningOf(graph, id)) return true
    const was = payload.reads?.[id] ?? ''
    lostReads.add(was.startsWith(LOOKED_UP) ? LOOKED_UP : was && was !== id ? was : 'mục không rõ tên')
    return false
  }
  for (const { node } of nodeOps) {
    if (node.kind === 'plugin') for (const [key, value] of Object.entries(node.props.inputs)) {
      const mapped = reference(value)
      if (value && !fields.has(mapped)) unresolved.add(value)
      node.props.inputs[key] = mapped
    }
    if (node.kind === 'branch') for (const row of node.props.rows) for (const condition of row.when) {
      condition.var = reference(condition.var)
      if (condition.ref) condition.ref = reference(condition.ref)
    }
    if (node.kind === 'write') {
      node.props.key.from = reference(node.props.key.from)
      for (const field of node.props.fields) if (field.from) field.from = reference(field.from)
    }
    if ((node.kind === 'approval' || node.kind === 'approvalTask' || node.kind === 'staff') && node.props.groupFrom) {
      node.props.groupFrom = reference(node.props.groupFrom)
    }
    if ((node.kind === 'approval' || node.kind === 'approvalTask' || node.kind === 'staff') && node.props.reads) node.props.reads = [...new Set(node.props.reads.filter(kept).map(reference))]
  }
  for (const op of ops) if (op.op === 'setTable') {
    const table = op.value as CanvasTable
    for (const input of table.inputs) if (input.var) input.var = reference(input.var)
    for (const output of table.outputs) for (const value of output.values ?? []) {
      if (value.from === 'data') value.var = reference(value.var)
      if (value.from === 'choice') value.field = reference(value.field)
    }
  }
  const edgeOps: GraphOp[] = payload.edges.map((e) => {
    const id = nextId(used, PREFIX.edge)
    used.add(id)
    return { op: 'addEdge', edge: { ...structuredClone(e), id, source: idOf.get(e.source)!, target: idOf.get(e.target)! } }
  })

  // A copied manual group comes back as a group of the pasted blocks.
  const taken = new Set((graph.groups ?? []).map((x) => x.id))
  const groups = (payload.groups ?? []).map((g) => { const id = nextId(taken, 'nhom'); taken.add(id); return { ...structuredClone(g), id, nodes: g.nodes.map((m) => idOf.get(m)!) } })
  const groupOps: GraphOp[] = groups.length ? [{ op: 'setProcess', path: 'groups', value: [...(graph.groups ?? []), ...groups] }] : []

  return { ops: [...nodeOps, ...ops, ...edgeOps, ...groupOps], ids: nodeOps.map((o) => o.node.id), ...(unresolved.size && { unresolved: [...unresolved] }), ...(lostReads.size && { lostReads: [...lostReads] }) }
}

// What is left to do after a paste, for its message; '' when nothing is.
export const pasteNote = ({ unresolved = [], lostReads = [] }: Pick<PasteResult, 'unresolved' | 'lostReads'>): string => [
  unresolved.length && 'Cần nối lại dữ liệu cho tiện ích · ' + unresolved.join(', '),
  lostReads.length && 'Đã bỏ khỏi danh sách được xem: ' + lostReads.join(', '),
].filter(Boolean).join('. ')

// Ctrl+D: copy and paste in one go, beside the blocks, without touching the clipboard. null when nothing can be copied.
export function duplicateOps(graph: CanvasGraph, ids: string[]): PasteResult | null {
  const payload = copyOf(graph, ids)
  if (!payload) return null
  const w = (n: { size?: CanvasSize }): number => n.size?.w ?? NODE_SIZE.w
  return pasteOps(graph, payload, { x: Math.max(...payload.nodes.map((n) => n.position.x + w(n))) + PUSH, y: Math.min(...payload.nodes.map((n) => n.position.y)) })
}

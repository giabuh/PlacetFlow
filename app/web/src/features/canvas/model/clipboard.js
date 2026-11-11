// SPDX-License-Identifier: Apache-2.0
// Copy and paste of blocks (spec 2026-11-11 §3). copyOf and pasteOps are pure; the clipboard itself is module state backed by
// localStorage, so a copy survives switching process in the same browser. Not the system clipboard.
import { groupNodeId, groupsOf } from './groups.js'
import { NODE_SIZE, PREFIX, baseOf, nextId, partId, usedIds } from './contract.js'

export const KEY = 'dxos.canvas.clipboard'
export const START_NOTICE = 'Không sao chép được khối bắt đầu'
const PUSH = 40
let held = null

const valid = (p) => p?.v === 1 && Array.isArray(p.nodes) && p.nodes.length > 0 && Array.isArray(p.edges) && Array.isArray(p.tables)

export function setClipboard(payload) {
  held = payload
  try { localStorage.setItem(KEY, JSON.stringify(payload)) } catch { /* private window or no storage: the in-app copy still works */ }
}
export function getClipboard() {
  if (held) return held
  try {
    const p = JSON.parse(localStorage.getItem(KEY))
    if (valid(p)) held = p
  } catch { /* unreadable: nothing copied */ }
  return held
}
export const clearClipboard = () => {
  held = null
  try { localStorage.removeItem(KEY) } catch { /* nothing to clear */ }
}

// A collapsed group is selected as `group:<id>` (groupNodeId) and copies its members.
function wanted(graph, ids) {
  const out = new Set()
  for (const id of ids) {
    const g = id.startsWith('group:') ? groupsOf(graph).find((x) => groupNodeId(x.id) === id) : null
    for (const m of g ? g.nodes : [id]) out.add(m)
  }
  return out
}

// The payload for the blocks in `ids`, or null when none can be copied (the start block never is).
export function copyOf(graph, ids) {
  const want = wanted(graph, ids)
  const nodes = graph.nodes.filter((n) => want.has(n.id) && n.kind !== 'start')
  if (!nodes.length) return null
  const have = new Set(nodes.map((n) => n.id))
  const tables = new Set(nodes.filter((n) => n.kind === 'rule').map((n) => n.props.table))
  const groups = groupsOf(graph).filter((g) => !g.auto && g.nodes.every((m) => have.has(m)))
  return structuredClone({
    v: 1, from: graph.process.key, nodes,
    edges: graph.edges.filter((e) => have.has(e.source) && have.has(e.target)),
    tables: graph.tables.filter((t) => tables.has(t.key)),
    ...(nodes.some((n) => n.kind === 'lookup') && { lookups: graph.lookups }),
    ...(groups.length && { groups }),
  })
}

const flat = (l) => JSON.stringify({ ...l, order: 0 })

// Ops that paste the payload with its top-left corner at `at`: { ops, ids } (ids are the new blocks, for the selection), or
// { ops: [], ids: [], error } when the paste is refused. One op list, so one undo step.
export function pasteOps(graph, payload, at) {
  const used = usedIds(graph)
  const ops = []

  // Lookups the payload brings: added when missing, refused when the name exists with another configuration.
  const lookups = [...graph.lookups]
  let order = Math.max(0, ...graph.lookups.map((l) => l.order ?? 0))
  for (const l of payload.lookups ?? []) {
    const mine = graph.lookups.find((x) => x.name === l.name)
    if (!mine) lookups.push({ ...structuredClone(l), order: ++order })
    else if (flat(mine) !== flat(l)) return { ops: [], ids: [], error: `Quy trình này đã có nguồn tra "${l.name}" khác cấu hình` }
  }
  if (lookups.length > graph.lookups.length) ops.push({ op: 'setProcess', path: 'lookups', value: lookups })

  // Same process: a rule block keeps its table, so a pasted chain shares it. Otherwise (or when the table is gone) the table
  // is added under a new key, renamed on a name clash.
  const same = payload.from === graph.process.key
  const keyOf = new Map()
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
  const size = (n) => n.size ?? NODE_SIZE
  const minX = Math.min(...payload.nodes.map((n) => n.position.x))
  const minY = Math.min(...payload.nodes.map((n) => n.position.y))
  const covers = (dx, dy) => payload.nodes.some((n) => graph.nodes.some((b) => n.position.x + dx < b.position.x + size(b).w && n.position.x + dx + size(n).w > b.position.x
    && n.position.y + dy < b.position.y + size(b).h && n.position.y + dy + size(n).h > b.position.y))
  let dx = Math.round(at.x - minX)
  let dy = Math.round(at.y - minY)
  for (let i = 0; i < 200 && covers(dx, dy); i++) { dx += PUSH; dy += PUSH }

  const idOf = new Map()
  const nodeOps = payload.nodes.map((src) => {
    const node = structuredClone(src)
    node.id = nextId(used, PREFIX[src.kind])
    used.add(node.id)
    idOf.set(src.id, node.id)
    node.position = { x: src.position.x + dx, y: src.position.y + dy }
    for (const k of ['gateway', 'doneFlow', 'toFlow']) if (node.parts?.[k]) node.parts[k] = partId(node.id, k === 'gateway' ? 'Gw' : 'Done', used)
    // A branch's hidden decision table is rebuilt from its rows when the process is saved.
    if (node.parts) delete node.parts.dmn
    // The timer's edge comes back only if that edge was copied (addEdge sets it).
    if (node.timer) node.timer = { ...node.timer, id: partId(node.id, 'Timer', used), edge: null }
    if (node.kind === 'rule' && keyOf.has(node.props.table)) node.props.table = keyOf.get(node.props.table)
    return { op: 'addNode', node }
  })
  const edgeOps = payload.edges.map((e) => {
    const id = nextId(used, PREFIX.edge)
    used.add(id)
    return { op: 'addEdge', edge: { ...structuredClone(e), id, source: idOf.get(e.source), target: idOf.get(e.target) } }
  })

  // A copied manual group comes back as a group of the pasted blocks.
  const taken = new Set((graph.groups ?? []).map((x) => x.id))
  const groups = (payload.groups ?? []).map((g) => { const id = nextId(taken, 'nhom'); taken.add(id); return { ...structuredClone(g), id, nodes: g.nodes.map((m) => idOf.get(m)) } })
  const groupOps = groups.length ? [{ op: 'setProcess', path: 'groups', value: [...(graph.groups ?? []), ...groups] }] : []

  return { ops: [...nodeOps, ...ops, ...edgeOps, ...groupOps], ids: nodeOps.map((o) => o.node.id) }
}

// Ctrl+D: copy and paste in one go, beside the blocks, without touching the clipboard. null when nothing can be copied.
export function duplicateOps(graph, ids) {
  const payload = copyOf(graph, ids)
  if (!payload) return null
  const w = (n) => n.size?.w ?? NODE_SIZE.w
  return pasteOps(graph, payload, { x: Math.max(...payload.nodes.map((n) => n.position.x + w(n))) + PUSH, y: Math.min(...payload.nodes.map((n) => n.position.y)) })
}

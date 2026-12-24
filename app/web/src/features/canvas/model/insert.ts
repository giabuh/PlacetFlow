// SPDX-License-Identifier: Apache-2.0
// Inserting a block on an edge or a free port, shifting downstream blocks to make room, and the drag-and-drop hit tests.
import { END_TOKEN, newBlockOps, PORT_LABEL } from './blocks.ts'
import { portLabelReserve } from './geometry.ts'
import { applyOps, connectOps, moveOps } from './ops.ts'
import { portsOf } from './contract.ts'
import { chainOf, expandGroups } from './groups.ts'
import type { CanvasGraph, CanvasNode, CanvasPoint, CanvasSize, GraphOp, Rect } from './types.ts'

export type FreePort = { source: string; port: string }
export type SpliceChainResult =
  | { ok: true; order: string[]; ops: GraphOp[]; reason?: undefined }
  | { ok: false; reason: string; order?: undefined; ops?: undefined }

const GAP = 80
// Leave a lane for each outcome label and its + button before the next step.
const labelRoom = (node: CanvasNode) => portsOf(node).length > 1 ? portLabelReserve(node, PORT_LABEL(node)) : 0
const byId = (g: CanvasGraph, id: string): CanvasNode | undefined => g.nodes.find((n) => n.id === id)
const box = (n: { position: CanvasPoint; size: CanvasSize }, p: CanvasPoint = n.position): Rect => ({ x: p.x, y: p.y, w: n.size.w, h: n.size.h })
const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

// Anything (any block or note, wired or not) the inserted block (or chain: its bounding box) lands on is pushed right, and so is whatever that push lands on.
export function makeRoomOps(graph: CanvasGraph, insertedId: string | string[]): GraphOp[] {
  const ids = [insertedId].flat()
  const parts = ids.map((id) => {
    const node = byId(graph, id)!
    const body = box(node)
    return { ...body, w: body.w + labelRoom(node) }
  })
  const x0 = Math.min(...parts.map((b) => b.x))
  const y0 = Math.min(...parts.map((b) => b.y))
  const ins = { x: x0, y: y0, w: Math.max(...parts.map((b) => b.x + b.w)) - x0, h: Math.max(...parts.map((b) => b.y + b.h)) - y0 }
  const items = new Map([...graph.nodes, ...graph.notes].filter((n) => !ids.includes(n.id)).map((n) => [n.id, n]))
  const dx = ins.w + GAP
  const moved = new Map<string, Rect>()
  // A shifted item can land on the next one, so repeat until nothing new is pushed.
  for (let grew = true; grew;) {
    grew = false
    for (const [id, n] of items) {
      if (moved.has(id)) continue
      const body = box(n)
      if (!overlaps(body, ins) && ![...moved.values()].some((other) => overlaps(body, other))) continue
      // A shifted block's free handle must stay clickable beside its label.
      const free = 'kind' in n && portsOf(n).some((port) => !graph.edges.some((e) => e.source === id && e.port === port))
      const extra = 'kind' in n ? labelRoom(n) + (free ? 56 : 0) : 0
      moved.set(id, { ...body, x: body.x + dx, w: body.w + extra })
      grew = true
    }
  }
  return moveOps(Object.fromEntries([...moved].map(([id, { x, y }]) => [id, { x, y }])))
}

const rightOf = (src: CanvasNode): CanvasPoint => ({ x: src.position.x + src.size.w + GAP + labelRoom(src), y: src.position.y })

// After `first` (which puts block `id` right of `source`), wires `source:port` to it, then the extra ops, and makes room: one undo step.
function wireOps(graph: CanvasGraph, first: GraphOp[], id: string, source: string, port: string, extra: { remove: GraphOp[]; target?: string }): GraphOp[] {
  let g = applyOps(graph, first)
  const all = [...first]
  const step = (more: GraphOp[]): void => { g = applyOps(g, more); all.push(...more) }
  step(extra.remove)
  step(connectOps(g, { source, port, target: id }))
  if (extra.target) {
    const out = portsOf(byId(g, id)!)[0]
    if (out === undefined) throw new Error(`insert: ${byId(g, id)!.kind} has no output to carry on`)
    step(connectOps(g, { source: id, port: out, target: extra.target }))
  }
  return [...all, ...makeRoomOps(g, id)]
}

function insertOps(graph: CanvasGraph, source: string, kind: string, port: string, extra: { remove: GraphOp[]; target?: string }): { id: string; ops: GraphOp[] } {
  const { id, ops } = newBlockOps(graph, kind, rightOf(byId(graph, source)!))
  return { id, ops: wireOps(graph, ops, id, source, port, extra) }
}

export function insertOnEdgeOps(graph: CanvasGraph, edgeId: string, kind: string): { id: string; ops: GraphOp[] } {
  const e = graph.edges.find((x) => x.id === edgeId)
  if (!e) throw new Error(`insert: no edge ${edgeId}`)
  return insertOps(graph, e.source, kind, e.port, { remove: [{ op: 'removeEdge', id: e.id }], target: e.target })
}

// A block on the board with no edge yet, dropped on an edge: it moves where an inserted block would go, then the same wiring.
export function insertExistingOnEdgeOps(graph: CanvasGraph, nodeId: string, edgeId: string): GraphOp[] {
  const e = graph.edges.find((x) => x.id === edgeId)
  if (!e) throw new Error(`insert: no edge ${edgeId}`)
  const n = byId(graph, nodeId)
  if (!n) throw new Error(`insert: no block ${nodeId}`)
  if (n.kind === 'start') throw new Error('insert: the start has no input')
  if (graph.edges.some((x) => x.source === nodeId || x.target === nodeId)) throw new Error(`insert: ${nodeId} is already connected`)
  return wireOps(graph, moveOps({ [nodeId]: rightOf(byId(graph, e.source)!) }), nodeId, e.source, e.port, { remove: [{ op: 'removeEdge', id: e.id }], target: e.target })
}

export const MULTI_WIRED = 'Khối đang nối nhiều đường, hãy tách ra trước khi chèn'
export const OWN_EDGE = 'Không chèn vào đường nối của chính các khối này'

// Splices a chain (`ids`: block ids or collapsed-group ids that form one simple chain, wired or not) into the edge A -[port]-> B:
// A:port -> first, last -> B, the chain's old place healed (P -> S on P's port when it had exactly one wire in and one out, nothing
// to heal when it had none), room made to the right: one undo step. Else { ok: false, reason }: not a chain, the edge is the
// chain's own or adjacent, or the chain has other wiring (MULTI_WIRED: the caller shows it and moves the blocks instead).
export function spliceChainOps(graph: CanvasGraph, ids: string[], edgeId: string): SpliceChainResult {
  const e = graph.edges.find((x) => x.id === edgeId)
  if (!e) throw new Error(`insert: no edge ${edgeId}`)
  const { order, reason } = chainOf(graph, expandGroups(graph, ids), { open: true })
  if (!order) return { ok: false, reason }
  const set = new Set(order)
  if (set.has(e.source) || set.has(e.target)) return { ok: false, reason: OWN_EDGE }
  const into = graph.edges.filter((x) => !set.has(x.source) && set.has(x.target))
  const outOf = graph.edges.filter((x) => set.has(x.source) && !set.has(x.target))
  const [p] = into
  const [s] = outOf
  // Exactly one in and one out heal; none heal nothing; anything else (a loop back, several outs) is refused. P -> P is no wire.
  if (into.length > 1 || outOf.length > 1 || into.length !== outOf.length || (p && p.source === s.target)) return { ok: false, reason: MULTI_WIRED }
  const first = byId(graph, order[0])!
  const at = rightOf(byId(graph, e.source)!)
  let g = graph
  const all: GraphOp[] = []
  const step = (more: GraphOp[]): void => { g = applyOps(g, more); all.push(...more) }
  step(moveOps(Object.fromEntries(order.map((id) => { const q = byId(graph, id)!.position; return [id, { x: q.x + at.x - first.position.x, y: q.y + at.y - first.position.y }] }))))
  step([{ op: 'removeEdge', id: e.id }])
  if (p) {
    step([{ op: 'removeEdge', id: p.id }, { op: 'removeEdge', id: s.id }])
    step(connectOps(g, { source: p.source, port: p.port, target: s.target }))
  }
  step(connectOps(g, { source: e.source, port: e.port, target: order[0] }))
  // The chain's last block carries on from its only out port, or from the first in port order when it has several.
  const out = portsOf(byId(g, order.at(-1)!)!)[0]
  if (out === undefined) return { ok: false, reason: 'Khối cuối không có đường ra' }
  step(connectOps(g, { source: order.at(-1)!, port: out, target: e.target }))
  return { ok: true, order, ops: [...all, ...makeRoomOps(g, order)] }
}

export function insertOnPortOps(graph: CanvasGraph, { source, port }: FreePort, kind: string): { id: string; ops: GraphOp[] } {
  // An end with this outcome that nothing leads to yet is the one that was meant: a second one would leave it over.
  const end = graph.nodes.find((n) => n.kind === 'end' && kind === END_TOKEN + n.props.outcome && !graph.edges.some((e) => e.target === n.id))
  if (end) return { id: end.id, ops: connectOps(graph, { source, port, target: end.id }) }
  return insertOps(graph, source, kind, port, { remove: [] })
}

export function freePorts(graph: CanvasGraph): FreePort[] {
  return graph.nodes.flatMap((n) => portsOf(n).filter((port) => !graph.edges.some((e) => e.source === n.id && e.port === port)).map((port) => ({ source: n.id, port })))
}

function segDist(p: CanvasPoint, a: CanvasPoint, b: CanvasPoint): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = dx * dx + dy * dy
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

export function nearestEdge(graph: CanvasGraph, point: CanvasPoint, edgePaths: Record<string, CanvasPoint[]>, tolerance = 16): string | null {
  let best: string | null = null
  let bestD = Infinity
  for (const [id, pts] of Object.entries(edgePaths)) {
    for (let i = 1; i < pts.length; i++) {
      const d = segDist(point, pts[i - 1], pts[i])
      if (d <= tolerance && d < bestD) { best = id; bestD = d }
    }
  }
  return best
}

export function nearestFreePort(graph: CanvasGraph, point: CanvasPoint, portPoints: Record<string, CanvasPoint>, tolerance = 48): FreePort | null {
  let best: FreePort | null = null
  let bestD = Infinity
  for (const fp of freePorts(graph)) {
    const p = portPoints[`${fp.source}:${fp.port}`]
    const d = p ? Math.hypot(point.x - p.x, point.y - p.y) : Infinity
    if (d <= tolerance && d < bestD) { best = fp; bestD = d }
  }
  return best
}

// A preview is derived from the same edit the board will commit. Selecting a
// continuation changes one newly created edge and keeps the entire edit undoable.
export function continuation(graph: CanvasGraph, ops: GraphOp[]) {
  const removed = ops.find((o) => o.op === 'removeEdge')
  const original = removed && graph.edges.find((e) => e.id === removed.id)
  if (!original) return null
  const onward = ops.find((o) => o.op === 'addEdge' && o.edge.target === original.target)
  if (onward?.op !== 'addEdge') return null
  const added = ops.find((o) => o.op === 'addNode' && o.node.id === onward.edge.source)
  const node = added?.op === 'addNode' ? added.node : byId(graph, onward.edge.source)
  if (!node || !ops.some((o) => o.op === 'addEdge' && o.edge.target === node.id && o.edge.source === original.source)) return null
  const ports = portsOf(node)
  if (ports.length < 2) return null
  return { node, ports, from: original.source, to: original.target, edge: onward.edge.id }
}

export function chooseContinuation(graph: CanvasGraph, ops: GraphOp[], port: string): GraphOp[] {
  const plan = continuation(graph, ops)
  if (!plan?.ports.includes(port)) throw new Error('Chọn trường hợp đi tiếp trước khi chèn.')
  return ops.map((op) => op.op === 'addEdge' && op.edge.id === plan.edge ? { ...op, edge: { ...op.edge, port } } : op)
}

export type InsertTarget = { edge: string; port?: never } | { edge?: never; port: FreePort }

// Dragging a connection out of an occupied handle keeps its destination.
export function insertionTarget(graph: CanvasGraph, source: string, port?: string): InsertTarget | null {
  const selected = graph.edges.find((e) => e.id === source)
  if (selected) return { edge: selected.id }
  const node = byId(graph, source)
  if (!node) return null
  const ports = portsOf(node)
  const out = port ?? (ports.length === 1 ? ports[0] : null)
  if (!out || !ports.includes(out)) return null
  const edge = graph.edges.find((e) => e.source === source && e.port === out)
  return edge ? { edge: edge.id } : { port: { source, port: out } }
}

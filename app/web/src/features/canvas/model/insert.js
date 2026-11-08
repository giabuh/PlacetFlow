// SPDX-License-Identifier: Apache-2.0
// Inserting a block on an edge or a free port, shifting downstream blocks to make room, and the drag-and-drop hit tests.
import { newBlockOps } from './blocks.js'
import { applyOps, connectOps, moveOps } from './ops.js'
import { portsOf } from './contract.js'

const GAP = 80
const byId = (g, id) => g.nodes.find((n) => n.id === id)
const box = (n, p = n.position) => ({ x: p.x, y: p.y, w: n.size.w, h: n.size.h })
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

// Anything (any block or note, wired or not) the inserted block lands on is pushed right, and so is whatever that push lands on.
export function makeRoomOps(graph, insertedId) {
  const ins = byId(graph, insertedId)
  const items = new Map([...graph.nodes, ...graph.notes].filter((n) => n.id !== insertedId).map((n) => [n.id, n]))
  const dx = ins.size.w + GAP
  const moved = new Set()
  // A shifted item can land on the next one, so repeat until nothing new is pushed.
  for (let grew = true; grew;) {
    grew = false
    for (const [id, n] of items) {
      if (moved.has(id)) continue
      const hit = overlaps(box(n), box(ins)) || [...moved].some((m) => overlaps(box(n), box(items.get(m), { x: items.get(m).position.x + dx, y: items.get(m).position.y })))
      if (hit) { moved.add(id); grew = true }
    }
  }
  return moveOps(Object.fromEntries([...moved].map((id) => { const p = items.get(id).position; return [id, { x: p.x + dx, y: p.y }] })))
}

// Adds `kind` right of `source`, wires `source:port` to it, then the extra ops, and makes room: one undo step.
function insertOps(graph, source, kind, port, extra) {
  const src = byId(graph, source)
  const { id, ops } = newBlockOps(graph, kind, { x: src.position.x + src.size.w + GAP, y: src.position.y })
  let g = applyOps(graph, ops)
  const all = [...ops]
  const step = (more) => { g = applyOps(g, more); all.push(...more) }
  step(extra.remove)
  step(connectOps(g, { source, port, target: id }))
  if (extra.target) {
    const out = portsOf(byId(g, id))[0]
    if (out === undefined) throw new Error(`insert: ${kind} has no output to carry on`)
    step(connectOps(g, { source: id, port: out, target: extra.target }))
  }
  return { id, ops: [...all, ...makeRoomOps(g, id)] }
}

export function insertOnEdgeOps(graph, edgeId, kind) {
  const e = graph.edges.find((x) => x.id === edgeId)
  if (!e) throw new Error(`insert: no edge ${edgeId}`)
  return insertOps(graph, e.source, kind, e.port, { remove: [{ op: 'removeEdge', id: e.id }], target: e.target })
}

export const insertOnPortOps = (graph, { source, port }, kind) => insertOps(graph, source, kind, port, { remove: [] })

export function freePorts(graph) {
  return graph.nodes.flatMap((n) => portsOf(n).filter((port) => !graph.edges.some((e) => e.source === n.id && e.port === port)).map((port) => ({ source: n.id, port })))
}

function segDist(p, a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = dx * dx + dy * dy
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

export function nearestEdge(graph, point, edgePaths, tolerance = 16) {
  let best = null
  let bestD = Infinity
  for (const [id, pts] of Object.entries(edgePaths)) {
    for (let i = 1; i < pts.length; i++) {
      const d = segDist(point, pts[i - 1], pts[i])
      if (d <= tolerance && d < bestD) { best = id; bestD = d }
    }
  }
  return best
}

export function nearestFreePort(graph, point, portPoints, tolerance = 48) {
  let best = null
  let bestD = Infinity
  for (const fp of freePorts(graph)) {
    const p = portPoints[`${fp.source}:${fp.port}`]
    const d = p ? Math.hypot(point.x - p.x, point.y - p.y) : Infinity
    if (d <= tolerance && d < bestD) { best = fp; bestD = d }
  }
  return best
}

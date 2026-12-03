// SPDX-License-Identifier: Apache-2.0
// What a drag over the board aims at, in flow coordinates: the edge or free port under the pointer, the blocks the drop
// would push aside (for the look-ahead), the grid-snapped landing spot and whether it hits a block. Pure, for the board.
import { bodySize, portOffset } from './geometry.ts'
import { freePorts, type FreePort } from './insert.ts'
import { dropOps, type DropTarget } from './board-events.ts'
import { applyOps } from './ops.ts'
import { shownBoxes } from './copies.ts'
import type { CanvasGraph, CanvasPoint, GraphOp, Rect } from './types.ts'

const EDGE_R = 24 // screen px
const PORT_R = 28

// The point at fraction t of a Bézier curve of any degree (de Casteljau); two points make a straight segment.
const at = (p: CanvasPoint[], t: number): CanvasPoint => (p.length === 1 ? p[0] : at(p.slice(1).map((q, i) => ({ x: p[i].x + (q.x - p[i].x) * t, y: p[i].y + (q.y - p[i].y) * t })), t))

// Points along a path of M/L/Q/C commands, absolute (what routeOf draws); every curve is cut in `n` steps.
export function pathPoints(d: string, n = 12): CanvasPoint[] {
  const tokens = d.match(/[MLQC]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? []
  const pts: CanvasPoint[] = []
  let cmd = 'M'
  for (let i = 0; i < tokens.length;) {
    if (/[MLQC]/.test(tokens[i])) cmd = tokens[i++]
    const k = ({ M: 2, L: 2, Q: 4, C: 6 } as Record<string, number>)[cmd]
    const v = tokens.slice(i, i + k).map(Number)
    i += k
    const q: CanvasPoint[] = []
    for (let j = 0; j + 1 < v.length; j += 2) q.push({ x: v[j], y: v[j + 1] })
    if (cmd === 'M' || !pts.length) { pts.push(q.at(-1)!); continue }
    const steps = cmd === 'L' ? 1 : n
    const from = pts.at(-1)!
    for (let s = 1; s <= steps; s++) pts.push(at([from, ...q], s / steps))
  }
  return pts
}

function nearest(p: CanvasPoint, a: CanvasPoint, b: CanvasPoint): { d: number; at: CanvasPoint } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = dx * dx + dy * dy
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len))
  const q = { x: a.x + t * dx, y: a.y + t * dy }
  return { d: Math.hypot(p.x - q.x, p.y - q.y), at: q }
}

// Free output ports where the board draws them: on the body's right edge, at the port's row.
export const portPoints = (graph: CanvasGraph): Record<string, CanvasPoint> => Object.fromEntries(freePorts(graph).map(({ source, port }) => {
  const n = graph.nodes.find((x) => x.id === source)!
  return [`${source}:${port}`, { x: n.position.x + bodySize(n).w, y: n.position.y + portOffset(n, port).y }]
}))

// The edge whose route passes within 24 screen px (with the nearest point on it), else the free port within 28; edges win.
export function dropTarget(graph: CanvasGraph, point: CanvasPoint, { routes = {}, ports = portPoints(graph), zoom = 1 }: { routes?: Record<string, { path?: string } | null | undefined>; ports?: Record<string, CanvasPoint>; zoom?: number } = {}): DropTarget | null {
  let best: { d: number; edge: string; at: CanvasPoint } | null = null
  for (const [edge, route] of Object.entries(routes)) {
    if (!route?.path || !graph.edges.some((e) => e.id === edge)) continue
    const pts = pathPoints(route.path)
    for (let i = 1; i < pts.length; i++) {
      const h = nearest(point, pts[i - 1], pts[i])
      if (h.d <= EDGE_R / zoom && (!best || h.d < best.d)) best = { d: h.d, edge, at: h.at }
    }
  }
  if (best) return { edge: best.edge, at: best.at }
  let port: { port: FreePort; at: CanvasPoint } | null = null
  let bd = PORT_R / zoom
  for (const fp of freePorts(graph)) {
    const p = ports[`${fp.source}:${fp.port}`]
    const d = p ? Math.hypot(point.x - p.x, point.y - p.y) : Infinity
    if (d <= bd) { bd = d; port = { port: fp, at: p } }
  }
  return port
}

// How far each drawn item (block, outcome copy, note; board ids) moves under the position ops of `ops`, `skip` (the block
// being placed, or the chain: an id or a list) aside. Only the moves are applied, so the copies keep their ids and follow their sources.
export function shiftOf(graph: CanvasGraph, ops: GraphOp[], skip?: string | string[]): Record<string, { dx: number; dy: number }> {
  const moves = ops.filter((o) => o.op === 'setProps' && o.path === 'position' && ![skip].flat().includes(o.id))
  if (!moves.length) return {}
  const now = Object.fromEntries(shownBoxes(graph).map((b) => [b.id, b]))
  const out: Record<string, { dx: number; dy: number }> = {}
  for (const b of shownBoxes(applyOps(graph, moves))) {
    const a = now[b.id]
    if (a && (a.x !== b.x || a.y !== b.y)) out[b.id] = { dx: b.x - a.x, dy: b.y - a.y }
  }
  return out
}

// The moves the drop of `kind` on `target` makes room with (makeRoomOps inside the insert), for the look-ahead shift.
export const shiftFor = (graph: CanvasGraph, kind: string, target?: DropTarget | null): Record<string, { dx: number; dy: number }> => shiftOf(graph, dropOps(graph, kind, { x: 0, y: 0 }, { target }))

export const snap = (point: CanvasPoint, grid = 16): CanvasPoint => ({ x: Math.round(point.x / grid) * grid, y: Math.round(point.y / grid) * grid })

// True when the box overlaps a drawn block body (outcome copies included, notes not): the placeholder turns red.
export function placeHits(graph: CanvasGraph, box: Rect): boolean {
  return shownBoxes(graph).some((b) => b.kind !== 'note' && box.x < b.x + b.w && b.x < box.x + box.w && box.y < b.y + b.h && b.y < box.y + box.h)
}

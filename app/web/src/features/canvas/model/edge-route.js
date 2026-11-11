// SPDX-License-Identifier: Apache-2.0
// Live edge routes: computed from block boxes on every rebuild, never stored (spec 2026-11-11 §2.2).
import { bodySize, LABEL_H, portLabelReserve } from './geometry.js'
import { splitEnds } from './layout.js'

const STEP = 16 // gap to the port / input, and between shared lanes
const MARGIN = 24
const SAMPLES = 24
const RADIUS = 8

// Block body + label area below + port-label reserve on the right. `extra` is the seam for outcome-copy boxes.
export function boxesOf(graph, labelsOf, extra = []) {
  const hidden = splitEnds(graph)
  const boxes = graph.nodes.filter((n) => !hidden.has(n.id)).map((n) => {
    const b = bodySize(n)
    return { id: n.id, x: n.position.x, y: n.position.y, w: b.w + portLabelReserve(n, labelsOf?.(n)), h: b.h + LABEL_H }
  })
  return [...boxes, ...extra]
}

const bezierPts = ({ sx, sy, tx, ty }, n) => {
  const dx = Math.max(40, Math.abs(tx - sx) / 2)
  const pts = []
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1), u = 1 - t
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t
    pts.push({ x: a * sx + b * (sx + dx) + c * (tx - dx) + d * tx, y: (a + b) * sy + (c + d) * ty })
  }
  return pts
}

const inside = (p, b) => p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h
const others = (e, boxes) => boxes.filter((b) => b.id !== e.sourceId && b.id !== e.targetId)
const isBack = (e) => e.back || e.tx <= e.sx
const blocked = (e, boxes) => { const o = others(e, boxes); return bezierPts(e, SAMPLES).some((p) => o.some((b) => inside(p, b))) }

// Edges sharing a side and an overlapping x-span step 16px further from the boxes.
export function assignLanes(edges, boxes) {
  const lanes = {}
  const placed = [] // { side, x0, x1 }
  const maxBottom = Math.max(0, ...boxes.map((b) => b.y + b.h))
  const back = edges.filter(isBack).sort((a, b) => Math.abs(a.tx - a.sx) - Math.abs(b.tx - b.sx)) // wider loops lie outside nested ones
  back.forEach((e, k) => { lanes[e.id] = { kind: 'back', laneY: maxBottom + 32 + STEP * k } })
  for (const e of edges) {
    if (isBack(e)) continue
    if (!blocked(e, boxes)) { lanes[e.id] = { kind: 'bezier' }; continue }
    const x0 = e.sx, x1 = e.tx
    const span = others(e, boxes).filter((b) => b.x < x1 && b.x + b.w > x0)
    const top = Math.min(e.sy, e.ty, ...span.map((b) => b.y)) - MARGIN
    const bottom = Math.max(e.sy, e.ty, ...span.map((b) => b.y + b.h)) + MARGIN
    const side = Math.abs(e.sy - top) <= Math.abs(e.sy - bottom) ? 'top' : 'bottom'
    const k = placed.filter((p) => p.side === side && p.x0 < x1 && p.x1 > x0).length
    placed.push({ side, x0, x1 })
    lanes[e.id] = { kind: 'lane', laneY: side === 'top' ? top - STEP * k : bottom + STEP * k }
  }
  return lanes
}

// Polyline with rounded corners.
function rounded(pts, r) {
  let d = `M${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1]
    const la = Math.hypot(p.x - a.x, p.y - a.y), lb = Math.hypot(b.x - p.x, b.y - p.y)
    const ra = Math.min(r, la / 2), rb = Math.min(r, lb / 2)
    d += `L${p.x + ((a.x - p.x) / la) * ra} ${p.y + ((a.y - p.y) / la) * ra}`
    d += `Q${p.x} ${p.y} ${p.x + ((b.x - p.x) / lb) * rb} ${p.y + ((b.y - p.y) / lb) * rb}`
  }
  const last = pts[pts.length - 1]
  return d + `L${last.x} ${last.y}`
}

export function routeOf(edge, boxes, lanes) {
  const { sx, sy, tx, ty } = edge
  const lane = lanes?.[edge.id] ?? assignLanes([{ ...edge, id: edge.id ?? '_' }], boxes)[edge.id ?? '_']
  if (lane.kind === 'bezier') {
    const dx = Math.max(40, Math.abs(tx - sx) / 2)
    return { kind: 'bezier', path: `M${sx} ${sy}C${sx + dx} ${sy} ${tx - dx} ${ty} ${tx} ${ty}`, mid: { x: (sx + tx) / 2, y: (sy + ty) / 2 } }
  }
  const y = lane.laneY
  const x0 = sx + STEP, x1 = tx - STEP
  const pts = [{ x: sx, y: sy }, { x: x0, y: sy }, { x: x0, y }, { x: x1, y }, { x: x1, y: ty }, { x: tx, y: ty }]
  return { kind: lane.kind, laneY: y, path: rounded(pts, RADIUS), mid: { x: (x0 + x1) / 2, y } }
}

export function insertSpot(route) {
  return route.mid
}

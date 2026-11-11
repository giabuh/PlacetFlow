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
const overlaps = (a0, a1, b0, b1) => a0 < b1 && a1 > b0
const bottomOf = (b) => b.y + b.h
const GAP = 12 // clearance beside a box edge for a vertical column

// Vertical columns of a lane at y: the source one just right of the boxes it passes (own label area included), the target one in the gap before the input.
function columns(e, y, boxes) {
  const o = others(e, boxes)
  const src = boxes.find((b) => b.id === e.sourceId)
  const settle = (x, y0, y1, pool, dir) => {
    for (let i = 0; i < 8; i++) {
      const hit = pool.filter((b) => overlaps(b.y, bottomOf(b), Math.min(y0, y1), Math.max(y0, y1)) && b.x - 1 < x && x < b.x + b.w + 1)
      if (!hit.length) break
      x = dir > 0 ? Math.max(...hit.map((b) => b.x + b.w)) + GAP : Math.min(...hit.map((b) => b.x)) - GAP
    }
    return x
  }
  const xs = settle(e.sx + GAP, e.sy, y, src ? [...o, src] : o, 1)
  const xt = Math.max(settle(e.tx - STEP, e.ty, y, o, -1), isBack(e) ? -Infinity : xs) // a forward lane never doubles back
  return { xs, xt }
}

function pointsOf(e, y, boxes) {
  const { xs, xt } = columns(e, y, boxes)
  return [{ x: e.sx, y: e.sy }, { x: xs, y: e.sy }, { x: xs, y }, { x: xt, y }, { x: xt, y: e.ty }, { x: e.tx, y: e.ty }]
}

const hitsBox = (pts, o) => pts.slice(1).some((q, i) => {
  const p = pts[i]
  const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y)
  return o.some((b) => x1 > b.x && x0 < b.x + b.w && y1 > b.y && y0 < bottomOf(b))
})

// Deterministic: back edges first (by span, id), then blocked forward ones (by span, id). A lane keeps 16px from every
// lane already taken on its side over an overlapping x-span, and steps to the other side or further out when it would cut a block.
export function assignLanes(edges, boxes) {
  const lanes = {}
  const taken = [] // { side, x0, x1, y }
  const bySpan = (a, b) => Math.abs(a.tx - a.sx) - Math.abs(b.tx - b.sx) || String(a.id).localeCompare(String(b.id))
  const maxBottom = Math.max(...boxes.map(bottomOf), ...edges.flatMap((e) => [e.sy, e.ty]))
  const span = (e) => [Math.min(e.sx, e.tx), Math.max(e.sx, e.tx)]
  const free = (side, x0, x1, y) => !taken.some((t) => t.side === side && overlaps(t.x0, t.x1, x0, x1) && Math.abs(t.y - y) < STEP)
  const take = (e, kind, side, y) => { const [x0, x1] = span(e); taken.push({ side, x0, x1, y }); lanes[e.id] = { kind, laneY: y } }

  edges.filter(isBack).sort(bySpan).forEach((e, k) => take(e, 'back', 'bottom', maxBottom + 32 + STEP * k))
  for (const e of edges.filter((x) => !isBack(x)).sort(bySpan)) {
    if (e.tx - e.sx < 2 * STEP || !blocked(e, boxes)) { lanes[e.id] = { kind: 'bezier' }; continue } // too short for a lane
    const o = others(e, boxes)
    const under = o.filter((b) => overlaps(b.x, b.x + b.w, e.sx, e.tx))
    const base = { top: Math.min(e.sy, e.ty, ...under.map((b) => b.y)) - MARGIN, bottom: Math.max(e.sy, e.ty, ...under.map(bottomOf)) + MARGIN }
    const pref = Math.abs(e.sy - base.top) <= Math.abs(e.sy - base.bottom) ? 'top' : 'bottom'
    const sides = [pref, pref === 'top' ? 'bottom' : 'top']
    const [x0, x1] = span(e)
    // first y on a side, at least i steps out, that keeps 16px from the lanes already taken there
    const slot = (side, i) => { let y; do y = base[side] + (side === 'top' ? -STEP : STEP) * i++; while (!free(side, x0, x1, y)); return y }
    let pick = null
    for (let i = 0; i <= 6 && !pick; i++) {
      for (const side of sides) {
        const y = slot(side, i)
        if (!hitsBox(pointsOf(e, y, boxes), o)) { pick = { side, y }; break }
      }
    }
    if (!pick) pick = { side: pref, y: slot(pref, 0) } // accepted despite the hit
    take(e, 'lane', pick.side, pick.y)
  }
  return lanes
}

// Polyline with rounded corners; repeated points are dropped and the radius is clamped to half the shorter neighbour.
function rounded(all, r) {
  const pts = all.filter((p, i) => i === 0 || p.x !== all[i - 1].x || p.y !== all[i - 1].y)
  let d = `M${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1]
    const la = Math.hypot(p.x - a.x, p.y - a.y), lb = Math.hypot(b.x - p.x, b.y - p.y)
    const k = Math.min(r, la / 2, lb / 2)
    d += `L${p.x + ((a.x - p.x) / la) * k} ${p.y + ((a.y - p.y) / la) * k}`
    d += `Q${p.x} ${p.y} ${p.x + ((b.x - p.x) / lb) * k} ${p.y + ((b.y - p.y) / lb) * k}`
  }
  const last = pts[pts.length - 1]
  return d + `L${last.x} ${last.y}`
}

export function routeOf(edge, boxes, lanes) {
  const { sx, sy, tx, ty } = edge
  const id = edge.id ?? '_'
  // an edge missing from a passed lanes map is routed alone (no stacking with the others)
  const lane = lanes?.[id] ?? assignLanes([{ ...edge, id }], boxes)[id]
  if (lane.kind === 'bezier') {
    const dx = Math.max(40, Math.abs(tx - sx) / 2)
    return { kind: 'bezier', path: `M${sx} ${sy}C${sx + dx} ${sy} ${tx - dx} ${ty} ${tx} ${ty}`, mid: { x: (sx + tx) / 2, y: (sy + ty) / 2 } }
  }
  const y = lane.laneY
  const pts = pointsOf(edge, y, boxes)
  return { kind: lane.kind, laneY: y, path: rounded(pts, RADIUS), mid: { x: (pts[2].x + pts[3].x) / 2, y } }
}

export function insertSpot(route) {
  return route.mid
}

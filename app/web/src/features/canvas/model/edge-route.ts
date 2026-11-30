// SPDX-License-Identifier: Apache-2.0
// Live edge routes: computed from block boxes on every rebuild, never stored (spec 2026-11-11 §2.2).
import { bodySize, LABEL_H, portLabelReserve } from './geometry.ts'
import { splitEnds } from './layout.ts'
import type { CanvasBox, CanvasNode, CanvasPoint, EdgeGeo, EdgeLane, EdgeRoute, FoldedCanvasGraph } from './types.ts'

type Side = 'top' | 'bottom'
type TakenLane = { side: Side; x0: number; x1: number; y: number }
type TrackedLane = Extract<EdgeLane, { kind: 'lane' | 'back' }>

const STEP = 16 // gap to the port / input, and between shared lanes
const MARGIN = 24
const SAMPLES = 24
const RADIUS = 8

// Block body + label area below + port-label reserve on the right. `extra` is the seam for outcome-copy boxes.
export function boxesOf(graph: FoldedCanvasGraph, labelsOf?: ((n: CanvasNode) => Record<string, string>) | null, extra: CanvasBox[] = []): CanvasBox[] {
  const hidden = splitEnds(graph)
  const boxes: CanvasBox[] = graph.nodes.filter((n) => !hidden.has(n.id)).map((n) => {
    const b = bodySize(n)
    return { id: n.id, x: n.position.x, y: n.position.y, w: b.w + portLabelReserve(n, labelsOf?.(n)), h: b.h + LABEL_H }
  })
  return [...boxes, ...extra]
}

const bezierPts = ({ sx, sy, tx, ty }: EdgeGeo, n: number): CanvasPoint[] => {
  const dx = Math.max(40, Math.abs(tx - sx) / 2)
  const pts: CanvasPoint[] = []
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1), u = 1 - t
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t
    pts.push({ x: a * sx + b * (sx + dx) + c * (tx - dx) + d * tx, y: (a + b) * sy + (c + d) * ty })
  }
  return pts
}

const inside = (p: CanvasPoint, b: CanvasBox): boolean => p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h
// A group frame (`members`) is no obstacle to an edge that starts or ends inside it.
const others = (e: EdgeGeo, boxes: CanvasBox[]): CanvasBox[] => boxes.filter((b) => b.id !== e.sourceId && b.id !== e.targetId && !b.members?.some((m) => m === e.sourceId || m === e.targetId))
const isBack = (e: EdgeGeo): boolean => e.back || e.tx <= e.sx
const blocked = (e: EdgeGeo, boxes: CanvasBox[]): boolean => { const o = others(e, boxes); return bezierPts(e, SAMPLES).some((p) => o.some((b) => inside(p, b))) }
const overlaps = (a0: number, a1: number, b0: number, b1: number): boolean => a0 < b1 && a1 > b0
const bottomOf = (b: CanvasBox): number => b.y + b.h
const GAP = 12 // clearance beside a box edge for a vertical column

// Vertical columns of a lane at y: the source one just right of the boxes it passes (own label area included), the target one in the gap before the input.
function columns(e: EdgeGeo, y: number, boxes: CanvasBox[]): { xs: number; xt: number } {
  const o = others(e, boxes)
  const src = boxes.find((b) => b.id === e.sourceId)
  const settle = (x: number, y0: number, y1: number, pool: CanvasBox[], dir: number): number => {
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

// `lane.ds` / `lane.dt` shift the columns out of each other's way (see assignLanes); kept relative so a drag moves them along.
function pointsOf(e: EdgeGeo, y: number, boxes: CanvasBox[], lane: { ds?: number; dt?: number } = {}): CanvasPoint[] {
  const c = columns(e, y, boxes)
  const xs = c.xs + (lane.ds ?? 0)
  const xt = isBack(e) ? c.xt - (lane.dt ?? 0) : Math.max(c.xt - (lane.dt ?? 0), xs)
  return [{ x: e.sx, y: e.sy }, { x: xs, y: e.sy }, { x: xs, y }, { x: xt, y }, { x: xt, y: e.ty }, { x: e.tx, y: e.ty }]
}

// Into a copy moved off its port's line: along the port's line, then down (or up) one STEP before the circle.
const dropPoints = (e: EdgeGeo): CanvasPoint[] => [{ x: e.sx, y: e.sy }, { x: e.tx - STEP, y: e.sy }, { x: e.tx - STEP, y: e.ty }, { x: e.tx, y: e.ty }]

const hitsBox = (pts: CanvasPoint[], o: CanvasBox[]): boolean => pts.slice(1).some((q, i) => {
  const p = pts[i]
  const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y)
  return o.some((b) => x1 > b.x && x0 < b.x + b.w && y1 > b.y && y0 < bottomOf(b))
})

// Deterministic: blocked forward edges first (by span, port distance from the middle, id), then back edges below them.
// A lane takes the side of its port (below the middle → below, above → above, middle → toward the target; spec §7.1
// point 3), keeps 16px from every lane already taken on its side over an overlapping x-span, and steps to the other side
// or further out when it would cut a block. Then every vertical gets its own column (point 1). Edges into one input end
// in a short shared run (point 5).
export function assignLanes(edges: EdgeGeo[], boxes: CanvasBox[]): Record<string, EdgeLane> {
  const lanes: Record<string, EdgeLane> = {}
  const taken: TakenLane[] = [] // { side, x0, x1, y }
  const bySpan = (a: EdgeGeo, b: EdgeGeo): number => Math.abs(a.tx - a.sx) - Math.abs(b.tx - b.sx) || String(a.id).localeCompare(String(b.id))
  const span = (e: EdgeGeo): [number, number] => [Math.min(e.sx, e.tx), Math.max(e.sx, e.tx)]
  const free = (side: Side, x0: number, x1: number, y: number): boolean => !taken.some((t) => t.side === side && overlaps(t.x0, t.x1, x0, x1) && Math.abs(t.y - y) < STEP)
  const take = (e: EdgeGeo, kind: 'lane' | 'back', side: Side, y: number): void => { const [x0, x1] = span(e); taken.push({ side, x0, x1, y }); lanes[e.id!] = { kind, laneY: y } }
  const into: Record<string, number> = {}
  for (const e of edges) if (!isBack(e)) into[e.targetId!] = (into[e.targetId!] ?? 0) + 1

  const outward = (e: EdgeGeo): number => (e.mid == null ? 0 : Math.abs(e.sy - e.mid))
  // a port further from its block's middle takes the outer lane, so lanes from one block nest
  for (const e of edges.filter((x) => !isBack(x)).sort((a, b) => Math.abs(a.tx - a.sx) - Math.abs(b.tx - b.sx) || outward(a) - outward(b) || String(a.id).localeCompare(String(b.id)))) {
    if (e.drop && Math.abs(e.ty - e.sy) >= STEP) { lanes[e.id!] = { kind: 'drop' }; continue }
    if (e.tx - e.sx < 2 * STEP || !blocked(e, boxes)) { lanes[e.id!] = { kind: 'bezier', ...(into[e.targetId!] > 1 && { merge: true }) }; continue } // too short for a lane
    const o = others(e, boxes)
    const under = o.filter((b) => overlaps(b.x, b.x + b.w, e.sx, e.tx))
    const base = { top: Math.min(e.sy, e.ty, ...under.map((b) => b.y)) - MARGIN, bottom: Math.max(e.sy, e.ty, ...under.map(bottomOf)) + MARGIN }
    const near: Side = Math.abs(e.sy - base.top) <= Math.abs(e.sy - base.bottom) ? 'top' : 'bottom'
    const toward: Side = e.ty < e.sy ? 'top' : e.ty > e.sy ? 'bottom' : near
    const pref: Side = e.mid == null ? near : e.sy < e.mid - 1 ? 'top' : e.sy > e.mid + 1 ? 'bottom' : toward
    const sides: Side[] = [pref, pref === 'top' ? 'bottom' : 'top']
    const [x0, x1] = span(e)
    // first y on a side, at least i steps out, that keeps 16px from the lanes already taken there
    const slot = (side: Side, i: number): number => { let y: number; do y = base[side] + (side === 'top' ? -STEP : STEP) * i++; while (!free(side, x0, x1, y)); return y }
    let pick: { side: Side; y: number } | null = null
    for (let i = 0; i <= 6 && !pick; i++) {
      for (const side of sides) {
        const y = slot(side, i)
        if (!hitsBox(pointsOf(e, y, boxes), o)) { pick = { side, y }; break }
      }
    }
    if (!pick) pick = { side: pref, y: slot(pref, 0) } // accepted despite the hit
    take(e, 'lane', pick.side, pick.y)
  }
  // back edges stay lowest: under every box and every forward lane below the row
  const low = Math.max(...boxes.map(bottomOf), ...edges.flatMap((e) => [e.sy, e.ty]), ...taken.filter((t) => t.side === 'bottom').map((t) => t.y))
  edges.filter(isBack).sort(bySpan).forEach((e, k) => take(e, 'back', 'bottom', low + 32 + STEP * k))
  spreadColumns(edges, boxes, lanes)
  return lanes
}

// One column per vertical (point 1): requests go outermost first, each takes its settled x or steps away from its block
// (right at the source, left at the input) until it is STEP clear of every column over an overlapping height. Outer lanes
// so sit nearest their block and lanes into one input nest instead of crossing. A step that would enter a box stops.
function spreadColumns(edges: EdgeGeo[], boxes: CanvasBox[], lanes: Record<string, EdgeLane>): void {
  const cols = edges.filter((e) => lanes[e.id!]?.kind === 'drop').map((e) => ({ id: e.id!, x: e.tx - STEP, y0: Math.min(e.sy, e.ty), y1: Math.max(e.sy, e.ty) }))
  const reqs: { e: EdgeGeo; key: 'ds' | 'dt'; x: number; dir: number; y0: number }[] = []
  for (const e of edges) {
    const l = lanes[e.id!]
    if (l?.kind !== 'lane' && l?.kind !== 'back') continue
    const { xs, xt } = columns(e, l.laneY, boxes)
    reqs.push({ e, key: 'ds', x: xs, dir: 1, y0: e.sy }, { e, key: 'dt', x: xt, dir: -1, y0: e.ty })
  }
  const far = (r: { e: EdgeGeo; y0: number }): number => Math.abs((lanes[r.e.id!] as TrackedLane).laneY - r.y0)
  reqs.sort((a, b) => far(b) - far(a) || String(a.e.id).localeCompare(String(b.e.id)) || a.key.localeCompare(b.key))
  for (const r of reqs) {
    const y = (lanes[r.e.id!] as TrackedLane).laneY, y0 = Math.min(r.y0, y), y1 = Math.max(r.y0, y)
    const o = others(r.e, boxes)
    const clash = (x: number): boolean => cols.some((c) => c.id !== r.e.id && Math.abs(c.x - x) < STEP && overlaps(c.y0, c.y1, y0, y1))
    const inBox = (x: number): boolean => o.some((b) => x > b.x && x < b.x + b.w && overlaps(b.y, bottomOf(b), y0, y1))
    let x = r.x
    for (let i = 0; i < 8 && clash(x) && !inBox(x + r.dir * STEP); i++) x += r.dir * STEP
    cols.push({ id: r.e.id!, x, y0, y1 })
    if (x !== r.x) (lanes[r.e.id!] as TrackedLane)[r.key] = Math.abs(x - r.x)
  }
}

// Polyline with rounded corners; repeated points are dropped and the radius is clamped to half the shorter neighbour.
function rounded(all: CanvasPoint[], r: number): string {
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

const MERGE = 24 // the shared run of edges into one input

export function routeOf(edge: EdgeGeo, boxes: CanvasBox[], lanes?: Record<string, EdgeLane>): EdgeRoute {
  const { sx, sy, tx, ty } = edge
  const id = edge.id ?? '_'
  // an edge missing from a passed lanes map is routed alone (no stacking with the others)
  const lane = lanes?.[id] ?? assignLanes([{ ...edge, id }], boxes)[id]
  if (lane.kind === 'bezier') {
    const mx = lane.merge && tx - sx > 2 * MERGE ? tx - MERGE : tx // a short gap has no room for the run
    const dx = Math.max(40, Math.abs(mx - sx) / 2)
    return { kind: 'bezier', path: `M${sx} ${sy}C${sx + dx} ${sy} ${mx - dx} ${ty} ${mx} ${ty}${mx !== tx ? `L${tx} ${ty}` : ''}`, mid: { x: (sx + tx) / 2, y: (sy + ty) / 2 } }
  }
  if (lane.kind === 'drop') {
    const pts = dropPoints(edge)
    return { kind: 'drop', path: rounded(pts, RADIUS), mid: { x: (sx + pts[1].x) / 2, y: sy } }
  }
  const y = lane.laneY
  const pts = pointsOf(edge, y, boxes, lane)
  return { kind: lane.kind, laneY: y, path: rounded(pts, RADIUS), mid: { x: (pts[2].x + pts[3].x) / 2, y } }
}

export function insertSpot(route: EdgeRoute): CanvasPoint {
  return route.mid
}

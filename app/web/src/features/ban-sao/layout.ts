// SPDX-License-Identifier: Apache-2.0
// Layout of the twin with dagre (spec 10, C4), left to right. Pure: no force simulation, no animation. Used by the explorer
// and the showcase. `x`, `y` are the top-left corner of a node; `points` of an edge run from its source to its target
// (in layoutFitting, from its left end to its right end, with `d` the curve between them). layoutFitting keeps dagre's ranks and order but folds a crowded rank into side-by-side columns, as many as make the
// drawing about the frame's shape: the twin has dozens of people, roles and budgets around a few units, which dagre
// alone draws as one strip far taller (or, top to bottom, wider) than any screen.
import dagre from '@dagrejs/dagre'
import { sCurve, type Point2D } from '../../ui/graph-draw.ts'

export type LayoutNodeInput = { key: string; kind?: string }
export type LayoutEdgeInput = { src: string; dst: string; kind?: string }
export type LayoutBox = { key: string; x: number; y: number; w: number; h: number }
export type LayoutEdge = { src: string; dst: string; points: Point2D[]; d?: string }
export type LayoutResult = { nodes: LayoutBox[]; edges: LayoutEdge[]; width: number; height: number }
export type FittingEdge = { src: string; dst: string; points: Point2D[]; d: string }
export type FittingResult = { nodes: LayoutBox[]; edges: FittingEdge[]; width: number; height: number }
export type CirclePoint = { key: string; cx: number; cy: number; r?: number }
export type RadialNode = { key: string; parentKey?: string | null; cx: number; cy: number; r: number; x: number; y: number; w: number; h: number }
export type RadialEdge = { src: string; dst: string; kind: string; points: Point2D[]; d: string; arrow: string; mx: number; my: number; angle: number }
export type RadialResult = { nodes: RadialNode[]; edges: RadialEdge[]; width: number; height: number }

export const NODE_W = 200
export const NODE_H = 52
const MARGIN = 24
const RANK_GAP = 90
const COLUMN_GAP = 24
const ROW_GAP = 16

export function layoutGraph(nodes: LayoutNodeInput[], edges: LayoutEdgeInput[]): LayoutResult {
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: 'LR', nodesep: 28, ranksep: RANK_GAP, marginx: MARGIN, marginy: MARGIN })
  g.setDefaultEdgeLabel(() => ({}))
  const keys = new Set<string>()
  for (const n of nodes) if (!keys.has(n.key)) { keys.add(n.key); g.setNode(n.key, { width: NODE_W, height: NODE_H }) }
  const seen = new Set<string>()
  const drawn: LayoutEdgeInput[] = []
  for (const e of edges) {
    const id = `${e.src}|${e.dst}`
    if (e.src === e.dst || !keys.has(e.src) || !keys.has(e.dst) || seen.has(id)) continue
    seen.add(id)
    g.setEdge(e.src, e.dst)
    drawn.push(e)
  }
  if (!keys.size) return { nodes: [], edges: [], width: 0, height: 0 }
  dagre.layout(g)
  const { width, height } = g.graph() as { width: number; height: number }
  return {
    nodes: [...keys].map((key) => { const p = g.node(key); return { key, x: p.x - NODE_W / 2, y: p.y - NODE_H / 2, w: NODE_W, h: NODE_H } }),
    edges: drawn.map((e) => ({ src: e.src, dst: e.dst, points: g.edge(e.src, e.dst).points.map(({ x, y }: Point2D) => ({ x, y })) })),
    width, height,
  }
}

// Ranks of dagre's drawing, left to right, each in dagre's order (top to bottom), which keeps crossings few.
function ranksOf(laid: LayoutResult): string[][] {
  const by = new Map<number, LayoutBox[]>()
  for (const n of laid.nodes) { const x = Math.round(n.x); by.set(x, [...(by.get(x) ?? []), n]) }
  return [...by].sort((a, b) => a[0] - b[0]).map(([, list]) => list.sort((a, b) => a.y - b.y).map((n) => n.key))
}

// Each rank as columns of at most `rows` nodes, filled top to bottom then left to right; each rank centred vertically.
function place(ranks: string[][], rows: number): { at: Map<string, LayoutBox>; width: number; height: number } {
  const height = MARGIN * 2 + rows * NODE_H + (rows - 1) * ROW_GAP
  const at = new Map<string, LayoutBox>()
  let x = MARGIN
  for (const keys of ranks) {
    const cols = Math.ceil(keys.length / rows)
    const used = Math.min(keys.length, rows)
    const top = (height - (used * NODE_H + (used - 1) * ROW_GAP)) / 2
    keys.forEach((key, i) => at.set(key, { key, x: x + Math.floor(i / rows) * (NODE_W + COLUMN_GAP), y: top + (i % rows) * (NODE_H + ROW_GAP), w: NODE_W, h: NODE_H }))
    x += cols * NODE_W + (cols - 1) * COLUMN_GAP + RANK_GAP
  }
  return { at, width: x - RANK_GAP + MARGIN, height }
}

// aspect: the frame's width / height. Shapes are compared on a log scale, so 2:1 and 1:2 are equally far from 1:1.
export function layoutFitting(nodes: LayoutNodeInput[], edges: LayoutEdgeInput[], aspect = 16 / 9): FittingResult {
  const laid = layoutGraph(nodes, edges)
  if (!laid.nodes.length) return laid as FittingResult
  const ranks = ranksOf(laid)
  const off = (p: { width: number; height: number }) => Math.abs(Math.log(p.width / p.height) - Math.log(aspect))
  let best: { at: Map<string, LayoutBox>; width: number; height: number } | null = null
  for (let rows = 1; rows <= Math.max(...ranks.map((r) => r.length)); rows++) {
    const p = place(ranks, rows)
    if (!best || off(p) < off(best)) best = p
  }
  const { at, width, height } = best!
  return {
    nodes: laid.nodes.map((n) => at.get(n.key)!),
    // From the right edge of the left end to the left edge of the right end: ranks never share an x, so the ends differ.
    edges: laid.edges.map((e) => {
      const [l, r] = at.get(e.src)!.x < at.get(e.dst)!.x ? [at.get(e.src)!, at.get(e.dst)!] : [at.get(e.dst)!, at.get(e.src)!]
      const points = [{ x: l.x + l.w, y: l.y + l.h / 2 }, { x: r.x, y: r.y + r.h / 2 }]
      return { src: e.src, dst: e.dst, points, d: sCurve(points[0], points[1]) }
    }),
    width, height,
  }
}

export const CIRCLE_R = 28
const HUB_KINDS = new Set(['Organization', 'Unit', 'Process', 'Policy'])
const round1 = (n: number): number => Math.round(n * 10) / 10
export const LINK_DIST = 185

export function radiusOf(kind: string | undefined): number {
  if (kind === 'Organization') return 36
  if (HUB_KINDS.has(kind!)) return 32
  return CIRCLE_R
}

// Straight Neo4j relationship line from source circle halo to target circle halo, with arrowhead, midpoint and text angle.
export function circleEdge(srcNode: CirclePoint, dstNode: CirclePoint, kind = ''): RadialEdge {
  const dx = dstNode.cx - srcNode.cx
  const dy = dstNode.cy - srcNode.cy
  const dist = Math.hypot(dx, dy) || 1
  const ux = dx / dist
  const uy = dy / dist
  const nx = -uy
  const ny = ux
  const r1 = (srcNode.r ?? CIRCLE_R) + 5
  const r2 = (dstNode.r ?? CIRCLE_R) + 5
  const sx = srcNode.cx + ux * r1
  const sy = srcNode.cy + uy * r1
  const tx = dstNode.cx - ux * (r2 + 6)
  const ty = dstNode.cy - uy * (r2 + 6)
  const tipX = dstNode.cx - ux * r2
  const tipY = dstNode.cy - uy * r2
  const w1x = tipX - ux * 11 + nx * 5
  const w1y = tipY - uy * 11 + ny * 5
  const w2x = tipX - ux * 11 - nx * 5
  const w2y = tipY - uy * 11 - ny * 5
  let deg = (Math.atan2(dy, dx) * 180) / Math.PI
  if (deg > 90) deg -= 180
  if (deg < -90) deg += 180
  const points = [{ x: round1(sx), y: round1(sy) }, { x: round1(tx), y: round1(ty) }]
  return {
    src: srcNode.key,
    dst: dstNode.key,
    kind,
    points,
    d: `M${round1(sx)} ${round1(sy)} L${round1(tx)} ${round1(ty)}`,
    arrow: `${round1(tipX)},${round1(tipY)} ${round1(w1x)},${round1(w1y)} ${round1(w2x)},${round1(w2y)}`,
    mx: round1((sx + tx) / 2),
    my: round1((sy + ty) / 2),
    angle: round1(deg),
  }
}

// Neo4j-style radial constellation layout: Organization at centre, core hubs in Ring 1, and expanded satellites fanning out
// around their parent hub, followed by a deterministic non-overlap separation pass.
export function layoutRadial(nodes: LayoutNodeInput[], edges: LayoutEdgeInput[]): RadialResult {
  const unique: LayoutNodeInput[] = []
  const byKey = new Map<string, LayoutNodeInput>()
  for (const n of nodes) {
    if (!byKey.has(n.key)) {
      byKey.set(n.key, n)
      unique.push(n)
    }
  }
  if (!unique.length) return { nodes: [], edges: [], width: 0, height: 0 }
  if (unique.length === 1) {
    const n = unique[0]
    const r = radiusOf(n.kind)
    return {
      nodes: [{ key: n.key, cx: 140, cy: 110, r, x: 140 - r, y: 110 - r, w: r * 2, h: r * 2 }],
      edges: [],
      width: 280,
      height: 220,
    }
  }

  const adj = new Map<string, string[]>(unique.map((n) => [n.key, []]))
  const seenEdge = new Set<string>()
  const validEdges: LayoutEdgeInput[] = []
  for (const e of edges) {
    const id = `${e.src}|${e.dst}`
    if (e.src === e.dst || !byKey.has(e.src) || !byKey.has(e.dst) || seenEdge.has(id)) continue
    seenEdge.add(id)
    validEdges.push(e)
    adj.get(e.src)!.push(e.dst)
    adj.get(e.dst)!.push(e.src)
  }

  const root = unique.find((n) => n.kind === 'Organization')
    ?? [...unique].sort((a, b) => (adj.get(b.key)!.length - adj.get(a.key)!.length))[0]

  const depth = new Map<string, number>([[root.key, 0]])
  const parent = new Map<string, string>()
  const children = new Map<string, string[]>(unique.map((n) => [n.key, []]))
  const queue = [root.key]

  // Seed Ring 1 with direct neighbours of root AND any top-level hub (Unit, Process, Policy) so hubs always orbit the centre.
  for (const nb of adj.get(root.key)!) {
    if (!depth.has(nb)) {
      depth.set(nb, 1)
      parent.set(nb, root.key)
      children.get(root.key)!.push(nb)
      queue.push(nb)
    }
  }
  for (const n of unique) {
    if (!depth.has(n.key) && HUB_KINDS.has(n.kind!)) {
      depth.set(n.key, 1)
      parent.set(n.key, root.key)
      children.get(root.key)!.push(n.key)
      queue.push(n.key)
    }
  }

  while (queue.length) {
    const cur = queue.shift()!
    const d = depth.get(cur)!
    if (cur === root.key) continue
    for (const nb of adj.get(cur)!) {
      if (!depth.has(nb)) {
        depth.set(nb, d + 1)
        parent.set(nb, cur)
        children.get(cur)!.push(nb)
        queue.push(nb)
      }
    }
  }

  // Any remaining disconnected nodes orbit in Ring 1 if there are no hubs, or attach to the outer ring.
  const unplaced = unique.filter((n) => !depth.has(n.key)).map((n) => n.key)
  for (const k of unplaced) {
    depth.set(k, 1)
    parent.set(k, root.key)
    children.get(root.key)!.push(k)
  }

  const subCount = (key: string): number => {
    const ch = children.get(key) ?? []
    let total = ch.length
    for (const c of ch) total += subCount(c)
    return total
  }

  const pos = new Map<string, { cx: number; cy: number; angle: number }>([[root.key, { cx: 0, cy: 0, angle: 0 }]])
  const ring1 = children.get(root.key) ?? []
  const weights = ring1.map((k) => 1 + Math.sqrt(subCount(k)) * 0.85)
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1
  const totalSatellites = ring1.reduce((acc, k) => acc + subCount(k), 0)
  const R1 = Math.max(210, ring1.length * 32 + Math.min(260, totalSatellites * 7))

  let cursor = -Math.PI / 2
  ring1.forEach((key, idx) => {
    const span = (weights[idx] / totalWeight) * Math.PI * 2
    const theta = cursor + span / 2
    cursor += span
    pos.set(key, { cx: Math.cos(theta) * R1, cy: Math.sin(theta) * R1, angle: theta })
  })

  // Place deeper levels as outward satellite arcs around their parent.
  const byDepth = [...unique.map((n) => n.key)].filter((k) => (depth.get(k) ?? 0) >= 2)
    .sort((a, b) => depth.get(a)! - depth.get(b)!)
  const placedParent = new Set<string>()
  for (const key of byDepth) {
    const pKey = parent.get(key)
    if (!pKey || placedParent.has(pKey)) continue
    placedParent.add(pKey)
    const pPos = pos.get(pKey) ?? { cx: 0, cy: 0, angle: 0 }
    const sibs = children.get(pKey) ?? []
    const baseAngle = pPos.angle ?? Math.atan2(pPos.cy, pPos.cx)
    const ringCap = 7
    sibs.forEach((sKey, idx) => {
      const tier = Math.floor(idx / ringCap)
      const inTier = idx % ringCap
      const tierCount = Math.min(ringCap, sibs.length - tier * ringCap)
      const dist = 185 + tier * 125
      const spread = tierCount === 1 ? 0 : Math.min(Math.PI * 1.15, Math.max(0.48, (tierCount - 1) * 0.44))
      const theta = tierCount === 1 ? baseAngle : baseAngle - spread / 2 + (spread * inTier) / (tierCount - 1)
      pos.set(sKey, {
        cx: pPos.cx + Math.cos(theta) * dist,
        cy: pPos.cy + Math.sin(theta) * dist,
        angle: theta,
      })
    })
  }

  // Deterministic spring + repulsion pass so connected nodes keep a uniform distance and circles never overlap.
  const keys = unique.map((n) => n.key)
  const MIN_X = 148
  const MIN_Y = 104
  for (let iter = 0; iter < 36; iter++) {
    for (const e of validEdges) {
      const a = pos.get(e.src)!
      const b = pos.get(e.dst)!
      const dx = b.cx - a.cx
      const dy = b.cy - a.cy
      const dist = Math.hypot(dx, dy) || 1
      const target = e.src === root.key || e.dst === root.key ? Math.max(LINK_DIST, R1) : LINK_DIST
      const f = ((dist - target) / dist) * 0.18
      const fx = dx * f
      const fy = dy * f
      if (e.src !== root.key) { a.cx += fx; a.cy += fy }
      if (e.dst !== root.key) { b.cx -= fx; b.cy -= fy }
    }
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        const a = pos.get(keys[i])!
        const b = pos.get(keys[j])!
        const dx = b.cx - a.cx
        const dy = b.cy - a.cy
        if (Math.abs(dx) >= MIN_X || Math.abs(dy) >= MIN_Y) continue
        const norm = Math.hypot(dx / MIN_X, dy / MIN_Y) || 0.001
        if (norm >= 1) continue
        const push = (1 - norm) * 0.42
        const ux = (dx || (i % 2 ? 1 : -1)) / (Math.hypot(dx, dy) || 1)
        const uy = (dy || (j % 2 ? 1 : -1)) / (Math.hypot(dx, dy) || 1)
        const px = ux * MIN_X * push
        const py = uy * MIN_Y * push
        if (keys[i] !== root.key) { a.cx -= px; a.cy -= py }
        if (keys[j] !== root.key) { b.cx += px; b.cy += py }
      }
    }
  }

  const PAD_X = 110
  const PAD_TOP = 64
  const PAD_BOTTOM = 84
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const k of keys) {
    const p = pos.get(k)!
    if (p.cx < minX) minX = p.cx
    if (p.cx > maxX) maxX = p.cx
    if (p.cy < minY) minY = p.cy
    if (p.cy > maxY) maxY = p.cy
  }
  const shiftX = -minX + PAD_X
  const shiftY = -minY + PAD_TOP
  const width = Math.round(maxX - minX + PAD_X * 2)
  const height = Math.round(maxY - minY + PAD_TOP + PAD_BOTTOM)

  const outNodes: RadialNode[] = unique.map((n) => {
    const p = pos.get(n.key)!
    const r = radiusOf(n.kind)
    const cx = round1(p.cx + shiftX)
    const cy = round1(p.cy + shiftY)
    return { key: n.key, parentKey: parent.get(n.key) ?? null, cx, cy, r, x: round1(cx - r), y: round1(cy - r), w: r * 2, h: r * 2 }
  })
  const nodeMap = new Map(outNodes.map((n) => [n.key, n]))
  const outEdges = validEdges.map((e) => circleEdge(nodeMap.get(e.src)!, nodeMap.get(e.dst)!, e.kind))
  return { nodes: outNodes, edges: outEdges, width, height }
}

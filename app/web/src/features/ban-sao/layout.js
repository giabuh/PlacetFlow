// SPDX-License-Identifier: Apache-2.0
// Layout of the twin with dagre (spec 10, C4), left to right. Pure: no force simulation, no animation. Used by the explorer
// and the showcase. `x`, `y` are the top-left corner of a node; `points` of an edge run from its source to its target
// (in layoutFitting, from its left end to its right end, with `d` the curve between them). layoutFitting keeps dagre's ranks and order but folds a crowded rank into side-by-side columns, as many as make the
// drawing about the frame's shape: the twin has dozens of people, roles and budgets around a few units, which dagre
// alone draws as one strip far taller (or, top to bottom, wider) than any screen.
import dagre from '@dagrejs/dagre'
import { sCurve } from '../../ui/graph-draw.js'

export const NODE_W = 200
export const NODE_H = 52
const MARGIN = 24
const RANK_GAP = 90
const COLUMN_GAP = 24
const ROW_GAP = 16

export function layoutGraph(nodes, edges) {
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: 'LR', nodesep: 28, ranksep: RANK_GAP, marginx: MARGIN, marginy: MARGIN })
  g.setDefaultEdgeLabel(() => ({}))
  const keys = new Set()
  for (const n of nodes) if (!keys.has(n.key)) { keys.add(n.key); g.setNode(n.key, { width: NODE_W, height: NODE_H }) }
  const seen = new Set()
  const drawn = []
  for (const e of edges) {
    const id = `${e.src}|${e.dst}`
    if (e.src === e.dst || !keys.has(e.src) || !keys.has(e.dst) || seen.has(id)) continue
    seen.add(id)
    g.setEdge(e.src, e.dst)
    drawn.push(e)
  }
  if (!keys.size) return { nodes: [], edges: [], width: 0, height: 0 }
  dagre.layout(g)
  const { width, height } = g.graph()
  return {
    nodes: [...keys].map((key) => { const p = g.node(key); return { key, x: p.x - NODE_W / 2, y: p.y - NODE_H / 2, w: NODE_W, h: NODE_H } }),
    edges: drawn.map((e) => ({ src: e.src, dst: e.dst, points: g.edge(e.src, e.dst).points.map(({ x, y }) => ({ x, y })) })),
    width, height,
  }
}

// Ranks of dagre's drawing, left to right, each in dagre's order (top to bottom), which keeps crossings few.
function ranksOf(laid) {
  const by = new Map()
  for (const n of laid.nodes) { const x = Math.round(n.x); by.set(x, [...(by.get(x) ?? []), n]) }
  return [...by].sort((a, b) => a[0] - b[0]).map(([, list]) => list.sort((a, b) => a.y - b.y).map((n) => n.key))
}

// Each rank as columns of at most `rows` nodes, filled top to bottom then left to right; each rank centred vertically.
function place(ranks, rows) {
  const height = MARGIN * 2 + rows * NODE_H + (rows - 1) * ROW_GAP
  const at = new Map()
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
export function layoutFitting(nodes, edges, aspect = 16 / 9) {
  const laid = layoutGraph(nodes, edges)
  if (!laid.nodes.length) return laid
  const ranks = ranksOf(laid)
  const off = (p) => Math.abs(Math.log(p.width / p.height) - Math.log(aspect))
  let best = null
  for (let rows = 1; rows <= Math.max(...ranks.map((r) => r.length)); rows++) {
    const p = place(ranks, rows)
    if (!best || off(p) < off(best)) best = p
  }
  const { at, width, height } = best
  return {
    nodes: laid.nodes.map((n) => at.get(n.key)),
    // From the right edge of the left end to the left edge of the right end: ranks never share an x, so the ends differ.
    edges: laid.edges.map((e) => {
      const [l, r] = at.get(e.src).x < at.get(e.dst).x ? [at.get(e.src), at.get(e.dst)] : [at.get(e.dst), at.get(e.src)]
      const points = [{ x: l.x + l.w, y: l.y + l.h / 2 }, { x: r.x, y: r.y + r.h / 2 }]
      return { src: e.src, dst: e.dst, points, d: sCurve(points[0], points[1]) }
    }),
    width, height,
  }
}

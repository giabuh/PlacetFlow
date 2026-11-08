// SPDX-License-Identifier: Apache-2.0
// Layout of the twin with dagre (spec 10, C4), left to right or top to bottom. Pure: no force simulation, no animation.
// Used by the explorer and the showcase. `x`, `y` are the top-left corner of a node; `points` of an edge run from its
// source to its target. layoutFitting takes the direction whose drawing has the frame's shape, so the drawing fills it.
import dagre from '@dagrejs/dagre'

export const NODE_W = 200
export const NODE_H = 52

export function layoutGraph(nodes, edges, { rankdir = 'LR' } = {}) {
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir, nodesep: 28, ranksep: 90, marginx: 24, marginy: 24 })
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

// aspect: the frame's width / height. The two shapes are compared on a log scale, so 2:1 and 1:2 are equally far from 1:1.
export function layoutFitting(nodes, edges, aspect = 16 / 9) {
  const lr = layoutGraph(nodes, edges, { rankdir: 'LR' })
  if (!lr.nodes.length) return lr
  const tb = layoutGraph(nodes, edges, { rankdir: 'TB' })
  const off = (l) => Math.abs(Math.log(l.width / l.height) - Math.log(aspect))
  return off(tb) < off(lr) ? tb : lr
}

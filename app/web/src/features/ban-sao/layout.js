// SPDX-License-Identifier: Apache-2.0
// Left-to-right layout of the twin with dagre (spec 10, C4). Pure: no force simulation, no animation. Used by the explorer
// and the showcase. `x`, `y` are the top-left corner of a node; `points` of an edge run from its source to its target.
import dagre from '@dagrejs/dagre'

export const NODE_W = 160
export const NODE_H = 36

export function layoutGraph(nodes, edges) {
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: 'LR', nodesep: 16, ranksep: 60, marginx: 16, marginy: 16 })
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

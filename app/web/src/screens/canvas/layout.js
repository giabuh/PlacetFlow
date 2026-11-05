// SPDX-License-Identifier: Apache-2.0
// Left-to-right automatic layout of a canvas graph with dagre.
import dagre from '@dagrejs/dagre'

export function autoLayout(graph) {
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: 'LR', nodesep: 40, ranksep: 80 })
  g.setDefaultEdgeLabel(() => ({}))
  for (const n of graph.nodes) g.setNode(n.id, { width: n.size.w, height: n.size.h })
  for (const e of graph.edges) g.setEdge(e.source, e.target)
  dagre.layout(g)
  const out = {}
  for (const n of graph.nodes) {
    const p = g.node(n.id) // dagre gives the centre
    out[n.id] = { x: Math.round(p.x - n.size.w / 2), y: Math.round(p.y - n.size.h / 2) }
  }
  return out
}

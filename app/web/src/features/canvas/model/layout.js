// SPDX-License-Identifier: Apache-2.0
// Left-to-right automatic layout of a canvas graph with dagre. Returns positions for blocks and notes, keyed by id.
import dagre from '@dagrejs/dagre'

const GAP = 16 // between a block and its attached note, and between stacked notes
const FREE_GAP = 40 // under the lowest block
const FREE_STEP = 24 // between free notes

export function autoLayout(graph) {
  const blockIds = new Set(graph.nodes.map((n) => n.id))
  const attached = {}
  const free = []
  for (const note of graph.notes ?? []) {
    if (blockIds.has(note.attachedTo)) (attached[note.attachedTo] ??= []).push(note)
    else free.push(note)
  }
  const above = (n) => (attached[n.id] ?? []).reduce((sum, note) => sum + note.size.h + GAP, 0)

  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: 'LR', nodesep: 40, ranksep: 80 })
  g.setDefaultEdgeLabel(() => ({}))
  for (const n of graph.nodes) g.setNode(n.id, { width: n.size.w, height: n.size.h + above(n) })
  for (const e of graph.edges) g.setEdge(e.source, e.target)
  dagre.layout(g)
  const out = {}
  let bottom = -Infinity
  let left = Infinity
  for (const n of graph.nodes) {
    const p = g.node(n.id) // dagre gives the centre of the block plus its notes
    const x = Math.round(p.x - n.size.w / 2)
    const y = Math.round(p.y + p.height / 2 - n.size.h) // the block sits in the lower part
    out[n.id] = { x, y }
    bottom = Math.max(bottom, y + n.size.h)
    left = Math.min(left, x)
    let top = y
    for (const note of attached[n.id] ?? []) {
      top -= GAP + note.size.h
      out[note.id] = { x, y: top }
    }
  }
  let x = Number.isFinite(left) ? left : 0
  const y = Number.isFinite(bottom) ? bottom + FREE_GAP : 0
  for (const note of free) {
    out[note.id] = { x, y }
    x += note.size.w + FREE_STEP
  }
  return out
}

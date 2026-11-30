// SPDX-License-Identifier: Apache-2.0
// The write blocks the assistant proposed (Liên thông, luồng ghi), drawn on the graph spec.ts made: each right before the approved
// result, so the canvas check finds them after the last approval.
import { usedIds, NODE_SIZE } from './model.ts'
import { newBlock, freshEdge } from './fixes.ts'
import type { CanvasGraph, CanvasWriteProps, EndNode } from './types.ts'

const GAP = NODE_SIZE.h + 40

export function withWrites(graph: CanvasGraph, ghi: CanvasWriteProps[] | null | undefined): CanvasGraph {
  if (!ghi?.length) return graph
  const g = structuredClone(graph)
  const approved = g.nodes.find((n): n is EndNode => n.kind === 'end' && n.props.outcome === 'approved')
  const into = approved ? g.edges.filter((e) => e.target === approved.id) : []
  if (!into.length) return graph
  const used = usedIds(g)
  const blocks = ghi.map((props, i) => {
    // newBlock names from the graph's nodes, so each block joins the graph before the next is made.
    const b = newBlock(g, used, 'write', { x: approved!.position.x, y: approved!.position.y + i * GAP }, structuredClone(props))
    g.nodes.push(b)
    return b
  })
  for (const e of into) e.target = blocks[0].id
  blocks.forEach((b, i) => g.edges.push({ id: freshEdge(used), source: b.id, port: 'out', target: blocks[i + 1]?.id ?? approved!.id, label: '' }))
  approved!.position = { ...approved!.position, y: approved!.position.y + GAP * blocks.length }
  return g
}

// SPDX-License-Identifier: Apache-2.0
// Group edits as the board sends them: the group ops and the layout that follows, one undo step.
import { applyOps, moveOps } from './ops.ts'
import { autoLayout } from './layout.ts'
import { groupsOf } from './groups.ts'
import type { CanvasGraph, GraphOp } from './types.ts'

// What a process is laid out as when it opens, or null to keep its positions. A bundled ('di') process keeps the diagram's
// places, which leave a gap where a collapsed group's members stood; an 'auto' one has none. 'manual' (never stored today: the
// graph shape allows 'di' and 'auto' only, and a drag does not change `layout`) would keep what the person arranged.
export function loadLayout(g: CanvasGraph): CanvasGraph | null {
  if (g.viewOnly !== null || (g.layout as string) === 'manual' || !(g.layout === 'auto' || groupsOf(g).length)) return null
  return applyOps(g, moveOps(autoLayout(g)))
}

// `ops` then the moves that lay the changed graph out again (a collapsed group takes one block's room, an expanded one its
// cluster's), so a group, ungroup or toggle leaves no gap and no overlap. [] stays [].
export function withLayout(graph: CanvasGraph, ops: GraphOp[]): GraphOp[] {
  if (!ops.length) return ops
  const next = applyOps(graph, ops)
  const at = autoLayout(next)
  const moved = [...next.nodes, ...next.notes].filter((n) => at[n.id] && (at[n.id].x !== n.position.x || at[n.id].y !== n.position.y))
  return [...ops, ...moveOps(Object.fromEntries(moved.map((n) => [n.id, at[n.id]])))]
}

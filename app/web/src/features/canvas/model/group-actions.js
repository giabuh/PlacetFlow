// SPDX-License-Identifier: Apache-2.0
// Group edits as the board sends them: the group ops and the layout that follows, one undo step.
import { applyOps, moveOps } from './ops.js'
import { autoLayout } from './layout.js'

// `ops` then the moves that lay the changed graph out again (a collapsed group takes one block's room, an expanded one its
// cluster's), so a group, ungroup or toggle leaves no gap and no overlap. [] stays [].
export function withLayout(graph, ops) {
  if (!ops.length) return ops
  const next = applyOps(graph, ops)
  const at = autoLayout(next)
  const moved = [...next.nodes, ...next.notes].filter((n) => at[n.id] && (at[n.id].x !== n.position.x || at[n.id].y !== n.position.y))
  return [...ops, ...moveOps(Object.fromEntries(moved.map((n) => [n.id, at[n.id]])))]
}

// SPDX-License-Identifier: Apache-2.0
// A dry run drawn on the diagram (Chạy thử): the ordered node ids a request would pass, revealed one at a time.

// The node ids of a dry run's path: the start, the steps the run answered ({ id }), then the approved end when the graph
// has one, joined along the arrows so the automatic checks and gates between them are walked too. A way between two of
// them never passes a person or an end the run did not name; where no such way exists the path jumps straight on. Ids the
// graph does not know are dropped, so a stale answer never marks a box that is not there.
export function walkPath(graph, steps) {
  if (!graph || !steps?.length) return []
  const kinds = new Map(graph.nodes.map((n) => [n.id, n.kind]))
  const end = graph.nodes.find((n) => n.id === 'end-approved' && n.kind === 'endEvent')
  const points = [graph.start, ...steps.map((s) => s.id), end?.id].filter((id) => id && kinds.has(id))
  const named = new Set(points)
  const passable = (id) => named.has(id) || !['userTask', 'endEvent'].includes(kinds.get(id))
  const next = new Map()
  for (const e of graph.edges ?? []) next.set(e.from, [...(next.get(e.from) ?? []), e.to])
  const path = points.slice(0, 1)
  for (let i = 1; i < points.length; i++) path.push(...between(next, points[i - 1], points[i], passable))
  return path
}

// The nodes after `from` up to and including `to` on a shortest way between them through passable nodes only, or just
// [to] when there is none.
function between(next, from, to, passable) {
  const back = new Map([[from, null]])
  const queue = [from]
  while (queue.length) {
    const id = queue.shift()
    if (id === to) break
    for (const n of next.get(id) ?? []) {
      if (back.has(n) || (n !== to && !passable(n))) continue
      back.set(n, id)
      queue.push(n)
    }
  }
  if (!back.has(to)) return [to]
  const way = []
  for (let id = to; id !== from; id = back.get(id)) way.unshift(id)
  return way
}

// How each node of the path looks after `shown` of them have been revealed: 'passed' with its order number (1-based), the
// one just reached 'here', the rest of the path not yet reached. `resolve` maps a node id to the box drawn for it (a group
// of automatic steps draws several ids as one box); the first time a box is met gives its number.
export function walkMarks(path, shown, resolve = (id) => id) {
  const marks = new Map()
  path.slice(0, shown).forEach((id, i) => {
    const box = resolve(id)
    if (box === null || box === undefined || marks.has(box)) return
    marks.set(box, { state: i === shown - 1 && shown < path.length ? 'here' : 'passed', order: marks.size + 1 })
  })
  return marks
}

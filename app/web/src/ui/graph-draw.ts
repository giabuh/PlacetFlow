// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Pure helpers for drawing a graph in SVG, shared by the twin (Toàn cảnh) and the integration map: curved lines between
// boxes, and the nodes to keep clear while one is in focus. No DOM, no Vue.

const r = (n) => Math.round(n * 10) / 10
const at = (p) => `${r(p.x)} ${r(p.y)}`

// From a to b leaving and arriving level: an S between two boxes side by side.
export function sCurve(a, b) {
  const m = (b.x - a.x) / 2
  return `M${at(a)} C${at({ x: a.x + m, y: a.y })} ${at({ x: b.x - m, y: b.y })} ${at(b)}`
}

// From a to b, both on the right edge of boxes in one column, bulging `out` to the right so it never crosses the boxes.
// Its middle, where a label goes, is 3/4 of `out` right of the edge.
export function sideCurve(a, b, out = 60) {
  return `M${at(a)} C${at({ x: a.x + out, y: a.y })} ${at({ x: b.x + out, y: b.y })} ${at(b)}`
}

// The node in focus and its direct neighbours, or null with nothing in focus. edges: [{ src, dst }].
export function focusSet(edges, key) {
  if (!key) return null
  const keep = new Set([key])
  for (const e of edges) {
    if (e.src === key) keep.add(e.dst)
    if (e.dst === key) keep.add(e.src)
  }
  return keep
}

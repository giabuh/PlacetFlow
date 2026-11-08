// SPDX-License-Identifier: Apache-2.0
// Pure helpers for drawing a graph in SVG, shared by the twin (Toàn cảnh) and the integration map: smooth paths, and the
// nodes to keep clear while one is in focus. No DOM, no Vue.

const r = (n) => Math.round(n * 10) / 10
const at = (p) => `${r(p.x)} ${r(p.y)}`

// A path through points: a straight line for two, a Catmull-Rom curve (as cubic Béziers) for more, so the bends dagre
// makes are rounded while the path still goes through every point.
export function curvePath(points) {
  if (!points?.length) return ''
  if (points.length === 1) return `M${at(points[0])}`
  if (points.length === 2) return `M${at(points[0])} L${at(points[1])}`
  let d = `M${at(points[0])}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] ?? p2
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
    d += ` C${at(c1)} ${at(c2)} ${at(p2)}`
  }
  return d
}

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

// SPDX-License-Identifier: Apache-2.0
// Pure helpers for drawing a graph in SVG, shared by the drawing of one thing (QuanHe.vue) and the map of the sources: curved lines between
// boxes, and the nodes to keep clear while one is in focus. No DOM, no Vue.

export type Point2D = { x: number; y: number }
export type FocusEdge = { src: string; dst: string }

const r = (n: number): number => Math.round(n * 10) / 10
const at = (p: Point2D): string => `${r(p.x)} ${r(p.y)}`

// From a to b leaving and arriving level: an S between two boxes side by side.
export function sCurve(a: Point2D, b: Point2D): string {
  const m = (b.x - a.x) / 2
  return `M${at(a)} C${at({ x: a.x + m, y: a.y })} ${at({ x: b.x - m, y: b.y })} ${at(b)}`
}

// From a to b, both on the right edge of boxes in one column, bulging `out` to the right so it never crosses the boxes.
// Its middle, where a label goes, is 3/4 of `out` right of the edge.
export function sideCurve(a: Point2D, b: Point2D, out = 60): string {
  return `M${at(a)} C${at({ x: a.x + out, y: a.y })} ${at({ x: b.x + out, y: b.y })} ${at(b)}`
}

// The longest start of a text that fits `room`, with an ellipsis when something is left out. measure: the drawn width of a text.
export function cutToWidth(text: string, room: number, measure: (s: string) => number): string {
  if (measure(text) <= room) return text
  const letters = [...text]
  let n = letters.length
  while (n > 1 && measure(`${letters.slice(0, n).join('').trimEnd()}…`) > room) n--
  return `${letters.slice(0, n).join('').trimEnd()}…`
}

// The node in focus and its direct neighbours, or null with nothing in focus. edges: [{ src, dst }].
export function focusSet(edges: FocusEdge[], key: string | null | undefined): Set<string> | null {
  if (!key) return null
  const keep = new Set([key])
  for (const e of edges) {
    if (e.src === key) keep.add(e.dst)
    if (e.dst === key) keep.add(e.src)
  }
  return keep
}

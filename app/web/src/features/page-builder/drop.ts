// SPDX-License-Identifier: Apache-2.0
// Where a dragged block would land. Geometry only: the caller measures, so this runs without a browser.
import type { Place } from './ops.ts'

export type Box = { x: number; y: number; w: number; h: number }
type Point = { x: number; y: number }
// One container (null: the page) and those of its children that are on screen, listed from the outside in. index: the
// child's position in the page model, which differs when a closed tab hides a sibling.
export type Zone = { parent: string | null; box: Box; items: { index: number; box: Box }[] }

const GAP = 6
// The edge of a container still means "beside it". It is thinner where a low child, or a low container, needs the room.
function inside({ parent, box: b, items }: Zone, p: Point) {
  const [x, y] = parent === null ? [0, 0] : [Math.min(10, b.w / 4), Math.min(10, ...[b, ...items.map((i) => i.box)].map((c) => c.h / 4))]
  return p.x >= b.x + x && p.x <= b.x + b.w - x && p.y >= b.y + y && p.y <= b.y + b.h - y
}
const away = (b: Box, p: Point) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h))
const sideBySide = (a: Box, b: Box) => (a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1) && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > Math.min(a.h, b.h) / 2

export function dropAt(zones: Zone[], p: Point): { place: Place; line: Box } | null {
  const zone = zones.findLast((z) => inside(z, p))
  if (!zone) return null
  const { parent, box, items } = zone
  if (!items.length) return { place: { parent, index: 0 }, line: { x: box.x + GAP, y: box.y + box.h / 2, w: Math.max(box.w - 2 * GAP, 0), h: 0 } }
  const at = items.reduce((best, item, i) => (away(item.box, p) < away(items[best].box, p) ? i : best), 0)
  const near = items[at].box
  if (items.some((other) => sideBySide(other.box, near))) {
    const after = p.x > near.x + near.w / 2
    return { place: { parent, index: items[at].index + (after ? 1 : 0) }, line: { x: after ? near.x + near.w + GAP : near.x - GAP, y: near.y, w: 0, h: near.h } }
  }
  const after = p.y > near.y + near.h / 2
  return { place: { parent, index: items[at].index + (after ? 1 : 0) }, line: { x: near.x, y: after ? near.y + near.h + GAP : near.y - GAP, w: near.w, h: 0 } }
}

// The part of a line that is inside the view, so it never runs over the panels beside it.
export function clip(line: Box, view: Box): Box {
  const x = Math.max(line.x, view.x)
  const y = Math.max(line.y, view.y)
  return { x, y, w: Math.max(Math.min(line.x + line.w, view.x + view.w) - x, 0), h: Math.max(Math.min(line.y + line.h, view.y + view.h) - y, 0) }
}

const EDGE = 56
// Pixels to scroll this frame while the pointer is near an edge of the view.
export function scrollStep(y: number, top: number, bottom: number): number {
  const over = y < top + EDGE ? y - top - EDGE : y > bottom - EDGE ? y - bottom + EDGE : 0
  return Math.round(Math.max(-EDGE, Math.min(EDGE, over)) / 4)
}

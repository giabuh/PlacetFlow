// SPDX-License-Identifier: Apache-2.0
// Where the hover card goes over the board (all in the board's own pixels): above the block with the arrow at its centre; below
// the name when there is no room above and there is below; else above, pushed down to the board's top edge.
import type { CanvasSize } from './types.ts'

export type CardPlaceInput = {
  box: { left: number; top: number; width: number; height: number }
  rect: { left: number; top: number; bottom: number; width: number; height?: number; right?: number }
  size: CanvasSize
  zoom: number
  nameH: number
}

export type CardPlace = { left: number; top: number; arrow: number; up: boolean }

const GAP = 14
const EDGE = 8
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, hi))

// box: the board root; rect: the block's body; size: the card as measured; zoom scales the name's room under the body.
export function cardPlace({ box, rect, size, zoom, nameH }: CardPlaceInput): CardPlace {
  const cx = rect.left + rect.width / 2 - box.left
  const left = Math.round(Math.max(EDGE, Math.min(cx - size.w / 2, box.width - size.w - EDGE)))
  const arrow = Math.round(clamp(cx - left, 22, size.w - 22) - 6)
  const above = Math.round(rect.top - box.top - GAP) // the card's bottom edge, so `top` anchors it from below
  const below = Math.round(rect.bottom - box.top + nameH * zoom + 12)
  if (above - size.h >= EDGE) return { left, top: above, arrow, up: true }
  if (below + size.h <= box.height - EDGE) return { left, top: below, arrow, up: false }
  return { left, top: Math.max(above, size.h + EDGE), arrow, up: true }
}

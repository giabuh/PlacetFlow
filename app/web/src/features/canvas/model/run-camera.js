// SPDX-License-Identifier: Apache-2.0
// Camera maths for the animated run. Pure: no Vue, no DOM.
// Viewport convention (Vue Flow): { x, y } is the translate in screen px, zoom the scale; screen = flow * zoom + translate.
// Boxes are { x0, y0, x1, y1 } in flow coordinates, canvas is { width, height } in px, dot is { x, y } in flow coordinates.

const MARGIN = 40 // the row and the dot stay this far inside the canvas
const DOT_R = 14 // dot radius with its halo
const ANCHOR = 0.42 // the followed point sits at 42% of the canvas width

// Where the camera should be to follow the dot. row = { y (centre), top, bottom } with the block names included.
export function cameraTarget({ dot, row, canvas, fitZoom, zoom = 1 }) {
  const top = Math.min(row.top, dot.y - DOT_R)
  const bottom = Math.max(row.bottom, dot.y + DOT_R)
  const z = Math.max(fitZoom, Math.min(zoom, 1, (canvas.height - 2 * MARGIN) / (bottom - top)))
  const lo = MARGIN - top * z // smallest y that keeps the top inside
  const hi = canvas.height - MARGIN - bottom * z // largest y that keeps the bottom inside
  const y = lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, canvas.height / 2 - ((row.y + dot.y) / 2) * z))
  return { x: canvas.width * ANCHOR - dot.x * z, y, zoom: z }
}

export function lerpView(current, target, { pos = 0.18, zoom = 0.08 } = {}) {
  return {
    x: current.x + (target.x - current.x) * pos,
    y: current.y + (target.y - current.y) * pos,
    zoom: current.zoom + (target.zoom - current.zoom) * zoom,
  }
}

const place = (cx, cy, zoom, canvas, topInset) => ({
  x: canvas.width / 2 - cx * zoom,
  y: topInset + (canvas.height - topInset) / 2 - cy * zoom,
  zoom,
})

// Fits a box with `pad` px around it (and `topInset` px reserved at the top); zoom is capped at 1 but not floored.
export function fitView(box, canvas, pad = 50, topInset = 0) {
  const w = box.x1 - box.x0
  const h = box.y1 - box.y0
  const zoom = Math.min(1, (canvas.width - 2 * pad) / w, (canvas.height - topInset - 2 * pad) / h)
  return place((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, zoom, canvas, topInset)
}

// End of a run: fit the visited path; if that needs less than minZoom, keep minZoom centred on the end block.
// A path inside the graph never fits below the fit-all zoom, so only minZoom floors it (fitZoom is accepted but unused).
export function endView({ pathBox, endBox, canvas, topInset = 0, minZoom = 0.6 }) {
  const fit = fitView(pathBox, canvas, 50, topInset)
  if (fit.zoom >= minZoom) return fit
  return place((endBox.x0 + endBox.x1) / 2, (endBox.y0 + endBox.y1) / 2, minZoom, canvas, topInset)
}

// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cameraTarget, endView, fitView, lerpView } from '../model/run-camera.ts'

const canvas = { width: 1000, height: 600 }
const row = { y: 300, top: 260, bottom: 400 }

test('anchor: the dot lands at 42% of the width', () => {
  const t = cameraTarget({ dot: { x: 800, y: 300 }, row, canvas, fitZoom: 0.3 })
  assert.equal(t.zoom, 1)
  assert.equal(t.x + 800 * t.zoom, 420)
})

test('vertical: aims at the midpoint of row centre and dot', () => {
  const t = cameraTarget({ dot: { x: 0, y: 340 }, row, canvas, fitZoom: 0.3 })
  assert.equal(t.y + 320 * t.zoom, 300) // midpoint 320 sits at the canvas centre
})

test('vertical clamp keeps the row box and the dot 40 px inside', () => {
  const t = cameraTarget({ dot: { x: 0, y: 500 }, row, canvas, fitZoom: 0.3 })
  assert.equal(t.zoom, 1)
  const top = t.y + 260 * t.zoom
  const bottom = t.y + (500 + 14) * t.zoom
  assert.ok(top >= 40 - 1e-9 && bottom <= 560 + 1e-9)
})

test('zoom goes down just enough when row and dot cannot fit, never below fitZoom', () => {
  const t = cameraTarget({ dot: { x: 0, y: 1000 }, row, canvas, fitZoom: 0.3 })
  assert.ok(t.zoom < 1 && t.zoom > 0.3)
  assert.ok(Math.abs(t.zoom - 520 / (1014 - 260)) < 1e-9)
  assert.ok(Math.abs(t.y + 260 * t.zoom - 40) < 1e-6)
  const floor = cameraTarget({ dot: { x: 0, y: 5000 }, row, canvas, fitZoom: 0.3 })
  assert.equal(floor.zoom, 0.3)
})

test('zoom is never above 1 and returns to 1 once the dot is back on the row', () => {
  assert.equal(cameraTarget({ dot: { x: 0, y: 1000 }, row, canvas, fitZoom: 0.3 }).zoom < 1, true)
  assert.equal(cameraTarget({ dot: { x: 0, y: 300 }, row, canvas, fitZoom: 0.3 }).zoom, 1)
})

test('when row and dot cannot both fit, y centres them between the two limits', () => {
  const t = cameraTarget({ dot: { x: 0, y: 1000 }, row, canvas, fitZoom: 0.8 }) // floored at 0.8: lo > hi
  const lo = 40 - 260 * 0.8
  const hi = 600 - 40 - 1014 * 0.8
  assert.ok(lo > hi)
  assert.ok(Math.abs(t.y - (lo + hi) / 2) < 1e-9)
})

test('lerpView eases 0.18 for position and 0.08 for zoom', () => {
  const v = lerpView({ x: 0, y: 100, zoom: 1 }, { x: 100, y: 0, zoom: 0.5 }, { pos: 0.18, zoom: 0.08 })
  assert.ok(Math.abs(v.x - 18) < 1e-9 && Math.abs(v.y - 82) < 1e-9 && Math.abs(v.zoom - 0.96) < 1e-9)
})

test('fitView centres the box, zoom capped at 1', () => {
  const v = fitView({ x0: 0, y0: 0, x1: 200, y1: 100 }, canvas, 50)
  assert.equal(v.zoom, 1)
  assert.equal(v.x + 100, 500)
  assert.equal(v.y + 50, 300)
  assert.equal(fitView({ x0: 0, y0: 0, x1: 1e6, y1: 100 }, canvas, 50).zoom, 0.01)
  assert.ok(Math.abs(fitView({ x0: 0, y0: 0, x1: 3000, y1: 100 }, canvas, 50).zoom - 900 / 3000) < 1e-9)
})

test('endView fits the path; below 0.6 it keeps 0.6 centred on the end block', () => {
  const ok = endView({ pathBox: { x0: 0, y0: 0, x1: 1200, y1: 300 }, endBox: { x0: 1000, y0: 100, x1: 1200, y1: 200 }, canvas, topInset: 100, minZoom: 0.6 })
  assert.ok(Math.abs(ok.zoom - 0.75) < 1e-9)
  assert.equal(ok.y, 100 + (600 - 100) / 2 - 150 * 0.75)
  const wide = endView({ pathBox: { x0: 0, y0: 0, x1: 4000, y1: 300 }, endBox: { x0: 3800, y0: 100, x1: 4000, y1: 200 }, canvas, topInset: 100, minZoom: 0.6 })
  assert.equal(wide.zoom, 0.6)
  assert.equal(wide.x + 3900 * 0.6, 500)
  assert.equal(wide.y + 150 * 0.6, 100 + 250)
})

// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clip, dropAt, scrollStep, type Zone } from '../drop.ts'

const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h })
// A page 400 wide: a, then a section holding two blocks side by side, then an empty section.
const zones: Zone[] = [
  { parent: null, box: box(0, 0, 400, 400), items: [{ index: 0, box: box(10, 10, 380, 80) }, { index: 1, box: box(10, 100, 380, 120) }, { index: 2, box: box(10, 230, 380, 60) }] },
  { parent: 's', box: box(10, 100, 380, 120), items: [{ index: 0, box: box(30, 130, 160, 70) }, { index: 1, box: box(210, 130, 160, 70) }] },
  { parent: 'e', box: box(10, 230, 380, 60), items: [] },
]
const place = (x: number, y: number) => dropAt(zones, { x, y })?.place

test('the upper half of a block means before it, the lower half after', () => {
  assert.deepEqual(place(200, 20), { parent: null, index: 0 })
  assert.deepEqual(place(200, 80), { parent: null, index: 1 })
  assert.deepEqual(place(200, 390), { parent: null, index: 3 })
})

test('blocks side by side are split left and right, with an upright line', () => {
  assert.deepEqual(place(40, 165), { parent: 's', index: 0 })
  assert.deepEqual(place(180, 165), { parent: 's', index: 1 })
  assert.deepEqual(place(360, 165), { parent: 's', index: 2 })
  const line = dropAt(zones, { x: 180, y: 165 })!.line
  assert.ok(line.h > line.w)
  assert.ok(line.x > 185 && line.x < 215)
})

test('the rim of a container belongs to the page, its inside to the container', () => {
  assert.deepEqual(place(200, 103), { parent: null, index: 1 })
  assert.deepEqual(place(200, 217), { parent: null, index: 2 })
  assert.deepEqual(place(200, 260), { parent: 'e', index: 0 })
})

test('a container no taller than its one line of text still takes a second block', () => {
  const thin: Zone[] = [{ parent: null, box: box(0, 0, 400, 400), items: [{ index: 0, box: box(0, 100, 400, 24) }] },
    { parent: 's', box: box(0, 100, 400, 24), items: [{ index: 0, box: box(0, 100, 400, 24) }] }]
  assert.deepEqual(dropAt(thin, { x: 200, y: 116 })?.place, { parent: 's', index: 1 })
  assert.deepEqual(dropAt(thin, { x: 200, y: 123 })?.place, { parent: null, index: 1 })
})

test('a low last child of a tall container can still be followed inside it', () => {
  const low: Zone[] = [{ parent: null, box: box(0, 0, 400, 400), items: [{ index: 0, box: box(0, 0, 400, 100) }] },
    { parent: 't', box: box(0, 0, 400, 100), items: [{ index: 0, box: box(0, 84, 400, 16) }] }]
  assert.deepEqual(dropAt(low, { x: 200, y: 94 })?.place, { parent: 't', index: 1 })
})

test('beside the only open tab the position still counts the closed ones', () => {
  const tabs: Zone[] = [{ parent: 't', box: box(0, 0, 400, 200), items: [{ index: 2, box: box(0, 50, 400, 100) }] }]
  assert.deepEqual(dropAt(tabs, { x: 100, y: 140 })?.place, { parent: 't', index: 3 })
})

test('outside the page nothing is aimed at; an empty page takes the first block', () => {
  assert.equal(dropAt(zones, { x: 500, y: 20 }), null)
  assert.deepEqual(dropAt([{ parent: null, box: box(0, 0, 100, 100), items: [] }], { x: 5, y: 5 })?.place, { parent: null, index: 0 })
})

test('the line stops at the edge of the part that scrolls', () => {
  assert.deepEqual(clip(box(50, 40, 600, 0), box(100, 0, 300, 400)), box(100, 40, 300, 0))
  assert.deepEqual(clip(box(120, 350, 0, 200), box(100, 0, 300, 400)), box(120, 350, 0, 50))
  assert.deepEqual(clip(box(120, 40, 100, 0), box(100, 0, 300, 400)), box(120, 40, 100, 0))
})

test('near the top or bottom edge the page scrolls, faster the closer it gets', () => {
  assert.equal(scrollStep(300, 0, 600), 0)
  assert.ok(scrollStep(590, 0, 600) > scrollStep(560, 0, 600))
  assert.ok(scrollStep(10, 0, 600) < 0)
})

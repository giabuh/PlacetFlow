// SPDX-License-Identifier: Apache-2.0
// Where the hover card lands: above with the arrow on the block's centre, below the name when above does not fit, kept inside the board.
import test from 'node:test'
import assert from 'node:assert/strict'
import { cardPlace, type CardPlaceInput } from '../model/hover-place.ts'

const box = { left: 0, top: 0, width: 1000, height: 700 }
const size = { w: 300, h: 140 }
const at = (rect: CardPlaceInput['rect'], extra: Partial<CardPlaceInput> = {}) => cardPlace({ box, rect, size, zoom: 1, nameH: 54, ...extra })

test('above the block, arrow on its centre', () => {
  assert.deepEqual(at({ left: 450, top: 300, width: 96, height: 96, bottom: 396 }), { left: 348, top: 286, arrow: 144, up: true })
})

test('no room above: below the name (body bottom + name room scaled by zoom + 12)', () => {
  assert.deepEqual(at({ left: 450, top: 60, width: 96, height: 96, bottom: 156 }), { left: 348, top: 222, arrow: 144, up: false })
  assert.equal(at({ left: 450, top: 60, width: 96, height: 96, bottom: 156 }, { zoom: 0.5 }).top, 195)
})

test('no room above or below: stays above, pushed down to the board top', () => {
  const p = cardPlace({ box: { ...box, height: 200 }, rect: { left: 450, top: 60, width: 96, height: 96, bottom: 156 }, size, zoom: 1, nameH: 54 })
  assert.deepEqual([p.up, p.top], [true, 148])
})

test('left is clamped to the board edges, the arrow keeps pointing at the block', () => {
  const p = at({ left: 0, top: 300, width: 96, height: 96, bottom: 396 })
  assert.deepEqual([p.left, p.arrow], [8, 34])
  assert.equal(at({ left: 940, top: 300, width: 96, height: 96, bottom: 396 }).left, 692)
  assert.equal(cardPlace({ box: { ...box, width: 200 }, rect: { left: 50, top: 300, width: 96, height: 96, bottom: 396 }, size, zoom: 1, nameH: 54 }).left, 8)
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assignLanes, boxesOf, insertSpot, routeOf } from '../model/edge-route.js'

const e = (o) => ({ id: 'e', sx: 100, sy: 50, tx: 400, ty: 50, back: false, sourceId: 'a', targetId: 'b', ...o })
const wall = { id: 'w', x: 220, y: 0, w: 60, h: 100 }
const boxes = [{ id: 'a', x: 0, y: 0, w: 100, h: 100 }, { id: 'b', x: 400, y: 0, w: 100, h: 100 }]

// every number pair of the path (corner control points included) as a polyline, tested segment by segment against a box
const nums = (d) => d.match(/-?\d+(\.\d+)?/g).map(Number)
const cuts = (d, b) => {
  const n = nums(d), pts = []
  for (let i = 0; i < n.length - 1; i += 2) pts.push({ x: n[i], y: n[i + 1] })
  return pts.slice(1).some((q, i) => {
    const p = pts[i]
    return Math.max(p.x, q.x) > b.x && Math.min(p.x, q.x) < b.x + b.w && Math.max(p.y, q.y) > b.y && Math.min(p.y, q.y) < b.y + b.h
  })
}

test('a clear straight pair is a bezier', () => {
  const r = routeOf(e(), boxes, assignLanes([e()], boxes))
  assert.equal(r.kind, 'bezier')
  assert.deepEqual(r.mid, { x: 250, y: 50 })
})

test('a box on the line forces a lane that misses it, and the blocks above and below the source column', () => {
  const up = { id: 'u', x: 0, y: -200, w: 200, h: 150 }, down = { id: 'd', x: 0, y: 150, w: 200, h: 150 }
  const all = [{ id: 'a', x: 0, y: 0, w: 160, h: 100 }, boxes[1], wall, up, down]
  const ed = e({ sx: 96 })
  const r = routeOf(ed, all, assignLanes([ed], all))
  assert.equal(r.kind, 'lane')
  for (const b of [wall, up, down]) assert.equal(cuts(r.path, b), false, b.id)
})

test('blocked edges over the same span get lanes 16px apart', () => {
  const all = [...boxes, wall]
  const l = assignLanes([e({ id: 'e1' }), e({ id: 'e2' })], all)
  assert.equal(Math.abs(l.e1.laneY - l.e2.laneY), 16)
})

test('a back edge runs below every box', () => {
  const back = e({ id: 'b1', sx: 400, tx: 100, back: true })
  const l = assignLanes([back], [...boxes, wall])
  assert.equal(l.b1.kind, 'back')
  assert.ok(l.b1.laneY > 100)
  assert.equal(routeOf(back, boxes, l).kind, 'back')
  assert.equal(routeOf({ ...back, back: false }, boxes).kind, 'back') // tx <= sx alone makes it a back edge
})

test('a back edge misses a block below its source column', () => {
  const down = { id: 'd', x: 400, y: 150, w: 200, h: 100 }
  const all = [{ id: 'a', x: 0, y: 0, w: 100, h: 100 }, { id: 'b', x: 400, y: 0, w: 100, h: 100 }, down, wall]
  const back = e({ id: 'bk', sx: 500, tx: 0, sourceId: 'b', targetId: 'a', back: true })
  const r = routeOf(back, all, assignLanes([back], all))
  assert.equal(r.kind, 'back')
  assert.ok(r.laneY > 250)
  for (const b of [down, wall]) assert.equal(cuts(r.path, b), false, b.id)
})

test('lanes with different bases never coincide and do not depend on input order', () => {
  const high = { id: 'h', x: 320, y: -60, w: 60, h: 50 }
  const all = [...boxes, wall, high]
  const long = e({ id: 'long' }), short = e({ id: 'short', tx: 300 })
  const one = assignLanes([long, short], all), two = assignLanes([short, long], all)
  assert.deepEqual(one, two)
  assert.ok(Math.abs(one.long.laneY - one.short.laneY) >= 16)
})

test('a short gap gives a plain bezier, and a zero-length corner gives no NaN', () => {
  const all = [...boxes, wall]
  assert.equal(assignLanes([e({ tx: 120 })], all).e.kind, 'bezier')
  const r = routeOf(e({ tx: 148 }), all, { e: { kind: 'lane', laneY: -24 } })
  assert.ok(!r.path.includes('NaN'))
})

test('wider back loops sit further down', () => {
  const l = assignLanes([e({ id: 'wide', sx: 400, tx: 0, back: true }), e({ id: 'near', sx: 300, tx: 200, back: true })], boxes)
  assert.ok(l.wide.laneY > l.near.laneY)
})

test('the insert spot is the path middle', () => {
  assert.deepEqual(insertSpot({ mid: { x: 3, y: 4 } }), { x: 3, y: 4 })
})

test('boxesOf skips split ends and takes body plus label area', () => {
  const node = (id, kind, x) => ({ id, kind, name: id, config: {}, position: { x, y: 0 } })
  const g = {
    nodes: [node('s', 'start', 0), node('t', 'start', 0), node('end', 'end', 300)],
    edges: [{ id: 'e1', source: 's', target: 'end', port: 'out' }, { id: 'e2', source: 't', target: 'end', port: 'out' }],
  }
  const b = boxesOf(g, () => ({}))
  assert.deepEqual(b.map((x) => x.id), ['s', 't'])
  assert.equal(b[0].h, 88 + 54)
  assert.equal(boxesOf(g, () => ({}), [{ id: 'c' }]).length, 3)
})

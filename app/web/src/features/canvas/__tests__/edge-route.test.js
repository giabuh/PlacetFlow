// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assignLanes, boxesOf, insertSpot, routeOf } from '../model/edge-route.js'

const e = (o) => ({ id: 'e', sx: 100, sy: 50, tx: 400, ty: 50, back: false, sourceId: 'a', targetId: 'b', ...o })
const wall = { id: 'w', x: 220, y: 0, w: 60, h: 100 }
const boxes = [{ id: 'a', x: 0, y: 0, w: 100, h: 100 }, { id: 'b', x: 400, y: 0, w: 100, h: 100 }]

// points of the path's straight segments, enough to test lane clearance
const nums = (d) => d.match(/-?\d+(\.\d+)?/g).map(Number)
const sampleLane = (d) => {
  const n = nums(d), pts = []
  for (let i = 0; i < n.length - 1; i += 2) pts.push({ x: n[i], y: n[i + 1] })
  const out = []
  for (let i = 1; i < pts.length; i++) for (let t = 0; t <= 1; t += 0.05) out.push({ x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t })
  return out
}

test('a clear straight pair is a bezier', () => {
  const r = routeOf(e(), boxes, assignLanes([e()], boxes))
  assert.equal(r.kind, 'bezier')
  assert.deepEqual(r.mid, { x: 250, y: 50 })
})

test('a box on the line forces a lane that stays clear of it', () => {
  const all = [...boxes, wall]
  const r = routeOf(e(), all, assignLanes([e()], all))
  assert.equal(r.kind, 'lane')
  const hit = sampleLane(r.path).some((p) => p.x > wall.x && p.x < wall.x + wall.w && p.y > wall.y && p.y < wall.y + wall.h)
  assert.equal(hit, false)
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

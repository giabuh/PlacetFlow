// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assignLanes, boxesOf, insertSpot, routeOf } from '../model/edge-route.ts'
import { autoLayout } from '../model/layout.ts'
import { toFlowEdges } from '../model/flow-view.ts'
import { copiesOf } from '../model/copies.ts'
import { pathPoints } from '../model/drop-hint.ts'
import { bodySize, LABEL_H } from '../model/geometry.ts'
import { canonGraph, packageToGraph } from '../../../../../server/canvas/codec.ts'
import { build, packageFiles } from '../../../../../server/builder/build.ts'
import { normalizeSpec } from '../../../../../server/builder/spec-normalize.ts'
import { availableTemplates } from '../../../../../server/workflow/templates.ts'
import { ENTERPRISE_SOURCES as SOURCES } from '../../../../../test/support/test-sources.ts'
import type { CanvasBox, CanvasGraph, CanvasPoint, EdgeGeo, EdgeRoute, NodeKind, Rect } from '../model/types.ts'

const mua = (() => {
  const ctx = { sources: SOURCES, templates: availableTemplates() }
  const b = build(normalizeSpec(JSON.parse(readFileSync(new URL('../../../../../processes/doanh-nghiep/specs/mua-sam.json', import.meta.url), 'utf8'))), SOURCES)
  return canonGraph(packageToGraph({ bpmn: b.bpmn, dmns: packageFiles((b as { key?: string }).key!, b).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)
})()
const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(Math.max(a0, a1), Math.max(b0, b1)) - Math.max(Math.min(a0, a1), Math.min(b0, b1)) > 1

const e = (o?: Partial<EdgeGeo>): EdgeGeo => ({ id: 'e', sx: 100, sy: 50, tx: 400, ty: 50, back: false, sourceId: 'a', targetId: 'b', ...o })
const wall = { id: 'w', x: 220, y: 0, w: 60, h: 100 }
const boxes = [{ id: 'a', x: 0, y: 0, w: 100, h: 100 }, { id: 'b', x: 400, y: 0, w: 100, h: 100 }]

// every number pair of the path (corner control points included) as a polyline, tested segment by segment against a box
const nums = (d: string) => d.match(/-?\d+(\.\d+)?/g)!.map(Number)
const cuts = (d: string, b: Rect) => {
  const n = nums(d), pts: CanvasPoint[] = []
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
  assert.equal(Math.abs(l.e1.laneY! - l.e2.laneY!), 16)
})

test('a back edge runs below every box', () => {
  const back = e({ id: 'b1', sx: 400, tx: 100, back: true })
  const l = assignLanes([back], [...boxes, wall])
  assert.equal(l.b1.kind, 'back')
  assert.ok(l.b1.laneY! > 100)
  assert.equal(routeOf(back, boxes, l).kind, 'back')
  assert.equal(routeOf({ ...back, back: false }, boxes).kind, 'back') // tx <= sx alone makes it a back edge
})

test('a back edge misses a block below its source column', () => {
  const down = { id: 'd', x: 400, y: 150, w: 200, h: 100 }
  const all = [{ id: 'a', x: 0, y: 0, w: 100, h: 100 }, { id: 'b', x: 400, y: 0, w: 100, h: 100 }, down, wall]
  const back = e({ id: 'bk', sx: 500, tx: 0, sourceId: 'b', targetId: 'a', back: true })
  const r = routeOf(back, all, assignLanes([back], all))
  assert.equal(r.kind, 'back')
  assert.ok(r.laneY! > 250)
  for (const b of [down, wall]) assert.equal(cuts(r.path, b), false, b.id)
})

test('lanes with different bases never coincide and do not depend on input order', () => {
  const high = { id: 'h', x: 320, y: -60, w: 60, h: 50 }
  const all = [...boxes, wall, high]
  const long = e({ id: 'long' }), short = e({ id: 'short', tx: 300 })
  const one = assignLanes([long, short], all), two = assignLanes([short, long], all)
  assert.deepEqual(one, two)
  assert.ok(Math.abs(one.long.laneY! - one.short.laneY!) >= 16)
})

test('a short gap gives a plain bezier, and a zero-length corner gives no NaN', () => {
  const all = [...boxes, wall]
  assert.equal(assignLanes([e({ tx: 120 })], all).e.kind, 'bezier')
  const r = routeOf(e({ tx: 148 }), all, { e: { kind: 'lane', laneY: -24 } })
  assert.ok(!r.path.includes('NaN'))
})

test('wider back loops sit further down', () => {
  const l = assignLanes([e({ id: 'wide', sx: 400, tx: 0, back: true }), e({ id: 'near', sx: 300, tx: 200, back: true })], boxes)
  assert.ok(l.wide.laneY! > l.near.laneY!)
})

test('the insert spot is the path middle', () => {
  assert.deepEqual(insertSpot({ mid: { x: 3, y: 4 } } as EdgeRoute), { x: 3, y: 4 })
})

test('boxesOf skips split ends and takes body plus label area', () => {
  const node = (id: string, kind: NodeKind, x: number) => ({ id, kind, name: id, config: {}, position: { x, y: 0 } })
  const g = {
    nodes: [node('s', 'start', 0), node('t', 'start', 0), node('end', 'end', 300)],
    edges: [{ id: 'e1', source: 's', target: 'end', port: 'out' }, { id: 'e2', source: 't', target: 'end', port: 'out' }],
  } as unknown as CanvasGraph
  const b = boxesOf(g, () => ({}))
  assert.deepEqual(b.map((x) => x.id), ['s', 't'])
  assert.equal(b[0].h, 88 + 54)
  assert.equal(boxesOf(g, () => ({}), [{ id: 'c' } as CanvasBox]).length, 3)
})

// Straight runs (L commands) of a drawn path, and proper crossings of two sampled paths (touching or a shared run is not one).
const straights = (d: string) => {
  const t = d.match(/[MLQC]|-?\d*\.?\d+/g)!
  const out: [CanvasPoint, CanvasPoint][] = []
  let cmd!: string, p: CanvasPoint | undefined
  for (let i = 0; i < t.length;) {
    if (/[MLQC]/.test(t[i])) cmd = t[i++]
    const k = ({ M: 2, L: 2, Q: 4, C: 6 } as Record<string, number>)[cmd]
    const v = t.slice(i, i + k).map(Number)
    i += k
    const q = { x: v[k - 2], y: v[k - 1] }
    if (cmd === 'L' && p) out.push([p, q])
    p = q
  }
  return out
}
const side = (a: CanvasPoint, b: CanvasPoint, c: CanvasPoint) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
const crosses = (d1: string, d2: string) => {
  const p = pathPoints(d1, 24), q = pathPoints(d2, 24)
  return p.slice(1).some((a1, i) => q.slice(1).some((b1, j) => {
    const a0 = p[i], b0 = q[j]
    const s = [side(a0, a1, b0), side(a0, a1, b1), side(b0, b1, a0), side(b0, b1, a1)]
    return s.every((x) => x !== 0) && s[0] !== s[1] && s[2] !== s[3]
  }))
}

test('lanes into one input from the same side get their own columns, the outer one nearest the input, and do not cross', () => {
  const all = [...boxes, wall]
  const outer = e({ id: 'outer', sy: 80, mid: 50 }), inner = e({ id: 'inner', sy: 70, mid: 50 }) // both below the middle: below
  const l = assignLanes([outer, inner], all)
  assert.ok(l.outer.laneY! > l.inner.laneY! && l.inner.laneY! > 100)
  const r = { outer: routeOf(outer, all, l), inner: routeOf(inner, all, l) }
  const col = (d: string) => straights(d).filter(([a, b]) => a.x === b.x).map(([a]) => a.x)
  const [o, i] = [col(r.outer.path).at(-1)!, col(r.inner.path).at(-1)!]
  assert.ok(Math.abs(o - i) >= 16 && o > i, `${o} ${i}`)
  assert.equal(crosses(r.outer.path, r.inner.path), false)
})

test('a lane takes the side of its port: below the middle goes below even when the top is nearer', () => {
  const all = [...boxes, { ...wall, y: -40, h: 200 }] // the wall reaches further down, so the top detour is shorter
  const low = e({ id: 'low', sy: 70, mid: 50 }), high = e({ id: 'high', sy: 30, mid: 50 }), mid = e({ id: 'mid', sy: 50, ty: 80, mid: 50 })
  const l = assignLanes([low, high, mid], all)
  assert.ok(l.low.laneY! > 100, 'low port below')
  assert.ok(l.high.laneY! < 0, 'high port above')
  assert.ok(l.mid.laneY! > 100, 'middle port toward its target below')
})

test('edges into one input end in a short shared run and do not cross; a copy off its port line is reached by a drop', () => {
  const a = e({ id: 'a', sy: 20, targetId: 'b' }), b = e({ id: 'b', sy: 80, targetId: 'b' })
  const l = assignLanes([a, b], boxes)
  const ra = routeOf(a, boxes, l), rb = routeOf(b, boxes, l)
  assert.ok(ra.path.endsWith('L400 50') && rb.path.endsWith('L400 50'))
  assert.equal(crosses(ra.path, rb.path), false)
  const d = e({ id: 'd', sy: 50, ty: 90, tx: 300, drop: true })
  const rd = routeOf(d, boxes, assignLanes([d], boxes))
  assert.equal(rd.kind, 'drop')
  assert.deepEqual(straights(rd.path).map(([p, q]) => p.x === q.x ? 'v' : 'h'), ['h', 'v', 'h'])
})

// "Đề nghị mua sắm" laid out and routed as the board draws it (spec §7.1, the live review's five points).
test('mua-sam: copies leave the Duyệt line, lanes take their port side with own columns, no edge through a box', () => {
  const p = autoLayout(mua)
  const g = structuredClone(mua)
  for (const n of g.nodes) if (p[n.id]) n.position = p[n.id]
  const edges = Object.fromEntries(toFlowEdges(g).filter((x) => x.type === 'flow').map((x) => [x.id, x]))
  const r = (id: string) => edges[id].data!.route!
  // point 2: the main path out of each approval is a plain bezier past its ✕ copy, which sits inside its source's layout box
  for (const id of ['approvedTp', 'approvedBgd']) assert.equal(r(id).kind, 'bezier', id)
  for (const id of ['rejectedTp', 'rejectedBgd']) assert.equal(r(id).kind, 'drop', id)
  for (const c of copiesOf(g)) {
    const src = g.nodes.find((n) => n.id === g.edges.find((x) => x.id === c.edgeId)!.source)!
    assert.ok(c.y >= src.position.y && c.y + c.h <= src.position.y + bodySize(src).h + LABEL_H, c.id)
  }
  // point 3: the lower ports' lanes run below the row; back edges stay below every forward lane
  const row = Math.max(...g.nodes.filter((n) => p[n.id] && n.id !== 'supplement').map((n) => n.position.y + bodySize(n).h))
  for (const id of ['skipTp', 'issueAfterTp', 'moreTp']) assert.ok(r(id).kind === 'lane' && r(id).laneY! > row, id)
  const lowest = Math.max(...Object.values(edges).filter((x) => x.data!.route!.kind === 'lane').map((x) => x.data!.route!.laneY!))
  for (const x of Object.values(edges).filter((x) => x.data!.route!.kind === 'back')) assert.ok(x.data!.route!.laneY! > lowest, x.id)
  // points 1 and 5: into Ban Giám đốc duyệt, the back loop takes the column nearest the input and skipTp the next one
  const lastCol = (id: string) => straights(r(id).path).filter(([a, b]) => a.x === b.x).at(-1)![0].x
  assert.ok(lastCol('notIssued') - lastCol('skipTp') >= 16)
  // point 1: no two edges share a straight run, except the shared run into one input
  const runs = Object.values(edges).flatMap((x) => straights(x.data!.route!.path).map(([a, b]) => ({ id: x.id, a, b, geo: x.data!.geo! })))
  const into = (s: { b: CanvasPoint; geo: EdgeGeo }) => s.b.x === s.geo.tx && s.b.y === s.geo.ty
  for (const s of runs) for (const t of runs) {
    if (s.id >= t.id) continue
    const v = s.a.x === s.b.x && t.a.x === t.b.x && Math.abs(s.a.x - t.a.x) < 16 && overlap(s.a.y, s.b.y, t.a.y, t.b.y)
    const h = s.a.y === s.b.y && t.a.y === t.b.y && s.a.y === t.a.y && overlap(s.a.x, s.b.x, t.a.x, t.b.x) && !(into(s) && into(t) && s.geo.targetId === t.geo.targetId)
    assert.ok(!v && !h, `${s.id} and ${t.id} share a run`)
  }
  // point 5: the edges into Cần Trưởng phòng duyệt? and Ban Giám đốc duyệt end in a shared run into the input
  for (const id of ['screenDone', 'screenLate', 'escalateTp']) assert.match(r(id).path, new RegExp(`C[^CLQ]+L${edges[id].data!.geo!.tx} ${edges[id].data!.geo!.ty}$`), id)
  // the two branches, Nhận xét trước khi duyệt's two ports, and each ✕ drop against its neighbours do not cross
  for (const [a, b] of [['enterTp', 'skipTp'], ['escalateTp', 'issueAfterTp'], ['screenDone', 'screenLate'], ['rejectedTp', 'moreTp'], ['rejectedTp', 'approvedTp'],
    ['rejectedBgd', 'moreBgd'], ['rejectedBgd', 'approvedBgd'], ['notIssued', 'skipTp'], ['notIssued', 'escalateTp']]) assert.equal(crosses(r(a).path, r(b).path), false, `${a} × ${b}`)
  // no edge through a block or its label area, or through a copy and its name
  for (const x of Object.values(edges)) {
    const { boxes: all, geo } = x.data!
    const o = all!.filter((b) => b.id !== geo!.sourceId && b.id !== geo!.targetId)
    for (const q of pathPoints(r(x.id).path, 24)) for (const b of o) assert.ok(!(q.x > b.x && q.x < b.x + b.w && q.y > b.y && q.y < b.y + b.h), `${x.id} through ${b.id}`)
  }
})

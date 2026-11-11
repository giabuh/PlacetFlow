// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toFlowNodes, toFlowEdges } from '../model/flow-view.js'
import { autoLayout, frameOf, mainPath, splitEnds } from '../model/layout.js'
import { groupsOf, toggleGroupOps, viewGraph } from '../model/groups.js'
import { applyOps, moveOps } from '../model/ops.js'
import { portsOf } from '../model/contract.js'
import { bodySize, layoutBox, LABEL_H } from '../model/geometry.js'
import { PORT_LABEL } from '../model/blocks.js'
import { canonGraph, packageToGraph } from '../../../../../server/canvas/codec.js'
import { build, packageFiles } from '../../../../../server/builder/build.js'
import { normalizeSpec } from '../../../../../server/builder/spec-normalize.js'
import { availableTemplates } from '../../../../../server/workflow/templates.js'
import { SOURCES } from '../../../../../test/support/test-sources.js'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const mua = (() => {
  const b = build(normalizeSpec(JSON.parse(readFileSync(new URL('../../../../../processes/doanh-nghiep/specs/mua-sam.json', import.meta.url), 'utf8'))), SOURCES)
  return canonGraph(packageToGraph({ bpmn: b.bpmn, dmns: packageFiles(b.key, b).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)
})()
const laid = (g) => applyOps(g, moveOps(autoLayout(g)))
const expandAll = (g) => groupsOf(g).reduce((x, gr) => applyOps(x, toggleGroupOps(x, gr.id)), g)
const MEMBERS = ['recheckLookup', 'recheckRule', 'recheckRoute', 'bgdLookup', 'bgdRule']
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

test('a collapsed group is one block-sized node with its last member ports, and its edges are rewired', () => {
  const g = laid(mua)
  const nodes = toFlowNodes(g)
  assert.ok(!nodes.some((n) => MEMBERS.includes(n.id) || n.type === 'groupFrame'))
  const r = nodes.find((n) => n.id === 'group:auto:recheckLookup')
  const last = mua.nodes.find((n) => n.id === 'recheckRoute')
  assert.deepEqual([r.type, r.width, r.height], ['group', last.size.w, last.size.h])
  assert.deepEqual(r.data.rows.map((x) => x.port), portsOf(last))
  assert.deepEqual([r.data.group, r.data.auto, r.data.name, r.data.icon, r.data.title, r.data.badge], ['auto:recheckLookup', true, 'Kiểm tra lại', '↻', 'Tra lại dữ liệu · 2 luật', 'dùng lại 2 bảng luật'])
  assert.deepEqual(r.data.members, ['recheckLookup', 'recheckRule', 'recheckRoute'])
  assert.deepEqual(r.data.originals, ['lookup', 'rule', 'route'])
  assert.equal(nodes.find((n) => n.id === 'group:auto:bgdLookup').data.badge, 'giống bước đầu')
  assert.deepEqual(r.position, g.nodes.find((n) => n.id === 'recheckLookup').position)
  const edges = toFlowEdges(g)
  const by = Object.fromEntries(edges.map((e) => [e.id, e]))
  assert.equal(by.approvedTp.target, 'group:auto:recheckLookup')
  assert.deepEqual([by.toAfterTp.source, by.toAfterTp.sourceHandle], ['group:auto:recheckLookup', 'out'])
  assert.ok(!by.recheckRuleTp && !by.recheckRouteTp && !by.recheckRuleBgd)
  assert.match(by.approvedTp.ariaLabel, /tới Kiểm tra lại$/)
})

test('group findings, overlays and selection fold onto the group node', () => {
  const findings = [{ severity: 'error', code: 'x', message: '', node: 'recheckRule' }, { severity: 'warning', code: 'y', message: '', node: 'recheckRoute' }]
  const r = toFlowNodes(mua, { findings, selection: ['group:auto:recheckLookup'], overlay: { mode: 'try', visited: ['recheckRule'], current: 'recheckRule' } }).find((n) => n.id === 'group:auto:recheckLookup')
  assert.deepEqual([r.data.errors, r.data.warnings, r.selected, r.data.tried, r.data.current], [1, 1, true, 'visited', true])
  const reveal = toFlowNodes(mua, { overlay: { mode: 'reveal', shown: new Set(['start', 'recheckLookup']) } }).map((n) => n.id)
  assert.deepEqual(reveal, ['start', 'group:auto:recheckLookup'])
})

test('expanded: members drawn with their group, a frame behind them that holds them and overlaps no other block', () => {
  const g = laid(expandAll(mua))
  const nodes = toFlowNodes(g)
  assert.ok(!nodes.some((n) => n.type === 'group'))
  const frames = nodes.filter((n) => n.type === 'groupFrame')
  assert.deepEqual(frames.map((f) => f.id), ['group-frame:auto:recheckLookup', 'group-frame:auto:bgdLookup'])
  assert.equal(frames[0].data.header, '↻ Kiểm tra lại trước khi đi tiếp')
  assert.equal(frames[0].zIndex, -1)
  assert.equal(nodes.find((n) => n.id === 'recheckRule').data.group, 'auto:recheckLookup')
  const split = splitEnds(g)
  const box = (n) => ({ id: n.id, ...n.position, ...layoutBox(n, PORT_LABEL(n)) })
  for (const f of frames) {
    const r = { id: f.id, ...f.position, w: f.width, h: f.height }
    for (const n of g.nodes.filter((x) => !split.has(x.id))) {
      const b = box(n)
      if (f.data.members.includes(n.id)) assert.ok(b.x >= r.x && b.y >= r.y && b.x + bodySize(n).w <= r.x + r.w && b.y + bodySize(n).h + LABEL_H <= r.y + r.h, `${n.id} outside ${f.id}`)
      else assert.ok(!hit(b, r), `${n.id} on ${f.id}`)
    }
  }
  assert.ok(!hit({ ...frames[0].position, w: frames[0].width, h: frames[0].height }, { ...frames[1].position, w: frames[1].width, h: frames[1].height }))
})

// Points along a route path: corners of a lane, samples of a bezier.
function pointsOf(path) {
  const n = path.match(/-?\d+(\.\d+)?/g).map(Number)
  if (path.includes('C')) {
    const [sx, sy, c1x, c1y, c2x, c2y, tx, ty] = n
    return Array.from({ length: 25 }, (_, i) => {
      const t = i / 24, u = 1 - t
      return { x: u ** 3 * sx + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t ** 3 * tx, y: u ** 3 * sy + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t ** 3 * ty }
    })
  }
  const pts = []
  for (let i = 0; i + 1 < n.length; i += 2) pts.push({ x: n[i], y: n[i + 1] })
  return pts
}
const crosses = (pts, r) => pts.slice(1).some((q, i) => {
  const p = pts[i]
  const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y)
  return x1 > r.x + 1 && x0 < r.x + r.w - 1 && y1 > r.y + 1 && y0 < r.y + r.h - 1
})

test('edges of other blocks never cross an expanded frame', () => {
  const g = laid(expandAll(mua))
  const frames = groupsOf(g).map((gr) => ({ members: gr.nodes, ...frameOf(g, gr) }))
  for (const e of toFlowEdges(g).filter((x) => x.data.route)) {
    for (const f of frames) {
      if (f.members.includes(e.source) || f.members.includes(e.target.split('#')[0])) continue
      assert.ok(!crosses(pointsOf(e.data.route.path), f), `${e.id} crosses ${f.members[0]}`)
    }
  }
})

test('layout: a collapsed group shortens the main row; members of a collapsed group share its place', () => {
  const collapsed = laid(mua)
  const expanded = laid(expandAll(mua))
  const row = (g) => new Set(mainPath(viewGraph(g)).map((id) => { const v = viewGraph(g).nodes.find((n) => n.id === id); return v.position.y + bodySize(v).h / 2 })).size
  assert.equal(row(collapsed), 1)
  const width = (g) => Math.max(...g.nodes.map((n) => n.position.x))
  assert.ok(width(collapsed) < width(expanded))
  const at = autoLayout(mua)
  assert.deepEqual(at.recheckRule, at.recheckLookup)
  assert.deepEqual(at.recheckRoute, at.recheckLookup)
  assert.ok(Object.keys(at).every((id) => !id.startsWith('group')))
  // expanded members stand in one row, in chain order, body centres on one line
  const ex = autoLayout(expandAll(mua))
  const ids = ['recheckLookup', 'recheckRule', 'recheckRoute']
  assert.ok(ex[ids[0]].x < ex[ids[1]].x && ex[ids[1]].x < ex[ids[2]].x)
  assert.equal(new Set(ids.map((id) => ex[id].y + bodySize(mua.nodes.find((n) => n.id === id)).h / 2)).size, 1)
})

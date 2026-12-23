// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toFlowNodes, toFlowEdges, type FlowBlockNode, type FlowGroupFrameNode } from '../model/flow-view.ts'
import { autoLayout, frameOf, mainPath, splitEnds } from '../model/layout.ts'
import { groupsOf, toggleGroupOps, ungroupOps, viewGraph } from '../model/groups.ts'
import { applyOps, moveOps } from '../model/ops.ts'
import { portsOf } from '../model/contract.ts'
import { bodySize, layoutBox, LABEL_H } from '../model/geometry.ts'
import { PORT_LABEL } from '../model/blocks.ts'
import { canonGraph, packageToGraph } from '../../../../../server/canvas/codec.ts'
import { build, packageFiles } from '../../../../../server/builder/build.ts'
import { normalizeSpec } from '../../../../../server/builder/spec-normalize.ts'
import { availableTemplates } from '../../../../../server/workflow/templates.ts'
import { ENTERPRISE_SOURCES as SOURCES } from '../../../../../test/support/test-sources.ts'
import type { BoardOverlay, CanvasFinding, CanvasGraph, CanvasPoint, Rect } from '../model/types.ts'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const graphOf = (path: string) => {
  const b = build(normalizeSpec(JSON.parse(readFileSync(new URL(`../../../../../processes/${path}`, import.meta.url), 'utf8'))), SOURCES)
  return canonGraph(packageToGraph({ bpmn: b.bpmn, dmns: packageFiles((b as { key?: string }).key!, b).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)
}
const mua = graphOf('doanh-nghiep/specs/mua-sam.json')
const BUNDLED = ['doanh-nghiep/specs/mua-sam.json', 'doanh-nghiep/specs/tam-ung.json', 'doanh-nghiep/specs/thanh-toan.json', 'specs/duyet-de-cuong.json', 'specs/duyet-to-trinh.json', 'specs/xac-nhan-sinh-vien.json']
const laid = (g: CanvasGraph) => applyOps(g, moveOps(autoLayout(g)))
const expandAll = (g: CanvasGraph) => groupsOf(g).reduce((x, gr) => applyOps(x, toggleGroupOps(x, gr.id)), g)
const MEMBERS = ['recheckLookup', 'recheckRule', 'recheckRoute', 'bgdLookup', 'bgdRule']
const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

test('a collapsed group is one block-sized node with its last member ports, and its edges are rewired', () => {
  const g = laid(mua)
  const nodes = toFlowNodes(g)
  assert.ok(!nodes.some((n) => MEMBERS.includes(n.id) || n.type === 'groupFrame'))
  const r = nodes.find((n) => n.id === 'group:auto:recheckLookup') as FlowBlockNode
  const last = mua.nodes.find((n) => n.id === 'recheckRoute')!
  assert.deepEqual([r.type, r.width, r.height], ['group', last.size.w, last.size.h])
  assert.deepEqual(r.data.rows.map((x) => x.port), portsOf(last))
  assert.deepEqual([r.data.group, r.data.auto, r.data.name, r.data.icon, r.data.title, r.data.badge], ['auto:recheckLookup', true, 'Kiểm tra lại', 'rotate-ccw', 'Tra lại dữ liệu · 2 quy tắc', 'dùng lại 2 bảng quy tắc'])
  assert.deepEqual(r.data.members, ['recheckLookup', 'recheckRule', 'recheckRoute'])
  assert.deepEqual(r.data.originals, ['lookup', 'rule', 'route'])
  assert.equal((nodes.find((n) => n.id === 'group:auto:bgdLookup') as FlowBlockNode).data.badge, 'giống bước đầu')
  assert.deepEqual(r.position, g.nodes.find((n) => n.id === 'recheckLookup')!.position)
  const edges = toFlowEdges(g)
  const by = Object.fromEntries(edges.map((e) => [e.id, e]))
  assert.equal(by.approvedTp.target, 'group:auto:recheckLookup')
  assert.deepEqual([by.toAfterTp.source, by.toAfterTp.sourceHandle], ['group:auto:recheckLookup', 'out'])
  assert.ok(!by.recheckRuleTp && !by.recheckRouteTp && !by.recheckRuleBgd)
  assert.match(by.approvedTp.ariaLabel!, /tới Kiểm tra lại$/)
})

test('group findings, overlays and selection fold onto the group node', () => {
  const findings: CanvasFinding[] = [{ severity: 'error', code: 'x', message: '', node: 'recheckRule' }, { severity: 'warning', code: 'y', message: '', node: 'recheckRoute' }]
  const r = toFlowNodes(mua, { findings, selection: ['group:auto:recheckLookup'], overlay: { mode: 'try', visited: ['recheckRule'], current: 'recheckRule' } }).find((n) => n.id === 'group:auto:recheckLookup') as FlowBlockNode
  assert.deepEqual([r.data.errors, r.data.warnings, r.selected, r.data.tried, r.data.current], [1, 1, true, 'visited', true])
  const reveal = toFlowNodes(mua, { overlay: { mode: 'reveal', shown: new Set(['start', 'recheckLookup']) } }).map((n) => n.id)
  assert.deepEqual(reveal, ['start', 'group:auto:recheckLookup'])
})

test('expanded on mua-sam: members carry their group, the frame sits behind them with its header', () => {
  const nodes = toFlowNodes(laid(expandAll(mua)))
  assert.ok(!nodes.some((n) => n.type === 'group'))
  const frames = nodes.filter((n): n is FlowGroupFrameNode => n.type === 'groupFrame')
  assert.deepEqual(frames.map((f) => f.id), ['group-frame:auto:recheckLookup', 'group-frame:auto:bgdLookup'])
  assert.deepEqual([frames[0].data.header, frames[0].zIndex, frames[0].draggable, frames[0].selectable], ['Kiểm tra lại trước khi đi tiếp', -1, false, false])
  assert.deepEqual(frames[0].data.members, ['recheckLookup', 'recheckRule', 'recheckRoute'])
  assert.equal((nodes.find((n) => n.id === 'recheckRule') as FlowBlockNode).data.group, 'auto:recheckLookup')
})

for (const p of BUNDLED) {
  test(`expanded on ${p}: each frame holds its members and overlaps no other block or frame`, () => {
    const g = laid(expandAll(graphOf(p)))
    const frames = toFlowNodes(g).filter((n): n is FlowGroupFrameNode => n.type === 'groupFrame')
    assert.ok(frames.length > 0)
    const split = splitEnds(g)
    for (const f of frames) {
      const r = { ...f.position, w: f.width, h: f.height }
      for (const n of g.nodes.filter((x) => !split.has(x.id))) {
        const b = { ...n.position, ...layoutBox(n, PORT_LABEL(n)) }
        if (f.data.members.includes(n.id)) assert.ok(b.x >= r.x && b.y >= r.y && b.x + bodySize(n).w <= r.x + r.w && b.y + bodySize(n).h + LABEL_H <= r.y + r.h, `${n.id} outside ${f.id}`)
        else assert.ok(!hit(b, r), `${n.id} on ${f.id}`)
      }
      for (const o of frames) if (o !== f) assert.ok(!hit(r, { ...o.position, w: o.width, h: o.height }), `${f.id} on ${o.id}`)
    }
  })
}

// Points along a route path: corners of a lane, samples of a bezier.
function pointsOf(path: string): CanvasPoint[] {
  const n = path.match(/-?\d+(\.\d+)?/g)!.map(Number)
  if (path.includes('C')) {
    const [sx, sy, c1x, c1y, c2x, c2y, tx, ty] = n
    return Array.from({ length: 25 }, (_, i) => {
      const t = i / 24, u = 1 - t
      return { x: u ** 3 * sx + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t ** 3 * tx, y: u ** 3 * sy + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t ** 3 * ty }
    })
  }
  const pts: CanvasPoint[] = []
  for (let i = 0; i + 1 < n.length; i += 2) pts.push({ x: n[i], y: n[i + 1] })
  return pts
}
const crosses = (pts: CanvasPoint[], r: Rect) => pts.slice(1).some((q, i) => {
  const p = pts[i]
  const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y)
  return x1 > r.x + 1 && x0 < r.x + r.w - 1 && y1 > r.y + 1 && y0 < r.y + r.h - 1
})

for (const p of BUNDLED) {
  test(`${p}: edges of other blocks never cross an expanded frame; collapsed and raw boards build`, () => {
    const raw = graphOf(p)
    const g = laid(expandAll(raw))
    const frames = groupsOf(g).map((gr) => ({ members: gr.nodes, ...frameOf(g, gr)! }))
    for (const e of toFlowEdges(g).filter((x) => x.data!.route)) {
      for (const f of frames) {
        if (f.members.includes(e.source) || f.members.includes(e.target.split('#')[0])) continue
        assert.ok(!crosses(pointsOf(e.data!.route!.path), f), `${e.id} crosses ${f.members[0]}`)
      }
    }
    // stored (diagram) positions, nothing laid out: the collapsed board still builds
    for (const x of [raw, laid(raw)]) assert.ok(toFlowNodes(x).some((n) => n.type === 'group') && toFlowEdges(x).length > 0)
  })
}

test('path and try overlays read an edge into or out of a collapsed group by its real blocks', () => {
  const by = (overlay: BoardOverlay) => Object.fromEntries(toFlowEdges(mua, { overlay }).map((e) => [e.id, e.data!]))
  const path = by({ mode: 'path', path: ['tpReview', 'recheckLookup', 'recheckRule', 'recheckRoute', 'gwAfterTp'] })
  assert.deepEqual([path.approvedTp.role, path.toAfterTp.role, path.toRule.role], ['path', 'path', 'dim'])
  const tried = by({ mode: 'try', visited: ['tpReview', 'recheckLookup', 'recheckRule', 'recheckRoute'], edges: ['approvedTp'] })
  assert.deepEqual([tried.approvedTp.tried, tried.toAfterTp.tried, tried.rejectedTp.tried], ['visited', 'dim', 'dim'])
})

test('layout: a collapsed group shortens the main row; its hidden members keep a row from its place', () => {
  const collapsed = laid(mua)
  const expanded = laid(expandAll(mua))
  const row = (g: CanvasGraph) => new Set(mainPath(viewGraph(g)).map((id) => { const v = viewGraph(g).nodes.find((n) => n.id === id)!; return v.position.y + bodySize(v).h / 2 })).size
  assert.equal(row(collapsed), 1)
  const width = (g: CanvasGraph) => Math.max(...g.nodes.map((n) => n.position.x))
  assert.ok(width(collapsed) < width(expanded))
  const at = autoLayout(mua)
  assert.ok(Object.keys(at).every((id) => !id.startsWith('group')))
  // hidden members stand apart in a row from the group's place, so an ungroup without a layout stacks nothing
  assert.ok(at.recheckLookup.x < at.recheckRule.x && at.recheckRule.x < at.recheckRoute.x)
  const open = toFlowNodes(applyOps(collapsed, ungroupOps(collapsed, 'auto:recheckLookup')))
  assert.equal(open.find((n) => n.id === 'recheckLookup')!.position.x, collapsed.nodes.find((n) => n.id === 'recheckLookup')!.position.x)
  // expanded members stand in one row, in chain order, body centres on one line
  const ex = autoLayout(expandAll(mua))
  const ids = ['recheckLookup', 'recheckRule', 'recheckRoute']
  assert.ok(ex[ids[0]].x < ex[ids[1]].x && ex[ids[1]].x < ex[ids[2]].x)
  assert.equal(new Set(ids.map((id) => ex[id].y + bodySize(mua.nodes.find((n) => n.id === id)!).h / 2)).size, 1)
})

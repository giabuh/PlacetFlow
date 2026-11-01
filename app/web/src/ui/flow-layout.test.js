// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseXml } from '../../../server/definition.js'
import { flowGraph, graphJson } from '../../../server/progress.js'
import { layoutGraph, wrapLabel, scrollFor, stepList, nodeLabel, STEP, SPREAD, NODE_H, NODE_W } from './flow-layout.js'

const FILES = ['processes/xac-nhan-sinh-vien.bpmn20.xml', 'processes/duyet-de-cuong.bpmn20.xml', 'processes/duyet-to-trinh.bpmn20.xml', 'examples/de-nghi-chung/de-nghi-chung.bpmn20.xml']
const GRAPHS = FILES.map((f) => [f, graphJson(flowGraph(parseXml(readFileSync(new URL(`../../../${f}`, import.meta.url), 'utf8'))))])
const inside = ([x, y], n) => Math.abs(x - n.cx) < n.w / 2 && Math.abs(y - n.cy) < n.h / 2
const samples = ([a, b], [c, d]) => Array.from({ length: 41 }, (_, i) => [a + ((c - a) * i) / 40, b + ((d - b) * i) / 40])
const task = (id) => ({ id, kind: 'userTask', name: id })
const START = { id: 's', kind: 'startEvent', name: '' }

for (const direction of ['down', 'right']) {
  for (const [file, graph] of GRAPHS) {
    test(`${file} ${direction}: no boxes overlap, every edge routed, no edge through a box, deterministic`, () => {
      const layout = layoutGraph(graph, { direction })
      assert.equal(layout.nodes.length, graph.nodes.length)
      for (const [i, a] of layout.nodes.entries()) {
        for (const b of layout.nodes.slice(i + 1)) assert.ok(Math.abs(a.cx - b.cx) >= NODE_W || Math.abs(a.cy - b.cy) >= NODE_H, `${a.id} overlaps ${b.id}`)
      }
      assert.deepEqual(layout.edges.map((e) => `${e.from}>${e.to}`).sort(), [...new Set(graph.edges.map((e) => `${e.from}>${e.to}`))].sort())
      for (const e of layout.edges) {
        for (let i = 1; i < e.points.length; i++) {
          for (const p of samples(e.points[i - 1], e.points[i])) {
            assert.ok(p[0] >= 0 && p[1] >= 0 && p[0] <= layout.width && p[1] <= layout.height, `${e.from}>${e.to} leaves the canvas`)
            for (const n of layout.nodes) assert.ok(!inside(p, n), `${e.from}>${e.to} runs through ${n.id}`)
          }
        }
      }
      assert.deepEqual(layoutGraph(graph, { direction }), layout)
    })
  }
}

test('160 px per step, 120 px per node around the axis, and a back edge on its own rail outside every box', () => {
  const at = Object.fromEntries(layoutGraph({ start: 's', nodes: [START, task('a'), task('b')], edges: [{ from: 's', to: 'a' }, { from: 's', to: 'b' }] }).nodes.map((n) => [n.id, n]))
  assert.deepEqual([at.a.cy - at.s.cy, Math.abs(at.a.cx - at.b.cx), at.a.cx + at.b.cx], [STEP, SPREAD, 2 * at.s.cx])
  const layout = layoutGraph({ start: 's', nodes: [START, task('a'), task('b')], edges: [{ from: 's', to: 'a' }, { from: 'a', to: 'b' }, { from: 'b', to: 'a' }, { from: 'b', to: 's' }] })
  const rails = layout.edges.filter((e) => e.back).map((e) => Math.max(...e.points.map((p) => p[0])))
  assert.equal(rails.length, 2)
  assert.notEqual(rails[0], rails[1])
  assert.ok(rails.every((x) => x > Math.max(...layout.nodes.map((n) => n.cx + n.w / 2))))
})

test('labels: three lines at most with the cut marked, and never an id', () => {
  const lines = wrapLabel('Trưởng đơn vị của người gửi đề nghị xem xét và quyết định cuối cùng')
  assert.equal(lines.length, 3)
  assert.ok(lines.every((l) => l.length <= 17) && lines[2].endsWith('…'))
  assert.equal(wrapLabel('A'.repeat(40))[0].length, 17)
  const label = (kind, name = '') => nodeLabel({ id: 'x', kind, name })
  assert.deepEqual([label('boundaryEvent', 'y'), label('startEvent'), label('serviceTask'), label('userTask', 'Duyệt')], ['Hết giờ', 'Bắt đầu', 'Bước tự động', 'Duyệt'])
})

test('scrollFor centres a node and never goes negative; stepList reads through gateways', () => {
  assert.deepEqual(scrollFor({ nodes: [{ id: 'a', cx: 500, cy: 60 }] }, 'a', 300, 300), { left: 350, top: 0 })
  assert.equal(scrollFor({ nodes: [] }, 'x', 300, 300), null)
  const graph = { start: 's', nodes: [START, { id: 'g', kind: 'exclusiveGateway', name: '' }, task('a'), task('b')], edges: [{ from: 's', to: 'g' }, { from: 'g', to: 'a' }, { from: 'g', to: 'b' }, { from: 'a', to: 'b' }] }
  const list = stepList(graph, layoutGraph(graph))
  assert.deepEqual([list.map((s) => s.id), list[0].next.map((n) => n.id)], [['s', 'a', 'b'], ['a', 'b']])
})

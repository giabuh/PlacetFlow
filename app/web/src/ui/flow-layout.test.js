// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseXml } from '../../../server/definition.js'
import { flowGraph, graphJson } from '../../../server/progress.js'
import { simplifyGraph } from './flow-simplify.js'
import { layoutGraph, wrapLabel, scrollFor, stepList, nodeLabel, STEP } from './flow-layout.js'

const FILES = ['processes/xac-nhan-sinh-vien.bpmn20.xml', 'processes/duyet-de-cuong.bpmn20.xml', 'processes/duyet-to-trinh.bpmn20.xml', 'examples/de-nghi-chung/de-nghi-chung.bpmn20.xml']
const GRAPHS = FILES.map((f) => [f, graphJson(flowGraph(parseXml(readFileSync(new URL(`../../../${f}`, import.meta.url), 'utf8'))))])
const inside = ([x, y], n) => Math.abs(x - n.cx) < n.w / 2 && Math.abs(y - n.cy) < n.h / 2
const samples = ([a, b], [c, d]) => Array.from({ length: 41 }, (_, i) => [a + ((c - a) * i) / 40, b + ((d - b) * i) / 40])
const task = (id) => ({ id, kind: 'userTask', name: id })
const END = (id) => ({ id, kind: 'endEvent', name: '' })
const START = { id: 's', kind: 'startEvent', name: '' }

// The spine as the test sees it: from the start, follow forward edges along the longest path to an end; ties to edge order.
function spineOf(graph, layout) {
  const kind = new Map(layout.nodes.map((n) => [n.id, n.kind]))
  const fwd = layout.edges.filter((e) => !e.back)
  const memo = new Map()
  const len = (id) => {
    if (!memo.has(id)) memo.set(id, Math.max(kind.get(id) === 'endEvent' ? 0 : -Infinity, ...fwd.filter((e) => e.from === id).map((e) => len(e.to) + 1)))
    return memo.get(id)
  }
  const path = [graph.start]
  for (;;) {
    const outs = fwd.filter((e) => e.from === path.at(-1))
    if (!outs.length) return path
    path.push(outs.reduce((best, e) => (len(e.to) > len(best.to) ? e : best)).to)
  }
}

function checkGeometry(layout, label) {
  for (const [i, a] of layout.nodes.entries()) {
    for (const b of layout.nodes.slice(i + 1)) assert.ok(Math.abs(a.cx - b.cx) >= (a.w + b.w) / 2 || Math.abs(a.cy - b.cy) >= (a.h + b.h) / 2, `${label}: ${a.id} overlaps ${b.id}`)
  }
  for (const e of layout.edges) {
    assert.ok(e.points.length >= 2, `${label}: ${e.from}>${e.to} has no route`)
    for (let i = 1; i < e.points.length; i++) {
      const [a, b] = [e.points[i - 1], e.points[i]]
      assert.ok(a[0] === b[0] || a[1] === b[1], `${label}: ${e.from}>${e.to} has a slanted segment`)
      for (const p of samples(a, b)) {
        assert.ok(p[0] >= 0 && p[1] >= 0 && p[0] <= layout.width && p[1] <= layout.height, `${label}: ${e.from}>${e.to} leaves the canvas`)
        for (const n of layout.nodes) if (n.id !== e.from && n.id !== e.to) assert.ok(!inside(p, n), `${label}: ${e.from}>${e.to} runs through ${n.id}`)
      }
    }
    if (e.label) {
      assert.ok(e.labelAt, `${label}: ${e.from}>${e.to} has a label but no place for it`)
      assert.ok(e.labelAt[0] >= 0 && e.labelAt[1] >= 0 && e.labelAt[0] <= layout.width && e.labelAt[1] <= layout.height, `${label}: label of ${e.from}>${e.to} off the canvas`)
    }
  }
}

for (const direction of ['down', 'right']) {
  for (const detail of [false, true]) {
    for (const [file, raw] of GRAPHS) {
      test(`${file} ${direction}${detail ? ' detail' : ''}: orthogonal, nothing through a box, a straight spine, ends beside, loops opposite`, () => {
        const graph = simplifyGraph(raw, { detail }).graph
        const layout = layoutGraph(graph, { direction })
        const name = `${file} ${direction} ${detail}`
        const drawn = new Set(layout.nodes.map((n) => n.ref ?? n.id))
        for (const n of graph.nodes) assert.ok(drawn.has(n.id), `${n.id} is not drawn`)
        checkGeometry(layout, name)

        const [along, cross] = direction === 'right' ? ['cx', 'cy'] : ['cy', 'cx']
        const at = new Map(layout.nodes.map((n) => [n.id, n]))
        const spine = spineOf(graph, layout).map((id) => at.get(id))
        assert.ok(spine.length >= 4, `${name}: spine too short`)
        assert.deepEqual(new Set(spine.map((n) => n[cross])).size, 1, `${name}: spine is not on one row`)
        const axis = spine[0][cross]
        const copies = layout.nodes.filter((n) => n.ref)
        assert.ok(copies.length >= 1)
        for (const c of copies) {
          const source = at.get(c.id.split('~')[1])
          assert.equal(c[along], source[along], `${c.id} is not in its source's column`)
          assert.ok(c[cross] > axis, `${c.id} is not below the spine`)
        }
        const k = cross === 'cy' ? 1 : 0
        for (const e of layout.edges.filter((x) => x.back)) assert.ok(Math.min(...e.points.map((p) => p[k])) < axis - 32, `${name}: back edge ${e.from}>${e.to} is not above the spine`)
        for (const e of layout.edges) {
          for (let i = 1; i < e.points.length; i++) {
            const [lo, hi] = [e.points[i - 1][k], e.points[i][k]].sort((a, b) => a - b)
            const where = e.points[i][1 - k]
            assert.ok(!(lo < axis && axis < hi && where > spine[0][along] && where < spine.at(-1)[along]), `${name}: ${e.from}>${e.to} crosses the spine row`)
          }
        }
        assert.deepEqual(layoutGraph(graph, { direction }), layout)
      })
    }
  }
}

test('consecutive spine nodes are one STEP apart, and a skip runs below while a loop runs above', () => {
  const graph = { start: 's', nodes: [START, task('a'), task('b'), task('c'), END('e')], edges: [{ from: 's', to: 'a' }, { from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'e' }, { from: 'a', to: 'c', label: 'Bỏ qua' }, { from: 'c', to: 'a', label: 'Làm lại' }] }
  const layout = layoutGraph(graph, { direction: 'right' })
  const at = Object.fromEntries(layout.nodes.map((n) => [n.id, n]))
  assert.deepEqual(['a', 'b', 'c', 'e'].map((id) => at[id].cx - at.s.cx), [STEP, 2 * STEP, 3 * STEP, 4 * STEP])
  const skip = layout.edges.find((e) => e.from === 'a' && e.to === 'c')
  const loop = layout.edges.find((e) => e.from === 'c' && e.to === 'a')
  assert.ok(Math.max(...skip.points.map((p) => p[1])) > at.a.cy + at.a.h / 2)
  assert.ok(loop.back && Math.min(...loop.points.map((p) => p[1])) < at.a.cy - at.a.h / 2)
  assert.equal(skip.label, 'Bỏ qua')
  checkGeometry(layout, 'skip and loop')
})

test('odd graphs do not throw and place every node', () => {
  const graphs = [
    { start: null, nodes: [task('a'), task('b'), END('e')], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'e' }] },
    { start: 's', nodes: [START, task('a'), task('lost'), END('e')], edges: [{ from: 's', to: 'a' }, { from: 'a', to: 'e' }, { from: 'lost', to: 'e' }] },
    { start: 's', nodes: [START, { id: 'g1', kind: 'exclusiveGateway', name: '' }, { id: 'g2', kind: 'exclusiveGateway', name: '' }, END('e')], edges: [{ from: 's', to: 'g1' }, { from: 'g1', to: 'g2' }, { from: 'g2', to: 'g1' }, { from: 'g2', to: 'e' }] },
    { start: 's', nodes: [START, task('a')], edges: [{ from: 's', to: 'a' }, { from: 'a', to: 'a' }] },
    { start: null, nodes: [], edges: [] },
  ]
  for (const direction of ['down', 'right']) {
    for (const graph of graphs) {
      const layout = layoutGraph(graph, { direction })
      const drawn = new Set(layout.nodes.map((n) => n.ref ?? n.id))
      for (const n of graph.nodes) assert.ok(drawn.has(n.id), `${n.id} is not drawn`)
      checkGeometry(layout, `odd ${direction}`)
    }
  }
})

test('a shared end gets one copy per source, and the step list names it once', () => {
  const graph = { start: 's', nodes: [START, task('a'), task('b'), END('ok'), END('no')], edges: [{ from: 's', to: 'a' }, { from: 'a', to: 'b', label: 'Duyệt' }, { from: 'a', to: 'no', label: 'Từ chối' }, { from: 'b', to: 'ok' }, { from: 'b', to: 'no', label: 'Từ chối' }] }
  for (const direction of ['down', 'right']) {
    const layout = layoutGraph(graph, { direction })
    const ids = layout.nodes.map((n) => n.id)
    assert.equal(new Set(ids).size, ids.length)
    assert.deepEqual(ids.filter((id) => id.startsWith('no')).sort(), ['no~a', 'no~b'])
    assert.ok(layout.nodes.filter((n) => n.ref).every((n) => n.ref === 'no'))
    const list = stepList(graph, layout)
    assert.equal(list.filter((s) => s.id === 'no').length, 1)
    assert.deepEqual(list.find((s) => s.id === 'a').next.map((n) => [n.id, n.label]), [['b', 'Duyệt'], ['no', 'Từ chối']])
  }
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
  const graph = { start: 's', nodes: [START, { id: 'g', kind: 'exclusiveGateway', name: '' }, task('a'), task('b')], edges: [{ from: 's', to: 'g' }, { from: 'g', to: 'a', label: 'Có' }, { from: 'g', to: 'b' }, { from: 'a', to: 'b' }] }
  const list = stepList(graph, layoutGraph(graph))
  assert.deepEqual([list.map((s) => s.id), list[0].next.map((n) => [n.id, n.label])], [['s', 'a', 'b'], [['a', 'Có'], ['b', undefined]]])
})

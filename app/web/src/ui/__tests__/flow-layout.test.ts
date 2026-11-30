// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseXml } from '../../../../server/workflow/bpmn.ts'
import { flowGraph, graphJson, requesterGraph } from '../../../../server/workflow/progress.ts'
import { simplifyGraph, type FlowGraph } from '../flow-simplify.ts'
import { specAnswer } from '../../../dev/builder-fixtures.ts'
import { layoutGraph, wrapLabel, scrollFor, stepList, nodeLabel, askBox, STEP, NAME_CHARS, type Box, type FlowDirection, type GraphLayout, type LayoutEdge, type LayoutNode, type Point } from '../flow-layout.ts'

const FILES = ['processes/xac-nhan-sinh-vien.bpmn20.xml', 'processes/duyet-de-cuong.bpmn20.xml', 'processes/duyet-to-trinh.bpmn20.xml', 'examples/de-nghi-chung/de-nghi-chung.bpmn20.xml']
const GRAPHS: [string, FlowGraph][] = FILES.map((f) => [f, graphJson(flowGraph(parseXml(readFileSync(new URL(`../../../../${f}`, import.meta.url), 'utf8'))))])
// What the tracking page draws: the requester's view of each bundled process.
const BUILDER: [string, FlowGraph][] = ['de-nghi-mua-sam', 'de-nghi-chi-phi', 'xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh', 'de-nghi-chung'].map((k) => [`builder ${k}`, specAnswer(k)!.graph])
const REQUESTER: [string, FlowGraph][] = GRAPHS.filter(([f]) => f.startsWith('processes/')).map(([f, g]) => [`${f} requester`, requesterGraph(g as Parameters<typeof requesterGraph>[0])])
const inside = ([x, y]: Point, n: LayoutNode) => Math.abs(x - n.cx) < n.w / 2 && Math.abs(y - n.cy) < n.h / 2
const samples = ([a, b]: Point, [c, d]: Point): Point[] => Array.from({ length: 41 }, (_, i) => [a + ((c - a) * i) / 40, b + ((d - b) * i) / 40])
const task = (id: string) => ({ id, kind: 'userTask', name: id })
const END = (id: string) => ({ id, kind: 'endEvent', name: '' })
const START = { id: 's', kind: 'startEvent', name: '' }

// The spine as the test sees it: from the start, follow forward edges along the longest path to an end; ties to edge order.
function spineOf(graph: FlowGraph, layout: GraphLayout): string[] {
  const kind = new Map(layout.nodes.map((n) => [n.id, n.kind]))
  const fwd = layout.edges.filter((e) => !e.back)
  const memo = new Map<string, number>()
  const len = (id: string): number => {
    if (!memo.has(id)) memo.set(id, Math.max(kind.get(id) === 'endEvent' ? 0 : -Infinity, ...fwd.filter((e) => e.from === id).map((e) => len(e.to) + 1)))
    return memo.get(id)!
  }
  const path = [graph.start!]
  for (;;) {
    const outs = fwd.filter((e) => e.from === path.at(-1))
    if (!outs.length) return path
    path.push(outs.reduce((best, e) => (len(e.to) > len(best.to) ? e : best)).to)
  }
}

// The box a label will take when drawn: about 6.5 px a character, 14 px high on its baseline, ending at labelAt when it sits
// left of a vertical segment (labelAnchor 'end'), starting there otherwise.
function labelBox(e: LayoutEdge): Box {
  const w = 6.5 * e.label!.length
  const [x, y] = e.labelAt!
  const end = e.labelAnchor === 'end'
  return { x0: end ? x - w : x, x1: end ? x : x + w, y0: y - 12, y1: y + 2 }
}

function checkGeometry(layout: GraphLayout, label: string) {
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
      assert.ok(e.labelAnchor === 'start' || e.labelAnchor === 'end', `${label}: ${e.from}>${e.to} label has no anchor`)
      // 'end' only left of a vertical segment, 6 px off it.
      if (e.labelAnchor === 'end') assert.ok(e.points.slice(1).some((q, i) => e.points[i][0] === q[0] && e.points[i][0] - 6 === e.labelAt[0]), `${label}: ${e.from}>${e.to} ends its label away from a vertical segment`)
      assert.ok(e.labelAt[0] >= 0 && e.labelAt[1] >= 0 && e.labelAt[0] <= layout.width && e.labelAt[1] <= layout.height, `${label}: label of ${e.from}>${e.to} off the canvas`)
    }
  }
}

for (const direction of ['down', 'right'] as FlowDirection[]) {
  for (const detail of [false, true]) {
    for (const [file, raw] of [...GRAPHS, ...REQUESTER]) {
      test(`${file} ${direction}${detail ? ' detail' : ''}: orthogonal, nothing through a box, a straight spine, ends beside, loops opposite`, () => {
        const graph = simplifyGraph(raw, { detail }).graph
        const layout = layoutGraph(graph, { direction })
        const name = `${file} ${direction} ${detail}`
        const drawn = new Set(layout.nodes.map((n) => n.ref ?? n.id))
        for (const n of graph.nodes) assert.ok(drawn.has(n.id), `${n.id} is not drawn`)
        checkGeometry(layout, name)

        const [along, cross]: ['cx' | 'cy', 'cx' | 'cy'] = direction === 'right' ? ['cx', 'cy'] : ['cy', 'cx']
        const at = new Map(layout.nodes.map((n) => [n.id, n]))
        const spine = spineOf(graph, layout).map((id) => at.get(id)!)
        assert.ok(spine.length >= 4, `${name}: spine too short`)
        assert.deepEqual(new Set(spine.map((n) => n[cross])).size, 1, `${name}: spine is not on one row`)
        const axis = spine[0][cross]
        const copies = layout.nodes.filter((n) => n.ref)
        assert.ok(copies.length >= 1)
        for (const c of copies) {
          const source = at.get(c.id.split('~')[1])!
          assert.equal(c[along], source[along], `${c.id} is not in its source's column`)
          assert.ok(c[cross] > axis, `${c.id} is not below the spine`)
        }
        const k = cross === 'cy' ? 1 : 0
        for (const e of layout.edges.filter((x) => x.back)) {
          // The loop lane and the drop into the target lie wholly above the spine; a spine source's whole edge does.
          const tail = at.get(e.from)![cross] === axis ? e.points : e.points.slice(-3)
          assert.ok(tail.every((p) => p[k] < axis), `${name}: back edge ${e.from}>${e.to} dips below the spine`)
          if (e.points.length === 2) continue // a side loop's way back drops straight in
          const [lane0, lane1] = e.points.slice(-3, -1)
          assert.ok(lane0[k] === lane1[k] && lane0[k] < axis - 32, `${name}: back edge ${e.from}>${e.to} has no lane above the spine`)
        }
        for (const e of layout.edges.filter((x) => x.label)) {
          const b = labelBox(e)
          for (const n of layout.nodes) {
            assert.ok(b.x1 <= n.cx - n.w / 2 || b.x0 >= n.cx + n.w / 2 || b.y1 <= n.cy - n.h / 2 || b.y0 >= n.cy + n.h / 2, `${name}: label of ${e.from}>${e.to} covers ${n.id}`)
          }
        }
        // Every label and every gateway question: clear of every box, and of every other label and question.
        const texts: [string, Box][] = [...layout.edges.filter((x) => x.label).map((e): [string, Box] => [`label of ${e.from}>${e.to}`, labelBox(e)]), ...layout.nodes.filter((n) => n.ask).map((n): [string, Box] => [`question of ${n.id}`, askBox(n.ask!)])]
        const apart = (a: Box, b: Box) => a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0
        for (const [what, b] of texts.filter(([w]) => w.startsWith('question'))) {
          for (const n of layout.nodes) assert.ok(apart(b, { x0: n.cx - n.w / 2, x1: n.cx + n.w / 2, y0: n.cy - n.h / 2, y1: n.cy + n.h / 2 }), `${name}: ${what} covers ${n.id}`)
        }
        for (const [i, [wa, a]] of texts.entries()) for (const [wb, b] of texts.slice(i + 1)) assert.ok(apart(a, b), `${name}: ${wa} covers ${wb}`)
        // No label lies on a stroke it does not belong to; loops into one target share one lane, and its one label.
        for (const e of layout.edges.filter((x) => x.label)) {
          const b = labelBox(e)
          // The segment the label sits on is the one nearest its anchor; siblings share that lane and nothing else.
          const dist = ([[ax, ay], [bx, by]]: [Point, Point]) => Math.hypot(Math.max(Math.min(ax, bx) - e.labelAt![0], 0, e.labelAt![0] - Math.max(ax, bx)), Math.max(Math.min(ay, by) - e.labelAt![1], 0, e.labelAt![1] - Math.max(ay, by)))
          const lane = [e.points.slice(1).map((q, i): [Point, Point] => [e.points[i], q]).sort((a, c) => dist(a) - dist(c))[0]]
          for (const f of layout.edges.filter((x) => x !== e)) {
            for (let i = 1; i < f.points.length; i++) {
              const [[x0, y0], [x1, y1]] = [f.points[i - 1], f.points[i]]
              if (f.back && e.back && f.to === e.to && lane.some(([p, q]) => (p[1] === q[1] ? y0 === y1 && y0 === p[1] : x0 === x1 && x0 === p[0]))) continue
              const hit = Math.min(x0, x1) < b.x1 && Math.max(x0, x1) > b.x0 && Math.min(y0, y1) < b.y1 && Math.max(y0, y1) > b.y0
              assert.ok(!hit, `${name}: label of ${e.from}>${e.to} lies on ${f.from}>${f.to}`)
            }
          }
        }
        for (const n of layout.nodes.filter((x) => x.ask)) assert.equal(n.ask!.anchor, direction === 'down' ? 'end' : 'middle', `${name}: question of ${n.id} on the wrong side`)
        for (const e of layout.edges.filter((x) => x.label)) assert.notEqual(e.label, at.get(e.to)!.name, `${name}: ${e.from}>${e.to} repeats the end's name`)
        for (const e of layout.edges) {
          for (let i = 1; i < e.points.length; i++) {
            const [lo, hi] = [e.points[i - 1][k], e.points[i][k]].sort((a, b) => a - b)
            const where = e.points[i][1 - k]
            assert.ok(!(lo < axis && axis < hi && where > spine[0][along] && where < spine.at(-1)![along]), `${name}: ${e.from}>${e.to} crosses the spine row`)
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
  const skip = layout.edges.find((e) => e.from === 'a' && e.to === 'c')!
  const loop = layout.edges.find((e) => e.from === 'c' && e.to === 'a')!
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
  for (const direction of ['down', 'right'] as FlowDirection[]) {
    for (const graph of graphs) {
      const layout = layoutGraph(graph, { direction })
      const drawn = new Set(layout.nodes.map((n) => n.ref ?? n.id))
      for (const n of graph.nodes) assert.ok(drawn.has(n.id), `${n.id} is not drawn`)
      checkGeometry(layout, `odd ${direction}`)
    }
  }
})

test('an end with a way out is drawn as a step of its own, never copied', () => {
  const graph = { start: 's', nodes: [START, task('a'), task('b'), END('ok'), END('e'), task('x')], edges: [{ from: 's', to: 'a' }, { from: 'a', to: 'b' }, { from: 'b', to: 'ok' }, { from: 'a', to: 'e' }, { from: 'e', to: 'x' }] }
  for (const direction of ['down', 'right'] as FlowDirection[]) {
    const layout = layoutGraph(graph, { direction })
    assert.deepEqual(layout.nodes.map((n) => n.id).sort(), ['a', 'b', 'e', 'ok', 's', 'x'])
    checkGeometry(layout, `end with a way out ${direction}`)
  }
})

test('random graphs never throw, never give NaN, and draw every node', () => {
  let seed = 20261103
  const rand = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n }
  const KINDS = ['userTask', 'serviceTask', 'exclusiveGateway', 'endEvent', 'endEvent', 'boundaryEvent']
  for (let run = 0; run < 600; run++) {
    const nodes = [START, ...Array.from({ length: 1 + rand(9) }, (_, i) => ({ id: `n${i}`, kind: KINDS[rand(KINDS.length)], name: '' }))]
    const edges = Array.from({ length: rand(2 * nodes.length) }, () => ({ from: nodes[rand(nodes.length)].id, to: nodes[rand(nodes.length)].id, ...(rand(3) ? {} : { label: 'Có' }) }))
    const graph = { start: rand(10) ? 's' : null, nodes, edges }
    for (const direction of ['down', 'right'] as FlowDirection[]) {
      const layout = layoutGraph(graph, { direction })
      const numbers = [layout.width, layout.height, ...layout.nodes.flatMap((n) => [n.cx, n.cy, n.w, n.h]), ...layout.edges.flatMap((e) => [...e.points.flat(), ...(e.labelAt ?? [])])]
      assert.ok(numbers.every(Number.isFinite), `run ${run} ${direction}: a coordinate is not a number`)
      const drawn = new Set(layout.nodes.map((n) => n.ref ?? n.id))
      for (const n of nodes) assert.ok(drawn.has(n.id), `run ${run} ${direction}: ${n.id} is not drawn`)
    }
  }
})

test('a shared end gets one copy per source, and the step list names it once', () => {
  const graph = { start: 's', nodes: [START, task('a'), task('b'), END('ok'), END('no')], edges: [{ from: 's', to: 'a' }, { from: 'a', to: 'b', label: 'Duyệt' }, { from: 'a', to: 'no', label: 'Từ chối' }, { from: 'b', to: 'ok' }, { from: 'b', to: 'no', label: 'Từ chối' }] }
  for (const direction of ['down', 'right'] as FlowDirection[]) {
    const layout = layoutGraph(graph, { direction })
    const ids = layout.nodes.map((n) => n.id)
    assert.equal(new Set(ids).size, ids.length)
    assert.deepEqual(ids.filter((id) => id.startsWith('no')).sort(), ['no~a', 'no~b'])
    assert.ok(layout.nodes.filter((n) => n.ref).every((n) => n.ref === 'no'))
    const list = stepList(graph, layout)
    assert.equal(list.filter((s) => s.id === 'no').length, 1)
    assert.deepEqual(list.find((s) => s.id === 'a')!.next.map((n) => [n.id, n.label]), [['b', 'Duyệt'], ['no', 'Từ chối']])
  }
})

test('labels: three lines at most with the cut marked, and never an id', () => {
  const lines = wrapLabel('Trưởng đơn vị của người gửi đề nghị xem xét và quyết định cuối cùng')
  assert.equal(lines.length, 3)
  assert.ok(lines.every((l) => l.length <= 17) && lines[2].endsWith('…'))
  assert.equal(wrapLabel('A'.repeat(40))[0].length, 17)
  const label = (kind: string, name = '') => nodeLabel({ id: 'x', kind, name })
  assert.deepEqual([label('boundaryEvent', 'y'), label('startEvent'), label('serviceTask'), label('userTask', 'Duyệt')], ['Hết giờ', 'Bắt đầu', 'Bước tự động', 'Duyệt'])
})

test('scrollFor centres a node and never goes negative; stepList reads through gateways', () => {
  assert.deepEqual(scrollFor({ nodes: [{ id: 'a', cx: 500, cy: 60 }] } as unknown as GraphLayout, 'a', 300, 300), { left: 350, top: 0 })
  assert.equal(scrollFor({ nodes: [] } as unknown as GraphLayout, 'x', 300, 300), null)
  const graph = { start: 's', nodes: [START, { id: 'g', kind: 'exclusiveGateway', name: '' }, task('a'), task('b')], edges: [{ from: 's', to: 'g' }, { from: 'g', to: 'a', label: 'Có' }, { from: 'g', to: 'b' }, { from: 'a', to: 'b' }] }
  const list = stepList(graph, layoutGraph(graph))
  assert.deepEqual([list.map((s) => s.id), list[0].next.map((n) => [n.id, n.label])], [['s', 'a', 'b'], [['a', 'Có'], ['b', undefined]]])
})

test('the gap between spine boxes fits the label on it going right, and is slim going down', () => {
  const graph = { start: 's', nodes: [START, task('a'), task('b'), END('e')], edges: [{ from: 's', to: 'a' }, { from: 'a', to: 'b', label: 'Một nhãn khá dài' }, { from: 'b', to: 'e', label: 'Đã cấp' }] }
  const right = layoutGraph(graph, { direction: 'right' })
  const at = Object.fromEntries(right.nodes.map((n) => [n.id, n]))
  const e = right.edges.find((x) => x.from === 'a')!
  const gap = at.b.cx - at.b.w / 2 - (at.a.cx + at.a.w / 2)
  assert.ok(gap >= 6 + 6.5 * e.label!.length + 8, `gap ${gap} is shorter than its label`)
  const down = layoutGraph(graph, { direction: 'down' })
  const d = Object.fromEntries(down.nodes.map((n) => [n.id, n]))
  assert.ok(d.b.cy - d.b.h / 2 - (d.a.cy + d.a.h / 2) <= 56, 'too much empty stroke going down')
})

test('a label that repeats the end it leads to is dropped, but the edge keeps its tag', () => {
  const graph = { start: 's', nodes: [START, task('a'), END('ok'), { id: 'no', kind: 'endEvent', name: 'Từ chối' }], edges: [{ from: 's', to: 'a' }, { from: 'a', to: 'ok', label: 'Duyệt' }, { from: 'a', to: 'no', label: 'Từ chối' }] }
  const layout = layoutGraph(graph, { direction: 'right' })
  const no = layout.edges.find((e) => e.to.startsWith('no'))!
  assert.deepEqual([no.label, no.tag], [undefined, 'Từ chối'])
  assert.equal(layout.edges.find((e) => e.to === 'ok')!.label, 'Duyệt')
})

test('box names wrap short enough to leave air inside the box', () => {
  assert.ok(wrapLabel('Phòng CTSV duyệt', NAME_CHARS).every((l) => l.length <= NAME_CHARS))
  assert.equal(wrapLabel('Phòng CTSV duyệt', NAME_CHARS).length, 2)
})

test('a side loop (in from one spine step, back only to it) sits on the loop side in that step\'s column, past the loop lanes', () => {
  const tracked = REQUESTER.find(([f]) => f.includes('xac-nhan'))![1]
  // Also a step that is both a loop's target and a loop's source, with a lane passing over it.
  const busy: FlowGraph = { start: 's', nodes: [START, task('a'), task('b'), task('c'), task('x'), END('e')],
    edges: [{ from: 's', to: 'a' }, { from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'e' }, { from: 'b', to: 'x', label: 'Bổ sung' }, { from: 'x', to: 'b' },
      { from: 'b', to: 'a', label: 'Làm lại' }, { from: 'c', to: 'b', label: 'Sửa' }, { from: 'c', to: 's', label: 'Hủy' }] }
  for (const [graph, anchor, side] of [[simplifyGraph(tracked, { detail: true }).graph, 'ctsvReview', 'supplement'], [busy, 'b', 'x']] as [FlowGraph, string, string][]) {
    for (const direction of ['down', 'right'] as FlowDirection[]) {
      const layout = layoutGraph(graph, { direction })
      const name = `${side} ${direction}`
      checkGeometry(layout, name)
      const [along, cross, k]: ['cx' | 'cy', 'cx' | 'cy', 0 | 1] = direction === 'right' ? ['cx', 'cy', 1] : ['cy', 'cx', 0]
      const at = Object.fromEntries(layout.nodes.map((n) => [n.id, n]))
      const [s, x] = [at[anchor], at[side]]
      const half = (n: { w: number; h: number }) => (direction === 'right' ? n.w : n.h) / 2
      assert.ok(Math.abs(x[along] - s[along]) < half(s), `${name}: not in its step's column`)
      const lanes = layout.edges.filter((e) => e.back && e.from !== side).flatMap((e) => e.points.map((p) => p[k]))
      assert.ok(x[cross] + half({ w: x.h, h: x.w }) <= Math.min(...lanes), `${name}: not past the loop lanes`)
      const out = layout.edges.find((e) => e.from === anchor && e.to === side)!
      const back = layout.edges.find((e) => e.from === side && e.to === anchor)!
      for (const e of [out, back]) {
        assert.equal(e.points.length, 2, `${name}: ${e.from}>${e.to} is not one straight stroke`)
        for (const n of layout.nodes) if (n.id !== anchor && n.id !== side) assert.ok(!e.points.some((p) => inside(p, n)), `${name}: ${e.from}>${e.to} crosses ${n.id}`)
      }
      assert.ok(back.back && Math.abs(out.points[0][1 - k] - back.points[0][1 - k]) >= 16, `${name}: the two strokes are not apart`)
      assert.equal(out.label, 'Bổ sung')
    }
  }
})

// Every text lies inside the drawing, and no stroke runs through a question that is not its own gateway's.
for (const direction of ['down', 'right'] as FlowDirection[]) {
  for (const detail of [false, true]) {
    for (const [file, raw] of [...GRAPHS, ...BUILDER, ...REQUESTER]) {
      test(`${file} ${direction}${detail ? ' detail' : ''}: labels and questions inside the canvas, no stroke through a question`, () => {
        const layout = layoutGraph(simplifyGraph(raw, { detail }).graph, { direction })
        const inCanvas = (b: Box, what: string) => assert.ok(b.x0 >= 0 && b.y0 >= 0 && b.x1 <= layout.width && b.y1 <= layout.height, `${file} ${direction} ${detail}: ${what} leaves the canvas ${JSON.stringify(b)} in ${layout.width}x${layout.height}`)
        for (const e of layout.edges.filter((x) => x.label)) inCanvas(labelBox(e), `label of ${e.from}>${e.to}`)
        for (const n of layout.nodes.filter((x) => x.ask)) {
          const b = askBox(n.ask!)
          inCanvas(b, `question of ${n.id}`)
          for (const e of layout.edges.filter((x) => x.from !== n.id && x.to !== n.id)) {
            for (let i = 1; i < e.points.length; i++) {
              const [[x0, y0], [x1, y1]] = [e.points[i - 1], e.points[i]]
              const hit = Math.min(x0, x1) < b.x1 && Math.max(x0, x1) > b.x0 && Math.min(y0, y1) < b.y1 && Math.max(y0, y1) > b.y0
              assert.ok(!hit, `${file} ${direction} ${detail}: ${e.from}>${e.to} runs through the question of ${n.id}`)
            }
          }
        }
      })
    }
  }
}

test('a long gateway question wraps to two lines and is cut only past that', () => {
  const gate = (name: string) => ({ start: 's', nodes: [START, task('a'), { id: 'g', kind: 'exclusiveGateway', name }, task('b'), END('e')], edges: [{ from: 's', to: 'a' }, { from: 'a', to: 'g' }, { from: 'g', to: 'b' }, { from: 'b', to: 'e' }] })
  for (const direction of ['down', 'right'] as FlowDirection[]) {
    const ask = (name: string) => layoutGraph(gate(name), { direction }).nodes.find((n) => n.id === 'g')!.ask!
    assert.deepEqual(ask('Cần Trưởng phòng duyệt không').lines, ['Cần Trưởng phòng', 'duyệt không'])
    assert.equal(ask('Cần Trưởng phòng duyệt thêm một lần nữa hay không').lines.length, 2)
    assert.ok(ask('Cần Trưởng phòng duyệt thêm một lần nữa hay không').lines[1].endsWith('…'))
  }
})

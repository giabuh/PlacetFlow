// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { autoLayout, splitEnds, backEdges, labelsOf, mainPath } from '../model/layout.ts'
import { readFileSync } from 'node:fs'
import { newGraph, PORT_LABEL } from '../model/blocks.ts'
import { bodySize, layoutBox, COPY_D, COPY_GAP } from '../model/geometry.ts'
import { notePlaces } from '../model/copies.ts'
import { viewGraph } from '../model/groups.ts'
import { splitGraph } from './split-graph.ts'
import { canonGraph, packageToGraph } from '../../../../../server/canvas/codec.ts'
import { build, packageFiles } from '../../../../../server/builder/build.ts'
import { normalizeSpec } from '../../../../../server/builder/spec-normalize.ts'
import { availableTemplates } from '../../../../../server/workflow/templates.ts'
import { ENTERPRISE_SOURCES as SOURCES } from '../../../../../test/support/test-sources.ts'
import type { CanvasNode, CanvasNote, CanvasPoint, CanvasSize, FoldedCanvasGraph, Rect, StartNode } from '../model/types.ts'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const built = build(normalizeSpec(JSON.parse(readFileSync(new URL('../../../../../processes/specs/duyet-de-cuong.json', import.meta.url), 'utf8'))), SOURCES)
const graph = canonGraph(packageToGraph({ bpmn: built.bpmn, dmns: packageFiles((built as { key?: string }).key!, built).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)

const small = () => {
  const g = newGraph({ managers: [] })
  g.nodes.pop()
  g.edges.push({ id: 'f1', source: 'start', port: 'out', target: 'end-approved', label: '' })
  return g
}

test('autoLayout gives integer positions, left-to-right edges, and is stable', () => {
  const g = small()
  const a = autoLayout(g)
  assert.deepEqual(autoLayout(g), a)
  for (const p of Object.values(a)) assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y))
  assert.deepEqual(Object.keys(a).sort(), ['end-approved', 'start'])
  assert.ok(a.start.x < a['end-approved'].x)
})

test('every edge of a branching acyclic graph goes left to right', () => {
  const g = newGraph({ managers: [] })
  g.nodes.pop()
  const n = (id: string): CanvasNode => ({ ...g.nodes[1], id, size: { w: 240, h: 96 } })
  g.nodes.push(n('mid'), n('gw'), n('end2'))
  g.edges.push(
    { id: 'f1', source: 'start', port: 'out', target: 'mid', label: '' },
    { id: 'f2', source: 'mid', port: 'out', target: 'gw', label: '' },
    { id: 'f3', source: 'gw', port: 'a', target: 'end-approved', label: '' },
    { id: 'f4', source: 'gw', port: 'b', target: 'end2', label: '' },
  )
  const a = autoLayout(g)
  for (const e of g.edges) assert.ok(a[e.source].x <= a[e.target].x, e.id)
  assert.ok(a.start.x < a.mid.x && a.mid.x < a.gw.x && a.gw.x < a['end-approved'].x)
})

test('autoLayout on a bundled graph is integer, stable and covers every node except split ends', () => {
  const a = autoLayout(graph)
  assert.deepEqual(autoLayout(graph), a)
  const split = splitEnds(graph)
  assert.deepEqual(Object.keys(a).sort(), graph.nodes.filter((x) => !split.has(x.id)).map((x) => x.id).sort())
  for (const p of Object.values(a)) assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y))
})

const note = (id: string, attachedTo: string | null, w = 200, h = 90): CanvasNote => ({ id, text: '', position: { x: 0, y: 0 }, size: { w, h }, attachedTo, linkId: null })
const rect = (id: string, a: Record<string, CanvasPoint>, size: CanvasSize) => ({ id, x: a[id].x, y: a[id].y, w: size.w, h: size.h })
const body = (n: CanvasNode) => bodySize(n)
const hit = (a: Rect & { id?: string }, b: Rect & { id?: string }) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

test('notes: attached ones sit above their block at its x, free ones in a row under all blocks, nothing overlaps', () => {
  const g = small()
  g.notes.push(note('n1', 'end-approved'), note('n2', 'end-approved', 200, 60), note('f1', null), note('f2', 'gone', 160, 50))
  const a = autoLayout(g)
  const blocks = g.nodes.map((n) => rect(n.id, a, body(n)))
  const notes = g.notes.map((n) => rect(n.id, a, n.size))
  for (const n of notes) for (const b of blocks) assert.ok(!hit(n, b), `${n.id} on ${b.id}`)
  for (const x of notes) for (const y of notes) if (x !== y) assert.ok(!hit(x, y), `${x.id} on ${y.id}`)
  const end = blocks.find((b) => b.id === 'end-approved')!
  const [n1, n2] = notes
  assert.equal(n1.x, end.x)
  assert.equal(n1.y + n1.h + 16, end.y)
  assert.equal(n2.x, end.x)
  assert.equal(n2.y + n2.h + 16, n1.y)
  const bottom = Math.max(...blocks.map((b) => b.y + b.h)) + 54 // the name under the block
  const [f1, f2] = notes.slice(2)
  assert.equal(f1.y, bottom + 40)
  assert.equal(f2.y, f1.y)
  assert.equal(f1.x, Math.min(...blocks.map((b) => b.x)))
  assert.equal(f2.x, f1.x + f1.w + 24)
})

test('a graph with no notes lays out left to right on one row', () => {
  const a = autoLayout(small())
  assert.deepEqual(Object.keys(a).sort(), ['end-approved', 'start'])
  assert.equal(a.start.x, 0)
  assert.equal(a['end-approved'].x, 88 + 90)
  assert.equal(a.start.y + 44, a['end-approved'].y + 32) // same centre y
})

test('autoLayout uses the body size, not a stored node.size', () => {
  const g = small()
  g.nodes.find((n) => n.id === 'start')!.size = { w: 240, h: 200 }
  assert.deepEqual(autoLayout(g), autoLayout(small()))
})

test('a diamond keeps its main path straight', () => {
  const g = newGraph({ managers: [] })
  g.nodes.pop()
  const mk = (id: string): CanvasNode => ({ ...g.nodes[1], id, kind: 'revise', props: { fields: [] }, timer: null, size: { w: 96, h: 96 } }) as CanvasNode
  g.nodes.push(mk('a'), mk('b'), mk('c'), { ...mk('d'), kind: 'branch', props: { rows: [{ id: 'r1' }], otherwise: true } } as CanvasNode)
  g.nodes.splice(1, 1)
  g.edges.push(
    { id: 'e1', source: 'start', port: 'out', target: 'd', label: '' },
    { id: 'e2', source: 'd', port: 'r1', target: 'a', label: 'x' },
    { id: 'e3', source: 'd', port: 'otherwise', target: 'b', label: '' },
    { id: 'e4', source: 'a', port: 'out', target: 'c', label: '' },
    { id: 'e5', source: 'b', port: 'out', target: 'c', label: '' },
  )
  const p = autoLayout(g)
  const path = mainPath(g)
  assert.deepEqual(path, ['start', 'd', 'a', 'c'])
  const cys = path.map((id) => p[id].y + bodySize(g.nodes.find((n) => n.id === id)!).h / 2)
  assert.ok(cys.every((c) => c === cys[0]))
  assert.ok(p.b.y > p.a.y) // port otherwise sits below r1
})

test('backEdges finds a loop closer and leaves forward edges alone', () => {
  const g = newGraph({ managers: [] })
  g.nodes.pop()
  g.nodes.push({ ...g.nodes[0], id: 'x', kind: 'revise', props: { fields: [] }, timer: null } as CanvasNode)
  g.edges.push({ id: 'f1', source: 'start', port: 'out', target: 'x', label: '' }, { id: 'f2', source: 'x', port: 'out', target: 'start', label: '' })
  assert.deepEqual([...backEdges(g)], ['f2'])
})

// The real "Đề nghị mua sắm" process: the mockup's checks, run on the real graph.
const mua = (() => {
  const b = build(normalizeSpec(JSON.parse(readFileSync(new URL('../../../../../processes/doanh-nghiep/specs/mua-sam.json', import.meta.url), 'utf8'))), SOURCES)
  return canonGraph(packageToGraph({ bpmn: b.bpmn, dmns: packageFiles((b as { key?: string }).key!, b).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)
})()

test('mua-sam: split ends are the rejected end only', () => {
  const rejected = mua.nodes.find((n) => n.kind === 'end' && n.props.outcome === 'rejected')!
  assert.deepEqual([...splitEnds(mua)], [rejected.id])
})

test('mua-sam: no overlap, port order, one main-path row, back edges go left, stable', () => {
  // Collapsed groups are one block each where their members all stand: checked on the folded graph the board draws.
  const p = autoLayout(mua)
  assert.deepEqual(autoLayout(mua), p)
  const v = viewGraph(mua)
  const at = (id: string) => p[v.nodes.find((n) => n.id === id)?.group?.nodes[0] ?? id]
  const split = splitEnds(v)
  const nodes = v.nodes.filter((n) => !split.has(n.id))
  const back = backEdges(v)
  const extra: Record<string, number> = {}
  for (const e of v.edges) if (split.has(e.target)) extra[e.source] = (extra[e.source] ?? 0) + COPY_GAP + COPY_D + 7.4 * (v.nodes.find((n) => n.id === e.target)!.name?.trim() || 'Kết quả').length
  const boxes = nodes.map((n) => ({ id: n.id, ...at(n.id), ...layoutBox(n, PORT_LABEL(n), extra[n.id] ?? 0) }))
  for (const a of boxes) for (const b of boxes) if (a.id < b.id) assert.ok(!hit(a, b), `${a.id} on ${b.id}`)
  for (const n of nodes) {
    const byX: Record<number, string[]> = {}
    for (const t of new Set(v.edges.filter((e) => e.source === n.id && !back.has(e.id) && !split.has(e.target)).map((e) => e.target))) if (at(t).x > at(n.id).x) (byX[at(t).x] ??= []).push(t)
    for (const same of Object.values(byX)) for (let i = 1; i < same.length; i++) assert.ok(at(same[i]).y >= at(same[i - 1]).y, `${n.id} ports`)
  }
  const cys = mainPath(v).filter((id) => !split.has(id)).map((id) => at(id).y + bodySize(v.nodes.find((n) => n.id === id)!).h / 2)
  assert.equal(new Set(cys).size, 1)
  for (const e of v.edges) if (back.has(e.id)) assert.ok(at(e.target).x <= at(e.source).x, e.id)
})

test('a note on a split end reserves room above its first copy source and stays out of the free row', () => {
  const g = splitGraph()
  g.notes.push(note('n1', 'end-rejected'), note('f1', null))
  const a = autoLayout(g)
  assert.ok(!a.n1) // drawn at a place derived from the copy, so the layout writes none
  const laid = structuredClone(g)
  for (const x of [...laid.nodes, ...laid.notes]) if (a[x.id]) x.position = a[x.id]
  const at = notePlaces(laid).n1
  const n1 = { id: 'n1', ...at, w: 200, h: 90 }
  for (const b of laid.nodes.filter((x) => a[x.id])) assert.ok(!hit(n1, { id: b.id, ...a[b.id], ...layoutBox(b, PORT_LABEL(b)) }), `n1 on ${b.id}`)
  const blocks = laid.nodes.filter((x) => a[x.id])
  assert.ok(at.y >= 0) // inside the laid-out area (its top is 0), so in the height its source reserved, not above everything
  assert.equal(a.f1.x, Math.min(...blocks.map((b) => a[b.id].x))) // the free row starts at the left, no slot for n1
})

test('the line of a case says its condition, short; without a value or a known name it keeps its number', () => {
  const g = newGraph({ managers: [] })
  const start = g.nodes[0] as StartNode
  start.props.fields.push({ id: 'n', name: 'Số ngày nghỉ', type: 'long', required: true }, { id: 'loai', name: 'Loại', type: 'enum', required: true, values: [{ id: 'a', name: 'Mua sắm' }] })
  const when = (v: string, op: string, value: unknown) => [{ var: v, op, value }]
  const rows = [when('n', '>', 3), when('loai', '==', 'a'), when('n', '>', ''), when('gone', '==', 'x'), [...when('n', '>=', 20000000), ...when('loai', '==', 'a')]].map((w, i) => ({ id: `r${i}`, when: w, reason: '' }))
  const branch = { ...g.nodes[1], id: 'gw', kind: 'branch', props: { rows, otherwise: true } } as unknown as CanvasNode
  const labels = labelsOf(branch, [], g as FoldedCanvasGraph)
  assert.deepEqual(rows.map((r) => labels[r.id]).slice(0, 4), ['Số ngày nghỉ > 3', 'Mua sắm', 'Trường hợp 3', 'Trường hợp 4'])
  assert.match(labels.r4!, /^Số ngày nghỉ ≥ 20.*…$/)
  assert.ok(labels.r4!.length <= 24)
})

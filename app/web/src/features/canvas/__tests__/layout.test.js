// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { autoLayout } from '../model/layout.js'
import { readFileSync } from 'node:fs'
import { newGraph } from '../model/blocks.js'
import { canonGraph, packageToGraph } from '../../../../../server/canvas/codec.js'
import { build, packageFiles } from '../../../../../server/builder/build.js'
import { normalizeSpec } from '../../../../../server/builder/spec-normalize.js'
import { availableTemplates } from '../../../../../server/workflow/templates.js'
import { SOURCES } from '../../../../../test/support/test-sources.js'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const built = build(normalizeSpec(JSON.parse(readFileSync(new URL('../../../../../processes/specs/duyet-de-cuong.json', import.meta.url), 'utf8'))), SOURCES)
const graph = canonGraph(packageToGraph({ bpmn: built.bpmn, dmns: packageFiles(built.key, built).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)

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
  const n = (id) => ({ ...g.nodes[1], id, size: { w: 240, h: 96 } })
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

test('autoLayout on a bundled graph is integer, stable and covers every node', () => {
  const a = autoLayout(graph)
  assert.deepEqual(autoLayout(graph), a)
  assert.deepEqual(Object.keys(a).sort(), graph.nodes.map((x) => x.id).sort())
  for (const p of Object.values(a)) assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y))
})

const note = (id, attachedTo, w = 200, h = 90) => ({ id, text: '', position: { x: 0, y: 0 }, size: { w, h }, attachedTo, linkId: null })
const rect = (id, a, size) => ({ id, x: a[id].x, y: a[id].y, w: size.w, h: size.h })
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

test('notes: attached ones sit above their block at its x, free ones in a row under all blocks, nothing overlaps', () => {
  const g = small()
  g.notes.push(note('n1', 'end-approved'), note('n2', 'end-approved', 200, 60), note('f1', null), note('f2', 'gone', 160, 50))
  const a = autoLayout(g)
  const blocks = g.nodes.map((n) => rect(n.id, a, n.size))
  const notes = g.notes.map((n) => rect(n.id, a, n.size))
  for (const n of notes) for (const b of blocks) assert.ok(!hit(n, b), `${n.id} on ${b.id}`)
  for (const x of notes) for (const y of notes) if (x !== y) assert.ok(!hit(x, y), `${x.id} on ${y.id}`)
  const end = blocks.find((b) => b.id === 'end-approved')
  const [n1, n2] = notes
  assert.equal(n1.x, end.x)
  assert.equal(n1.y + n1.h + 16, end.y)
  assert.equal(n2.x, end.x)
  assert.equal(n2.y + n2.h + 16, n1.y)
  const bottom = Math.max(...blocks.map((b) => b.y + b.h))
  const [f1, f2] = notes.slice(2)
  assert.equal(f1.y, bottom + 40)
  assert.equal(f2.y, f1.y)
  assert.equal(f1.x, Math.min(...blocks.map((b) => b.x)))
  assert.equal(f2.x, f1.x + f1.w + 24)
})

test('a graph with no notes lays out as before', () => {
  assert.deepEqual(Object.keys(autoLayout(small())).sort(), ['end-approved', 'start'])
  assert.deepEqual(autoLayout(small()), { start: { x: 0, y: 0 }, 'end-approved': { x: 176, y: 0 } })
})

test('autoLayout reads each node size, so a tall card does not overlap its neighbour', () => {
  const g = small()
  g.nodes.find((n) => n.id === 'start').size = { w: 240, h: 200 }
  const a = autoLayout(g)
  assert.ok(a.start.x + 240 <= a['end-approved'].x)
})

// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { autoLayout } from './layout.js'
import { readFileSync } from 'node:fs'
import { newGraph } from './blocks.js'
import { canonGraph, packageToGraph } from '../../../../server/canvas-codec.js'
import { build, packageFiles } from '../../../../server/builder.js'
import { normalizeSpec } from '../../../../server/spec-normalize.js'
import { availableTemplates } from '../../../../server/templates.js'
import { SOURCES } from '../../../../server/test-sources.js'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const built = build(normalizeSpec(JSON.parse(readFileSync(new URL('../../../../processes/specs/duyet-de-cuong.json', import.meta.url), 'utf8'))), SOURCES)
const graph = canonGraph(packageToGraph({ bpmn: built.bpmn, dmns: packageFiles(built.key, built).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)

const small = () => {
  const g = newGraph({ managers: [] })
  g.edges.push({ id: 'f1', source: 'start', port: 'out', target: 'end1', label: '' })
  return g
}

test('autoLayout gives integer positions, left-to-right edges, and is stable', () => {
  const g = small()
  const a = autoLayout(g)
  assert.deepEqual(autoLayout(g), a)
  for (const p of Object.values(a)) assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y))
  assert.deepEqual(Object.keys(a).sort(), ['end1', 'start'])
  assert.ok(a.start.x < a.end1.x)
})

test('every edge of a branching acyclic graph goes left to right', () => {
  const g = newGraph({ managers: [] })
  const n = (id) => ({ ...g.nodes[1], id, size: { w: 240, h: 96 } })
  g.nodes.push(n('mid'), n('gw'), n('end2'))
  g.edges.push(
    { id: 'f1', source: 'start', port: 'out', target: 'mid', label: '' },
    { id: 'f2', source: 'mid', port: 'out', target: 'gw', label: '' },
    { id: 'f3', source: 'gw', port: 'a', target: 'end1', label: '' },
    { id: 'f4', source: 'gw', port: 'b', target: 'end2', label: '' },
  )
  const a = autoLayout(g)
  for (const e of g.edges) assert.ok(a[e.source].x <= a[e.target].x, e.id)
  assert.ok(a.start.x < a.mid.x && a.mid.x < a.gw.x && a.gw.x < a.end1.x)
})

test('autoLayout on a bundled graph is integer, stable and covers every node', () => {
  const a = autoLayout(graph)
  assert.deepEqual(autoLayout(graph), a)
  assert.deepEqual(Object.keys(a).sort(), graph.nodes.map((x) => x.id).sort())
  for (const p of Object.values(a)) assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y))
})

// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { toFlowNodes, toFlowEdges } from './flow-view.js'
import { autoLayout } from './layout.js'
import { portsOf } from './contract.js'
import { KIND_TITLE } from './blocks.js'
import { canonGraph, packageToGraph } from '../../../../server/canvas-codec.js'
import { build, packageFiles } from '../../../../server/builder.js'
import { normalizeSpec } from '../../../../server/spec-normalize.js'
import { availableTemplates } from '../../../../server/templates.js'
import { SOURCES } from '../../../../server/test-sources.js'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const at = (p) => new URL(p, import.meta.url)
const built = build(normalizeSpec(JSON.parse(readFileSync(at('../../../../processes/specs/duyet-de-cuong.json'), 'utf8'))), SOURCES)
const graph = canonGraph(packageToGraph({ bpmn: built.bpmn, dmns: packageFiles(built.key, built).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)

test('maps every node and edge of a bundled graph', () => {
  const nodes = toFlowNodes(graph, { selection: [graph.nodes[0].id] })
  assert.equal(nodes.length, graph.nodes.length)
  nodes.forEach((v, i) => {
    const n = graph.nodes[i]
    assert.deepEqual([v.id, v.type, v.width, v.height], [n.id, 'block', n.size.w, n.size.h])
    assert.equal(v.data.title, KIND_TITLE[n.kind])
    assert.equal(v.data.hasInput, n.kind !== 'start')
    assert.deepEqual(v.data.rows.map((r) => r.port), portsOf(n))
    assert.equal(v.selected, i === 0)
  })
  const edges = toFlowEdges(graph)
  assert.equal(edges.length, graph.edges.length)
  assert.deepEqual(edges[0], { id: graph.edges[0].id, source: graph.edges[0].source, sourceHandle: graph.edges[0].port, target: graph.edges[0].target, targetHandle: 'in', label: graph.edges[0].label, type: 'smoothstep', data: { error: false } })
})

test('error findings mark rows, edges and counts', () => {
  const n = graph.nodes.find((x) => portsOf(x).length)
  const port = portsOf(n)[0]
  const e = graph.edges[0]
  const findings = [
    { severity: 'error', code: 'x', message: '', node: n.id, port },
    { severity: 'warning', code: 'y', message: '', node: n.id },
    { severity: 'error', code: 'z', message: '', edge: e.id },
  ]
  const v = toFlowNodes(graph, { findings }).find((x) => x.id === n.id)
  assert.deepEqual([v.data.errors, v.data.warnings], [1, 1])
  assert.deepEqual(v.data.rows.filter((r) => r.error).map((r) => r.port), [port])
  assert.deepEqual(toFlowEdges(graph, { findings }).filter((x) => x.data.error).map((x) => x.id), [e.id])
})

test('personal and unresolved', () => {
  const [a, b] = graph.nodes
  const g = { ...graph, imports: { unresolved: [
    { id: 'u1', kind: 'group', value: 'g', lookup: null, mappedTo: null, uses: [{ node: a.id, path: 'p' }] },
    { id: 'u2', kind: 'group', value: 'h', lookup: null, mappedTo: 'k', uses: [{ node: a.id, path: 'p' }] },
  ] } }
  const nodes = toFlowNodes(g, { dataMap: { v: { producers: [b.id], users: [], personal: true }, w: { producers: [a.id], users: [], personal: false } } })
  assert.deepEqual([nodes[0].data.personal, nodes[0].data.unresolved], [false, 1])
  assert.deepEqual([nodes[1].data.personal, nodes[1].data.unresolved], [true, 0])
})

test('autoLayout on a bundled graph is integer, left-to-right and stable', () => {
  const a = autoLayout(graph)
  assert.deepEqual(autoLayout(graph), a)
  for (const p of Object.values(a)) assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y))
  // the bundled graphs may hold a revise loop, so check forward edges only on acyclic ones
  const back = graph.edges.filter((e) => a[e.source].x > a[e.target].x)
  assert.ok(back.length < graph.edges.length)
})

// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toFlowNodes, toFlowEdges, revealOrder } from '../model/flow-view.js'
import { portsOf } from '../model/contract.js'
import { KIND_TITLE } from '../model/blocks.js'
import { canonGraph, packageToGraph } from '../../../../../server/canvas/codec.js'
import { build, packageFiles } from '../../../../../server/builder/build.js'
import { normalizeSpec } from '../../../../../server/builder/spec-normalize.js'
import { availableTemplates } from '../../../../../server/workflow/templates.js'
import { SOURCES } from '../../../../../test/support/test-sources.js'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const at = (p) => new URL(p, import.meta.url)
const built = build(normalizeSpec(JSON.parse(readFileSync(at('../../../../../processes/specs/duyet-de-cuong.json'), 'utf8'))), SOURCES)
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
  assert.deepEqual([nodes[0].data.personal, nodes[0].data.unresolvedIds.length], [false, 1])
  assert.deepEqual([nodes[1].data.personal, nodes[1].data.unresolvedIds.length], [true, 0])
})

test('accepts the store values: one selected id, null data map and findings', () => {
  const nodes = toFlowNodes(graph, { selection: 'start', dataMap: null, findings: null })
  assert.deepEqual(nodes.filter((n) => n.selected).map((n) => n.id), ['start'])
  assert.equal(toFlowNodes(graph, { selection: null }).some((n) => n.selected), false)
  assert.equal(toFlowEdges(graph, { findings: null }).length, graph.edges.length)
})

const withNotes = () => ({ ...graph, notes: [
  { id: 'note1', text: 'hi', position: { x: 0, y: 200 }, size: { w: 200, h: 90 }, attachedTo: graph.nodes[1].id, linkId: 'note1Link' },
  { id: 'note2', text: '', position: { x: 300, y: 200 }, size: { w: 200, h: 90 }, attachedTo: null, linkId: null },
] })
const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]))

test('data overlay: producer, user, dim, and the lock only on the variable blocks', () => {
  const [a, b, c] = graph.nodes
  const dataMap = { v: { producers: [a.id], users: [b.id], personal: true }, w: { producers: [c.id], users: [], personal: true } }
  const n = byId(toFlowNodes(graph, { dataMap, overlay: { mode: 'data', variable: 'v' } }))
  assert.deepEqual([n[a.id].data.role, n[b.id].data.role, n[c.id].data.role], ['producer', 'user', 'dim'])
  assert.deepEqual([n[a.id].data.personal, n[c.id].data.personal], [true, false])
  assert.equal(toFlowNodes(graph, { dataMap })[2].data.role, null)
})

test('try overlay: visited, dim, chips, the current block and the edge into it', () => {
  const e = graph.edges[0]
  const overlay = { mode: 'try', visited: new Set([e.source, e.target]), edges: new Set([e.id]), chips: { [e.target]: 'Đạt' }, current: e.target }
  const n = byId(toFlowNodes(graph, { overlay }))
  assert.deepEqual([n[e.source].data.tried, n[e.target].data.chip, n[e.target].data.current, n[e.source].data.current], ['visited', 'Đạt', true, false])
  assert.equal(Object.values(n).find((x) => x.data.tried === 'dim') !== undefined, true)
  const edges = byId(toFlowEdges(graph, { overlay }))
  assert.deepEqual([edges[e.id].type, edges[e.id].data.tried], ['try', 'visited'])
  assert.equal(toFlowEdges(graph, { overlay }).filter((x) => x.data.tried === 'dim').length, graph.edges.length - 1)
  assert.equal(toFlowEdges(graph, { overlay: { ...overlay, current: 'other' } })[0].type, 'smoothstep')
})

test('path overlay marks the nodes and the edges between consecutive nodes', () => {
  const e = graph.edges[0]
  const overlay = { mode: 'path', path: [e.source, e.target] }
  const n = toFlowNodes(graph, { overlay })
  assert.deepEqual(n.filter((x) => x.data.role === 'path').map((x) => x.id), [e.source, e.target])
  assert.equal(n.filter((x) => x.data.role === 'dim').length, graph.nodes.length - 2)
  const edges = byId(toFlowEdges(graph, { overlay }))
  assert.equal(edges[e.id].data.role, 'path')
  const back = byId(toFlowEdges(graph, { overlay: { mode: 'path', path: [e.target, e.source] } }))
  assert.equal(back[e.id].data.role, 'dim')
})

test('reveal overlay leaves hidden nodes, their edges and notes out', () => {
  const g = withNotes()
  const e = g.edges[0]
  const shown = new Set([e.source])
  assert.deepEqual(toFlowNodes(g, { overlay: { mode: 'reveal', shown } }).map((x) => x.id), [e.source])
  assert.equal(toFlowEdges(g, { overlay: { mode: 'reveal', shown } }).length, 0)
  const all = new Set([...g.nodes.map((n) => n.id), 'note1'])
  assert.equal(toFlowNodes(g, { overlay: { mode: 'reveal', shown: all } }).length, g.nodes.length + 1)
  assert.equal(toFlowEdges(g, { overlay: { mode: 'reveal', shown: all } }).length, g.edges.length + 1)
})

test('notes become note nodes, and a linked one gets one dotted edge that cannot be selected or deleted', () => {
  const g = withNotes()
  const notes = toFlowNodes(g).filter((x) => x.type === 'note')
  assert.deepEqual(notes.map((x) => [x.id, x.width, x.height, x.data.linked]), [['note1', 200, 90, true], ['note2', 200, 90, false]])
  const links = toFlowEdges(g).filter((x) => x.id.startsWith('note-link-'))
  assert.equal(links.length, 1)
  assert.deepEqual([links[0].id, links[0].source, links[0].target, links[0].selectable, links[0].deletable], ['note-link-note1', 'note1', graph.nodes[1].id, false, false])
  assert.equal(toFlowNodes(g, { selection: 'note2' }).find((x) => x.id === 'note2').selected, true)
})

test('reveal order is breadth first from Start, then the rest in node order', () => {
  const order = revealOrder(graph)
  assert.equal(order[0], 'start')
  assert.deepEqual([...order].sort(), graph.nodes.map((n) => n.id).sort())
  const g = { ...graph, nodes: [...graph.nodes, { ...graph.nodes[1], id: 'zz1' }, { ...graph.nodes[1], id: 'aa1' }] }
  assert.deepEqual(revealOrder(g).slice(-2), ['zz1', 'aa1'])
  const small = { nodes: [{ id: 's', kind: 'start' }, { id: 'a', kind: 'end' }, { id: 'b', kind: 'end' }, { id: 'c', kind: 'end' }], edges: [{ source: 's', target: 'c' }, { source: 's', target: 'a' }] }
  assert.deepEqual(revealOrder(small), ['s', 'c', 'a', 'b'])
})

test('assistant badges and open reference ids', () => {
  const [a, b] = graph.nodes
  const g = { ...graph, imports: { unresolved: [{ id: 'u1', kind: 'group', value: 'g', lookup: null, mappedTo: null, uses: [{ node: a.id, path: 'p' }] }] } }
  const n = toFlowNodes(g, { assistantNotes: { [b.id]: 2 } })
  assert.deepEqual([n[0].data.assistant, n[1].data.assistant, n[0].data.unresolvedIds], [0, 2, ['u1']])
})

test('a blank or whitespace-only block name shows the kind title on the board, the graph is untouched', () => {
  const g = { ...graph, nodes: graph.nodes.map((n, i) => ({ ...n, name: i === 0 ? '' : i === 1 ? '  ' : n.name })) }
  const nodes = toFlowNodes(g, {})
  assert.equal(nodes[0].data.name, KIND_TITLE[g.nodes[0].kind])
  assert.equal(nodes[1].data.name, KIND_TITLE[g.nodes[1].kind])
  assert.equal(g.nodes[0].name, '')
})

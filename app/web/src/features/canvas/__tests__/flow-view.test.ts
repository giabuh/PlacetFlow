// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toFlowNodes, toFlowEdges, revealOrder, type FlowBlockNode, type FlowNoteNode } from '../model/flow-view.ts'
import { autoGroups } from '../model/groups.ts'
import { portsOf } from '../model/contract.ts'
import { titleOf } from '../model/blocks.ts'
import { splitGraph } from './split-graph.ts'
import { canonGraph, packageToGraph } from '../../../../../server/canvas/codec.ts'
import { build, packageFiles } from '../../../../../server/builder/build.ts'
import { normalizeSpec } from '../../../../../server/builder/spec-normalize.ts'
import { availableTemplates } from '../../../../../server/workflow/templates.ts'
import { SOURCES } from '../../../../../test/support/test-sources.ts'
import type { BoardOverlay, CanvasFinding, CanvasGraph, CanvasNode, NodeKind } from '../model/types.ts'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const at = (p: string) => new URL(p, import.meta.url)
const built = build(normalizeSpec(JSON.parse(readFileSync(at('../../../../../processes/specs/duyet-de-cuong.json'), 'utf8'))), SOURCES)
const plain = canonGraph(packageToGraph({ bpmn: built.bpmn, dmns: packageFiles((built as { key?: string }).key!, built).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)
// Block mapping on its own: the auto re-check group is dissolved here (groups-view.test.ts covers groups).
const graph = { ...plain, ungrouped: autoGroups(plain).map((g) => g.id) }

test('maps every node and edge of a bundled graph', () => {
  const nodes = toFlowNodes(graph, { selection: [graph.nodes[0].id] }) as FlowBlockNode[]
  // end-rejected is reached by two approvals, so it is drawn as two copies after the other blocks
  const drawn = graph.nodes.filter((n) => n.id !== 'end-rejected')
  assert.deepEqual(nodes.slice(drawn.length).map((v) => v.id), ['end-rejected#rejectedPdt', 'end-rejected#rejectedTbm'])
  assert.equal(nodes.length, drawn.length + 2)
  nodes.slice(0, drawn.length).forEach((v, i) => {
    const n = drawn[i]
    assert.deepEqual([v.id, v.type, v.width, v.height], [n.id, 'block', n.size.w, n.size.h])
    assert.equal(v.data.title, titleOf(n.kind))
    assert.equal(v.data.hasInput, n.kind !== 'start')
    assert.deepEqual(v.data.rows.map((r) => r.port), portsOf(n))
    assert.equal(v.selected, i === 0)
  })
  const edges = toFlowEdges(graph)
  assert.equal(edges.length, graph.edges.length)
  assert.deepEqual(edges[0], { id: graph.edges[0].id, source: graph.edges[0].source, sourceHandle: graph.edges[0].port, target: graph.edges[0].target, targetHandle: 'in', label: graph.edges[0].label, ariaLabel: edges[0].ariaLabel, type: 'flow', markerEnd: edges[0].markerEnd, data: edges[0].data })
  assert.equal(edges[0].data!.error, false)
  assert.equal(edges[0].data!.insert, true)
})

test('error findings mark rows, edges and counts', () => {
  const n = graph.nodes.find((x) => portsOf(x).length)!
  const port = portsOf(n)[0]
  const e = graph.edges[0]
  const findings: CanvasFinding[] = [
    { severity: 'error', code: 'x', message: '', node: n.id, port },
    { severity: 'warning', code: 'y', message: '', node: n.id },
    { severity: 'error', code: 'z', message: '', edge: e.id },
  ]
  const v = toFlowNodes(graph, { findings }).find((x) => x.id === n.id) as FlowBlockNode
  assert.deepEqual([v.data.errors, v.data.warnings], [1, 1])
  assert.deepEqual(v.data.rows.filter((r) => r.error).map((r) => r.port), [port])
  assert.deepEqual(toFlowEdges(graph, { findings }).filter((x) => x.data!.error).map((x) => x.id), [e.id])
})

test('personal and unresolved', () => {
  const [a, b] = graph.nodes
  const g = { ...graph, imports: { unresolved: [
    { id: 'u1', kind: 'group', value: 'g', lookup: null, mappedTo: null, uses: [{ node: a.id, path: 'p' }] },
    { id: 'u2', kind: 'group', value: 'h', lookup: null, mappedTo: 'k', uses: [{ node: a.id, path: 'p' }] },
  ] } } as CanvasGraph
  const nodes = toFlowNodes(g, { dataMap: { v: { producers: [b.id], users: [], personal: true }, w: { producers: [a.id], users: [], personal: false } } }) as FlowBlockNode[]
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
const byId = <T extends { id: string }>(list: T[]): Record<string, T> => Object.fromEntries(list.map((x) => [x.id, x]))

test('data overlay: producer, user, dim, and the lock only on the variable blocks', () => {
  const [a, b, , c] = graph.nodes // the third is a split end
  const dataMap = { v: { producers: [a.id], users: [b.id], personal: true }, w: { producers: [c.id], users: [], personal: true } }
  const n = byId(toFlowNodes(graph, { dataMap, overlay: { mode: 'data', variable: 'v' } }) as FlowBlockNode[])
  assert.deepEqual([n[a.id].data.role, n[b.id].data.role, n[c.id].data.role], ['producer', 'user', 'dim'])
  assert.deepEqual([n[a.id].data.personal, n[c.id].data.personal], [true, false])
  assert.equal((toFlowNodes(graph, { dataMap })[2] as FlowBlockNode).data.role, null)
})

test('try overlay: visited, dim, chips, the current block and the edge into it', () => {
  const e = graph.edges[0]
  const overlay = { mode: 'try' as const, visited: new Set([e.source, e.target]), edges: new Set([e.id]), chips: { [e.target]: 'Đạt' }, current: e.target }
  const n = byId(toFlowNodes(graph, { overlay }) as FlowBlockNode[])
  assert.deepEqual([n[e.source].data.tried, n[e.target].data.chip, n[e.target].data.current, n[e.source].data.current], ['visited', 'Đạt', true, false])
  assert.equal(Object.values(n).find((x) => x.data.tried === 'dim') !== undefined, true)
  const edges = byId(toFlowEdges(graph, { overlay }))
  assert.deepEqual([edges[e.id].type, edges[e.id].data!.tried], ['flow', 'visited'])
  const outOfVisited = graph.edges.filter((x) => x.id !== e.id && overlay.visited.has(x.source)).length
  assert.equal(toFlowEdges(graph, { overlay }).filter((x) => x.data!.tried === 'dim').length, outOfVisited)
})

test('coverage overlay marks the uncovered edges and takes the insert buttons away', () => {
  const e = graph.edges[0]
  const edges = byId(toFlowEdges(graph, { overlay: { mode: 'coverage', uncovered: [e.id] } }))
  assert.deepEqual([edges[e.id].data!.uncovered, edges[e.id].data!.insert, edges[graph.edges[1].id].data!.uncovered], [true, false, false])
})

test('path overlay marks the nodes and the edges between consecutive nodes', () => {
  const e = graph.edges[0]
  const overlay: BoardOverlay = { mode: 'path', path: [e.source, e.target] }
  const n = toFlowNodes(graph, { overlay }) as FlowBlockNode[]
  assert.deepEqual(n.filter((x) => x.data.role === 'path').map((x) => x.id), [e.source, e.target])
  assert.equal(n.filter((x) => x.data.role === 'dim').length, n.length - 2)
  const edges = byId(toFlowEdges(graph, { overlay }))
  assert.equal(edges[e.id].data!.role, 'path')
  const back = byId(toFlowEdges(graph, { overlay: { mode: 'path', path: [e.target, e.source] } }))
  assert.equal(back[e.id].data!.role, 'dim')
})

test('reveal overlay leaves hidden nodes, their edges and notes out', () => {
  const g = withNotes()
  const e = g.edges[0]
  const shown = new Set([e.source])
  assert.deepEqual(toFlowNodes(g, { overlay: { mode: 'reveal', shown } }).map((x) => x.id), [e.source])
  assert.equal(toFlowEdges(g, { overlay: { mode: 'reveal', shown } }).length, 0)
  const all = new Set([...g.nodes.map((n) => n.id), 'note1'])
  assert.equal(toFlowNodes(g, { overlay: { mode: 'reveal', shown: all } }).length, g.nodes.length - 1 + 2 + 1) // a split end drawn as 2 copies, and the note
  assert.equal(toFlowEdges(g, { overlay: { mode: 'reveal', shown: all } }).length, g.edges.length + 1)
})

test('notes become note nodes, and a linked one gets one dotted edge that cannot be selected or deleted', () => {
  const g = withNotes()
  const notes = toFlowNodes(g).filter((x): x is FlowNoteNode => x.type === 'note')
  assert.deepEqual(notes.map((x) => [x.id, x.width, x.height, x.data.linked]), [['note1', 200, 90, true], ['note2', 200, 90, false]])
  const links = toFlowEdges(g).filter((x) => x.id.startsWith('note-link-'))
  assert.equal(links.length, 1)
  assert.deepEqual([links[0].id, links[0].source, links[0].target, links[0].selectable, links[0].deletable], ['note-link-note1', 'note1', graph.nodes[1].id, false, false])
  assert.equal(toFlowNodes(g, { selection: 'note2' }).find((x) => x.id === 'note2')!.selected, true)
})

test('reveal order is breadth first from Start, then the rest in node order', () => {
  const order = revealOrder(graph)
  assert.equal(order[0], 'start')
  assert.deepEqual([...order].sort(), graph.nodes.map((n) => n.id).sort())
  const g = { ...graph, nodes: [...graph.nodes, { ...graph.nodes[1], id: 'zz1' }, { ...graph.nodes[1], id: 'aa1' }] }
  assert.deepEqual(revealOrder(g).slice(-2), ['zz1', 'aa1'])
  const small = { nodes: [{ id: 's', kind: 'start' }, { id: 'a', kind: 'end' }, { id: 'b', kind: 'end' }, { id: 'c', kind: 'end' }], edges: [{ source: 's', target: 'c' }, { source: 's', target: 'a' }] } as unknown as CanvasGraph
  assert.deepEqual(revealOrder(small), ['s', 'c', 'a', 'b'])
})

test('assistant badges and open reference ids', () => {
  const [a, b] = graph.nodes
  const g = { ...graph, imports: { unresolved: [{ id: 'u1', kind: 'group', value: 'g', lookup: null, mappedTo: null, uses: [{ node: a.id, path: 'p' }] }] } } as CanvasGraph
  const n = toFlowNodes(g, { assistantNotes: { [b.id]: 2 } }) as FlowBlockNode[]
  assert.deepEqual([n[0].data.assistant, n[1].data.assistant, n[0].data.unresolvedIds], [0, 2, ['u1']])
})

test('a blank or whitespace-only block name shows the kind title on the board, the graph is untouched', () => {
  const g = { ...graph, nodes: graph.nodes.map((n, i) => ({ ...n, name: i === 0 ? '' : i === 1 ? '  ' : n.name })) }
  const nodes = toFlowNodes(g, {}) as FlowBlockNode[]
  assert.equal(nodes[0].data.name, titleOf(g.nodes[0].kind))
  assert.equal(nodes[1].data.name, titleOf(g.nodes[1].kind))
  assert.equal(g.nodes[0].name, '')
})

test('cards carry milestone, unconnected, summary and port tones; edges carry label, tone and insert', () => {
  const catalog = { roles: [], sources: [], templates: [] }
  const n = (kind: NodeKind, id: string, props: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): CanvasNode => ({ id, kind, name: '', props, timer: null, position: { x: 0, y: 0 }, size: { w: 240, h: 120 }, ...extra } as CanvasNode)
  const approval = n('approval', 'a1', { groups: null, groupFrom: null, decisions: ['duyet', 'tu-choi'] })
  const g = { nodes: [n('start', 's', { fields: [] }), approval, n('rule', 'floating', { table: 'x' }), n('end', 'e1', { outcome: 'approved' }), n('end', 'e2', { outcome: 'rejected' }), n('end', 'e3', { outcome: 'rejected' })],
    edges: [{ id: 'f1', source: 's', port: 'out', target: 'a1', label: '' }, { id: 'f2', source: 'a1', port: 'duyet', target: 'e1', label: '' }], notes: [], lookups: [], tables: [] } as unknown as CanvasGraph
  const v = Object.fromEntries((toFlowNodes(g, { catalog }) as FlowBlockNode[]).map((x) => [x.id, x.data]))
  assert.deepEqual([v.s.milestone, v.s.hasInput, v.s.unconnected], ['start', false, false])
  assert.equal(v.floating.unconnected, true)
  assert.equal(v.a1.milestone, null)
  assert.deepEqual(v.a1.rows.map((r) => [r.tone, r.free]), [['ok', false], ['bad', true]])
  assert.equal(v.a1.summary!.lines[0].text, 'Chưa chọn nhóm duyệt')
  assert.deepEqual(['e1', 'e2', 'e3'].map((id) => v[id].milestone), ['end', 'end', 'end'])
  const e = toFlowEdges(g).find((x) => x.id === 'f2')!
  assert.deepEqual([e.data!.label, e.data!.tone, e.data!.insert], ['', 'ok', true])
  assert.match(e.ariaLabel!, /^Dây Duyệt từ /)
  assert.equal(toFlowEdges({ ...g, edges: [{ ...g.edges[1], label: 'Tự đặt' }] }).find((x) => x.id === 'f2')!.data!.label, 'Tự đặt')
  assert.equal(toFlowEdges(g, { overlay: { mode: 'path', path: [] } })[0].data!.insert, false)
})

test('a branch edge names its port by the same sentence as its card row, but shows no label of its own', () => {
  const catalog = { roles: [], sources: [], templates: [] }
  const base = { timer: null, position: { x: 0, y: 0 }, size: { w: 240, h: 120 }, name: '' }
  const start = { ...base, id: 's', kind: 'start', props: { fields: [{ id: 'so', name: 'Số tiền', type: 'long', required: false }] } }
  const br = { ...base, id: 'b', kind: 'branch', props: { rows: [{ id: 'r1', when: [{ var: 'so', op: '>', value: 1000 }] }], otherwise: true } }
  const g = { nodes: [start, br, { ...base, id: 'e', kind: 'end', props: { outcome: 'approved' } }], edges: [{ id: 'f', source: 'b', port: 'r1', target: 'e', label: '' }], notes: [], lookups: [], tables: [] } as unknown as CanvasGraph
  const row = (toFlowNodes(g, { catalog }).find((x) => x.id === 'b') as FlowBlockNode).data.rows[0].label
  assert.equal(row, 'Số tiền lớn hơn 1.000')
  const edge = toFlowEdges(g, { catalog })[0]
  assert.equal(edge.data!.label, '')
  assert.ok(edge.ariaLabel!.includes(row))
})

test('a branch with six rows labels every port with its sentence, past the four summary lines', () => {
  const catalog = { roles: [], sources: [], templates: [] }
  const base = { timer: null, position: { x: 0, y: 0 }, size: { w: 240, h: 120 }, name: '' }
  const start = { ...base, id: 's', kind: 'start', props: { fields: [{ id: 'so', name: 'Số tiền', type: 'long', required: false }] } }
  const rows = [1, 2, 3, 4, 5, 6].map((i) => ({ id: `r${i}`, when: [{ var: 'so', op: '>', value: i * 1000 }] }))
  const g = { nodes: [start, { ...base, id: 'b', kind: 'branch', props: { rows, otherwise: true } }], edges: [], notes: [], lookups: [], tables: [] } as unknown as CanvasGraph
  const labels = (toFlowNodes(g, { catalog }).find((x) => x.id === 'b') as FlowBlockNode).data.rows.map((r) => r.label)
  assert.equal(labels[5], 'Số tiền lớn hơn 6.000')
  assert.ok(labels.slice(0, 6).every((l) => l.startsWith('Số tiền')))
})

test('every flow edge has a Vietnamese aria label with block names, not ids', () => {
  const edges = toFlowEdges(graph).filter((x) => !x.id.startsWith('note-link-'))
  edges.forEach((x) => assert.match(x.ariaLabel!, /^Dây .*từ .+ tới .+/))
  const e = graph.edges[0]
  const name = (id: string) => { const n = graph.nodes.find((x) => x.id === id)!; return n.name?.trim() ? n.name : titleOf(n.kind) }
  assert.ok(toFlowEdges(graph).find((x) => x.id === e.id)!.ariaLabel!.endsWith(`từ ${name(e.source)} tới ${name(e.target)}`))
})

test('a split end is drawn as one copy per incoming edge: not draggable, not a connection start, selected with its end', () => {
  const g = splitGraph()
  const nodes = byId(toFlowNodes(g, { selection: 'end-rejected' }) as FlowBlockNode[])
  assert.ok(!nodes['end-rejected'])
  const copies = ['end-rejected#no1', 'end-rejected#no2'].map((id) => nodes[id])
  for (const c of copies) {
    assert.deepEqual([c.type, c.draggable, c.connectable, c.selected, c.width, c.height], ['block', false, false, true, 36, 36])
    assert.deepEqual([c.data.copyOf, c.data.milestone, c.data.outcome, c.data.name], ['end-rejected', 'end', 'rejected', 'Bị từ chối'])
  }
  assert.deepEqual(copies[0].position, { x: 416, y: 106 })
  assert.equal(nodes['end-approved'].selected, false)
  assert.equal(byId(toFlowNodes(g, { selection: 'approval1' }))['end-rejected#no1'].selected, false)
  const edges = byId(toFlowEdges(g))
  assert.deepEqual([edges.no1.target, edges.no2.target, edges.ok2.target], ['end-rejected#no1', 'end-rejected#no2', 'end-approved'])
  assert.match(edges.no1.ariaLabel!, /tới Bị từ chối$/)
})

test('try overlay: only the copy whose edge was taken is visited, current and chipped', () => {
  const g = splitGraph()
  const mark = (n: Record<string, FlowBlockNode>, id: string) => [n[id].data.tried, n[id].data.chip, n[id].data.current]
  // start → approval1 → approval2 → end: both sources were visited, only no2 was taken
  const overlay: BoardOverlay = { mode: 'try', visited: new Set(['start', 'approval1', 'approval2', 'end-rejected']), edges: new Set(['s', 'ok1', 'no2']), chips: { 'end-rejected': 'Từ chối' }, current: 'end-rejected' }
  const n = byId(toFlowNodes(g, { overlay }) as FlowBlockNode[])
  assert.deepEqual(mark(n, 'end-rejected#no2'), ['visited', 'Từ chối', true])
  assert.deepEqual(mark(n, 'end-rejected#no1'), ['dim', null, false])
  const early = byId(toFlowNodes(g, { overlay: { ...overlay, visited: new Set(['start', 'approval1']), edges: new Set(['s', 'no1']) } }) as FlowBlockNode[])
  assert.equal(early['end-rejected#no1'].data.tried, 'dim') // the end itself was not reached yet
})

test('a note on a split end is drawn above its first copy and links to it', () => {
  const g = splitGraph()
  g.notes.push({ id: 'n1', text: '', position: { x: 0, y: 900 }, size: { w: 200, h: 90 }, attachedTo: 'end-rejected', linkId: null })
  const note = toFlowNodes(g).find((x) => x.id === 'n1') as FlowNoteNode
  assert.deepEqual([note.position, note.draggable], [{ x: 416, y: 0 - 16 - 90 }, false])
  assert.equal(toFlowEdges(g).find((x) => x.id === 'note-link-n1')!.target, 'end-rejected#no1')
  const shown = new Set(['start', 'approval1', 'end-rejected'])
  assert.deepEqual(toFlowNodes(g, { overlay: { mode: 'reveal', shown } }).map((x) => x.id), ['start', 'approval1', 'end-rejected#no1'])
})

test('every edge carries a live route with a kind, and a loop edge is a back edge', () => {
  const kinds = toFlowEdges(graph).filter((e) => e.type === 'flow').map((e) => e.data!.route?.kind)
  assert.ok(kinds.length > 0 && kinds.every((k) => ['bezier', 'lane', 'back', 'drop'].includes(k!)))
  const g = splitGraph()
  g.edges.find((e) => e.id === 'ok2')!.target = g.edges.find((e) => e.id === 'ok1')!.source // the second approval loops back to the first
  const by = Object.fromEntries(toFlowEdges(g).map((e) => [e.id, e.data!.route?.kind]))
  assert.equal(by.ok2, 'back')
  assert.notEqual(by.s, 'back')
})

test('rows carry the short port label and the port offset; copy edges end at the copy', () => {
  const g = splitGraph()
  const a1 = toFlowNodes(g).find((n) => n.id === g.nodes[3].id) as FlowBlockNode
  assert.deepEqual(a1.data.rows.map((r) => [r.port, r.short]), [['duyet', 'Duyệt'], ['tu-choi', 'Từ chối']])
  assert.ok(a1.data.rows.every((r, i) => r.y === 48 + (i - 0.5) * 30))
  const e = toFlowEdges(g).find((x) => x.id === 'no1')!
  const copy = toFlowNodes(g).find((n) => n.id === 'end-rejected#no1') as FlowBlockNode
  assert.equal(copy.data.h, 36)
  assert.match(e.data!.route!.path, new RegExp(`${copy.position.x} ${copy.position.y + 18}$`))
})

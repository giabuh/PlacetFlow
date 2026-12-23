// SPDX-License-Identifier: Apache-2.0
// CanvasBoard with outcome copies, mounted over a Vue Flow stand-in: what the board emits when a person acts on a copy.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { splitGraph } from './split-graph.ts'
import type { MountedElement, MountedPage } from '../../../../dev/mount-sfc.mts'
import type { CanvasGraph, GraphOp } from '../model/types.ts'

const stub = new URL('./vue-flow-stub.ts', import.meta.url).href
// Every import of @vue-flow/core gets the stand-in, except the stand-in's own re-export of the real package.
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(s, c, next) {
  return s === '@vue-flow/core' && c.parentURL !== ${JSON.stringify(stub)} ? { url: ${JSON.stringify(stub)}, shortCircuit: true } : next(s, c)
}`)}`)
const { mountSfc } = await import('../../../../dev/mount-sfc.mts')

type MockFlow = {
  nodes: { id: string }[]
  edges: { target: string }[]
  board: { flow: { value: { nodes: Set<string>; edges: Set<string>; out: Set<string> } | null } }
  'zoom-on-double-click'?: boolean
  onNodeClick: (e: unknown) => void
  onNodeDoubleClick: (e: unknown) => void
  onNodeDragStart: (e: unknown) => void
  onConnect: (e: unknown) => void
  onNodesChange: (e: unknown) => void
  onNodeMouseEnter: (e: unknown) => void
  onNodeMouseLeave: (e: unknown) => void
}
type BoardEvent = ['select', string | null] | ['open-setup', string] | ['ops', GraphOp[]]

const list = (selection: string | string[] | null) => (selection === null ? [] : [selection].flat())
async function mount(selection: string | string[] | null, graph: CanvasGraph = splitGraph()) {
  const events: BoardEvent[] = []
  const page = await mountSfc('features/canvas/components/CanvasBoard.vue', {
    graph, selection: list(selection), onSelect: (id: string | null) => events.push(['select', id]), onOpenSetup: (id: string) => events.push(['open-setup', id]), onOps: (ops: GraphOp[]) => events.push(['ops', ops]),
  })
  const flow = page.need('flow').props as unknown as MockFlow
  const key = (k: string) => (page.find((p) => p['aria-label'] === 'Khung vẽ')!.props.onKeydown as (e: unknown) => void)({ key: k, target: {}, preventDefault() {} })
  return { page, flow, key, events }
}

test('the board draws the copies, not the split end, and edges target them', async () => {
  const { page, flow } = await mount(null)
  const ids = flow.nodes.map((n) => n.id)
  assert.ok(!ids.includes('end-rejected'))
  assert.ok(ids.includes('end-rejected#no1') && ids.includes('end-rejected#no2'))
  assert.deepEqual(flow.edges.filter((e) => e.target.startsWith('end-rejected')).map((e) => e.target), ['end-rejected#no1', 'end-rejected#no2'])
  page.unmount()
})

test('clicking a copy selects its end; Delete then removes only the edge of that copy', async () => {
  const { page, flow, key, events } = await mount('end-rejected')
  flow.onNodeClick({ node: { id: 'end-rejected#no2', type: 'block' } })
  assert.deepEqual(events, [['select', 'end-rejected']])
  key('Delete')
  assert.deepEqual(events[1], ['ops', [{ op: 'removeEdge', id: 'no2' }]])
  page.unmount()
})

test('after a copy is deleted and its end is one block again, Delete removes the end', async () => {
  const g = splitGraph()
  g.edges = g.edges.filter((e) => e.id !== 'no2')
  const { page, flow, key, events } = await mount('end-rejected', g)
  flow.onNodeClick({ node: { id: 'end-rejected#no2', type: 'block' } }) // the copy clicked before its edge went
  key('Delete')
  assert.deepEqual(events.at(-1), ['ops', [{ op: 'removeNode', id: 'end-rejected' }]])
  page.unmount()
})

test('a click on another block forgets the copy', async () => {
  const { page, flow, key, events } = await mount('end-rejected')
  flow.onNodeClick({ node: { id: 'end-rejected#no2', type: 'block' } })
  flow.onNodeClick({ node: { id: 'end-approved', type: 'block' } })
  key('Delete')
  assert.deepEqual(events.at(-1), ['ops', [{ op: 'removeNode', id: 'end-rejected' }]])
  page.unmount()
})

test('a drag start, a connect and a removal on a copy all map to the end or its edge', async () => {
  const { page, flow, events } = await mount(null)
  flow.onNodeDragStart({ node: { id: 'end-rejected#no1' } })
  flow.onConnect({ source: 'start', sourceHandle: 'out', target: 'end-rejected#no1', targetHandle: 'in' })
  flow.onNodesChange([{ id: 'end-rejected#no1', type: 'remove' }])
  assert.deepEqual(events[0], ['select', 'end-rejected'])
  assert.equal(((events[1][1] as GraphOp[]).at(-1) as { edge: { target: string } }).edge.target, 'end-rejected')
  assert.deepEqual(events[2], ['ops', [{ op: 'removeEdge', id: 'no1' }]])
  page.unmount()
})

// The hover card: shown 300 ms after the pointer rests on a block, hidden at once, never for the selected block.
test('hovering a block for 300 ms shows its card; leaving, a drag or the selected block shows none', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { CATALOG } = await import('./test-catalog.ts')
  const g = splitGraph()
  const a1 = g.nodes.find((n) => n.kind === 'approval')!
  const mountHover = async (selection: string | string[] | null) => {
    const page = await mountSfc('features/canvas/components/CanvasBoard.vue', { graph: g, catalog: CATALOG, selection: list(selection) })
    ;(page.find((p) => p['aria-label'] === 'Khung vẽ') as MountedElement & { getBoundingClientRect?: () => unknown }).getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 700 })
    const flow = page.need('flow').props as unknown as MockFlow
    const enter = (id: string) => flow.onNodeMouseEnter({ event: { target: { getBoundingClientRect: () => ({ left: 100, top: 200, width: 96, height: 96, bottom: 296 }) } }, node: { id, type: 'block' } })
    return { page, flow, enter }
  }
  const shown = (page: MountedPage) => page.text.includes('Bấm để xem và sửa')
  let { page, flow, enter } = await mountHover(null)
  enter(a1.id)
  t.mock.timers.tick(299)
  await page.settle()
  assert.ok(!shown(page))
  t.mock.timers.tick(1)
  await page.settle()
  assert.ok(page.text.includes(a1.name) && shown(page))
  flow.onNodeMouseLeave({})
  await page.settle()
  assert.ok(!shown(page))
  // a copy shows its end's card
  enter('end-rejected#no1')
  t.mock.timers.tick(300)
  await page.settle()
  assert.ok(page.text.includes('Kết quả cuối: bị từ chối'))
  flow.onNodeDragStart({ node: { id: a1.id } })
  await page.settle()
  assert.ok(!shown(page))
  page.unmount()
  ;({ page, enter } = await mountHover(a1.id))
  enter(a1.id)
  t.mock.timers.tick(300)
  await page.settle()
  assert.ok(!shown(page))
  page.unmount()
})

test('a double-click on a copy asks for the setup of its end; the start block selects on a single click; the board does not zoom on double-click', async () => {
  const { page, flow, events } = await mount(null)
  flow.onNodeDoubleClick({ node: { id: 'end-rejected#no2', type: 'block' } })
  flow.onNodeDoubleClick({ node: { id: 'note1', type: 'note' } })
  flow.onNodeClick({ node: { id: 'start', type: 'block' } })
  assert.deepEqual(events, [['open-setup', 'end-rejected'], ['select', 'start']])
  assert.equal(flow['zoom-on-double-click'], false)
  page.unmount()
})

// The flow highlight (spec 2026-11-11 §7.2): the board's provided `flow` names what stays lit; blocks, notes and edges only add a class.
test('hover or selection lights the block, its edges, their other ends and the copies; hover wins; none while dragging', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const rest = async (page: MountedPage) => { t.mock.timers.tick(600); await page.settle() } // the hover flow waits for the pointer to rest
  const g = splitGraph()
  const [a1, a2] = g.nodes.filter((n) => n.kind === 'approval').map((n) => n.id)
  const lit = (flow: MockFlow) => { const f = flow.board.flow.value; return f && { nodes: [...f.nodes].sort(), edges: [...f.edges].sort(), out: [...f.out].sort() } }
  const { page, flow } = await mount(a1, g)
  const sel = { nodes: [a1, a2, 'end-rejected#no1', 'start'].sort(), edges: ['ok1', 'no1', 's'].sort(), out: ['no1', 'ok1'] }
  assert.deepEqual(lit(flow), sel)
  flow.onNodeMouseEnter({ event: {}, node: { id: a2, type: 'block' } })
  await rest(page)
  assert.deepEqual(lit(flow), { nodes: [a1, a2, 'end-approved', 'end-rejected#no2'].sort(), edges: ['no2', 'ok1', 'ok2'], out: ['no2', 'ok2'] })
  flow.onNodeMouseEnter({ event: {}, node: { id: 'end-rejected#no1', type: 'block' } }) // a copy answers for its end
  await rest(page)
  assert.deepEqual(lit(flow), { nodes: [a1, a2, 'end-rejected#no1', 'end-rejected#no2'].sort(), edges: ['no1', 'no2'], out: [] })
  flow.onNodeMouseEnter({ event: {}, node: { id: 'note-x', type: 'note' } }) // a note is no block: the selection shows
  await rest(page)
  assert.deepEqual(lit(flow), sel)
  flow.onNodeMouseEnter({ event: {}, node: { id: a2, type: 'block' } })
  flow.onNodesChange([{ type: 'position', id: a2, dragging: true }])
  await rest(page)
  assert.equal(lit(flow), null)
  flow.onNodesChange([{ type: 'position', id: a2, dragging: false }])
  flow.onNodeMouseLeave({})
  await page.settle()
  assert.deepEqual(lit(flow), sel)
  page.unmount()
  const none = await mount(null, g)
  assert.equal(lit(none.flow), null)
  none.flow.onNodeMouseEnter({ event: {}, node: { id: a1, type: 'block' } })
  await rest(none.page)
  assert.ok(lit(none.flow))
  none.flow.onNodeMouseLeave({})
  await none.page.settle()
  assert.equal(lit(none.flow), null)
  none.page.unmount()
})

test('the hover flow shows only after the pointer rests 600 ms on the same block; a click shows at once; leaving clears at once', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const g = splitGraph()
  const [a1, a2] = g.nodes.filter((n) => n.kind === 'approval').map((n) => n.id)
  const { page, flow } = await mount(null, g)
  const lit = () => !!flow.board.flow.value
  flow.onNodeMouseEnter({ event: {}, node: { id: a1, type: 'block' } })
  t.mock.timers.tick(599)
  await page.settle()
  assert.equal(lit(), false)
  flow.onNodeMouseEnter({ event: {}, node: { id: a2, type: 'block' } }) // another block restarts the wait
  t.mock.timers.tick(599)
  await page.settle()
  assert.equal(lit(), false)
  t.mock.timers.tick(1)
  await page.settle()
  assert.equal(lit(), true)
  flow.onNodeMouseLeave({})
  await page.settle()
  assert.equal(lit(), false)
  flow.onNodeMouseEnter({ event: {}, node: { id: a1, type: 'block' } })
  flow.onNodeMouseLeave({}) // leaving before it rests cancels it
  t.mock.timers.tick(1000)
  await page.settle()
  assert.equal(lit(), false)
  page.unmount()
  const sel = await mount(a1, g) // a selected block lights at once
  assert.equal(!!sel.flow.board.flow.value, true)
  sel.page.unmount()
})

test('outside the flow a block, note and edge dim; an outgoing edge carries the moving dash', async () => {
  const { ref } = await import('vue')
  const { renderSfc } = await import('../../../../dev/render-sfc.mts')
  const board = { linking: ref(null), flow: ref({ nodes: new Set(['a']), edges: new Set(['e']), out: new Set(['e']) }) }
  const data = { kind: 'approval', name: 'A', title: 'Duyệt', icon: 'check', hasInput: true, errors: 0, warnings: 0, personal: false, unresolvedIds: [], assistant: 0, rows: [] }
  const block = (id: string) => renderSfc('features/canvas/components/BlockNode.vue', { id, data }, {}, { 'canvas-board': board })
  assert.doesNotMatch(await block('a'), /blk-dim/)
  assert.match(await block('b'), /blk-dim/)
  assert.match(await renderSfc('features/canvas/components/NoteNode.vue', { id: 'n', data: { text: '' } }, {}, { 'canvas-board': board }), /blk-dim/)
  const edge = (id: string) => renderSfc('features/canvas/components/FlowEdge.vue', { id, data: {} }, {}, { 'canvas-board': board })
  const mine = await edge('e')
  assert.doesNotMatch(mine, /blk-dim/)
  assert.match(mine, /blk-flow-dash/)
  const other = await edge('x')
  assert.match(other, /blk-dim/)
  assert.doesNotMatch(other, /blk-flow-dash/)
  assert.doesNotMatch(await renderSfc('features/canvas/components/BlockNode.vue', { id: 'b', data }), /blk-dim/) // no highlight: nothing dims
})

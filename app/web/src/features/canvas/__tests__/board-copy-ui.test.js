// SPDX-License-Identifier: Apache-2.0
// CanvasBoard with outcome copies, mounted over a Vue Flow stand-in: what the board emits when a person acts on a copy.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { splitGraph } from './split-graph.js'

const stub = new URL('./vue-flow-stub.js', import.meta.url).href
// Every import of @vue-flow/core gets the stand-in, except the stand-in's own re-export of the real package.
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(s, c, next) {
  return s === '@vue-flow/core' && c.parentURL !== ${JSON.stringify(stub)} ? { url: ${JSON.stringify(stub)}, shortCircuit: true } : next(s, c)
}`)}`)
const { mountSfc } = await import('../../../../dev/mount-sfc.mjs')

async function mount(selection, graph = splitGraph()) {
  const events = []
  const page = await mountSfc('features/canvas/components/CanvasBoard.vue', {
    graph, selection, onSelect: (id) => events.push(['select', id]), onOpenSetup: (id) => events.push(['open-setup', id]), onOps: (ops) => events.push(['ops', ops]),
  })
  const flow = page.need('flow').props
  const key = (k) => page.find((p) => p['aria-label'] === 'Khung vẽ').props.onKeydown({ key: k, target: {}, preventDefault() {} })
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
  assert.equal(events[1][1].at(-1).edge.target, 'end-rejected')
  assert.deepEqual(events[2], ['ops', [{ op: 'removeEdge', id: 'no1' }]])
  page.unmount()
})

// The hover card: shown 300 ms after the pointer rests on a block, hidden at once, never for the selected block.
test('hovering a block for 300 ms shows its card; leaving, a drag or the selected block shows none', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { CATALOG } = await import('./test-catalog.js')
  const g = splitGraph()
  const a1 = g.nodes.find((n) => n.kind === 'approval')
  const mountHover = async (selection) => {
    const page = await mountSfc('features/canvas/components/CanvasBoard.vue', { graph: g, catalog: CATALOG, selection })
    page.find((p) => p['aria-label'] === 'Khung vẽ').getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 700 })
    const flow = page.need('flow').props
    const enter = (id) => flow.onNodeMouseEnter({ event: { target: { getBoundingClientRect: () => ({ left: 100, top: 200, width: 96, height: 96, bottom: 296 }) } }, node: { id, type: 'block' } })
    return { page, flow, enter }
  }
  const shown = (page) => page.text.includes('Bấm để xem và sửa')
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

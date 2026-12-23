// SPDX-License-Identifier: Apache-2.0
// CanvasBoard's multi-selection and copy / paste, mounted over the Vue Flow stand-in: what the board emits for Shift-click, box
// select, the toolbar and the keys.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { splitGraph } from './split-graph.ts'
import type { MountedElement } from '../../../../dev/mount-sfc.mts'
import type { CanvasGraph, CanvasGroup, CanvasNode, GraphOp } from '../model/types.ts'

const stub = new URL('./vue-flow-stub.ts', import.meta.url).href
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(s, c, next) {
  return s === '@vue-flow/core' && c.parentURL !== ${JSON.stringify(stub)} ? { url: ${JSON.stringify(stub)}, shortCircuit: true } : next(s, c)
}`)}`)
const { mountSfc } = await import('../../../../dev/mount-sfc.mts')
const { selectedNodes, views } = await import('./vue-flow-stub.ts')
const { getClipboard, clearClipboard } = await import('../model/clipboard.ts')
const { toasts, dismiss } = await import('../../../ui/toast.ts')

type MockFlow = {
  onNodeClick: (e: unknown) => void
  onSelectionEnd: () => void
  onNodeDragStart: (e: unknown) => void
  onNodesChange: (e: unknown) => void
}
type MockRoot = MountedElement & {
  getBoundingClientRect?: () => unknown
  props: { onKeydown: (e: unknown) => void; onPointermoveCapture: (e: unknown) => void; [k: string]: unknown }
}
type SelectEvent = ['select', string | null] | ['toggle', string] | ['select-many', string[]] | ['ops', GraphOp[]]

const clearToasts = () => { for (const t of [...toasts]) dismiss(t.id) }
async function mount(selection: string[], graph: CanvasGraph = splitGraph()) {
  clearClipboard()
  clearToasts()
  const events: SelectEvent[] = []
  const page = await mountSfc('features/canvas/components/CanvasBoard.vue', {
    graph, selection, onSelect: (id: string | null) => events.push(['select', id]), onToggle: (id: string) => events.push(['toggle', id]), onSelectMany: (ids: string[]) => events.push(['select-many', ids]), onOps: (ops: GraphOp[]) => events.push(['ops', ops]),
  })
  const flow = page.need('flow').props as unknown as MockFlow
  const root = page.find((p) => p['aria-label'] === 'Khung vẽ') as MockRoot
  const press = (k: string, o: Record<string, unknown> = {}, target: Record<string, unknown> = {}) => { const e: { key: string; target: Record<string, unknown>; stopped?: boolean; preventDefault: () => void; [k: string]: unknown } = { key: k, target, preventDefault() { this.stopped = true }, ...o }; root.props.onKeydown(e); return e }
  return { page, flow, root, press, events }
}
const pair = ['approval1', 'approval2']

test('Shift, Ctrl and Cmd click toggle a block; a plain click selects; a copy answers for its end', async () => {
  const { page, flow, events } = await mount([])
  const node = { id: 'approval1', type: 'block' }
  flow.onNodeClick({ node, event: { shiftKey: true } })
  flow.onNodeClick({ node, event: { ctrlKey: true } })
  flow.onNodeClick({ node, event: { metaKey: true } })
  flow.onNodeClick({ node: { id: 'end-rejected#no1', type: 'block' }, event: { shiftKey: true } })
  flow.onNodeClick({ node, event: {} })
  assert.deepEqual(events, [['toggle', 'approval1'], ['toggle', 'approval1'], ['toggle', 'approval1'], ['toggle', 'end-rejected'], ['select', 'approval1']])
  page.unmount()
})

test('a block gone to is centred in what the details panel leaves of the board', async () => {
  let board = null as { focusNode: (id: string) => Promise<void> } | null
  let root = null as (MountedElement & { clientWidth?: number; clientHeight?: number }) | null
  const graph = splitGraph()
  const page = await mountSfc('features/canvas/components/CanvasBoard.vue', { graph, selection: [], ref: (b: unknown) => { board ??= b as typeof board },
    onSelect: () => { root!.clientWidth = 640 } }) // the panel opens beside it
  root = page.find((p) => p['aria-label'] === 'Khung vẽ')!
  Object.assign(root, { clientWidth: 1000, clientHeight: 600 })
  const seen = async (id: string) => { views.length = 0; await board!.focusNode(id); return views.at(-1)! }
  const { position } = graph.nodes.find((n) => n.id === 'approval1')!
  const small = await seen('approval1')
  assert.equal(small.zoom, 1)
  const centre = 320 - small.x
  assert.ok(centre > position.x && centre < position.x + 200, `the middle of 640 px shows the block, not ${centre}`)
  page.unmount()
})

test('a box select ends as one select-many with the blocks inside, no notes', async () => {
  const { page, flow, events } = await mount([])
  selectedNodes.value = [{ id: 'approval1', type: 'block' }, { id: 'approval2', type: 'block' }, { id: 'note1', type: 'note' }]
  flow.onSelectionEnd()
  assert.deepEqual(events, [['select-many', pair]])
  selectedNodes.value = []
  flow.onSelectionEnd()
  assert.deepEqual(events.at(-1), ['select-many', []])
  page.unmount()
})

test('dragging a block of the selection keeps it; dragging another block selects that one', async () => {
  const { page, flow, events } = await mount(pair)
  flow.onNodeDragStart({ node: { id: 'approval1' }, nodes: [{}, {}] })
  assert.deepEqual(events, [])
  flow.onNodeDragStart({ node: { id: 'end-approved' }, nodes: [{}] })
  assert.deepEqual(events, [['select', 'end-approved']])
  page.unmount()
})

test('a drag end of several blocks is one ops emit', async () => {
  const g = splitGraph()
  const { page, flow, events } = await mount(pair, g)
  const [a, b] = pair.map((id) => g.nodes.find((n) => n.id === id)!.position)
  flow.onNodesChange([
    { id: 'approval1', type: 'position', dragging: false, position: { x: a.x + 20, y: a.y + 10 } },
    { id: 'approval2', type: 'position', dragging: false, position: { x: b.x + 20, y: b.y + 10 } },
  ])
  assert.equal(events.length, 1)
  assert.deepEqual((events[0][1] as { id: string }[]).map((o) => o.id), pair)
  page.unmount()
})

test('the toolbar shows for two or more blocks and not for one', async () => {
  const two = await mount(pair)
  assert.ok(two.page.el('sel-toolbar'))
  two.page.unmount()
  const one = await mount(['approval1'])
  assert.equal(one.page.el('sel-toolbar'), null)
  one.page.unmount()
})

test('toolbar Sao chép copies the blocks and tells; Xoá removes them all', async () => {
  const { page, events } = await mount(pair)
  await page.click('sel-copy')
  assert.deepEqual(getClipboard()!.nodes.map((n) => n.id), pair)
  assert.ok(toasts.some((t) => t.title === 'Đã sao chép 2 khối'))
  await page.click('sel-remove')
  assert.deepEqual((events[0][1] as GraphOp[]).filter((o) => o.op === 'removeNode').map((o) => (o as { id: string }).id), pair)
  page.unmount()
})

test('toolbar Xoá refuses what cannot go, with the reason', async () => {
  const g = splitGraph()
  const { page, events } = await mount(['start', 'approval1'], g)
  await page.click('sel-remove')
  assert.deepEqual(events, [])
  assert.ok(toasts.some((t) => /Người gửi nộp hồ sơ/.test(t.title)))
  page.unmount()
})

test('Ctrl+C then Ctrl+V pastes new blocks under the pointer, selects them and says so', async () => {
  const { page, root, press, events } = await mount(pair)
  root.getBoundingClientRect = () => ({ left: 100, top: 100, right: 900, bottom: 700 })
  press('c', { ctrlKey: true })
  assert.equal(getClipboard()!.nodes.length, 2)
  root.props.onPointermoveCapture({ clientX: 400, clientY: 500 })
  const e = press('v', { metaKey: true })
  assert.equal(e.stopped, true)
  const [ops, select] = [events.find((x): x is ['ops', GraphOp[]] => x[0] === 'ops')![1], events.find((x): x is ['select-many', string[]] => x[0] === 'select-many')![1]]
  const added = ops.filter((o) => o.op === 'addNode').map((o) => (o as { node: CanvasNode }).node)
  assert.equal(added.length, 2)
  assert.deepEqual(select, added.map((n) => n.id))
  const left = Math.min(...added.map((n) => n.position.x))
  assert.ok(left >= 400 && left < 400 + 400, 'the top-left is at the pointer, pushed clear of blocks')
  assert.ok(toasts.some((t) => t.title === 'Đã dán 2 khối'))
  page.unmount()
})

test('paste with the pointer off the board goes to the middle of the view', async () => {
  const { page, root, press, events } = await mount(pair)
  root.getBoundingClientRect = () => ({ left: 100, top: 100, right: 900, bottom: 700 })
  press('c', { ctrlKey: true })
  root.props.onPointermoveCapture({ clientX: 50, clientY: 50 })
  press('v', { ctrlKey: true })
  const added = events.find((x): x is ['ops', GraphOp[]] => x[0] === 'ops')![1].filter((o) => o.op === 'addNode').map((o) => (o as { node: CanvasNode }).node)
  assert.ok(Math.min(...added.map((n) => n.position.x)) < 400, 'not at the pointer: the view centre (flow 0, 0 here) pushed clear of blocks')
  page.unmount()
})

test('Ctrl+D duplicates beside the blocks without touching the clipboard', async () => {
  const { page, press, events } = await mount(['approval1'])
  press('d', { ctrlKey: true })
  assert.equal(getClipboard(), null)
  assert.equal(events.find((x): x is ['ops', GraphOp[]] => x[0] === 'ops')![1].filter((o) => o.op === 'addNode').length, 1)
  assert.ok(toasts.some((t) => t.title === 'Đã nhân đôi 1 khối'))
  page.unmount()
})

test('copying the start block alone says it cannot', async () => {
  const { page, press } = await mount(['start'])
  assert.equal(press('c', { ctrlKey: true }).stopped, undefined, 'nothing copied: the key is not swallowed')
  assert.equal(getClipboard(), null)
  assert.ok(toasts.some((t) => t.title === 'Không sao chép được khối bắt đầu'))
  page.unmount()
})

test('the clipboard keys do nothing while typing in a field', async () => {
  const { page, press, events } = await mount(pair)
  const field = { closest: (q: string) => (q.includes('input') ? {} : null) }
  press('c', { ctrlKey: true }, field)
  press('v', { ctrlKey: true }, field)
  press('Delete', {}, field)
  assert.equal(getClipboard(), null)
  assert.deepEqual(events, [])
  page.unmount()
})

test('Delete removes every selected block; Escape clears the selection', async () => {
  const { page, press, events } = await mount(pair)
  press('Delete')
  assert.deepEqual((events[0][1] as GraphOp[]).filter((o) => o.op === 'removeNode').map((o) => (o as { id: string }).id), pair)
  press('Escape')
  assert.deepEqual(events.at(-1), ['select', null])
  page.unmount()
})

// The toolbar's Gom nhóm calls canGroup / groupOps of model/groups.ts: start -> staff1 -> staff2 -> end.
async function chainGraph() {
  const { newGraph, newBlockOps } = await import('../model/blocks.ts')
  const { applyOps } = await import('../model/ops.ts')
  let g = newGraph({ managers: [] })
  for (const x of [200, 400]) g = applyOps(g, newBlockOps(g, 'staff', { x, y: 0 }).ops)
  const edge = (id: string, source: string, target: string) => ({ id, source, port: 'out', target, label: '' })
  g.edges.push(edge('c1', 'start', 'staff1'), edge('c2', 'staff1', 'staff2'), edge('c3', 'staff2', 'end-approved'))
  return g
}

test('Gom nhóm is enabled for a chain and emits the group ops', async () => {
  const { page, events } = await mount(['staff1', 'staff2'], await chainGraph())
  assert.equal(page.need('sel-group').props.disabled, false)
  assert.equal(page.el('sel-reason'), null)
  assert.equal(page.need('sel-group').props['aria-describedby'], undefined)
  await page.click('sel-group')
  const op = events.find((e): e is ['ops', GraphOp[]] => e[0] === 'ops')![1][0] as { op: string; path: string; value: CanvasGroup[] }
  assert.deepEqual([op.op, op.path, op.value[0].name, op.value[0].nodes], ['setProcess', 'groups', 'Nhóm 1', ['staff1', 'staff2']])
  assert.deepEqual(events.at(-1), ['select', 'group:nhom1'], 'the new group is selected')
  page.unmount()
})

test('Gom nhóm is disabled with the reason as a tooltip when the blocks are no chain', async () => {
  const { page, events } = await mount(['staff1', 'end-approved'], await chainGraph())
  assert.equal(page.need('sel-group').props.disabled, true)
  assert.match(page.find((p) => p.title && /Không gom được/.test(p.title as string))!.props.title as string, /khối bắt đầu hoặc kết quả/)
  assert.match(page.need('sel-reason').text + page.text, /Không gom được khối bắt đầu hoặc kết quả/)
  assert.equal(page.need('sel-group').props['aria-describedby'], 'sel-reason')
  assert.deepEqual(events, [])
  page.unmount()
})

test('a stored payload that is garbage pastes nothing and leaves the key alone', async () => {
  const { page, press, events } = await mount(['approval1'])
  assert.equal(press('v', { ctrlKey: true }).stopped, undefined)
  assert.deepEqual(events, [])
  page.unmount()
})

test('a paste the graph refuses says Không dán được and emits nothing; a view-only board pastes nothing', async () => {
  const { page, press, events } = await mount(pair)
  press('c', { ctrlKey: true })
  const { getClipboard: get } = await import('../model/clipboard.ts')
  ;(get() as unknown as { edges: unknown }).edges = null // what pasteOps cannot read
  assert.equal(press('v', { ctrlKey: true }).stopped, true)
  assert.deepEqual(events.filter((x) => x[0] !== 'ops' || x[1].length), [])
  assert.ok(toasts.some((t) => t.title === 'Không dán được'))
  page.unmount()
  const g = splitGraph()
  g.viewOnly = { reasons: ['x'] }
  const view = await mount(pair, g)
  view.press('c', { ctrlKey: true })
  clearToasts()
  view.press('v', { ctrlKey: true })
  assert.deepEqual(view.events, [])
  assert.ok(!toasts.some((t) => /Đã dán/.test(t.title)))
  view.page.unmount()
})

test('a selected collapsed group stands for its members when copying', async () => {
  const g = await chainGraph()
  g.groups = [{ id: 'nhom1', name: 'Hai bước', nodes: ['staff1', 'staff2'], collapsed: true, auto: false }]
  const { page, press } = await mount(['group:nhom1'], g)
  press('c', { ctrlKey: true })
  assert.deepEqual(getClipboard()!.nodes.map((n) => n.id), ['staff1', 'staff2'])
  assert.equal(getClipboard()!.groups!.length, 1)
  page.unmount()
})

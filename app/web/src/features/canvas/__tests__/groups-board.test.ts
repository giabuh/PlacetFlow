// SPDX-License-Identifier: Apache-2.0
// Groups on the board (spec 2026-11-11 nhom-khoi §1.3, §1.4): the group node and its frame, the chevron, hover, the panel, the id mapping
// (a `group:<id>` never reaches a graph op) and the run log. CanvasBoard is mounted over the Vue Flow stand-in.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { register } from 'node:module'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { autoLayout } from '../model/layout.ts'
import { applyOps, moveOps } from '../model/ops.ts'
import { reactive } from 'vue'
import { groupOps, groupsOf, foldSteps, renameGroupOps, toggleGroupOps } from '../model/groups.ts'
import { loadLayout, withLayout } from '../model/group-actions.ts'
import { opsFromConnect, opsFromKey, opsFromNodeChanges } from '../model/board-events.ts'
import { createGraphState } from '../model/graph-state.ts'
import { portsOf } from '../model/contract.ts'
import { createPlayer } from '../model/run-player.ts'
import { toFlowEdges, toFlowNodes, type BlockNodeData } from '../model/flow-view.ts'
import type { CanvasGraph, CanvasGroup, GraphOp, PathViewStep } from '../model/types.ts'
import { canonGraph, packageToGraph } from '../../../../../server/canvas/codec.ts'
import { build, packageFiles } from '../../../../../server/builder/build.ts'
import { normalizeSpec } from '../../../../../server/builder/spec-normalize.ts'
import { availableTemplates } from '../../../../../server/workflow/templates.ts'
import { ENTERPRISE_SOURCES as SOURCES } from '../../../../../test/support/test-sources.ts'

const stub = new URL('./vue-flow-stub.ts', import.meta.url).href
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(s, c, next) {
  return s === '@vue-flow/core' && c.parentURL !== ${JSON.stringify(stub)} ? { url: ${JSON.stringify(stub)}, shortCircuit: true } : next(s, c)
}`)}`)
const { mountSfc } = await import('../../../../dev/mount-sfc.mts')

const ctx = { sources: SOURCES, templates: availableTemplates() }
const b = build(normalizeSpec(JSON.parse(readFileSync(new URL('../../../../../processes/doanh-nghiep/specs/mua-sam.json', import.meta.url), 'utf8'))), SOURCES)
const mua = canonGraph(packageToGraph({ bpmn: b.bpmn, dmns: packageFiles((b as unknown as { key: string }).key, b).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)
const laid = applyOps(mua, moveOps(autoLayout(mua)))
const GID = 'auto:recheckLookup'
const GNODE = `group:${GID}`
const MEMBERS = ['recheckLookup', 'recheckRoute', 'recheckRule'] // sorted
const expanded = applyOps(laid, toggleGroupOps(laid, GID))

type GroupFlow = {
  class: string
  board: {
    toggleGroup: (gid: string) => void
    hoverFrame: (id: string, on: boolean) => void
    originals: { value: Set<string> }
    flow: { value: { nodes: Set<string>; edges: Set<string>; out: Set<string> } | null }
  }
  onNodeDoubleClick: (e: unknown) => void
  onNodeMouseEnter: (e: unknown) => void
  onNodeMouseLeave: () => void
}
type GroupEvent = ['select', string | null] | ['ops', GraphOp[]]

async function mount(graph: CanvasGraph, selection: string[] = []) {
  const events: GroupEvent[] = []
  const page = await mountSfc('features/canvas/components/CanvasBoard.vue', { graph, selection, onSelect: (id: string | null) => events.push(['select', id]), onOps: (ops: GraphOp[]) => events.push(['ops', ops]) })
  return { page, flow: page.need('flow').props as unknown as GroupFlow, events }
}
const positions = (ops: GraphOp[]) => ops.filter((o): o is { op: 'setProps'; id: string; path: string; value: unknown } => o.op === 'setProps' && (o as { path?: string }).path === 'position')

test('the group node shows its icon, name, subtitle, badge, chevron, input and the last member ports', async () => {
  const node = toFlowNodes(laid).find((n) => n.id === GNODE)!
  const html = await renderSfc('features/canvas/components/GroupNode.vue', { id: node.id, data: node.data })
  assert.match(html, /data-icon="rotate-ccw"/)
  assert.match(html, /Kiểm tra lại/)
  assert.match(html, /Tra lại dữ liệu · 2 quy tắc/)
  assert.match(html, /dùng lại 2 bảng quy tắc/)
  assert.match(html, /aria-label="Nhóm Kiểm tra lại"[^>]*aria-expanded="false"|aria-expanded="false"[^>]*aria-label="Nhóm Kiểm tra lại"/)
  assert.match(html, /data-handleid="in"/)
  for (const row of (node.data as BlockNodeData).rows) assert.match(html, new RegExp(`data-handleid="${row.port}"`))
})

test('a coverage overlay shows the uncovered edges inside a collapsed group as a badge on the group', () => {
  const inside = laid.edges.filter((e) => ['recheckLookup', 'recheckRule', 'recheckRoute'].includes(e.source) && ['recheckRule', 'recheckRoute'].includes(e.target)).map((e) => e.id)
  assert.ok(inside.length)
  const node = toFlowNodes(laid, { overlay: { mode: 'coverage', uncovered: inside } }).find((n) => n.id === GNODE)!
  assert.equal((node.data as BlockNodeData).uncovered, inside.length)
})

test('the frame of an expanded group shows its header and a collapse chevron, and lets the members take the pointer', async () => {
  const frame = toFlowNodes(expanded).find((n) => n.type === 'groupFrame')!
  assert.equal(frame.style!.pointerEvents, 'none')
  const html = await renderSfc('features/canvas/components/GroupFrame.vue', { id: frame.id, data: frame.data })
  assert.match(html, /Kiểm tra lại trước khi đi tiếp/)
  assert.match(html, /aria-label="Nhóm Kiểm tra lại"[^>]*aria-expanded="true"|aria-expanded="true"[^>]*aria-label="Nhóm Kiểm tra lại"/)
})

test('the chevron, a double-click and the frame chevron toggle the group; the ops carry the relayout moves, never a group id', async () => {
  const { page, flow, events } = await mount(laid)
  flow.board.toggleGroup(GID)
  flow.onNodeDoubleClick({ node: { id: GNODE, type: 'group', data: { group: GID } } })
  assert.equal(events.length, 2)
  const [ops] = [events[0][1] as GraphOp[]]
  assert.equal(ops[0].op, 'setProcess')
  assert.equal((ops[0] as { path: string }).path, 'groups')
  assert.equal((ops[0] as { value: CanvasGroup[] }).value.find((g) => g.id === GID)!.collapsed, false)
  assert.ok(positions(ops).length > 0, 'the layout follows in the same step')
  assert.ok(ops.every((o) => !String((o as { id?: string }).id ?? '').startsWith('group')))
  // the moves are exactly what the layout of the toggled graph changes
  const toggled = applyOps(laid, toggleGroupOps(laid, GID))
  const at = autoLayout(toggled)
  const want = toggled.nodes.filter((n) => at[n.id] && (at[n.id].x !== n.position.x || at[n.id].y !== n.position.y)).map((n) => n.id)
  assert.deepEqual(positions(ops).map((o) => o.id), want)
  assert.ok(want.length > 0)
  assert.deepEqual(withLayout(laid, []), [])
  page.unmount()
})

test('hovering a collapsed group or its frame outlines the blocks it repeats and dims the rest', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { page, flow } = await mount(laid)
  flow.onNodeMouseEnter({ event: {}, node: { id: GNODE, type: 'group', data: { group: GID } } })
  t.mock.timers.tick(600)
  const { originals, flow: f } = flow.board
  assert.deepEqual([...originals.value].sort(), ['lookup', 'route', 'rule'])
  assert.ok(f.value!.nodes.has(GNODE) && f.value!.nodes.has('lookup') && !f.value!.nodes.has('start'))
  assert.equal(f.value!.edges.size, 0, 'every edge dims')
  flow.onNodeMouseLeave()
  assert.equal(originals.value.size, 0)
  assert.equal(f.value, null)
  page.unmount()
  const open = await mount(expanded)
  open.flow.board.hoverFrame(`group-frame:${GID}`, true)
  t.mock.timers.tick(600)
  assert.deepEqual([...open.flow.board.originals.value].sort(), ['lookup', 'route', 'rule'])
  assert.ok(open.flow.board.flow.value!.nodes.has('recheckRule'))
  open.flow.board.hoverFrame(`group-frame:${GID}`, false)
  assert.equal(open.flow.board.flow.value, null)
  open.page.unmount()
})

test('a collapsed group can be selected: the store keeps its id while it is collapsed, and drops it once it opens', () => {
  const store = createGraphState({ graph: laid })
  store.selectMany([GNODE, 'nope'])
  assert.deepEqual(store.get().selection, [GNODE])
  store.dispatch(toggleGroupOps(laid, GID))
  assert.deepEqual(store.get().selection, [])
})

test('one selected group has no toolbar (its panel has the actions); with another block it does, and Xoá removes both', async () => {
  const one = await mount(laid, [GNODE])
  assert.equal(one.page.el('sel-toolbar'), null)
  one.page.unmount()
  const other = laid.nodes.find((n) => n.kind === 'approval')!.id
  const { page, events } = await mount(laid, [GNODE, other])
  assert.ok(page.el('sel-toolbar'))
  await page.click('sel-remove')
  const gone = (events[0][1] as GraphOp[]).filter((o) => o.op === 'removeNode').map((o) => (o as { id: string }).id)
  assert.deepEqual(gone.sort(), [...MEMBERS, other].sort())
  page.unmount()
})

test('Delete and the arrow keys on a selected group act on its members', () => {
  const del = opsFromKey(laid, [GNODE], { key: 'Delete' }) as GraphOp[]
  assert.deepEqual(del.filter((o) => o.op === 'removeNode').map((o) => (o as { id: string }).id).sort(), MEMBERS)
  const arrow = opsFromKey(laid, [GNODE], { key: 'ArrowRight' }) as { id: string }[]
  assert.deepEqual(arrow.map((o) => o.id).sort(), MEMBERS)
})

test('moving a group node moves its members by the same step; removing it removes them', () => {
  const first = laid.nodes.find((n) => n.id === 'recheckLookup')!.position
  const ops = opsFromNodeChanges(laid, [{ id: GNODE, type: 'position', dragging: false, position: { x: first.x + 30, y: first.y - 12 } }]) as { id: string; value: unknown }[]
  assert.equal(ops.length, 3)
  for (const o of ops) {
    const was = laid.nodes.find((n) => n.id === o.id)!.position
    assert.deepEqual(o.value, { x: was.x + 30, y: was.y - 12 })
  }
  assert.deepEqual(opsFromNodeChanges(laid, [{ id: GNODE, type: 'position', dragging: false, position: first }]), null)
  assert.deepEqual((opsFromNodeChanges(laid, [{ id: GNODE, type: 'remove' }]) as { id: string }[]).map((o) => o.id).sort(), MEMBERS)
})

test('a wire onto a group goes to its first member, a wire from its port leaves the last member', () => {
  const into = laid.edges.find((e) => e.target === 'recheckLookup')!
  const onto = opsFromConnect(laid, { source: into.source, sourceHandle: into.port, target: GNODE })!
  assert.equal((onto.find((o) => o.op === 'addEdge') as { edge: { target: string } }).edge.target, 'recheckLookup')
  const out = laid.edges.find((e) => e.source === 'recheckRoute')!
  const from = opsFromConnect(laid, { source: GNODE, sourceHandle: out.port, target: out.target })!
  assert.equal((from.find((o) => o.op === 'addEdge') as { edge: { source: string } }).edge.source, 'recheckRoute')
  for (const o of [...onto, ...from]) assert.ok(!JSON.stringify(o).includes('group:'))
})

test('the group panel lists the members and its buttons emit open, rename, ungroup and pick', async () => {
  const group = groupsOf(laid).find((g) => g.id === GID)
  const got: string[] = []
  const auto = await mountSfc('features/canvas/components/GroupPanel.vue', { group, graph: laid, onOpen: () => got.push('open'), onUngroup: () => got.push('ungroup'), onPick: (id: string) => got.push(`pick:${id}`), onRename: (n: string) => got.push(`rename:${n}`) })
  assert.equal(auto.el('gp-rename'), null, 'an auto group keeps its name')
  assert.ok(auto.el('gp-member-recheckRule'))
  await auto.click('gp-open')
  await auto.click('gp-ungroup')
  await auto.click('gp-member-recheckRule')
  assert.deepEqual(got, ['open', 'ungroup', 'pick:recheckRule'])
  auto.unmount()
  const manual = { id: 'nhom1', name: 'Nhóm 1', auto: false, collapsed: true, nodes: ['recheckLookup', 'recheckRule'] }
  const m = await mountSfc('features/canvas/components/GroupPanel.vue', { group: manual, graph: laid, onRename: (n: string) => got.push(`rename:${n}`) })
  await m.click('gp-rename')
  await m.change('gp-name-input', ' Kiểm tra giá ')
  assert.equal(got.at(-1), 'rename:Kiểm tra giá')
  m.unmount()
})

test('renaming a manual group is one op; an auto group cannot be renamed', () => {
  const g = applyOps(laid, [{ op: 'setProcess', path: 'groups', value: [{ id: 'nhom1', name: 'A', nodes: ['staffX'], collapsed: true, auto: false }] }])
  const ops = renameGroupOps(g, 'nhom1', ' B ')
  assert.deepEqual([ops.length, (ops[0] as { value: CanvasGroup[] }).value[0].name], [1, 'B'])
  assert.deepEqual(renameGroupOps(g, 'nhom1', 'A'), [])
  assert.deepEqual(renameGroupOps(laid, GID, 'X'), [])
})

const step = (node: string, edge: string | null = null): PathViewStep => ({ node, name: '', port: 'out', portLabel: '', why: '', edge })
test('a run folds the steps inside a collapsed group into one, whose pulse lasts 1.5 times as long', () => {
  const steps = [step('start', 'e0'), step('recheckLookup', 'e1'), step('recheckRule', 'e2'), step('recheckRoute', 'e3'), step('end-approved')]
  const folded = foldSteps(laid, steps)
  assert.deepEqual(folded.map((s) => s.node), ['start', 'recheckRoute', 'end-approved'])
  assert.deepEqual([folded[1].group, folded[1].edge, folded[1].members!.length, folded[1].name], [GID, 'e3', 3, 'Kiểm tra lại'])
  assert.equal(foldSteps(expanded, steps).length, 5, 'an open group is not folded')
  // 450 ms into the first block's pulse: a plain step has left it for the edge, a group's is still pulsing
  const phaseAt = (list: (PathViewStep & { members?: PathViewStep[] })[]) => {
    let t = 0
    let cb: (() => void) | null = null
    const p = createPlayer([...list, step('z')], { now: () => t, raf: (f: () => void) => { cb = f }, edgeLength: () => 900, onChange: () => {} })
    p.play()
    for (let i = 0; i < 46; i++) { t += 10; const f = cb as (() => void) | null; cb = null; f?.() }
    return p.state().phase
  }
  assert.equal(phaseAt([step('a', 'e')]), 'travel')
  assert.equal(phaseAt([{ ...step('a', 'e'), members: [step('a')] }]), 'pulse')
})

test('the run log shows a group line with its member steps indented under it', async () => {
  const lines = [{ name: 'Gửi', why: '', portLabel: '', port: 'out' },
    { name: 'Kiểm tra lại', why: '', portLabel: '', port: 'out', children: [{ name: 'Tra giá', why: 'có', portLabel: '', port: 'out' }, { name: 'Luật giá', why: '', portLabel: 'Đạt', port: 'ok' }] }]
  const html = await renderSfc('features/canvas/components/RunLog.vue', { lines, current: 1, hasRun: true })
  assert.match(html, /Kiểm tra lại/)
  assert.match(html, /aria-label="Các bước trong Kiểm tra lại"/)
  assert.ok(html.indexOf('Tra giá') > html.indexOf('Kiểm tra lại'))
  assert.equal(html.match(/id="run-line-/g)!.length, 2, 'the member steps are not lines of their own')
})

test('foldSteps: a loop from the last member back to the first starts a new pass', () => {
  const steps = [step('recheckLookup', 'a'), step('recheckRule', 'b'), step('recheckRoute', 'c'), step('recheckLookup', 'd'), step('recheckRule', 'e')]
  const folded = foldSteps(laid, steps)
  assert.deepEqual(folded.map((s) => s.members!.length), [3, 2])
  assert.deepEqual(folded.map((s) => s.edge), ['c', 'e'])
})

test('the board slides for a group edit and not under reduced motion or while still', async () => {
  const keep = [globalThis.requestAnimationFrame, globalThis.window, globalThis.matchMedia]
  globalThis.requestAnimationFrame = () => 0
  ;(globalThis as unknown as { window: unknown }).window = globalThis
  try {
    for (const [reduce, slides] of [[false, true], [true, false]]) {
      globalThis.matchMedia = () => ({ matches: reduce }) as MediaQueryList
      const g = reactive(structuredClone(laid))
      const { page, flow } = await mount(g)
      assert.ok(!/blk-moving/.test(flow.class))
      g.groups = [{ id: GID, name: 'Kiểm tra lại', nodes: ['recheckLookup', 'recheckRule', 'recheckRoute'], collapsed: false, auto: true }]
      await page.settle()
      assert.equal(/blk-moving/.test(page.need('flow').props.class as string), slides)
      page.unmount()
    }
  } finally {
    ;[globalThis.requestAnimationFrame, (globalThis as unknown as { window: unknown }).window, globalThis.matchMedia] = keep as [typeof requestAnimationFrame, unknown, typeof matchMedia]
    if (keep[1] === undefined) delete (globalThis as unknown as { window?: unknown }).window
    if (keep[0] === undefined) delete (globalThis as unknown as { requestAnimationFrame?: unknown }).requestAnimationFrame
    if (keep[2] === undefined) delete (globalThis as unknown as { matchMedia?: unknown }).matchMedia
  }
})

test('loading lays a process with groups out as a view change: no undo step; a manual layout keeps its places', () => {
  const store = createGraphState({ graph: mua })
  const next = loadLayout(mua)!
  assert.ok(next)
  store.adopt(next)
  assert.equal(store.get().canUndo, false)
  assert.notDeepEqual(next.nodes.map((n) => n.position), mua.nodes.map((n) => n.position))
  assert.equal(loadLayout({ ...mua, layout: 'manual' as CanvasGraph['layout'] }), null)
  assert.equal(loadLayout({ ...mua, viewOnly: { reasons: ['x'] } }), null)
})

test('undo and redo of a toggle leave only ids the graph still has selected', () => {
  const store = createGraphState({ graph: laid })
  store.select(GNODE)
  store.dispatch(withLayout(laid, toggleGroupOps(laid, GID)))
  assert.deepEqual(store.get().selection, [])
  store.select('recheckRule')
  store.undo()
  assert.deepEqual(store.get().selection, ['recheckRule'], 'a member of a collapsed group is still a block of the graph')
  store.select(GNODE)
  store.redo()
  assert.deepEqual(store.get().selection, [], 'the opened group has no node to select')
})

test('the group panel: Esc closes it, and a rename returns focus to its button', async () => {
  const got: string[] = []
  const manual = { id: 'nhom1', name: 'Nhóm 1', auto: false, collapsed: true, nodes: ['recheckLookup', 'recheckRule'] }
  const m = await mountSfc('features/canvas/components/GroupPanel.vue', { group: manual, graph: laid, onClose: () => got.push('close'), onRename: (n: string) => got.push(`rename:${n}`) })
  const panel = m.find((p) => p['aria-label'] === 'Nhóm Nhóm 1')!
  ;(panel.props.onKeydown as (e: unknown) => void)({ key: 'Escape' })
  assert.deepEqual(got, ['close'])
  await m.click('gp-rename')
  const input = m.need('gp-name-input')
  for (const fn of [input.props.onKeydown].flat() as ((e: unknown) => void)[]) fn({ key: 'Enter', preventDefault() {}, stopPropagation() {}, target: { value: 'Mới' } })
  await m.settle()
  assert.deepEqual(got.slice(1), ['rename:Mới'])
  assert.equal(m.focused, 'gp-rename')
  m.unmount()
})

// A manual group may have several wires into its first member (a loop back included) and any ports out of its last.
test('a group whose first member has several incoming edges (start and the loop back) folds, lays out and runs as one block', () => {
  const ids = ['lookup', 'rule', 'route']
  assert.ok(mua.edges.filter((e) => e.target === 'lookup').length >= 2)
  const g = applyOps(mua, groupOps(mua, ids, 'Tra cứu'))
  const group = groupsOf(g).find((x) => !x.auto)!
  assert.deepEqual(group.nodes, ids)
  const gid = `group:${group.id}`
  const nodes = toFlowNodes(g)
  assert.ok(!nodes.some((n) => ids.includes(n.id)))
  assert.ok(nodes.find((n) => n.id === gid))
  const into = toFlowEdges(g).filter((e) => e.target === gid)
  assert.equal(into.length, mua.edges.filter((e) => e.target === 'lookup').length, 'every incoming wire lands on the group, the loop back too')
  const at = autoLayout(g)
  assert.ok(ids.every((id) => at[id]) && !(gid in at))
  const laidG = applyOps(g, moveOps(at))
  assert.deepEqual(foldSteps(laidG, [step('start', 'a'), step('lookup', 'b'), step('rule', 'c'), step('route', 'd'), step('x')]).map((s) => s.node), ['start', 'route', 'x'])
})

test('a group whose last member has two out ports keeps both, labels included', () => {
  const g = applyOps(mua, groupOps(mua, ['rule', 'route', 'screen'], 'Ba bước'))
  const group = groupsOf(g).find((x) => !x.auto)!
  const node = toFlowNodes(g).find((n) => n.id === `group:${group.id}`)!
  assert.deepEqual((node.data as BlockNodeData).rows.map((r) => r.port), portsOf(mua.nodes.find((n) => n.id === 'screen')!))
  assert.ok((node.data as BlockNodeData).rows.length >= 2)
  const outs = toFlowEdges(g).filter((e) => e.source === node.id)
  assert.equal(outs.length, mua.edges.filter((e) => e.source === 'screen').length)
  assert.ok(autoLayout(g).screen)
})

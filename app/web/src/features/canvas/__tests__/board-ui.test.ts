// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { dropOps } from '../model/board-events.ts'
import { MULTI_WIRED, insertExistingOnEdgeOps, spliceChainOps } from '../model/insert.ts'
import { applyOps } from '../model/ops.ts'
import type { MountedElement } from '../../../../dev/mount-sfc.mts'
import type { CanvasGraph, CanvasGroup, CanvasPoint, GraphOp } from '../model/types.ts'

// The pointer-drag tests mount CanvasBoard over the Vue Flow stand-in (as board-copy-ui.test.ts does).
const stub = new URL('./vue-flow-stub.ts', import.meta.url).href
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(s, c, next) {
  return s === '@vue-flow/core' && c.parentURL !== ${JSON.stringify(stub)} ? { url: ${JSON.stringify(stub)}, shortCircuit: true } : next(s, c)
}`)}`)
const { mountSfc } = await import('../../../../dev/mount-sfc.mts')

test('the palette lists the groups, labels its search and keeps Sắp có disabled', async () => {
  const html = await renderSfc('features/canvas/components/Palette.vue', { editing: false })
  assert.match(html, /aria-label="Tìm bước"/)
  assert.match(html, /Chia trường hợp/)
  assert.match(html, /aria-disabled="true"[^>]*>[\s\S]*Song song/)
  // Docked: selecting a block no longer collapses it.
  assert.match(await renderSfc('features/canvas/components/Palette.vue', { editing: true }), /aria-label="Tìm bước"/)
  assert.doesNotMatch(html, /absolute/)
})

test('a block card shows its badges and one row per port', async () => {
  const data = { kind: 'approval', name: 'Duyệt 1', title: 'Duyệt', icon: 'check', hasInput: true, errors: 2, warnings: 1, personal: true, unresolvedIds: ['u1', 'u2', 'u3'], assistant: 2, chip: 'Đạt', role: 'producer', current: false,
    rows: [{ port: 'duyet', label: 'Duyệt', error: true }, { port: 'tu-choi', label: 'Từ chối', error: false }] }
  const html = await renderSfc('features/canvas/components/BlockNode.vue', { id: 'a1', data })
  for (const l of ['2 lỗi', '1 cảnh báo', 'Có dữ liệu cá nhân', '2 ghi chú của trợ lý']) assert.match(html, new RegExp(`aria-label="${l}"`))
  assert.match(html, /data-handleid="duyet"/)
  assert.match(html, /data-handleid="tu-choi"/)
  assert.match(html, /data-handleid="in"/)
})


test('the name under a block takes the press; the space beside it does not', async () => {
  const data = { kind: 'approval', name: 'Duyệt 1', title: 'Duyệt', icon: 'check', hasInput: true, errors: 0, warnings: 0, personal: false, unresolvedIds: [], assistant: 0, role: null, current: false, rows: [] }
  for (const [file, more] of [['BlockNode', {}], ['GroupNode', { group: 'g' }]] as const) {
    const html = await renderSfc(`features/canvas/components/${file}.vue`, { id: 'a1', data: { ...data, ...more } })
    assert.match(html, /<div class="pointer-events-none [^"]*top-full[^"]*"><div class="pointer-events-auto [^"]*w-fit[^"]*">Duyệt 1</, file)
  }
})

test('a block card shows the overlay: ring, dim, chip, and one button per open reference', async () => {
  const data = { kind: 'approval', name: 'A', title: 'Duyệt', icon: 'check', hasInput: true, errors: 0, warnings: 0, personal: false, unresolvedIds: ['u1', 'u2'],
    assistant: 2, chip: 'Đạt', role: 'producer', tried: null, current: false, rows: [] }
  const html = await renderSfc('features/canvas/components/BlockNode.vue', { id: 'a1', data })
  assert.match(html, /ring-green/)
  assert.match(html, /data-icon="sparkles"[\s\S]*?<\/svg>2</)
  assert.match(html, /bg-blue-tint[^>]*>Đạt/)
  assert.equal(html.split('aria-label="Chọn giá trị thay cho tham chiếu chưa có"').length, 3)
  assert.match(await renderSfc('features/canvas/components/BlockNode.vue', { id: 'a1', data: { ...data, role: 'dim' } }), /opacity-40/)
  assert.match(await renderSfc('features/canvas/components/BlockNode.vue', { id: 'a1', data: { ...data, role: null, tried: 'visited' } }), /ring-blue/)
})

test('a reached outcome rings green or red by what it is; the chip carries its full text as a tooltip', async () => {
  const end = { kind: 'end', name: 'Xong', title: 'Kết quả', icon: 'square', hasInput: true, errors: 0, warnings: 0, personal: false, unresolvedIds: [], assistant: 0, role: null, current: false, rows: [], milestone: 'end' }
  const render = (extra: Record<string, unknown>) => renderSfc('features/canvas/components/BlockNode.vue', { id: 'e1', data: { ...end, ...extra } })
  assert.match(await render({ outcome: 'approved', tried: 'visited' }), /ring-green/)
  assert.match(await render({ outcome: 'rejected', tried: 'visited' }), /ring-red/)
  assert.doesNotMatch(await render({ outcome: 'approved', tried: 'dim' }), /ring-green/)
  assert.match(await render({ outcome: 'approved', tried: 'visited', chip: 'Số tiền lớn hơn mười triệu' }), /title="Số tiền lớn hơn mười triệu"/)
})

test('a note has a grip strip and a delete button, since its textarea is nodrag and swallows Delete', async () => {
  const html = await renderSfc('features/canvas/components/NoteNode.vue', { id: 'n1', data: { text: 'x', linked: false } })
  assert.match(html, /aria-label="Xóa ghi chú"/)
  assert.match(html, /cursor-grab/)
})

test('a note shows its text, the link button, and Bỏ nối only when linked', async () => {
  const html = await renderSfc('features/canvas/components/NoteNode.vue', { id: 'n1', data: { text: 'Nhớ kiểm tra', linked: false } })
  assert.match(html, /bg-amber-tint/)
  assert.match(html, /aria-label="Nối ghi chú với một khối"/)
  assert.doesNotMatch(html, /Bỏ nối/)
  assert.match(await renderSfc('features/canvas/components/NoteNode.vue', { id: 'n1', data: { text: '', linked: true } }), /Bỏ nối/)
})

test('the palette remembers the + rail in localStorage and fails safe without it', async () => {
  (globalThis as unknown as { localStorage?: unknown }).localStorage = { getItem: (k: string) => (k === 'placetflow.canvas.palette' ? 'closed' : null), setItem() {} }
  try {
    const html = await renderSfc('features/canvas/components/Palette.vue', {})
    assert.doesNotMatch(html, /Tìm bước/)
    assert.match(html, /aria-label="Thêm bước"/);
    (globalThis as unknown as { localStorage?: unknown }).localStorage = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
    assert.match(await renderSfc('features/canvas/components/Palette.vue', {}), /Tìm bước/)
  } finally { delete (globalThis as unknown as { localStorage?: unknown }).localStorage }
})

test('the board runs its setup and renders (a read before its declaration would throw here)', async () => {
  const { newGraph } = await import('../model/blocks.ts')
  const g = newGraph({ managers: [] })
  g.notes.push({ id: 'note1', text: 'x', position: { x: 0, y: 200 }, size: { w: 200, h: 90 }, attachedTo: null, linkId: null })
  const html = await renderSfc('features/canvas/components/CanvasBoard.vue', { graph: g })
  assert.match(html, /Sơ đồ/)
})

const card = { kind: 'approval', name: 'A', title: 'Duyệt', icon: 'check', hasInput: true, errors: 0, warnings: 0, personal: false, unresolvedIds: [], assistant: 0, chip: null, role: null, tried: null, current: false,
  milestone: null, unconnected: false, summary: { lines: [{ icon: '', text: 'Hành chính', muted: false }], more: 0 },
  rows: [{ port: 'duyet', label: 'Duyệt', tone: 'ok', free: false, error: false }, { port: 'tu-choi', label: 'Từ chối', tone: 'bad', free: true, error: false }] }
const render = (data: Record<string, unknown>) => renderSfc('features/canvas/components/BlockNode.vue', { id: 'a1', data: { ...card, ...data } })

test('a card shows free ports, short port labels and the unconnected marker; the summary is not on the card', async () => {
  const rows = [{ port: 'duyet', label: 'Duyệt', short: 'Duyệt', y: 33, tone: 'ok', free: false, error: false }, { port: 'tu-choi', label: 'Từ chối câu dài', short: 'Từ chối', y: 63, tone: 'bad', free: true, error: false }]
  const html = await render({ summary: { lines: [{ icon: 'Aa', text: 'Tiêu đề *', muted: false }], more: 2 }, rows, h: 96 })
  assert.doesNotMatch(html, /Tiêu đề \*|mục nữa/)
  assert.match(html, /aria-label="Thêm bước sau đường Từ chối câu dài"/)
  assert.doesNotMatch(html, /aria-label="Thêm bước sau đường Duyệt"/)
  assert.match(html, /text-green[^>]*top:33px[^>]*>Duyệt</)
  assert.match(html, /top:63px[^>]*>Từ chối</)
  assert.match(html, /data-handleid="duyet"[^>]*title="Duyệt"|title="Duyệt"[^>]*data-handleid="duyet"/)
  assert.doesNotMatch(html, /bg-canvas border-dashed|Chưa nối với bước nào/)
  const loose = await render({ unconnected: true })
  assert.match(loose, /bg-canvas border-dashed/)
  assert.match(loose, /aria-label="Chưa nối với bước nào"/)
})

test('milestones are shaped and steps are rounded squares with a family tint', async () => {
  const end = await render({ kind: 'end', milestone: 'end', outcome: 'rejected', hasInput: true, rows: [], unconnected: false })
  assert.match(end, /rounded-pill/)
  assert.match(end, /bg-red-tint/)
  assert.doesNotMatch(await render({}), /rounded-pill bg-/)
  assert.match(await render({}), /bg-canvas border-smoke/)
  assert.match(await render({}), /bg-blue-tint text-blue/)
  assert.match(await render({ kind: 'rule' }), /bg-paper text-steel/)
  assert.match(await render({ kind: 'screening' }), /bg-violet\/10/)
})

test('an edge draws its route, dashes a back edge and keeps the insert button', async () => {
  const edge = (data: Record<string, unknown>) => renderSfc('features/canvas/components/FlowEdge.vue', { id: 'f1', sourceX: 0, sourceY: 0, targetX: 200, targetY: 100, sourcePosition: 'right', targetPosition: 'left', data })
  const html = await edge({ tone: 'ok', insert: true, route: { kind: 'bezier', path: 'M0 0L200 100', mid: { x: 100, y: 50 } } })
  assert.match(html, /aria-label="Chèn bước vào đây"/)
  assert.match(html, /d="M0 0L200 100"/)
  assert.match(html, /<foreignObject x="90" y="40"/)
  assert.doesNotMatch(html, /stroke-dasharray/)
  assert.match(await edge({ tone: 'ok', insert: false, word: 'Không', route: { kind: 'back', path: 'M0 0L0 50', mid: { x: 100, y: 50 } } }), /stroke-dasharray:6 4[\s\S]*>Không</)
  assert.doesNotMatch(await edge({ label: '', insert: false }), /Chèn bước/)
})

test('an edge tags a label that differs from its port word, and only that', async () => {
  const edge = (label: string, word: string) => renderSfc('features/canvas/components/FlowEdge.vue', { id: 'f1', sourceX: 0, sourceY: 0, targetX: 200, targetY: 100, sourcePosition: 'right', targetPosition: 'left', data: { label, word, tone: 'ok', insert: true } })
  const html = await edge('Chuyển lên cấp trên duyệt', 'Duyệt')
  assert.match(html, /<span title="Chuyển lên cấp trên duyệt" [^>]*>Chuyển lên cấp trên duyệt/)
  assert.doesNotMatch(await edge('Duyệt', 'Duyệt'), /<span title/)
  assert.doesNotMatch(await edge('', 'Duyệt'), /<span title/)
  assert.doesNotMatch(await edge(' bổ sung ', 'Yêu cầu bổ sung'), /<span title/)
})

test('a copy is a small circle with the end name beside it and keeps its note handle and the end badges', async () => {
  const html = await render({ errors: 2, warnings: 1, personal: true, assistant: 3, unresolvedIds: ['u1'], kind: 'end', milestone: 'end', outcome: 'rejected', copyOf: 'e1', name: 'Bị từ chối', h: 36, rows: [], unconnected: false })
  assert.match(html, />Bị từ chối</)
  assert.match(html, /data-handleid="note"/)
  assert.match(html, /data-handleid="in"/)
  assert.match(html, /height:36px/)
  for (const l of ['2 lỗi', '1 cảnh báo', 'Có dữ liệu cá nhân', '3 ghi chú của trợ lý', 'Chọn giá trị thay cho tham chiếu chưa có']) assert.match(html, new RegExp(`aria-label="${l}"`))
})

test('no repeated subtitle for a default name; unconnected ends are dashed without the warning mark; the start is not a pill', async () => {
  assert.doesNotMatch(await render({ name: 'Duyệt', title: 'Duyệt' }), /text-fog/)
  assert.match(await render({ name: 'Duyệt 1', title: 'Duyệt' }), /text-fog[^>]*>Duyệt</)
  const end = await render({ kind: 'end', milestone: 'end', outcome: 'approved', unconnected: true, rows: [], summary: { lines: [], more: 0 } })
  assert.match(end, /border-dashed/)
  assert.doesNotMatch(end, /Chưa nối với bước nào/)
  const start = await render({ kind: 'start', milestone: 'start', hasInput: false, rows: [] })
  assert.match(start, /blk-start/)
  assert.doesNotMatch(start, /rounded-pill/)
})

test('the insert picker offers the two ends only when asked, and labels its search', async () => {
  const on = await renderSfc('features/canvas/components/InsertPicker.vue', { at: { x: 0, y: 0 }, withEnd: true })
  assert.match(on, /aria-label="Tìm bước"/)
  assert.match(on, /Kết thúc: được duyệt[^]*Kết thúc: bị từ chối/)
  assert.match(await renderSfc('features/canvas/components/InsertPicker.vue', { at: { x: 0, y: 0 }, withEnd: true, port: 'tu-choi' }), /Kết thúc: bị từ chối[^]*Kết thúc: được duyệt[^]*Chia trường hợp/)
  assert.match(on, /Chia trường hợp/)
  const off = await renderSfc('features/canvas/components/InsertPicker.vue', { at: { x: 0, y: 0 }, withEnd: false })
  assert.doesNotMatch(off, /Kết thúc/)
})

test('the palette hides while away without writing the remembered choice', async () => {
  const writes: [string, string][] = [];
  (globalThis as unknown as { localStorage?: unknown }).localStorage = { getItem: () => null, setItem: (k: string, v: string) => writes.push([k, v]) }
  try {
    const html = await renderSfc('features/canvas/components/Palette.vue', { away: true })
    assert.doesNotMatch(html, /Tìm bước|Thêm bước/)
    assert.deepEqual(writes, [])
    assert.match(await renderSfc('features/canvas/components/Palette.vue', { away: false }), /Tìm bước/)
  } finally { delete (globalThis as unknown as { localStorage?: unknown }).localStorage }
})

test('the hover card shows the name, kind, rows, finding and footer, and flips its arrow below', async () => {
  const facts = { title: 'Duyệt 1', kind: 'Duyệt', icon: 'approval', tile: 'people', badges: { errors: 1, warnings: 0, personal: true },
    rows: [{ label: 'AI DUYỆT', text: 'Hành chính' }, { label: 'DÙNG', chips: ['A', 'B'], more: 3 }, { port: 'duyet', word: 'Duyệt', tone: 'ok', icon: 'check', to: 'Xong' }],
    finding: { severity: 'error', message: 'Thiếu cổng' }, meta: '2 quyết định' }
  const html = await renderSfc('features/canvas/components/BlockHoverCard.vue', { facts, at: { left: 8, top: 100, arrow: 20, up: true } })
  for (const w of ['Duyệt 1', 'AI DUYỆT', 'Hành chính', '+3', 'data-icon="check"', 'Xong', 'Thiếu cổng', '2 quyết định', 'Bấm để xem và sửa']) assert.ok(html.includes(w), w)
  assert.match(html, /-translate-y-full/)
  assert.doesNotMatch(await renderSfc('features/canvas/components/BlockHoverCard.vue', { facts, at: { left: 8, top: 100, arrow: 20, up: false } }), /-translate-y-full/)
  assert.doesNotMatch(html, /invisible/)
  assert.match(await renderSfc('features/canvas/components/BlockHoverCard.vue', { facts, at: { left: 0, top: 0, arrow: 0, up: true, hidden: true } }), /invisible/)
})

test('the hover card keeps +N outside the clipped chip box, however long the chips', async () => {
  const long = ['Định mức ngân sách còn lại (2 mục)', 'Hồ sơ cán bộ (3 mục)', 'Quyết định bổ nhiệm gần nhất', 'Bảng lương tháng trước']
  const facts = { title: 'Luật', kind: 'Quy tắc', icon: 'rule', tile: 'data', badges: { errors: 0, warnings: 0, personal: false }, rows: [{ label: 'DÙNG', chips: long, more: 2 }], meta: '1 quy tắc' }
  const html = await renderSfc('features/canvas/components/BlockHoverCard.vue', { facts, at: { left: 8, top: 100, arrow: 20, up: true } })
  assert.match(html, /<span class="flex-none pl-0\.5 text-fog">\+2<\/span>/)
  assert.ok(html.indexOf('+2') > html.indexOf('overflow-hidden') && html.indexOf('</div>', html.indexOf('overflow-hidden')) < html.indexOf('+2'))
})

type BoardUiFlow = {
  nodes: { id: string; position: CanvasPoint; [k: string]: unknown }[]
  edges: { id: string; class: string; data: { route: { mid: CanvasPoint } } }[]
  onNodeDragStart: (e: unknown) => void
  onNodeDrag: (e: unknown) => void
  onNodesChange: (e: unknown) => void
}
type BoardUiApi = { drag: (payload: unknown) => void }

// A window whose listeners a test fires by hand; a card that only answers what the board asks of it.
function fakeWindow() {
  const on: Record<string, Set<(e: unknown) => void>> = {}
  const capture: Record<string, boolean> = {};
  (globalThis as unknown as { window?: unknown }).window = { addEventListener: (t: string, f: (e: unknown) => void, c?: boolean) => { (on[t] ??= new Set()).add(f); capture[t] = !!c }, removeEventListener: (t: string, f: (e: unknown) => void, c?: boolean) => { if (!!c === !!capture[t]) on[t]?.delete(f) } }
  return { captured: (t: string) => capture[t], fire: (t: string, e: unknown) => [...(on[t] ?? [])].forEach((f) => f(e)), listening: () => Object.values(on).reduce((k, set) => k + set.size, 0) }
}
const paletteCard = { classList: { add() {}, remove() {} }, getBoundingClientRect: () => ({ left: 0, top: 0 }) }
const at = (x: number, y: number) => ({ clientX: x, clientY: y, button: 0, pointerId: 1, key: '', preventDefault() {} })

async function mountBoard(graph: CanvasGraph) {
  const win = fakeWindow()
  const events: ['ops', GraphOp[]][] = []
  let api: BoardUiApi = null!
  const page = await mountSfc('features/canvas/components/CanvasBoard.vue', { graph, ref: (r: BoardUiApi) => { api = r }, onOps: (ops: GraphOp[]) => events.push(['ops', ops]), onSelect: () => {} });
  (page.find((p) => p['aria-label'] === 'Sơ đồ') as MountedElement & { getBoundingClientRect?: () => unknown }).getBoundingClientRect = () => ({ left: 0, top: 0, right: 2400, bottom: 2400, width: 2400, height: 2400 })
  const done = () => { page.unmount(); delete (globalThis as unknown as { window?: unknown }).window }
  return { win, events, api, page, flow: () => page.need('flow').props as unknown as BoardUiFlow, done }
}

test('a palette block dragged onto an empty spot lands there, snapped to the grid, as one ops emit', async () => {
  const g = newGraph({ managers: [] })
  const { win, events, api, page, done } = await mountBoard(g)
  try {
    api.drag({ kind: 'lookup', event: at(10, 10), card: paletteCard })
    win.fire('pointermove', at(1500, 1500))
    win.fire('pointermove', at(1650, 1645))
    await page.settle()
    win.fire('pointerup', at(1650, 1645))
    await page.settle()
    assert.equal(events.length, 1)
    assert.deepEqual(events[0][1], dropOps(g, 'lookup', { x: 1648, y: 1648 }))
    assert.equal(win.listening(), 0)
  } finally { done() }
})

test('Esc mid-drag, a release off the board or over a block drops nothing', async () => {
  const g = newGraph({ managers: [] })
  const { win, events, api, page, done } = await mountBoard(g)
  try {
    api.drag({ kind: 'lookup', event: at(10, 10), card: paletteCard })
    win.fire('pointermove', at(1500, 1500))
    assert.equal(win.captured('keydown'), true, 'the drag Esc runs in the capture phase, before the document listeners')
    const esc = { key: 'Escape', defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true }, stopPropagation() { this.stopped = true } }
    win.fire('keydown', esc)
    assert.equal(esc.defaultPrevented && esc.stopped, true, 'the key is hidden from the finding list')
    win.fire('pointerup', at(1500, 1500))
    api.drag({ kind: 'lookup', event: at(10, 10), card: paletteCard })
    win.fire('pointerup', at(3000, 100)) // off the board
    api.drag({ kind: 'lookup', event: at(10, 10), card: paletteCard })
    win.fire('pointerup', at(600, 30)) // on the approved outcome
    await page.settle()
    assert.equal(events.length, 0)
    assert.equal(win.listening(), 0)
  } finally { done() }
})

test('a release over the minimap or the zoom controls cancels like one off the board', async () => {
  const g = newGraph({ managers: [] })
  const { win, events, api, page, done } = await mountBoard(g)
  const prev = globalThis.document
  try {
    page.find((p) => p['aria-label'] === 'Sơ đồ')!.contains = () => true;
    (globalThis as unknown as { document: unknown }).document = { elementFromPoint: () => ({ closest: (q: string) => (q.includes('.vue-flow__minimap') ? {} : null) }) }
    api.drag({ kind: 'lookup', event: at(10, 10), card: paletteCard })
    win.fire('pointerup', at(600, 30))
    await page.settle()
    assert.equal(events.length, 0)
  } finally { globalThis.document = prev; done() }
})

test('a palette block dropped on an edge inserts there; the edge is marked while aimed at', async () => {
  const base = newGraph({ managers: [] })
  const g = { ...base, edges: [{ id: 'f1', source: 'start', port: 'out', target: 'end-approved', label: '' }] }
  const { win, events, api, page, flow, done } = await mountBoard(g)
  try {
    const mid = flow().edges.find((e) => e.id === 'f1')!.data.route.mid
    api.drag({ kind: 'lookup', event: at(10, 10), card: paletteCard })
    win.fire('pointermove', at(mid.x, mid.y + 10))
    await page.settle()
    assert.match(flow().edges.find((e) => e.id === 'f1')!.class, /blk-drop-edge/)
    win.fire('pointerup', at(mid.x, mid.y + 10))
    await page.settle()
    assert.deepEqual(events, [['ops', dropOps(g, 'lookup', mid, { target: { edge: 'f1' } })]])
    assert.ok(events[0][1].some((o) => o.op === 'removeEdge' && (o as { id: string }).id === 'f1'))
    assert.doesNotMatch(flow().edges.find((e) => e.id === 'f1')!.class, /blk-drop-edge/)
  } finally { done() }
})

test('an unconnected block let go over an edge is inserted into it instead of moved', async () => {
  const base = newGraph({ managers: [] })
  const add = newBlockOps(base, 'lookup', { x: 200, y: 400 })
  const g = { ...applyOps(base, add.ops), edges: [{ id: 'f1', source: 'start', port: 'out', target: 'end-approved', label: '' }] }
  const { events, page, flow, done } = await mountBoard(g)
  try {
    const mid = flow().edges.find((e) => e.id === 'f1')!.data.route.mid
    const node = { id: add.id, position: { x: mid.x - 48, y: mid.y - 48 } }
    flow().onNodeDragStart({ node, nodes: [node] })
    flow().onNodeDrag({ node })
    flow().onNodesChange([{ id: add.id, type: 'position', dragging: false }])
    await page.settle()
    assert.deepEqual(events, [['ops', insertExistingOnEdgeOps(g, add.id, 'f1')]])
  } finally { done() }
})

// start -> a -> b -> c -> end-approved, and m -> n -> end-rejected further down: a chain a b c and a second line to drop it on.
function chainBoard(extraEdges: [string, string, string][] = [], groups: CanvasGroup[] = []) {
  let g = newGraph({ managers: [] })
  const ids: Record<string, string> = {}
  for (const [k, x, y] of [['a', 300, 0], ['b', 500, 0], ['c', 700, 0], ['m', 300, 400], ['n', 700, 400]] as [string, number, number][]) {
    const add = newBlockOps(g, 'lookup', { x, y })
    g = applyOps(g, add.ops)
    ids[k] = add.id
  }
  const e = ([id, source, target]: [string, string, string]) => ({ id, source, port: 'out', target, label: '' })
  g = { ...g, groups, edges: ([['s', 'start', ids.a], ['ab', ids.a, ids.b], ['bc', ids.b, ids.c], ['cf', ids.c, 'end-approved'], ['mn', ids.m, ids.n], ['nf', ids.n, 'end-rejected'], ...extraEdges.map(([i, f, t]): [string, string, string] => [i, ids[f] ?? f, ids[t] ?? t])] as [string, string, string][]).map(e) }
  return { g, ids }
}

test('a group dragged onto an edge is spliced in as one ops emit; the edge, a label and the landing outlines show while aimed', async () => {
  const { ids, g: bare } = chainBoard()
  const g = { ...bare, groups: [{ id: 'nhom1', name: 'Nhóm 1', nodes: [ids.a, ids.b, ids.c], collapsed: true, auto: false }] }
  const { win, events, page, flow, done } = await mountBoard(g)
  try {
    const mid = flow().edges.find((e) => e.id === 'mn')!.data.route.mid
    const node = flow().nodes.find((n) => n.id === 'group:nhom1')!
    flow().onNodeDragStart({ node, nodes: [node] })
    assert.equal(win.captured('keydown'), true)
    flow().onNodeDrag({ node: { ...node, position: { x: mid.x - 48, y: mid.y - 48 } }, nodes: [{ ...node, position: { x: mid.x - 48, y: mid.y - 48 } }] })
    await page.settle()
    assert.match(flow().edges.find((e) => e.id === 'mn')!.class, /blk-drop-edge/)
    assert.match(page.text, /Chèn vào giữa .+ → .+/)
    flow().onNodesChange([{ id: 'group:nhom1', type: 'position', dragging: false }])
    await page.settle()
    assert.equal(events.length, 1)
    const ops = events[0][1]
    assert.ok(ops.some((o) => o.op === 'removeEdge' && (o as { id: string }).id === 'mn'))
    assert.deepEqual(ops.filter((o) => o.op === 'addEdge').map((o) => [(o as { edge: { source: string; target: string } }).edge.source, (o as { edge: { source: string; target: string } }).edge.target]).sort(), [['start', 'end-approved'], [ids.c, ids.n], [ids.m, ids.a]].sort())
    assert.doesNotMatch(flow().edges.find((e) => e.id === 'mn')!.class, /blk-drop-edge/)
  } finally { done() }
})

test('three blocks picked together and dragged onto an edge splice as spliceChainOps says, in one emit', async () => {
  const { g, ids } = chainBoard()
  const { events, page, flow, done } = await mountBoard(g)
  try {
    const mid = flow().edges.find((e) => e.id === 'mn')!.data.route.mid
    const picked = [ids.a, ids.b, ids.c].map((id) => ({ ...flow().nodes.find((n) => n.id === id)! }))
    const moved = picked.map((n, i) => ({ ...n, position: { x: mid.x - 48 + (i - 1) * 200, y: mid.y - 48 } }))
    flow().onNodeDragStart({ node: picked[1], nodes: picked })
    flow().onNodeDrag({ node: moved[1], nodes: moved })
    await page.settle()
    flow().onNodesChange(moved.map((n) => ({ id: n.id, type: 'position', dragging: false })))
    await page.settle()
    assert.deepEqual(events, [['ops', spliceChainOps(g, [ids.a, ids.b, ids.c], 'mn').ops]])
  } finally { done() }
})

test('a chain wired to more than one thing shows the hint and moves instead of splicing; Esc and an own edge splice nothing', async () => {
  const { g, ids } = chainBoard([['loop', 'm', 'a']]) // m also feeds a: two wires into the chain
  const { win, events, page, flow, done } = await mountBoard(g)
  try {
    const mid = flow().edges.find((e) => e.id === 'nf')!.data.route.mid
    const picked = [ids.a, ids.b, ids.c].map((id) => ({ ...flow().nodes.find((n) => n.id === id)! }))
    const over = picked.map((n, i) => ({ ...n, position: { x: mid.x - 48 + (i - 1) * 200, y: mid.y - 48 } }))
    flow().onNodeDragStart({ node: picked[1], nodes: picked })
    flow().onNodeDrag({ node: over[1], nodes: over })
    await page.settle()
    assert.ok(page.text.includes(MULTI_WIRED))
    assert.doesNotMatch(flow().edges.find((e) => e.id === 'nf')!.class, /blk-drop-edge/)
    flow().onNodesChange(over.map((n) => ({ id: n.id, type: 'position', dragging: false, position: n.position })))
    await page.settle()
    assert.equal(events.length, 1)
    assert.ok(events[0][1].every((o) => o.op === 'setProps' && (o as { path: string }).path === 'position'), 'a plain move')
    assert.equal(win.listening(), 0)
  } finally { done() }
  const calm = chainBoard()
  const b2 = await mountBoard(calm.g)
  try {
    const mid = b2.flow().edges.find((e) => e.id === 'mn')!.data.route.mid
    const picked = [calm.ids.a, calm.ids.b, calm.ids.c].map((id) => ({ ...b2.flow().nodes.find((n) => n.id === id)! }))
    const over = picked.map((n) => ({ ...n, position: { x: mid.x - 48, y: mid.y - 48 } }))
    b2.flow().onNodeDragStart({ node: picked[0], nodes: picked })
    b2.flow().onNodeDrag({ node: over[0], nodes: over })
    await b2.page.settle()
    assert.match(b2.flow().edges.find((e) => e.id === 'mn')!.class, /blk-drop-edge/)
    b2.win.fire('keydown', { key: 'Escape', preventDefault() {}, stopPropagation() {} })
    await b2.page.settle()
    assert.doesNotMatch(b2.flow().edges.find((e) => e.id === 'mn')!.class, /blk-drop-edge/)
    b2.flow().onNodesChange(over.map((n) => ({ id: n.id, type: 'position', dragging: false, position: n.position })))
    await b2.page.settle()
    assert.ok(b2.events.length === 1 && b2.events[0][1].every((o) => o.op === 'setProps'), 'Esc leaves a plain move')
  } finally { b2.done() }
})

test('a palette card picks on a click and hands over its drag past 4px, then its click picks nothing', async () => {
  const events: [string, unknown][] = []
  const page = await mountSfc('features/canvas/components/BlockList.vue', { drags: true, onPick: (k: unknown) => events.push(['pick', k]), onDrag: (d: { kind: unknown }) => events.push(['drag', d.kind]) })
  const button = page.find((p) => typeof p.onPointerdown === 'function') as MountedElement & { props: { onPointerdown: (e: unknown) => void; onPointermove: (e: unknown) => void; onPointerup: (e: unknown) => void; onClick: (e: unknown) => void } }
  const press = (e: Record<string, unknown>) => button.props.onPointerdown({ ...e, currentTarget: paletteCard })
  press(at(10, 10))
  button.props.onPointermove(at(12, 11))
  button.props.onPointerup(at(12, 11))
  button.props.onClick({})
  press(at(10, 10))
  button.props.onPointermove(at(20, 10))
  button.props.onClick({})
  assert.equal(events.length, 2)
  assert.equal(events[0][0], 'pick')
  assert.deepEqual(events[1], ['drag', events[0][1]])
  page.unmount()
})

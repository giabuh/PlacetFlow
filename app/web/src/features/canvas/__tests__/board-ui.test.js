// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mjs'

test('the palette lists the groups, labels its search and keeps Sắp có disabled', async () => {
  const html = await renderSfc('features/canvas/components/Palette.vue', { editing: false })
  assert.match(html, /aria-label="Tìm khối"/)
  assert.match(html, /Rẽ nhánh/)
  assert.match(html, /aria-disabled="true"[^>]*>[\s\S]*Song song/)
  // Docked: selecting a block no longer collapses it.
  assert.match(await renderSfc('features/canvas/components/Palette.vue', { editing: true }), /aria-label="Tìm khối"/)
  assert.doesNotMatch(html, /absolute/)
})

test('a block card shows its badges and one row per port', async () => {
  const data = { kind: 'approval', name: 'Duyệt 1', title: 'Duyệt', icon: '✓', hasInput: true, errors: 2, warnings: 1, personal: true, unresolvedIds: ['u1', 'u2', 'u3'], assistant: 2, chip: 'Đạt', role: 'producer', current: false,
    rows: [{ port: 'duyet', label: 'Duyệt', error: true }, { port: 'tu-choi', label: 'Từ chối', error: false }] }
  const html = await renderSfc('features/canvas/components/BlockNode.vue', { id: 'a1', data })
  for (const l of ['2 lỗi', '1 cảnh báo', 'Có dữ liệu cá nhân', '2 ghi chú của trợ lý']) assert.match(html, new RegExp(`aria-label="${l}"`))
  assert.match(html, /data-handleid="duyet"/)
  assert.match(html, /data-handleid="tu-choi"/)
  assert.match(html, /data-handleid="in"/)
})


test('a block card shows the overlay: ring, dim, chip, and one button per open reference', async () => {
  const data = { kind: 'approval', name: 'A', title: 'Duyệt', icon: '✓', hasInput: true, errors: 0, warnings: 0, personal: false, unresolvedIds: ['u1', 'u2'],
    assistant: 2, chip: 'Đạt', role: 'producer', tried: null, current: false, rows: [] }
  const html = await renderSfc('features/canvas/components/BlockNode.vue', { id: 'a1', data })
  assert.match(html, /ring-green/)
  assert.match(html, /✦ 2/)
  assert.match(html, /bg-blue-tint[^>]*>Đạt/)
  assert.equal(html.split('aria-label="Chọn giá trị thay cho tham chiếu chưa có"').length, 3)
  assert.match(await renderSfc('features/canvas/components/BlockNode.vue', { id: 'a1', data: { ...data, role: 'dim' } }), /opacity-40/)
  assert.match(await renderSfc('features/canvas/components/BlockNode.vue', { id: 'a1', data: { ...data, role: null, tried: 'visited' } }), /ring-blue/)
})

test('a reached outcome rings green or red by what it is; the chip carries its full text as a tooltip', async () => {
  const end = { kind: 'end', name: 'Xong', title: 'Kết quả', icon: '■', hasInput: true, errors: 0, warnings: 0, personal: false, unresolvedIds: [], assistant: 0, role: null, current: false, rows: [], milestone: 'end' }
  const render = (extra) => renderSfc('features/canvas/components/BlockNode.vue', { id: 'e1', data: { ...end, ...extra } })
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
  globalThis.localStorage = { getItem: (k) => (k === 'dxos.canvas.palette' ? 'closed' : null), setItem() {} }
  try {
    const html = await renderSfc('features/canvas/components/Palette.vue', {})
    assert.doesNotMatch(html, /Tìm khối/)
    assert.match(html, /aria-label="Thêm khối"/)
    globalThis.localStorage = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
    assert.match(await renderSfc('features/canvas/components/Palette.vue', {}), /Tìm khối/)
  } finally { delete globalThis.localStorage }
})

test('the board runs its setup and renders (a read before its declaration would throw here)', async () => {
  const { newGraph } = await import('../model/blocks.js')
  const g = newGraph({ managers: [] })
  g.notes.push({ id: 'note1', text: 'x', position: { x: 0, y: 200 }, size: { w: 200, h: 90 }, attachedTo: null, linkId: null })
  const html = await renderSfc('features/canvas/components/CanvasBoard.vue', { graph: g })
  assert.match(html, /Khung vẽ/)
})

const card = { kind: 'approval', name: 'A', title: 'Duyệt', icon: '✓', hasInput: true, errors: 0, warnings: 0, personal: false, unresolvedIds: [], assistant: 0, chip: null, role: null, tried: null, current: false,
  milestone: null, unconnected: false, summary: { lines: [{ icon: '', text: 'Hành chính', muted: false }], more: 0 },
  rows: [{ port: 'duyet', label: 'Duyệt', tone: 'ok', free: false, error: false }, { port: 'tu-choi', label: 'Từ chối', tone: 'bad', free: true, error: false }] }
const render = (data) => renderSfc('features/canvas/components/BlockNode.vue', { id: 'a1', data: { ...card, ...data } })

test('a card shows free ports, short port labels and the unconnected marker; the summary is not on the card', async () => {
  const rows = [{ port: 'duyet', label: 'Duyệt', short: 'Duyệt', y: 33, tone: 'ok', free: false, error: false }, { port: 'tu-choi', label: 'Từ chối câu dài', short: 'Từ chối', y: 63, tone: 'bad', free: true, error: false }]
  const html = await render({ summary: { lines: [{ icon: 'Aa', text: 'Tiêu đề *', muted: false }], more: 2 }, rows, h: 96 })
  assert.doesNotMatch(html, /Tiêu đề \*|mục nữa/)
  assert.match(html, /aria-label="Thêm khối sau cổng Từ chối câu dài"/)
  assert.doesNotMatch(html, /aria-label="Thêm khối sau cổng Duyệt"/)
  assert.match(html, /text-green[^>]*top:33px[^>]*>Duyệt</)
  assert.match(html, /top:63px[^>]*>Từ chối</)
  assert.match(html, /data-handleid="duyet"[^>]*title="Duyệt"|title="Duyệt"[^>]*data-handleid="duyet"/)
  assert.doesNotMatch(html, /bg-canvas border-dashed|Chưa nối vào luồng/)
  const loose = await render({ unconnected: true })
  assert.match(loose, /bg-canvas border-dashed/)
  assert.match(loose, /aria-label="Chưa nối vào luồng"/)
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
  const edge = (data) => renderSfc('features/canvas/components/FlowEdge.vue', { id: 'f1', sourceX: 0, sourceY: 0, targetX: 200, targetY: 100, sourcePosition: 'right', targetPosition: 'left', data })
  const html = await edge({ tone: 'ok', insert: true, route: { kind: 'bezier', path: 'M0 0L200 100', mid: { x: 100, y: 50 } } })
  assert.match(html, /aria-label="Chèn khối vào đây"/)
  assert.match(html, /d="M0 0L200 100"/)
  assert.match(html, /<foreignObject x="90" y="40"/)
  assert.doesNotMatch(html, /stroke-dasharray/)
  assert.match(await edge({ tone: 'ok', insert: false, word: 'Không', route: { kind: 'back', path: 'M0 0L0 50', mid: { x: 100, y: 50 } } }), /stroke-dasharray:6 4[\s\S]*>Không</)
  assert.doesNotMatch(await edge({ label: '', insert: false }), /Chèn khối/)
})

test('an edge tags a label that differs from its port word, and only that', async () => {
  const edge = (label, word) => renderSfc('features/canvas/components/FlowEdge.vue', { id: 'f1', sourceX: 0, sourceY: 0, targetX: 200, targetY: 100, sourcePosition: 'right', targetPosition: 'left', data: { label, word, tone: 'ok', insert: true } })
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
  assert.doesNotMatch(end, /Chưa nối vào luồng/)
  const start = await render({ kind: 'start', milestone: 'start', hasInput: false, rows: [] })
  assert.match(start, /blk-start/)
  assert.doesNotMatch(start, /rounded-pill/)
})

test('the insert picker offers Kết quả only when asked, and labels its search', async () => {
  const on = await renderSfc('features/canvas/components/InsertPicker.vue', { at: { x: 0, y: 0 }, withEnd: true })
  assert.match(on, /aria-label="Tìm khối"/)
  assert.match(on, /Kết quả/)
  assert.match(on, /Rẽ nhánh/)
  const off = await renderSfc('features/canvas/components/InsertPicker.vue', { at: { x: 0, y: 0 }, withEnd: false })
  assert.doesNotMatch(off, /Kết quả/)
})

test('the palette hides while away without writing the remembered choice', async () => {
  const writes = []
  globalThis.localStorage = { getItem: () => null, setItem: (k, v) => writes.push([k, v]) }
  try {
    const html = await renderSfc('features/canvas/components/Palette.vue', { away: true })
    assert.doesNotMatch(html, /Tìm khối|Thêm khối/)
    assert.deepEqual(writes, [])
    assert.match(await renderSfc('features/canvas/components/Palette.vue', { away: false }), /Tìm khối/)
  } finally { delete globalThis.localStorage }
})

test('the hover card shows the name, kind, rows, finding and footer, and flips its arrow below', async () => {
  const facts = { title: 'Duyệt 1', kind: 'Duyệt', icon: 'approval', tile: 'people', badges: { errors: 1, warnings: 0, personal: true },
    rows: [{ label: 'AI DUYỆT', text: 'Hành chính' }, { label: 'DÙNG', chips: ['A', 'B'], more: 3 }, { port: 'duyet', word: 'Duyệt', tone: 'ok', icon: '✓', to: 'Xong' }],
    finding: { severity: 'error', message: 'Thiếu cổng' }, meta: '2 quyết định' }
  const html = await renderSfc('features/canvas/components/BlockHoverCard.vue', { facts, at: { left: 8, top: 100, arrow: 20, up: true } })
  for (const w of ['Duyệt 1', 'AI DUYỆT', 'Hành chính', '+3', '✓ Duyệt', 'Xong', 'Thiếu cổng', '2 quyết định', 'Bấm để xem và sửa']) assert.ok(html.includes(w), w)
  assert.match(html, /-translate-y-full/)
  assert.doesNotMatch(await renderSfc('features/canvas/components/BlockHoverCard.vue', { facts, at: { left: 8, top: 100, arrow: 20, up: false } }), /-translate-y-full/)
})

test('the hover card keeps +N outside the clipped chip box, however long the chips', async () => {
  const long = ['Định mức ngân sách còn lại (2 mục)', 'Hồ sơ cán bộ (3 mục)', 'Quyết định bổ nhiệm gần nhất', 'Bảng lương tháng trước']
  const facts = { title: 'Luật', kind: 'Quy tắc tính', icon: 'rule', tile: 'data', badges: { errors: 0, warnings: 0, personal: false }, rows: [{ label: 'DÙNG', chips: long, more: 2 }], meta: '1 luật' }
  const html = await renderSfc('features/canvas/components/BlockHoverCard.vue', { facts, at: { left: 8, top: 100, arrow: 20, up: true } })
  assert.match(html, /<span class="flex-none pl-0\.5 text-fog">\+2<\/span>/)
  assert.ok(html.indexOf('+2') > html.indexOf('overflow-hidden') && html.indexOf('</div>', html.indexOf('overflow-hidden')) < html.indexOf('+2'))
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { h } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { blockTypes } from '../../../../../server/studio/workspace.ts'
import type { ResolvedBlock, ResolvedPage } from '../../../../../server/studio/app.ts'
import type { RecordPage, WorkspaceView } from '../../../../../server/workspaces/types.ts'
import { sampleData, type BlockAct, type BlockData } from '../data.ts'

const FIELDS = [{ id: 'title', name: 'Tên', type: 'string', required: true }, { id: 'kg', name: 'Khối lượng', type: 'long', required: true }]
const REGISTER = '11111111-1111-4111-8111-111111111111'
const all: ResolvedBlock[] = blockTypes.map((type): ResolvedBlock => ({ id: 'b-' + type, type,
  ...(type === 'heading' && { title: 'Đầu mục' }), ...(type === 'text' && { text: '<img src=x onerror=alert(1)>' }),
  ...(['section', 'columns', 'tabs'].includes(type) && { children: [{ id: type + '-con', type: 'text', title: 'Con ' + type, text: 'Bên trong ' + type }] }),
  ...(['records', 'form', 'summary'].includes(type) && { fields: FIELDS }), ...(type === 'register' && { register: REGISTER }),
  ...(type === 'button' && { action: { kind: 'create' as const } }) }))
const page = (blocks: ResolvedBlock[], over: Partial<ResolvedPage> = {}): ResolvedPage => ({ id: 'home', kind: 'home', title: 'Trang chính', audience: [], nav: true, generated: false, blocks, ...over })
const app = (p: ResolvedPage): WorkspaceView => ({ key: 'x', name: 'Ứng dụng X', subject: 'Kiện hàng', create: 'Thêm kiện', palette: 'teal', waiting: 3, canStart: true, manage: false, definition: 'x:1', open: 'page',
  steps: [{ id: 'mot', name: 'Bước một', kind: 'staff' }, { id: 'hai', name: 'Bước hai', kind: 'review' }], pages: [p, page([], { id: 'rieng', kind: 'custom', title: 'Trang riêng' })] })
const mount = (p: ResolvedPage, over: Partial<BlockData> = {}, props: Record<string, unknown> = {}) => {
  const a = app(p)
  return mountSfc('features/workspace/PageView.vue', { page: p, app: a, data: { ...sampleData(a), ...over }, device: 'desktop', ...props })
}
const ids = (m: Awaited<ReturnType<typeof mount>>) => { const seen: string[] = []; m.find((p) => { if (p['data-block']) seen.push(String(p['data-block'])); return false }); return seen }

test('one page draws every block type, containers with what they hold, and text as text', async () => {
  const m = await mount(page([...all, { id: 'la', type: 'video' as never, title: 'Khối lạ' }]))
  await m.settle()
  for (const type of blockTypes) assert.ok(ids(m).includes('b-' + type), type)
  for (const words of ['Đầu mục', '<img src=x onerror=alert(1)>', 'Bên trong section', 'Bên trong columns', 'Bên trong tabs', 'Thêm kiện', 'Trang riêng', 'Cần bạn xử lý', 'theo bước', 'Kiện hàng 1', 'Khối lượng', 'Dòng mẫu 1', 'Quá trình xử lý'])
    assert.ok(m.text.includes(words), words)
  assert.ok(!m.text.includes('Khối lạ') && !ids(m).includes('la'), 'an unknown type draws nothing')
  assert.equal(m.find((p) => p.onerror !== undefined), null)
  m.unmount()
})

test('each view shows the same cases and opens the one pressed', async () => {
  for (const view of ['list', 'table', 'board', 'calendar', 'gallery'] as const) for (const device of ['desktop', 'phone'] as const) {
    const acts: BlockAct[] = []
    const m = await mount(page([{ id: 'r', type: 'records', view, fields: FIELDS }]), { act: (a) => acts.push(a) }, { device })
    await m.settle()
    const row = m.find((p) => p['data-case'] === 'mau-1')
    assert.ok(row, view + ' ' + device)
    ;(row.props.onClick as () => void)()
    assert.deepEqual(acts, [{ kind: 'record', id: 'mau-1' }])
    m.unmount()
  }
})

test('rows that fail to load say so in their block, the page stays, and trying again fills it', async () => {
  let fail = true
  const good = sampleData(app(page([])))
  const m = await mount(page([{ id: 't', type: 'text', text: 'Vẫn còn đây' }, { id: 'r', type: 'records' }]), { records: async (q) => { if (fail) throw new Error('Mất kết nối'); return good.records(q) } })
  await m.settle()
  assert.ok(m.text.includes('Vẫn còn đây') && m.text.includes('Mất kết nối'))
  fail = false
  await m.press('Thử lại')
  assert.ok(!m.text.includes('Mất kết nối') && m.text.includes('Kiện hàng 1'))
  m.unmount()
})

test('an empty application offers the first case, and a cut list says it is cut', async () => {
  const none: RecordPage = { rows: [], total: 0, counts: {}, truncated: false }
  const m = await mount(page([{ id: 'r', type: 'records' }]), { records: async () => none })
  assert.ok(m.text.includes('Chưa có kiện hàng nào.') && m.text.includes('Thêm kiện'))
  m.unmount()
  const some = await sampleData(app(page([]))).records({})
  const cut = await mount(page([{ id: 'r', type: 'records' }]), { records: async () => ({ ...some, truncated: true }) })
  assert.ok(cut.text.includes('mới nhất'))
  cut.unmount()
})

test('while designing every block is marked and still, hidden ones stay in sight, and the overlay slot reaches nested blocks', async () => {
  const p = page([{ id: 'hop', type: 'section', children: [{ id: 'con', type: 'text', text: 'Con', hideOn: ['desktop'] }] }])
  const designing = await mount(p, {}, { designing: true })
  assert.deepEqual(ids(designing), ['hop', 'con'])
  assert.equal(designing.find((x) => x['data-block'] === 'con')!.props['data-off'], true)
  assert.ok(designing.find((x) => x.inert === true))
  designing.unmount()
  const live = await mount(p)
  assert.deepEqual(ids(live), ['hop'])
  live.unmount()
  const { renderSfc } = await import('../../../../dev/render-sfc.mts')
  const html = await renderSfc('features/workspace/PageView.vue', { page: p, app: app(p), data: sampleData(app(p)), device: 'desktop', designing: true },
    { block: (({ block }: { block: ResolvedBlock }) => h('i', 'khung-' + block.id)) as never })
  assert.ok(html.includes('khung-hop') && html.includes('khung-con'))
})

test('a condition follows the open case', async () => {
  const p = page([{ id: 'nang', type: 'text', text: 'Cần xe nâng', when: [{ field: 'kg', op: 'gt', value: 500 }] }])
  const base = sampleData(app(p)).record!
  const of = (kg: number) => mount(p, { record: { ...base, row: { ...base.row, values: { kg } } } })
  const heavy = await of(900), light = await of(10)
  assert.ok(heavy.text.includes('Cần xe nâng'))
  assert.ok(!ids(light).includes('nang'))
})

test('the summary says how many photos and which file there are, without asking for them', async () => {
  const fields = [['anh', 'photo'], ['ky', 'signature'], ['tep', 'file'], ['cho', 'location']].map(([id, type]) => ({ id: id!, name: id!, type: type!, required: false }))
  const p = page([{ id: 's', type: 'summary', fields }])
  const base = sampleData(app(p))
  assert.deepEqual(['anh', 'ky'].map((id) => typeof base.record!.row.values[id]), ['number', 'number'], 'a preview follows the server')
  const m = await mount(p, { record: { ...base.record!, row: { ...base.record!.row, values: { anh: 2, ky: 1, tep: 'bao-gia.pdf', cho: '{"lat":10.5,"lng":106.25}' } } } })
  for (const words of ['2 ảnh', 'Đã ký', 'bao-gia.pdf', '10.500000, 106.250000']) assert.ok(m.text.includes(words), words)
  assert.ok(!m.text.includes('Đang tải ảnh') && !m.text.includes('Chưa có ảnh'))
  m.unmount()
})

test('a chart and a sum ask the server to count, once each, and say when it could not count everything', async () => {
  const asked: unknown[] = []
  const good = sampleData(app(page([{ id: 'r', type: 'records', fields: FIELDS }])))
  const m = await mount(page([{ id: 'c', type: 'chart', scope: 'mine', measure: { by: 'month', sum: 'kg' } }, { id: 's', type: 'stats', stages: ['mot'], measure: { sum: 'kg' } }]),
    { records: async () => { throw new Error('không dùng danh sách để tính') }, measure: async (q) => { asked.push(JSON.parse(JSON.stringify(q))); return q.by ? { groups: [{ key: '2026-01', name: '01/2026', count: 900, sum: 81000 }], count: 900, sum: 81000, truncated: false } : { groups: [], count: 2000, sum: 123456, truncated: true } } })
  await m.settle()
  assert.deepEqual(asked, [{ by: 'month', sum: 'kg', scope: 'mine' }, { sum: 'kg', stages: ['mot'] }])
  for (const words of ['01/2026', '81.000', '123.456', 'chưa tính hết']) assert.ok(m.text.includes(words), words)
  m.unmount()
  // The Page Builder's preview counts its invented rows by the same rules.
  const groups = await good.measure({ by: 'stage' })
  assert.deepEqual([groups.count, groups.groups.reduce((n, g) => n + g.count, 0), groups.groups[0]!.key], [groups.count, groups.count, 'mot'])
  assert.equal((await good.measure({ sum: 'kg' })).sum, (await good.records({ limit: 200 })).rows.reduce((n, r) => n + Number(r.values.kg), 0))
})

test('when the server only read the newest cases, the list says older ones are missing, also after a search that found nothing', async () => {
  const good = sampleData(app(page([])))
  let none = false
  const m = await mount(page([{ id: 'r', type: 'records' }]), { records: async (q) => ({ ...await good.records(q), ...(none && { rows: [], total: 0 }), truncated: true }) })
  await m.settle()
  assert.ok(m.text.includes('chỉ gồm những kiện hàng mới nhất') && m.text.includes('Tìm hay lọc cũng không thấy'))
  assert.ok(!m.text.includes('để thấy phần còn lại'))
  none = true
  ;(m.find((p) => p['aria-label'] === 'Lọc theo bước')!.props.onClick as () => void)()
  await m.settle()
  // The first option is every step, the second is the step "mot".
  const step = m.find((p) => p.role === 'listbox')!.children.flatMap((n) => [n, ...n.children]).filter((n) => n.props.role === 'option')[1]!
  ;(step.props.onClick as () => void)()
  await m.settle()
  assert.ok(m.text.includes('Không có kiện hàng nào khớp') && m.text.includes('chỉ gồm những kiện hàng mới nhất'))
  m.unmount()
})

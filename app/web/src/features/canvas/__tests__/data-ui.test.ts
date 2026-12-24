// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement } from '../../../../dev/mount-sfc.mts'
import { CATALOG } from './test-catalog.ts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { ackKey } from '../model/fixes.ts'
import type { CanvasFinding, GraphOp, NodeKind } from '../model/types.ts'

const withBlock = (kind: NodeKind) => {
  let g = newGraph({ managers: [] })
  const { id, ops } = newBlockOps(g, kind, { x: 300, y: 0 })
  g = applyOps(g, ops)
  return { g, node: g.nodes.find((n) => n.id === id)! }
}
// A graph whose start form has the given fields, so their data reads by name.
const withFields = (kind: NodeKind, fields: { id: string; name: string; [k: string]: unknown }[]) => {
  const { g, node } = withBlock(kind)
  return { g: applyOps(g, [{ op: 'setProps', id: 'start', path: 'props.fields', value: fields.map((f) => ({ type: 'string', required: false, ...f })) }]), node }
}
const INSPECTOR = 'features/canvas/components/Inspector.vue'

test('Inspector Cần làm tab: fix and ack buttons emit, an acknowledged row is hidden, and the block\'s assistant notes show', async () => {
  const { g, node } = withBlock('approval')
  const fixes: GraphOp[][] = []
  const acks: string[] = []
  const warn: CanvasFinding = { severity: 'warning', code: 'not-found-unhandled', node: node.id, var: 'cb_found', message: 'Chưa xử lý' }
  const err = { severity: 'error', code: 'x', node: node.id, message: 'Hỏng', fix: { id: 'x', label: 'Sửa ngay', ops: [{ op: 'removeEdge', id: 'f1' }] } }
  const props = { spec: null, graph: g, node, catalog: CATALOG, findings: [err, warn], onFix: (o: GraphOp[]) => fixes.push(o), onAck: (k: string) => acks.push(k),
    assistantNotes: [{ node: node.id, code: 'unknown-code' }, { node: 'other', code: 'unknown-code' }] }
  const page = await mountSfc(INSPECTOR, props)
  assert.match(page.text, /Cần làm \(2\)/)
  assert.match(page.text, /Sửa ngay/)
  assert.match(page.text, /Trợ lý ghi chú/)
  await page.click('i-err-0-fix')
  await page.click('i-err-1-ack')
  assert.deepEqual(fixes, [[{ op: 'removeEdge', id: 'f1' }]])
  assert.deepEqual(acks, [ackKey(warn)])
  const hidden = await mountSfc(INSPECTOR, { ...props, acknowledged: new Set([ackKey(warn)]) })
  assert.match(hidden.text, /Cần làm \(1\)/)
  assert.ok(!hidden.el('i-err-1-ack'))
  assert.ok(!hidden.el('i-err-0-ack'))
})

test('Inspector Cần làm tab: a manager finding offers the person\'s group, and no button when they hold none', async () => {
  const { g, node } = withBlock('approval')
  const f = { severity: 'error', code: 'managers-empty', node: node.id, message: 'Chưa có nhóm' }
  const fixes: GraphOp[][] = []
  const page = await mountSfc(INSPECTOR, { spec: null, graph: g, node, catalog: CATALOG, findings: [f], userRoles: ['hanh-chinh'], onFix: (o: GraphOp[]) => fixes.push(o) })
  assert.match(page.text, /Giao cho nhóm của tôi/)
  await page.click('i-err-0-fix')
  assert.deepEqual(fixes, [[{ op: 'setProcess', path: 'process.managers', value: ['hanh-chinh'] }]])
  assert.equal((await mountSfc(INSPECTOR, { spec: null, graph: g, node, catalog: CATALOG, findings: [f] })).el('i-err-0-fix'), null)
})

test('Inspector Dữ liệu tab: chips emit pick-variable, and an approval lists what its reviewer will see', async () => {
  const { g, node } = withBlock('approval')
  const dataMap = { hs_ma: { producers: [node.id], users: [], personal: true }, title: { producers: [], users: [node.id], personal: false },
    hs_ten: { producers: ['start'], users: [], personal: false }, decision: { producers: ['start'], users: [], personal: false },
    initiator: { producers: ['start'], users: [node.id], personal: false } }
  const edge = { id: 'f9', source: 'start', port: 'out', target: node.id, label: '' }
  const picked: string[] = []
  const page = await mountSfc(INSPECTOR, { spec: null, graph: { ...g, edges: [edge], lookups: [{ order: 1, name: 'hs', view: 'ho_so', from: 'initiator' }] }, node, catalog: CATALOG, dataMap, onPickVariable: (n: string) => picked.push(n) })
  assert.match(page.text, /Bước này tạo ra:/)
  assert.match(page.text, /Bước này dùng:/)
  assert.ok(page.find((p) => p['data-icon'] === 'lock'), 'a personal value has its lock')
  await page.click('i-var-out-hs_ma')
  await page.click('i-var-in-title')
  assert.deepEqual(picked, ['hs_ma', 'title'])
  assert.match(page.text, /Hồ sơ nhân viên · Mã/)
  assert.match(page.text, /Tiêu đề/)
  assert.match(page.text, /sẽ thấyTiêu đềHồ sơ nhân viên · Họ tên/)
  assert.doesNotMatch(page.text, /decision|Kết quả duyệt/)
  assert.match(page.text, /Hệ thống tự ghi \(1\)/)
  assert.match(page.text, /Người gửi/)
  await page.click('i-var-in-initiator')
  assert.deepEqual(picked, ['hs_ma', 'title', 'initiator'])
  const end = withBlock('end')
  assert.doesNotMatch((await mountSfc(INSPECTOR, { spec: null, graph: end.g, node: end.node, catalog: CATALOG })).text, /sẽ thấy/)
})

test('DataPanel: search, pick and the producers and users of the picked variable', async () => {
  const { g, node } = withFields('approval', [{ id: 'alpha', name: 'Alpha' }, { id: 'beta', name: 'Beta' }])
  const dataMap = { alpha: { producers: ['start'], users: [node.id], personal: true }, beta: { producers: [], users: [], personal: false } }
  const events: unknown[] = []
  const page = await mountSfc('features/canvas/components/DataPanel.vue', { spec: null, graph: g, catalog: CATALOG, dataMap, variable: 'alpha',
    onPick: (n: string | null) => events.push(['pick', n]), onClose: () => events.push(['close']) })
  assert.match(page.text, /Bản đồ dữ liệu/)
  assert.match(page.text, /Tạo ra/)
  assert.match(page.text, /Dùng/)
  assert.ok(page.find((p) => p['data-icon'] === 'lock'), 'a personal value has its lock')
  const text = (n: MountedElement): string => n.text + n.children.map(text).join('')
  assert.match(text(page.need('d-detail')), new RegExp(`Dùng: ${node.name}`))
  assert.match(text(page.need('d-detail')), /Tạo ra: Người gửi nộp hồ sơ|Tạo ra: start/i)
  assert.match(text(page.need('d-var-0')), /Alpha/)
  assert.ok(!text(page.need('d-var-0')).includes('alpha'), 'no raw id second line')
  await page.input('d-search', 'bet')
  assert.ok(!page.el('d-var-1'))
  assert.match(text(page.need('d-var-0')), /Beta/)
  await page.input('d-search', '')
  await page.click('d-var-0')
  await page.click('d-var-1')
  await page.click('d-close')
  assert.deepEqual(events, [['pick', null], ['pick', 'beta'], ['close']])
})

test('DataPanel: system variables sit in their own group after the user ones, and search opens it', async () => {
  const { g, node } = withFields('approval', [{ id: 'alpha', name: 'Alpha' }, { id: 'beta', name: 'Beta' }])
  const dataMap = { decision: { producers: ['start'], users: [node.id], personal: false }, alpha: { producers: ['start'], users: [], personal: false } }
  const page = await mountSfc('features/canvas/components/DataPanel.vue', { spec: null, graph: g, catalog: CATALOG, dataMap, variable: null })
  const text = (n: MountedElement): string => n.text + n.children.map(text).join('')
  assert.match(text(page.need('d-var-0')), /Alpha/)
  assert.match(text(page.need('d-var-1')), /Kết quả duyệt/)
  assert.match(page.text, /Hệ thống tự ghi \(1\)/)
  assert.ok(!page.need('d-system').props?.open)
  await page.input('d-search', 'kết quả')
  assert.ok(!page.el('d-var-1'))
  assert.match(text(page.need('d-var-0')), /Kết quả duyệt/)
  assert.ok(page.need('d-system').props?.open)
  await page.input('d-search', '')
  assert.ok(!page.need('d-system').props?.open, 'clearing the search closes the group again')
})

test('FindingList: errors first, fix and ack emit, acknowledged rows are hidden, a path emits select-path', async () => {
  const warn: CanvasFinding = { severity: 'warning', code: 'not-found-unhandled', node: 'a', var: 'v_found', message: 'Cảnh báo', path: ['a', 'b'] }
  const err = { severity: 'error', code: 'managers-empty', message: 'Lỗi', fix: { id: 'f', label: 'Sửa', ops: [{ op: 'removeEdge', id: 'f1' }] } }
  const ev: unknown[] = []
  const props = { spec: null, findings: [warn, err], onPick: (f: CanvasFinding) => ev.push(['pick', f.message]), onFix: (o: GraphOp[]) => ev.push(['fix', o]), onAck: (k: string) => ev.push(['ack', k]),
    onSelectPath: (p: string[]) => ev.push(['path', p]), onClose: () => ev.push(['close']) }
  const page = await mountSfc('features/canvas/components/FindingList.vue', props)
  assert.match(page.need('c-finding-0').text + page.text, /Cần hoàn thiện/)
  assert.equal(page.need('c-list-close').props['aria-label'], 'Đóng danh sách')
  await page.click('c-finding-1')
  await page.click('c-finding-0-fix')
  assert.ok(!page.el('c-finding-1-ack'), 'collapsed warning hides Đã hiểu until expanded')
  await page.click('c-finding-1-toggle')
  await page.click('c-finding-1-ack')
  assert.deepEqual(ev, [['pick', 'Cảnh báo'], ['path', ['a', 'b']], ['fix', [{ op: 'removeEdge', id: 'f1' }]], ['ack', ackKey(warn)]])
  const hidden = await mountSfc('features/canvas/components/FindingList.vue', { ...props, acknowledged: new Set([ackKey(warn)]) })
  assert.ok(!hidden.el('c-finding-1'))
  assert.match((await mountSfc('features/canvas/components/FindingList.vue', { spec: null, findings: [] })).text, /Không còn việc nào/)
})

test('FindingList and Inspector: no path means pick only, and an error with an ack code gets no Đã hiểu', async () => {
  const ev: string[] = []
  const plain = { severity: 'warning', code: 'x', message: 'Không đường', node: 'a' }
  const err = { severity: 'error', code: 'not-found-unhandled', message: 'Lỗi thật', node: 'a' }
  const page = await mountSfc('features/canvas/components/FindingList.vue', { spec: null, findings: [plain, err], onPick: () => ev.push('pick'), onSelectPath: () => ev.push('path') })
  await page.click('c-finding-1')
  assert.deepEqual(ev, ['pick'])
  assert.ok(!page.el('c-finding-0-ack'))
  assert.ok(!page.el('c-finding-1-ack'))
}
)

// SPDX-License-Identifier: Apache-2.0
// The write block's panel (Liên thông, luồng ghi): which source, add or change a row, the key column and the form field that
// holds its value, then each column from a field or a fixed value. Every change leaves as one setProps op.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { writableSources, columnChoices, fieldChoices } from '../forms/write-options.ts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { pick, labels } from './pick.ts'
import type { CanvasGraph, CanvasNode, CanvasWriteProps, GraphOp, StartNode } from '../model/types.ts'

const CATALOG = { roles: [], templates: [], sources: [
  { view: 'ngoai_nha_cung_cap', nhan: 'Nhà cung cấp', ca_nhan: false, cot: { ten: { nhan: 'Tên nhà cung cấp', kieu: 'text', thu_tu: 2 }, ma_so_thue: { nhan: 'Mã số thuế', kieu: 'text', thu_tu: 1 } } },
  { view: 'trong', nhan: 'Không cột', ca_nhan: false, cot: {} },
] }
function setup(props?: CanvasWriteProps) {
  let g = newGraph({ managers: [] })
  g = applyOps(g, [{ op: 'setProps', id: 'start', path: 'props.fields', value: [...(g.nodes[0] as StartNode).props.fields,
    { id: 'mst', name: 'Mã số thuế', type: 'string', required: true }, { id: 'tep', name: 'Giấy phép', type: 'file', required: false }] }])
  const { id, ops } = newBlockOps(g, 'write', { x: 300, y: 0 })
  g = applyOps(g, ops)
  if (props) g = applyOps(g, [{ op: 'setProps', id, path: 'props', value: props }])
  return { graph: g, node: g.nodes.find((n) => n.id === id)! }
}
const mount = (s: { graph: CanvasGraph; node: CanvasNode }, sent: GraphOp[][]) => mountSfc('features/canvas/forms/WritePanel.vue', { ...s, catalog: CATALOG, onOps: (o: GraphOp[]) => sent.push(o) })
const SET: CanvasWriteProps = { view: 'ngoai_nha_cung_cap', op: 'them', key: { column: 'ma_so_thue', from: 'mst' }, fields: [{ column: 'ten', from: 'title', value: null }] }

test('only sources with columns can be written; the key and columns come from the source, the values from the form', () => {
  assert.deepEqual(writableSources(CATALOG), [{ value: 'ngoai_nha_cung_cap', label: 'Nhà cung cấp' }])
  assert.deepEqual(columnChoices(CATALOG, 'ngoai_nha_cung_cap'), [{ value: 'ma_so_thue', label: 'Mã số thuế' }, { value: 'ten', label: 'Tên nhà cung cấp' }])
  assert.deepEqual(columnChoices(CATALOG, 'mat'), [])
  assert.deepEqual(fieldChoices(setup().graph).map((f) => f.value), ['title', 'mst'], 'a file cannot be a value')
})

test('picking a source sets it and starts the key and columns over; the operation is one op', async () => {
  const sent: GraphOp[][] = []
  const page = await mount(setup(), sent)
  assert.deepEqual(await labels(page, 'i-wr-view'), ['Nhà cung cấp'])
  await pick(page, 'i-wr-view', 'Nhà cung cấp')
  assert.deepEqual(sent.at(-1), [{ op: 'setProps', id: 'write1', path: 'props', value: { view: 'ngoai_nha_cung_cap', op: 'them', key: { column: '', from: '' }, fields: [] } }])
  await page.click('i-wr-op-sua')
  assert.deepEqual(sent.at(-1), [{ op: 'setProps', id: 'write1', path: 'props.op', value: 'sua' }])
  assert.match(page.text, /PlacetFlow tạo phiếu thay đổi dữ liệu gửi phòng ban chủ nguồn; PlacetFlow không tự ghi\./)
})

test('the key is a column of the source and a form field; each column maps from a field or a fixed value, up to 20', async () => {
  const sent: GraphOp[][] = []
  const page = await mount(setup(SET), sent)
  assert.deepEqual(await labels(page, 'i-wr-key-col'), ['Mã số thuế', 'Tên nhà cung cấp'])
  assert.deepEqual(await labels(page, 'i-wr-key-from'), ['Tiêu đề', 'Mã số thuế'])
  assert.deepEqual(await labels(page, 'i-wr0-col'), ['Tên nhà cung cấp'], 'the key column is not written twice')
  await pick(page, 'i-wr-key-from', 'Tiêu đề')
  assert.deepEqual(sent.at(-1), [{ op: 'setProps', id: 'write1', path: 'props.key', value: { column: 'ma_so_thue', from: 'title' } }])
  await page.click('i-wr-add')
  assert.deepEqual((sent.at(-1)![0] as { value: unknown }).value, [...SET.fields, { column: '', from: null, value: null }])
  await pick(page, 'i-wr0-mode', 'Giá trị cố định')
  assert.deepEqual((sent.at(-1)![0] as { value: unknown }).value, [{ column: 'ten', from: null, value: '' }])
  await page.click('i-wr0-del')
  assert.deepEqual(sent.at(-1)![0], { op: 'setProps', id: 'write1', path: 'props.fields', value: [] })
  const fixed = await mount(setup({ ...SET, fields: [{ column: 'ten', from: null, value: 'Mới' }] }), sent)
  assert.equal(fixed.need('i-wr0-value').props.maxlength, '200')
  await fixed.change('i-wr0-value', 'Đang giao dịch')
  assert.deepEqual((sent.at(-1)![0] as { value: unknown }).value, [{ column: 'ten', from: null, value: 'Đang giao dịch' }])
  const full = await mount(setup({ ...SET, fields: Array.from({ length: 20 }, () => ({ column: '', from: null, value: null })) }), sent)
  assert.ok(full.need('i-wr-add').props.disabled)
})

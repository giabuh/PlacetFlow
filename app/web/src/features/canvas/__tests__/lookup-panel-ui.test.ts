// SPDX-License-Identifier: Apache-2.0
// The lookup block's inspector: a read-only summary and a button; the editable list lives in a dialog that only the button opens.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { CATALOG } from './test-catalog.ts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { pick, labels } from './pick.ts'
import type { CanvasGraph, CanvasLookup, CanvasNode, GraphOp } from '../model/types.ts'

const INSPECTOR = 'features/canvas/components/Inspector.vue'
const LK = { order: 1, name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }
const DM = { order: 2, name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' }
function withLookups(lookups: CanvasLookup[]) {
  let g = applyOps(newGraph({ managers: [] }), [{ op: 'setProcess', path: 'lookups', value: lookups }])
  const { id, ops } = newBlockOps(g, 'lookup', { x: 300, y: 0 })
  g = applyOps(g, ops)
  return { g, node: g.nodes.find((n) => n.id === id)! }
}
const mount = ({ g, node }: { g: CanvasGraph; node: CanvasNode }, extra: Record<string, unknown> = {}) => mountSfc(INSPECTOR, { spec: null, graph: g, node, catalog: CATALOG, ...extra })

test('the lookup inspector shows a read-only summary and the open button, with no selects', async () => {
  const page = await mount(withLookups([LK, DM]))
  assert.match(page.text, /Mọi nguồn được đọc ở khối Tra dữ liệu đầu tiên\./)
  assert.match(page.text, /Muốn thêm nguồn của riêng .* thì làm theo /)
  assert.match(page.need('i-lks-0-from').text, /^Tra theo: Người gửi$/)
  assert.match(page.need('i-lks-0-col').text, /^Dò cột: Mã$/)
  assert.ok(page.text.includes('NGUỒN'), 'the sources are a facts row')
  assert.ok(!page.text.includes('Sau bước này có thêm') && !page.el('i-lks-0-adds'), 'not repeated in the source rows')
  assert.ok(page.el('i-lks-1-from'))
  assert.ok(page.el('i-open-lookups'))
  assert.match(page.text, /⚙ Thiết lập/)
  for (const id of ['i-lk0-view', 'i-lk0-from', 'i-lk-add', 'i-lk0-del']) assert.equal(page.el(id), null, id)
  assert.equal(page.el('i-lk-none'), null)
})

test('with no lookups the summary says so', async () => {
  const page = await mount(withLookups([]))
  assert.equal(page.need('i-lk-none').text.trim(), 'Chưa chọn nguồn dữ liệu')
  assert.ok(page.el('i-open-lookups'))
})

test('a stale "Tra theo" reads with the not-usable wording', async () => {
  const page = await mount(withLookups([{ ...LK, from: 'gone' }, { ...DM, from: 'hs_ten' }]))
  assert.match(page.need('i-lks-0-from').text, /^Tra theo: Dữ liệu cũ \(không còn dùng được\)$/)
  assert.match(page.need('i-lks-1-from').text, /\(không còn dùng được\)$/)
})

test('selecting the block does not open the dialog; the button does, with the editable controls and key filtering', async () => {
  const lists: GraphOp[][] = []
  const page = await mount(withLookups([LK, DM]), { onOps: (o: GraphOp[]) => lists.push(o) })
  assert.equal(page.el('i-lk0-view'), null)
  assert.ok(!page.text.includes('Nguồn dữ liệu'))
  await page.click('i-open-lookups')
  assert.match(page.text, /Nguồn dữ liệu/)
  for (const id of ['i-lk0-view', 'i-lk0-from', 'i-lk0-col', 'i-lk-0-adds', 'i-lk0-del', 'i-lk-add']) assert.ok(page.el(id), id)
  // Key-match filtering still holds: the unit-keyed ledger is offered no employee column.
  assert.deepEqual(await labels(page, 'i-lk1-from'), ['Người gửi', 'Tiêu đề'])
  // Edits go out live as ops.
  await pick(page, 'i-lk-add', 'Định mức')
  assert.equal(lists.length, 1)
  assert.equal((lists[0][0] as { path: string }).path, 'lookups')
  assert.equal((lists[0][0] as { value: unknown[] }).value.length, 3)
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { CATALOG } from './test-catalog.ts'
import { newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import type { CanvasGraph, GraphOp } from '../model/types.ts'
import { batCongKhai, datCongKhai, datLuuTru } from '../model/cong-khai.ts'

const mount = (graph: CanvasGraph, extra: Record<string, unknown> = {}) => { const lists: GraphOp[][] = []; return mountSfc('features/canvas/components/ProcessInfoDialog.vue', { spec: null, inline: true, open: true, graph, catalog: CATALOG, onOps: (o: GraphOp[]) => { assert.deepEqual(checkGraphShape(applyOps(graph, o)).findings, []); lists.push(o) }, ...extra }).then((page) => ({ page, lists })) }
// The combobox lists on focus; an option is a click on its row.
const pick = async (page: MountedPage, prefix: string, ma: string) => { (page.need(`${prefix}-q`).props.onFocus as () => void)(); await page.settle(); await page.click(`${prefix}-o-${ma}`) }
const set = (path: string, value: unknown) => [{ op: 'setProcess', path: `process.${path}`, value }]

test('each field emits setProcess on change', async () => {
  const { page, lists } = await mount(newGraph({ managers: ['hanh-chinh'] }))
  await page.change('p-name', 'Nghỉ phép')
  await page.change('p-desc', 'Mô\ntả')
  await page.change('p-dept', 'Kế toán')
  await pick(page, 'p-mgr', 'ban-giam-doc')
  assert.deepEqual(lists, [set('name', 'Nghỉ phép'), set('description', 'Mô tả'), set('department', 'Kế toán'), set('managers', ['hanh-chinh', 'ban-giam-doc'])])
  assert.equal(page.need('p-desc').props.maxlength, '300')
  assert.equal(page.need('p-dept').props.maxlength, '80')
  assert.ok(!page.el('p-mgr-o-quan-tri-quy-trinh'), 'the admin role is not offered')
  assert.ok(page.el('p-mgr-o-ban-giam-doc'))
})

test('Ai được gửi: everyone is null, the groups option shows a pick list', async () => {
  const g = newGraph({ managers: [] })
  const { page, lists } = await mount(g)
  assert.ok(!page.el('p-st-q'))
  await page.click('p-starters-some')
  assert.deepEqual(lists, [set('starters', [])])
  const some = await mount({ ...g, process: { ...g.process, starters: ['hanh-chinh'] } })
  assert.equal(some.page.need('p-st-q').props['aria-expanded'], 'false')
  assert.match(some.page.text, /1 \/ \d+ nhóm/, 'one chip chosen')
  assert.ok(some.page.find((p) => p['aria-label'] === 'Bỏ Hành chính'), 'hanh-chinh shows as a chip')
  await pick(some.page, 'p-st', 'ban-giam-doc')
  assert.deepEqual(some.lists, [set('starters', ['hanh-chinh', 'ban-giam-doc'])])
  await some.page.click('p-starters-all')
  assert.deepEqual(some.lists.at(-1), set('starters', null))
})

test('the name on the server is shown only when it differs', async () => {
  const g = newGraph({ managers: [] })
  assert.match((await mount(g, { serverName: 'Tên cũ' })).page.text, /Tên trên máy chủ: Tên cũ/)
  assert.doesNotMatch((await mount(g, { serverName: '' })).page.text, /Tên trên máy chủ/)
})

test('"Công khai": off by default; on, it shows the code, the two addresses and the settings with defaults', async () => {
  const g = newGraph({ managers: [] })
  g.process.name = 'Đăng ký hộ tịch'
  const off = await mount(g)
  assert.ok(!off.page.el('p-ck-ma'))
  await off.page.check('p-cong-khai')
  assert.deepEqual(off.lists, [batCongKhai(g)])
  const on = applyOps(g, batCongKhai(g))
  const { page, lists } = await mount(on)
  assert.equal(page.need('p-ck-ma').props.value, 'dang-ky-ho-tich')
  assert.match(page.text, /\/dich-vu\/dang-ky-ho-tich/)
  assert.match(page.text, /\/man-hinh\?dv=dang-ky-ho-tich/)
  assert.equal(page.need('p-starters-all').props.disabled, true, 'a public service names its on-site groups')
  await page.change('p-ck-ma', 'Hộ tịch')
  await page.change('p-ck-tien-to', 'b')
  await page.change('p-ck-tran', '50')
  await page.change('p-ck-xen-ke', '99')
  await page.click('p-ck-gio-mo')
  await page.settle()
  ;(page.find((p) => p.role === 'listbox')!.children.find((o) => o.text.trim() === '08:00' || o.children.some((c) => c.text.trim() === '08:00'))!.props.onClick as () => void)()
  assert.deepEqual(lists, [datCongKhai(on, { ma: 'ho-tich' }), datCongKhai(on, { tienTo: 'B' }), datCongKhai(on, { tranTuXa: 50 }), datCongKhai(on, { xenKe: 10 }), datCongKhai(on, { gioMo: '08:00' })])
})

test('retention: a tick, then the number of days', async () => {
  const g = newGraph({ managers: [] })
  const a = await mount(g)
  assert.ok(!a.page.el('p-luu-tru-ngay'))
  await a.page.check('p-luu-tru')
  assert.deepEqual(a.lists, [datLuuTru(g, 30)])
  const co = applyOps(g, datLuuTru(g, 30))
  const b = await mount(co)
  await b.page.change('p-luu-tru-ngay', '90')
  assert.deepEqual(b.lists, [datLuuTru(co, 90)])
})

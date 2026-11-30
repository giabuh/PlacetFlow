// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { CATALOG } from './test-catalog.ts'
import { newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import type { CanvasGraph, GraphOp } from '../model/types.ts'

const mount = (graph: CanvasGraph, extra: Record<string, unknown> = {}) => { const lists: GraphOp[][] = []; return mountSfc('features/canvas/components/ProcessInfoDialog.vue', { spec: null, inline: true, open: true, graph, catalog: CATALOG, onOps: (o: GraphOp[]) => { assert.deepEqual(checkGraphShape(applyOps(graph, o)).findings, []); lists.push(o) }, ...extra }).then((page) => ({ page, lists })) }
const set = (path: string, value: unknown) => [{ op: 'setProcess', path: `process.${path}`, value }]

test('each field emits setProcess on change', async () => {
  const { page, lists } = await mount(newGraph({ managers: ['hanh-chinh'] }))
  await page.change('p-name', 'Nghỉ phép')
  await page.change('p-desc', 'Mô\ntả')
  await page.change('p-dept', 'Kế toán')
  await page.check('p-mgr-ban-giam-doc')
  assert.deepEqual(lists, [set('name', 'Nghỉ phép'), set('description', 'Mô tả'), set('department', 'Kế toán'), set('managers', ['hanh-chinh', 'ban-giam-doc'])])
  assert.equal(page.need('p-desc').props.maxlength, '300')
  assert.equal(page.need('p-dept').props.maxlength, '80')
  assert.ok(!page.el('p-mgr-quan-tri-quy-trinh'))
})

test('Ai được gửi: everyone is null, the groups option shows a pick list', async () => {
  const g = newGraph({ managers: [] })
  const { page, lists } = await mount(g)
  assert.ok(!page.el('p-st-hanh-chinh'))
  await page.check('p-starters-some')
  assert.deepEqual(lists, [set('starters', [])])
  const some = await mount({ ...g, process: { ...g.process, starters: ['hanh-chinh'] } })
  assert.equal(some.page.need('p-st-hanh-chinh').checked, true)
  await some.page.check('p-st-ban-giam-doc')
  assert.deepEqual(some.lists, [set('starters', ['hanh-chinh', 'ban-giam-doc'])])
  await some.page.check('p-starters-all')
  assert.deepEqual(some.lists.at(-1), set('starters', null))
})

test('the name on the server is shown only when it differs', async () => {
  const g = newGraph({ managers: [] })
  assert.match((await mount(g, { serverName: 'Tên cũ' })).page.text, /Tên trên máy chủ: Tên cũ/)
  assert.doesNotMatch((await mount(g, { serverName: '' })).page.text, /Tên trên máy chủ/)
})

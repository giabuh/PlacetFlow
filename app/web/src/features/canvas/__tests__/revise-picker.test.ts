// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { addFieldOps } from '../model/form-fields.ts'
import { applyOps } from '../model/ops.ts'
import type { CanvasFieldType, CanvasGraph, GraphOp, StartNode } from '../model/types.ts'

function setup() {
  let g = newGraph({ managers: [] })
  for (const type of ['string', 'file'] as CanvasFieldType[]) g = applyOps(g, addFieldOps(g, g.nodes[0] as StartNode, type))
  const { id, ops } = newBlockOps(g, 'revise', { x: 300, y: 0 })
  return { g: applyOps(g, ops), id }
}
async function mount(g: CanvasGraph, id: string) {
  const lists: GraphOp[][] = []
  const page = await mountSfc('features/canvas/components/Inspector.vue', { spec: null, graph: g, node: g.nodes.find((n) => n.id === id), onOps: (o: GraphOp[]) => lists.push(o) })
  return { page, lists }
}

test('a file field is shown and toggleable; a chosen field shows the ring and chip', async () => {
  const { g, id } = setup()
  const chosen = applyOps(g, [{ op: 'setProps', id, path: 'props.fields', value: [{ id: 'attachment', name: 'Tệp đính kèm', type: 'file', required: false }] }])
  const { page, lists } = await mount(chosen, id)
  await page.click('i-open-revise')
  assert.equal(page.need('rp-attachment').props['aria-pressed'], true)
  assert.match(String(page.need('rp-attachment').props.class), /ring-2/)
  assert.ok(page.need('rp-chip-attachment'))
  await page.click('rp-attachment')
  assert.deepEqual((lists[0][0] as { value: unknown }).value, [])
})

test('opening the picker focuses the first field wrapper, not the inert input', async () => {
  const { g, id } = setup()
  const { page } = await mount(g, id)
  await page.click('i-open-revise')
  await page.settle()
  assert.equal(page.focused, 'rp-title')
})

test('a block with an empty name still gets a dialog title', async () => {
  const { g, id } = setup()
  const { page } = await mount(applyOps(g, [{ op: 'setProps', id, path: 'name', value: '' }]), id)
  await page.click('i-open-revise')
  assert.ok(page.text.includes('Trả lại người gửi sửa'))
})

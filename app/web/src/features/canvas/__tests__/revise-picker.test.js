// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mjs'
import { newBlockOps, newGraph } from '../model/blocks.js'
import { addFieldOps } from '../model/form-fields.js'
import { applyOps } from '../model/ops.js'

function setup() {
  let g = newGraph({ managers: [] })
  for (const type of ['string', 'file']) g = applyOps(g, addFieldOps(g, g.nodes[0], type))
  const { id, ops } = newBlockOps(g, 'revise', { x: 300, y: 0 })
  return { g: applyOps(g, ops), id }
}
async function mount(g, id) {
  const lists = []
  const page = await mountSfc('features/canvas/forms/ReviseForm.vue', { spec: null, graph: g, node: g.nodes.find((n) => n.id === id), onOps: (o) => lists.push(o) })
  return { page, lists }
}

test('the picker is closed until the button opens it; its fields toggle like the checkboxes', async () => {
  const { g, id } = setup()
  const { page, lists } = await mount(g, id)
  assert.equal(page.el('rp-muc1'), null)
  await page.click('i-rf-pick')
  assert.equal(page.need('rp-muc1').props['aria-pressed'], false)
  await page.click('rp-muc1')
  await page.check('i-rf-muc1')
  assert.deepEqual(lists[0], lists[1])
  assert.deepEqual(lists[0][0].value.map((f) => f.id), ['muc1'])
})

test('a file field is shown and toggleable; a chosen field shows the ring and chip', async () => {
  const { g, id } = setup()
  const chosen = applyOps(g, [{ op: 'setProps', id, path: 'props.fields', value: [{ id: 'attachment', name: 'Tệp đính kèm', type: 'file', required: false }] }])
  const { page, lists } = await mount(chosen, id)
  await page.click('i-rf-pick')
  assert.equal(page.need('rp-attachment').props['aria-pressed'], true)
  assert.match(String(page.need('rp-attachment').props.class), /ring-2/)
  assert.ok(page.need('rp-chip-attachment'))
  await page.click('rp-attachment')
  assert.deepEqual(lists[0][0].value, [])
})

test('opening the picker focuses the first field wrapper, not the inert input', async () => {
  const { g, id } = setup()
  const { page } = await mount(g, id)
  await page.click('i-rf-pick')
  await page.settle()
  assert.equal(page.focused, 'rp-title')
})

test('a block with an empty name still gets a dialog title', async () => {
  const { g, id } = setup()
  const { page } = await mount(applyOps(g, [{ op: 'setProps', id, path: 'name', value: '' }]), id)
  await page.click('i-rf-pick')
  assert.ok(page.text.includes('Trả lại người gửi sửa'))
})

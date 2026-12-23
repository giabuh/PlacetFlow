// SPDX-License-Identifier: Apache-2.0
// Shared page layouts inside the page builder: from a file to one undoable edit, and from a page to a file.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mountSfc, type MountedElement, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { board } from '../../../../../server/studio/fixtures/layout.ts'
import { instantiate } from '../../../../../server/studio/solution.ts'
import { templates } from '../../../../../server/studio/templates.ts'
import { defaultWorkspace, isWorkspace, type Workspace } from '../../../../../server/studio/workspace.ts'

async function open(template = 'nhap-kho', more: object = {}) {
  const m = templates.find((x) => x.id === template)!
  const log: Workspace[] = []
  const ui = await mountSfc('features/page-builder/__tests__/Host.vue', { start: defaultWorkspace(), graph: instantiate(m, 'a', 'b', m.steps.map(() => 'c')), log, ...more })
  await ui.settle()
  return { ui, log }
}
const disabled = (el: MountedElement) => el.props.disabled === true || el.props.disabled === ''
const confirm = (ui: MountedPage) => ui.find((p) => p.type === 'submit' && 'data-confirm' in p)!
// The page list has a button with the same label, so the dialog is confirmed through its own form.
async function submit(ui: MountedPage) {
  let form = confirm(ui)
  assert.ok(!disabled(form))
  while (form.tag !== 'form') form = form.parent!
  ;(form.props.onSubmit as (e: unknown) => void)({ preventDefault() {} })
  await ui.settle()
}
async function give(ui: MountedPage, v: unknown) {
  const b = new TextEncoder().encode(typeof v === 'string' ? v : JSON.stringify(v))
  ;(ui.need('pb-layout-file').props.onChange as (e: unknown) => void)({ target: { files: [{ name: 'resource.json', size: b.length, arrayBuffer: async () => b.slice().buffer }], value: 'x' } })
  await new Promise((r) => setTimeout(r, 20))
  await ui.settle()
}

test('a layout is reviewed, matched and added as one edit; the new page opens', async () => {
  const { ui, log } = await open()
  await ui.click('pb-use-layout')
  assert.ok(disabled(confirm(ui)))
  await give(ui, board)
  assert.match(ui.text, /Bảng theo dõi/)
  assert.match(ui.text, /Chọn sổ dữ liệu cho khối này/)
  assert.equal(log.length, 0)
  await submit(ui)
  assert.equal(log.length, 1)
  assert.ok(isWorkspace(log[0]))
  assert.deepEqual([log[0].pages[0].title, log[0].pages[0].blocks.map((b) => b.type)], ['Bảng theo dõi', board.blocks.map((b) => b.type)])
  assert.equal(ui.el('pb-layout-file'), null)
  assert.equal(ui.need('pb-page-page').props['aria-current'], 'page')
})

test('fields this workflow lacks are named and dropped with a warning', async () => {
  const { ui, log } = await open('tuyen-dung')
  await ui.click('pb-use-layout')
  await give(ui, board)
  assert.match(ui.text, /3 mục chưa ghép sẽ được bỏ/)
  await submit(ui)
  assert.equal(log[0].pages[0].blocks.length, board.blocks.length)
  assert.doesNotMatch(JSON.stringify(log[0].pages), /quantity|sku|"bin"/)
})

test('a field the layout hides or renames says so before it is added', async () => {
  const { ui } = await open()
  await ui.click('pb-use-layout')
  await give(ui, { ...board, blocks: [
    { id: 'a', type: 'records', title: 'Bảng A', fields: { hide: ['sku'], labels: { title: 'Tên khác' } } },
    { id: 'b', type: 'records', title: 'Bảng B', fields: { order: ['sku', 'title'], labels: { title: 'Lô' } } }] })
  assert.match(ui.text, /Mẫu ẩn mục này ở: [^.]*Bảng A”\./)
  assert.doesNotMatch(ui.text, /Mẫu ẩn mục này ở: [^.]*Bảng B/)
  assert.match(ui.text, /Mẫu đổi tên mục này thành “Tên khác” ở: [^.]*Bảng A”\./)
  assert.match(ui.text, /Mẫu đổi tên mục này thành “Lô” ở: [^.]*Bảng B”\./)
})

test('a bad file keeps the dialog open with its reason, and a good one after it works', async () => {
  const { ui, log } = await open()
  await ui.click('pb-use-layout')
  await give(ui, { ...board, format: 'placetflow-resource/9' })
  assert.match(ui.text, /mới hơn/)
  assert.ok(disabled(confirm(ui)))
  await give(ui, { ...board, blocks: [{ id: 't', type: 'text', text: '<img src=x onerror=alert(1)>' }] })
  assert.doesNotMatch(ui.text, /mới hơn/)
  assert.match(ui.text, /<img src=x onerror=alert\(1\)>/)
  await ui.press('Hủy')
  assert.deepEqual([log.length, ui.el('pb-layout-file')], [0, null])
})

test('the page settings offer the page as a layout and check it before the download', async () => {
  const { ui, log } = await open()
  await ui.click('pb-share')
  assert.ok(!disabled(confirm(ui)))
  await ui.press('Hủy')
  await ui.click('pb-page-create')
  await ui.click('pb-share')
  assert.match(ui.text, /không có khối nào chia sẻ được/)
  assert.ok(disabled(confirm(ui)))
  assert.equal(log.length, 0)
})

test('whoever may only look is not offered either', async () => {
  const { ui } = await open('nhap-kho', { readonly: true })
  assert.deepEqual([ui.el('pb-use-layout'), ui.el('pb-share')], [null, null])
})

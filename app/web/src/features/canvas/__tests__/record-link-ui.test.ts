// SPDX-License-Identifier: Apache-2.0
// The register link as an administrator sets it: no register, one, many, and every way it can need attention.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { applicationTemplates } from '../../../../../server/studio/templates.ts'
import type { RecordLink, Workspace } from '../../../../../server/studio/workspace.ts'
import { graphFromTemplate } from '../model/app-workspace.ts'
import type { LinkBook } from '../model/record-link.ts'

const id = (n: number) => String(n).padStart(8, '0') + '-0000-4000-8000-000000000000'
const book = (n: number, more: Partial<LinkBook> = {}): LinkBook => ({ id: id(n), name: 'Sổ ' + n, parent: null, manage: true,
  fields: [{ name: 'Tên', type: 'text', required: true }, { name: 'Tồn', type: 'number', required: false }], ...more })
async function open(books: LinkBook[], { record, registers = record ? [record.register] : [], ...rest }: { record?: RecordLink; registers?: string[]; error?: string; loading?: boolean; readonly?: boolean } = {}) {
  const graph = graphFromTemplate(applicationTemplates.find((m) => m.id === 'nhap-kho')!, 'quan-ly', 'nhan-vien', ['kho', 'kho'])
  const start = graph.nodes.find((n) => n.kind === 'start')!
  start.props.fields = [{ id: 'title', name: 'Tên lô', type: 'string', required: true }, { id: 'sku', name: 'Mã hàng', type: 'string', required: true },
    { id: 'quantity', name: 'Số lượng', type: 'long', required: true }] as typeof start.props.fields
  Object.assign(graph.process.workspace!, { pages: [], registers, ...(record && { record }) })
  const log: (Workspace | undefined)[] = []
  const ui = await mountSfc('features/canvas/__tests__/RecordLinkHost.vue', { graph, books, log, ...rest })
  return { ui, log }
}
const disabled = (el: MountedElement) => el.props.disabled === true || el.props.disabled === ''
async function choose(ui: MountedPage, control: string, label: string) {
  await ui.click(control)
  const all = (n: MountedElement): MountedElement[] => [n, ...n.children.flatMap(all)]
  const words = (n: MountedElement): string => all(n).map((x) => x.text).join('')
  const option = all(ui.find((p) => p.role === 'listbox')!).find((n) => n.props.role === 'option' && words(n).trim() === label)
  assert.ok(option, label)
  ;(option.props.onClick as () => void)()
  await ui.settle()
}

test('without a register it says how to make one', async () => {
  const { ui } = await open([])
  assert.match(ui.text, /Chưa có sổ dữ liệu nào/)
  assert.equal(ui.need('record-new').props.href, '#/so-du-lieu')
  assert.equal(ui.el('record-pick'), null)
})

test('choosing a register stores nothing until the code is chosen, then each control is one edit', async () => {
  const { ui, log } = await open([book(1)])
  await ui.click('record-pick')
  assert.equal(ui.el('record-search'), null)
  await ui.click('record-book-' + id(1))
  assert.equal(log.length, 0)
  assert.match(ui.text, /Chưa lưu/)
  await choose(ui, 'record-code', 'Mã hàng')
  assert.deepEqual(log.at(-1)!.record, { register: id(1), code: 'sku', columns: {} })
  assert.match(ui.text, /Cột này bắt buộc\. Chọn mục để điền vào\./)
  assert.match(ui.text, /Gửi lại cùng mã không tạo dòng thứ hai/)
  await choose(ui, 'record-column-0', 'Tên lô')
  await choose(ui, 'record-column-1', 'Số lượng')
  assert.deepEqual(log.at(-1)!.record!.columns, { 0: 'title', 1: 'quantity' })
  assert.doesNotMatch(ui.text, /Cột này bắt buộc\. Chọn/)
  await choose(ui, 'record-column-1', 'Không ghi')
  assert.deepEqual(log.at(-1)!.record!.columns, { 0: 'title' })
  await ui.click('record-remove')
  assert.deepEqual([log.length, log.at(-1)!.record, log.at(-1)!.registers], [5, undefined, []])
  ui.need('record-pick')
})

test('many registers can be searched without accents; one that cannot be used says why', async () => {
  const { ui } = await open([...Array.from({ length: 48 }, (_, i) => book(i + 1)), book(49, { name: 'Đơn vị con', parent: id(1) }), book(50, { name: 'Sổ của người khác', manage: false })])
  await ui.click('record-pick')
  await ui.input('record-search', 'don vi')
  assert.ok(disabled(ui.need('record-book-' + id(49))))
  assert.match(ui.text, /cần mã liên kết/)
  assert.equal(ui.el('record-book-' + id(1)), null)
  await ui.input('record-search', 'nguoi khac')
  assert.ok(disabled(ui.need('record-book-' + id(50))))
  assert.match(ui.text, /không quản lý/)
  await ui.input('record-search', 'xyz')
  assert.match(ui.text, /Không có sổ nào khớp/)
})

test('a link that is already there: gone register, another owner, failed list and view only', async () => {
  const record = { register: id(1), code: 'sku', columns: { 0: 'title' } }
  const gone = await open([], { record })
  assert.match(gone.ui.text, /không còn hoặc bạn không mở được/)
  await gone.ui.click('record-remove')
  assert.equal(gone.log.at(-1)!.record, undefined)
  const shared = await open([book(1, { manage: false })], { record })
  assert.match(shared.ui.text, /Chủ sổ/)
  assert.doesNotMatch(shared.ui.text, /không còn/)
  const failed = await open([], { record, error: 'Mất kết nối' })
  assert.match(failed.ui.text, /Mất kết nối.*vẫn được giữ/)
  assert.doesNotMatch(failed.ui.text, /không còn/)
  const viewed = await open([book(1)], { record, readonly: true })
  assert.equal(viewed.ui.el('record-remove'), null)
  assert.ok(disabled(viewed.ui.need('record-code')))
})

test('picking the register already linked changes nothing', async () => {
  const record: RecordLink = { register: id(1), code: 'sku', columns: { 1: 'quantity' } }
  const { ui, log } = await open([book(1), book(2)], { record })
  await ui.click('record-pick')
  await ui.click('record-book-' + id(1))
  assert.deepEqual(log, [])
  ui.need('record-pick')
})

test('ten registers linked already leaves no room for another', async () => {
  const ten = Array.from({ length: 10 }, (_, i) => id(i + 1))
  const { ui, log } = await open([...ten.map((_, i) => book(i + 1)), book(11)], { registers: ten })
  await ui.click('record-pick')
  assert.ok(disabled(ui.need('record-book-' + id(11))))
  assert.match(ui.text, /đã liên kết 10 sổ/)
  await ui.click('record-book-' + id(2))
  await choose(ui, 'record-code', 'Mã hàng')
  assert.equal(log.at(-1)!.registers.length, 10)
})

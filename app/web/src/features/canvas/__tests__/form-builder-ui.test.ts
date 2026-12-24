// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { addFieldOps } from '../model/form-fields.ts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import { labels, pick } from './pick.ts'
import { datCaNhan } from '../model/cong-khai.ts'
import type { CanvasField, CanvasFieldType, CanvasGraph, GraphOp, StartNode } from '../model/types.ts'

const graphWith = (...types: CanvasFieldType[]) => {
  let g = newGraph({ managers: [] })
  for (const t of types) g = applyOps(g, addFieldOps(g, g.nodes[0] as StartNode, t))
  return g
}
async function mount(g: CanvasGraph, extra: Record<string, unknown> = {}) {
  const lists: GraphOp[][] = []
  const closes: number[] = []
  // mountSfc stubs document.addEventListener; this keeps the Esc handler UiDialog registers so a test can press the key.
  const keys: ((e: unknown) => void)[] = []
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'document')
  let doc: { addEventListener: (type: string, fn: (e: unknown) => void) => void }
  Object.defineProperty(globalThis, 'document', { configurable: true, get: () => doc, set: (v) => { doc = v; v.addEventListener = (type: string, fn: (e: unknown) => void) => type === 'keydown' && keys.push(fn) } })
  const page = await mountSfc('features/canvas/components/FormBuilder.vue', { spec: null, open: true, graph: g, node: g.nodes[0], onOps: (o: GraphOp[]) => lists.push(o), onClose: () => closes.push(1), ...extra })
  if (desc) Object.defineProperty(globalThis, 'document', desc)
  return { page, lists, closes, keys }
}
const region = (page: MountedPage, label: string) => page.find((p) => p['aria-label'] === label)

test('the dialog has three labelled regions and a click path for every field kind', async () => {
  const { page, lists } = await mount(graphWith())
  for (const label of ['Loại ô', 'Xem trước', 'Cài đặt ô']) assert.ok(region(page, label), label)
  assert.match(page.text, /Biểu mẫu người gửi/)
  for (const [id, label] of [['string', 'Chữ'], ['long', 'Số'], ['enum', 'Chọn một'], ['file', 'Tệp']]) assert.equal(page.need(`fb-add-${id}`).props['aria-label'], `Thêm ô ${label}`)
  await page.click('fb-add-string')
  assert.equal((lists[0][0] as { path: string }).path, 'props.fields')
  assert.deepEqual((lists[0][0] as { value: CanvasField[] }).value.map((f) => f.name), ['Tiêu đề', 'Mục chữ 1'])
})

test('the preview shows each field through the real form, and clicking one selects it for the settings column', async () => {
  const g = graphWith('string', 'long')
  const { page } = await mount(g)
  assert.match(page.text, /Mục chữ 1/)
  assert.equal(page.need('fb-name').value ?? page.need('fb-name').props.value, 'Tiêu đề');
  (page.need('fp-muc1').props.onClick as () => void)()
  await page.settle()
  assert.equal(page.need('fb-name').props.value, 'Mục chữ 1')
})

test('the title cannot be deleted or made optional; another field can be moved with the buttons and removed', async () => {
  const g = graphWith('string')
  const { page, lists } = await mount(g)
  assert.equal(page.el('fb-del'), null)
  assert.equal(page.need('fb-required').props.disabled, true)
  assert.equal(page.need('fb-up').props.disabled, true);
  (page.need('fp-muc1').props.onClick as () => void)()
  await page.settle()
  await page.click('fb-up')
  assert.deepEqual((lists[0][0] as { value: CanvasField[] }).value.map((f) => f.id), ['muc1', 'title'])
  await page.click('fb-del')
  assert.deepEqual((lists[1][0] as { value: CanvasField[] }).value.map((f) => f.id), ['title'])
})

test('a blank name is refused and the box shows the kept name; a choice value button names its value; file is not a retype target', async () => {
  const { page, lists } = await mount(graphWith('enum'));
  (page.need('fp-muc1').props.onClick as () => void)()
  await page.settle()
  const box = page.need('fb-name')
  await page.change('fb-name', '   ')
  assert.equal(lists.length, 0)
  assert.equal(box.value, 'Mục chọn 1')
  assert.equal(page.need('fb-v0-del').props['aria-label'], 'Bỏ lựa chọn Lựa chọn 1')
  assert.deepEqual(await labels(page, 'fb-type'), ['Chữ', 'Số', 'Ngày', 'Chọn một', 'Ảnh chụp', 'Chữ ký tay', 'Vị trí', 'Quét mã'])
})

test('only field findings show under the preview; flow findings do not', async () => {
  const findings = [
    { severity: 'error', code: 'dead-end', message: 'Đường chưa nối tiếp nên hồ sơ sẽ dừng ở đây: hãy nối tới một bước', node: 'start' },
    { severity: 'error', code: 'title-field', message: 'Mục tiêu đề phải là chữ và bắt buộc', node: 'start', field: 'title' },
  ]
  const { page } = await mount(graphWith(), { findings })
  assert.match(page.text, /Mục tiêu đề phải là chữ/)
  assert.doesNotMatch(page.text, /Đường chưa nối/)
})

test('a second attachment is not offered', async () => {
  const { page } = await mount(graphWith('file'))
  assert.equal(page.need('fb-add-file').props.disabled, true)
})

test('the start block inspector opens the builder only from its button and shows the button; other blocks have neither', async () => {
  const g = graphWith('string')
  const page = await mountSfc('features/canvas/components/Inspector.vue', { spec: null, graph: g, node: g.nodes[0] })
  assert.equal(region(page, 'Loại ô'), null, 'a plain selection (drag, keyboard, search, a click) does not open it')
  assert.ok(page.el('i-open-builder'))
  await page.click('i-open-builder')
  assert.ok(region(page, 'Loại ô'), 'the header button opens it')
  const other = await mountSfc('features/canvas/components/Inspector.vue', { spec: null, graph: g, node: g.nodes[1] })
  assert.equal(region(other, 'Loại ô'), null)
  assert.equal(other.el('i-open-builder'), null)
})

test('Esc closes the dialog', async () => {
  const { keys, closes } = await mount(graphWith())
  assert.equal(keys.length, 1)
  keys[0]({ key: 'Escape', stopPropagation() {}, preventDefault() {} })
  assert.equal(closes.length, 1)
})

test('a staff builder takes its title, offers no file kind and no meaning, and has no protected title', async () => {
  const g = graphWith('string')
  const { page } = await mount(g, { title: 'Biểu mẫu Bổ sung', noFile: true, noMeaning: true })
  assert.match(page.text, /Biểu mẫu Bổ sung/)
  assert.equal(page.el('fb-add-file'), null);
  (page.need('fp-muc1').props.onClick as () => void)()
  await page.settle()
  assert.deepEqual(await labels(page, 'fb-type'), ['Chữ', 'Số', 'Ngày', 'Chọn một', 'Ảnh chụp', 'Chữ ký tay', 'Vị trí', 'Quét mã'])
  assert.equal(page.el('fb-meaning'), null)
  const { page: start } = await mount(g)
  assert.ok(start.el('fb-meaning'))
})

test('field hint shows in the preview and the editor; clearing removes the hint key', async () => {
  const g = graphWith('file')
  ;(g.nodes[0] as StartNode).props.fields[1].hint = 'Kèm báo giá chi tiết từ nhà cung cấp.'
  const { page, lists } = await mount(g, { focusTarget: { fieldId: 'attachment', focusPart: 'hint' } })
  assert.match(page.text, /Kèm báo giá chi tiết từ nhà cung cấp\./)
  assert.equal(page.need('fb-hint').props.value, 'Kèm báo giá chi tiết từ nhà cung cấp.')

  await page.change('fb-hint', '  Đính kèm tối thiểu 2 báo giá  ')
  assert.equal((lists[0][0] as { value: CanvasField[] }).value[1].hint, 'Đính kèm tối thiểu 2 báo giá')
  assert.deepEqual(checkGraphShape(applyOps(g, lists[0])).findings, [])

  await page.change('fb-hint', '   ')
  assert.equal('hint' in (lists[1][0] as { value: CanvasField[] }).value[1], false)
  assert.deepEqual(checkGraphShape(applyOps(g, lists[1])).findings, [])
})

test('a text field of the start form can be marked as personal data; the title and a staff form cannot', async () => {
  const g = graphWith('string')
  const muc = (g.nodes[0] as StartNode).props.fields[1]
  const { page, lists } = await mount(g, { focusTarget: { fieldId: muc.id } })
  await pick(page, 'fb-ca-nhan', 'Căn cước công dân')
  const sent = (lists.at(-1)![0] as { path: string; value: CanvasField[] })
  assert.equal(sent.path, 'props.fields')
  assert.deepEqual(sent.value[1], datCaNhan(muc, 'cccd'))
  assert.equal('personal' in sent.value[0], false)
  assert.ok(!(await mount(g)).page.el('fb-ca-nhan'), 'the title is never personal data')
  assert.ok(!(await mount(g, { node: { ...g.nodes[0], kind: 'staff' }, focusTarget: { fieldId: muc.id } })).page.el('fb-ca-nhan'), 'only the start form takes personal data')
})

test('a number can be counted from two dates of the form; without two of them it says what is missing', async () => {
  const days = (g: CanvasGraph) => (g.nodes[0] as StartNode).props.fields.find((f) => f.type === 'long')!
  const alone = graphWith('long', 'date'), first = await mount(alone, { focusTarget: { fieldId: days(alone).id } })
  assert.equal(first.page.need('fb-count').props.disabled, true)
  assert.match(first.page.text, /Thêm hai ô Ngày vào biểu mẫu để dùng cách này\./)
  const g = graphWith('long', 'date', 'date'), [from, to] = (g.nodes[0] as StartNode).props.fields.filter((f) => f.type === 'date')
  const { page, lists } = await mount(g, { focusTarget: { fieldId: days(g).id } })
  ;(page.need('fb-count').props.onChange as (e: object) => void)({ target: { checked: true } })
  const next = applyOps(g, lists.at(-1)!)
  assert.deepEqual(days(next).count, { from: from!.id, to: to!.id })
  assert.deepEqual(checkGraphShape(next).findings, [])
  await page.give({ graph: next, node: next.nodes[0] })
  assert.match(page.text, /Người gửi không phải điền ô này\. Tính cả ngày đầu, ngày cuối, thứ Bảy và Chủ nhật\./)
  assert.ok(page.el('fb-count-from') && page.el('fb-count-to'))
  ;(page.need('fb-count').props.onChange as (e: object) => void)({ target: { checked: false } })
  assert.equal('count' in days(applyOps(next, lists.at(-1)!)), false)
})

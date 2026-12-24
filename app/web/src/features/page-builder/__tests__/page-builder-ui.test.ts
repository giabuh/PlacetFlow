// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import type { CanvasGraph } from '../../../../../server/canvas/types.ts'
import { instantiate } from '../../../../../server/studio/solution.ts'
import { templates } from '../../../../../server/studio/templates.ts'
import { defaultWorkspace, isWorkspace, type Block, type Workspace } from '../../../../../server/studio/workspace.ts'

const receiving = () => instantiate(templates.find((m) => m.id === 'nhap-kho')!, 'quan-ly', 'nhan-vien', ['kho', 'kho'])
const outline = (blocks: Block[]): string => blocks.map((b) => b.id + (b.children ? '(' + outline(b.children) + ')' : '')).join(' ')
// The generated home page with two blocks more: stats tasks records.
const arranged = (): Workspace => ({ ...defaultWorkspace(), pages: [{ id: 'home', kind: 'home', title: 'Trang đầu', audience: [], nav: true,
  blocks: [{ id: 'stats', type: 'stats' }, { id: 'tasks', type: 'tasks' }, { id: 'records', type: 'records', view: 'list', scope: 'all' }] }] })
async function open({ start = defaultWorkspace(), graph = receiving(), ...rest }: { start?: Workspace; graph?: CanvasGraph; readonly?: boolean; focus?: { page: string; block?: string } } = {}) {
  const log: Workspace[] = []
  let repaired = 0
  const ui = await mountSfc('features/page-builder/__tests__/Host.vue', { start, graph, log, onRepaired: () => { repaired++ }, ...rest })
  await ui.settle()
  const last = () => { const w = log.at(-1)!; assert.ok(isWorkspace(w)); return w }
  return { ui, log, last, repairs: () => repaired, shape: (id = 'home') => outline(last().pages.find((p) => p.id === id)!.blocks) }
}
// Events the test DOM does not build by itself.
const event = (el: unknown, more = {}) => ({ target: el, stopPropagation() {}, preventDefault() {}, ...more })
async function tap(ui: MountedPage, id: string) {
  const el = ui.need(id)
  ;(el.props.onClick as (e: unknown) => void)(event(el))
  await ui.settle()
}
// Presses a key on a block handle; the builder listens on its root.
async function key(ui: MountedPage, block: string, name: string, more = {}) {
  const handler = ui.find((p) => String(p.class ?? '').startsWith('@container') && p.onKeydown)!.props.onKeydown as (e: unknown) => void
  handler(event({ dataset: { handle: block } }, { key: name, ...more }))
  await ui.settle()
}
// UiSelect: open its list, then press the option with this label.
async function choose(ui: MountedPage, id: string, label: string) {
  await ui.click(id)
  const words = (n: MountedPage extends never ? never : NonNullable<ReturnType<MountedPage['el']>>): string => n.text + n.children.map(words).join('')
  const at = ui.find((p) => p.role === 'listbox')!.children.flatMap(function all(n): typeof n[] { return [n, ...n.children.flatMap(all)] }).find((n) => n.props.role === 'option' && words(n).trim() === label)
  assert.ok(at, label)
  ;(at.props.onClick as () => void)()
  await ui.settle()
}

test('every page of the workflow is listed as generated; adding a block customizes the open one in one step', async () => {
  const { ui, log, shape } = await open()
  for (const id of ['home', 'create', 'record', 'step-stage1', 'step-stage2']) ui.need('pb-page-' + id)
  assert.doesNotMatch(ui.text, /Đã chỉnh/)
  await ui.click('pb-tab-library')
  await ui.click('pb-add-section')
  assert.equal(log.length, 1)
  assert.equal(shape(), 'records section()')
  await ui.click('pb-tab-pages')
  assert.match(ui.text, /Đã chỉnh/)
  await ui.click('pb-to-page')
  await ui.click('pb-reset')
  assert.deepEqual(log.at(-1)!.pages, [])
})

test('the page is filled with invented cases, says so, and its figure of waiting work agrees with its list', async () => {
  const { ui } = await open()
  assert.match(ui.text, /Dữ liệu mẫu/)
  const chip = ui.find((p) => p['aria-pressed'] === true && String(p.class).includes('rounded-pill'))!
  const words = (n: typeof chip): string => n.text + n.children.map(words).join(' ')
  assert.match(words(chip), /Chờ bạn\s*2/)
  assert.match(ui.text, /2 nhập kho/)
})

test('the library offers what fits the page and can be searched without accents', async () => {
  const { ui } = await open()
  await ui.click('pb-tab-library')
  assert.equal(ui.el('pb-add-form'), null)
  assert.ok(ui.el('pb-add-chart'))
  await ui.input('pb-search', 'bieu do')
  assert.equal(ui.el('pb-add-stats'), null)
  assert.ok(ui.el('pb-add-chart'))
  await ui.input('pb-search', '')
  await ui.click('pb-tab-pages')
  await ui.click('pb-page-create')
  await ui.click('pb-tab-library')
  assert.equal(ui.el('pb-add-chart'), null)
  assert.equal(ui.need('pb-add-form').props.disabled, true)
  assert.match(ui.text, /Trang này đã có biểu mẫu/)
  await key(ui, 'form', 'Delete')
  await ui.click('pb-tab-library')
  await ui.click('pb-add-form')
  assert.equal(ui.need('pb-block-form').props['aria-current'], 'true')
})

test('the buttons beside a block decide where the next one lands', async () => {
  const { ui, shape } = await open({ start: arranged() })
  await ui.click('pb-tab-tree')
  await ui.click('pb-row-tasks')
  await tap(ui, 'pb-before')
  assert.match(ui.text, /Khối mới sẽ nằm trước Việc cần làm/)
  await ui.click('pb-add-section')
  assert.equal(shape(), 'stats section() tasks records')
  await tap(ui, 'pb-inside-section')
  await ui.click('pb-add-heading')
  assert.equal(shape(), 'stats section(heading) tasks records')
})

test('the keyboard selects, moves, nests, copies and removes; undo keys are left to the parent', async () => {
  const { ui, log, shape } = await open({ start: arranged() })
  await key(ui, 'stats', 'ArrowDown')
  assert.equal(ui.need('pb-block-tasks').props['aria-current'], 'true')
  assert.equal(log.length, 0)
  await key(ui, 'tasks', 'ArrowUp', { altKey: true })
  assert.equal(shape(), 'tasks stats records')
  assert.match(ui.text, /Đã chuyển: Việc cần làm, vị trí 1 trên 3/)
  await ui.click('pb-tab-library')
  await ui.click('pb-add-columns')
  assert.equal(shape(), 'tasks columns() stats records')
  await key(ui, 'tasks', 'ArrowRight', { altKey: true })
  assert.equal(shape(), 'columns(tasks) stats records')
  await key(ui, 'tasks', 'd', { ctrlKey: true })
  assert.equal(shape(), 'columns(tasks tasks-2) stats records')
  await key(ui, 'tasks-2', 'ArrowLeft', { altKey: true })
  await key(ui, 'columns', 'Delete')
  assert.equal(shape(), 'tasks-2 stats records')
  const edits = log.length
  await key(ui, 'stats', 'z', { ctrlKey: true })
  await key(ui, 'tasks-2', 'ArrowUp', { altKey: true })
  assert.equal(log.length, edits)
})

test('typing is one step, saved when the box is left; an expression is refused and the kept text returns', async () => {
  const { ui, log, last } = await open({ start: arranged() })
  await ui.click('pb-tab-tree')
  await ui.click('pb-row-records')
  assert.equal(ui.need('pb-title').props.onInput, undefined)
  await ui.change('pb-title', '  Lô hàng ')
  await ui.change('pb-title', 'Lô hàng')
  assert.equal(log.length, 1)
  assert.equal(last().pages[0].blocks[2].title, 'Lô hàng')
  await ui.change('pb-title', '${x}')
  assert.equal(log.length, 1)
  assert.equal(ui.need('pb-title').value, 'Lô hàng')
  assert.match(ui.text, /không được chứa ký hiệu/)
  await ui.change('pb-title', '')
  assert.equal(Object.hasOwn(last().pages[0].blocks[2], 'title'), false)
})

test('a field is ordered, renamed and hidden on top of the workflow; a required one of a form cannot be hidden', async () => {
  const { ui, last } = await open({ focus: { page: 'step-stage2', block: 'summary' } })
  const rule = () => last().pages[0].blocks[0].fields
  assert.match(ui.text, /Theo quy trình/)
  await ui.click('pb-field-counted-up')
  assert.deepEqual(rule(), { order: ['title', 'sku', 'counted'] })
  await ui.change('pb-field-sku', 'Mã')
  assert.doesNotMatch(ui.text, /Ẩn không phải là chặn xem/)
  await ui.click('pb-field-quantity-hide')
  assert.match(ui.text, /Ẩn không phải là chặn xem/)
  assert.deepEqual(rule(), { order: ['title', 'sku', 'counted'], hide: ['quantity'], labels: { sku: 'Mã' } })
  await ui.change('pb-field-sku', 'Mã hàng')
  assert.equal(rule()!.labels, undefined)
  await ui.click('pb-tab-tree')
  await ui.click('pb-row-form')
  assert.equal(ui.el('pb-field-bin-hide'), null)
})

test('a chart, a register, a linked workflow and a condition are set from lists', async () => {
  const { ui, last } = await open({ focus: { page: 'step-stage2', block: 'form' } })
  const blocks = () => last().pages[0].blocks
  await ui.click('pb-tab-library')
  await ui.click('pb-add-register')
  assert.match(ui.text, /Chỉ người được xem sổ này mới thấy khối/)
  await choose(ui, 'pb-register', 'Kho hàng')
  assert.equal(last().registers.length, 1)
  await ui.click('pb-add-button')
  await choose(ui, 'pb-action', 'Bắt đầu quy trình khác')
  await choose(ui, 'pb-map-title', 'Mã hàng')
  assert.deepEqual(blocks().at(-1)!.action, { kind: 'start', workflow: 'giao-hang', map: { title: 'sku' } })
  assert.deepEqual(last().workflows, ['giao-hang'])
  await ui.click('pb-when-add')
  await choose(ui, 'pb-when-0-field', 'Số lượng thực nhận')
  await choose(ui, 'pb-when-0-op', 'lớn hơn')
  await ui.change('pb-when-0-value', '5')
  assert.deepEqual(blocks().at(-1)!.when, [{ field: 'counted', op: 'gt', value: 5 }])
  await ui.check('pb-hide-phone')
  await choose(ui, 'pb-width-desktop', 'Một nửa')
  assert.deepEqual([blocks().at(-1)!.hideOn, blocks().at(-1)!.width], [['phone'], { desktop: 6 }])
})

test('a condition on a date is typed as a date and reads before or after', async () => {
  const graph = receiving()
  graph.nodes.find((n) => n.kind === 'start')!.props.fields.push({ id: 'due', name: 'Hạn giao', type: 'date', required: true })
  const { ui, last } = await open({ graph, focus: { page: 'step-stage2', block: 'form' } })
  await ui.click('pb-tab-library')
  await ui.click('pb-add-text')
  await ui.click('pb-when-add')
  await choose(ui, 'pb-when-0-field', 'Hạn giao')
  await choose(ui, 'pb-when-0-op', 'trước ngày')
  const day = async (text: string) => { await ui.input('pb-when-0-value', text); (ui.need('pb-when-0-value').props.onBlur as () => void)(); await ui.settle() }
  await day('5/1')
  assert.match(ui.text, /Ngày chưa đúng/)
  await day('5/1/2027')
  assert.doesNotMatch(ui.text, /Ngày chưa đúng/)
  assert.deepEqual(last().pages[0].blocks.at(-1)!.when, [{ field: 'due', op: 'lt', value: '2027-01-05' }])
})

test('a new page is opened for naming, shown to chosen groups and can be removed', async () => {
  const { ui, last } = await open()
  await ui.click('pb-add-page')
  await ui.change('pb-page-title', 'Bảng kho')
  await ui.check('pb-role-kho')
  await ui.check('pb-page-nav', false)
  assert.deepEqual(last().pages, [{ id: 'page', kind: 'custom', title: 'Bảng kho', audience: ['kho'], nav: false, blocks: [] }])
  await ui.change('pb-page-title', ' ')
  assert.equal(ui.need('pb-page-title').value, 'Bảng kho')
  await ui.click('pb-delete-page')
  assert.deepEqual(last().pages, [])
})

const broken = (): Workspace => ({ ...defaultWorkspace(), pages: [
  { id: 'home', kind: 'home', title: 'Kho', audience: [], nav: true, blocks: [{ id: 'records', type: 'records', stages: ['gone'] }, { id: 'button', type: 'button', title: 'Mở' }] },
  { id: 'step-gone', kind: 'step', step: 'gone', title: 'Bước đã bỏ', audience: [], nav: false, blocks: [{ id: 'form', type: 'form' }] }] })

test('a finding is shown on its page and block, and the repair is offered only where it helps', async () => {
  const { ui, repairs } = await open({ start: broken() })
  assert.match(ui.text, /Bộ lọc dùng một bước không còn/)
  await ui.click('pb-repair')
  assert.equal(repairs(), 1)
  await ui.click('pb-page-step-gone')
  assert.match(ui.text, /người dùng không mở được trang/)
  const only = broken()
  only.pages = [{ ...only.pages[0], blocks: [{ id: 'button', type: 'button', title: 'Mở' }] }]
  const second = await open({ start: only, focus: { page: 'home', block: 'button' } })
  assert.match(second.ui.text, /Chọn thao tác cho nút/)
  assert.equal(second.ui.el('pb-repair'), null)
})

test('without a human step the pages of the application still open, with a word on what is missing', async () => {
  const graph = receiving()
  graph.nodes = graph.nodes.filter((n) => n.kind !== 'staff')
  const { ui } = await open({ graph })
  assert.ok(ui.el('pb-page-home'))
  assert.match(ui.text, /chưa có bước nào do người xử lý/)
})

test('a viewer can look and select, and nothing they press changes the pages', async () => {
  const { ui, log } = await open({ readonly: true, start: arranged() })
  for (const id of ['pb-add-page', 'pb-add-end', 'pb-reset']) assert.equal(ui.el(id), null)
  await key(ui, 'stats', 'Delete')
  await key(ui, 'stats', 'ArrowDown', { altKey: true })
  await ui.click('pb-tab-tree')
  await ui.click('pb-row-stats')
  assert.equal(ui.el('pb-remove'), null)
  await ui.change('pb-title', 'Khác')
  await ui.click('pb-to-page')
  await ui.change('pb-page-title', 'Khác')
  await ui.check('pb-role-kho')
  assert.equal(log.length, 0)
  assert.match(ui.text, /chế độ chỉ xem/)
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement, type MountedPage } from '../../../../dev/mount-sfc.mts'

const choices = [
  { ma: 'sv', ten: 'Sinh viên' },
  { ma: 'a', ten: 'Trưởng phòng Đào tạo', phong_ban: 'Phòng Đào tạo' },
  { ma: 'b', ten: 'Kế toán', phong_ban: 'Phòng Tài chính' },
  { ma: 'c', ten: 'Thủ quỹ', phong_ban: 'Phòng Tài chính' },
  { ma: 'd', ten: 'Chuyên viên', phong_ban: 'Phòng Đào tạo' },
]
const mount = async (modelValue: string[], extra: Record<string, unknown> = {}) => {
  const lists: string[][] = []
  const page = await mountSfc('features/canvas/forms/GroupPicker.vue', { spec: null, choices, modelValue, idPrefix: 'x', legend: 'Ai duyệt', onChange: (l: string[]) => lists.push(l), ...extra })
  return { page, lists }
}
const walk = (n: MountedElement, out: MountedElement[] = []): MountedElement[] => { out.push(n); n.children.forEach((c) => walk(c, out)); return out }
const text = (n: MountedElement): string => n.text + n.children.map(text).join('')
const field = (p: MountedPage) => p.need('x-q')
const key = async (p: MountedPage, k: string) => {
  const e = { key: k, prevented: false, stopped: false, preventDefault() { this.prevented = true }, stopPropagation() { this.stopped = true } }
  ;(field(p).props.onKeydown as (e: unknown) => void)(e)
  await p.settle()
  return e
}
const focus = async (p: MountedPage) => { (field(p).props.onFocus as () => void)(); await p.settle() }
const options = (p: MountedPage) => walk(p.need('x-list')).filter((n) => n.props.role === 'option')
const names = (p: MountedPage) => options(p).map((o) => text(o).trim())
const headers = (p: MountedPage) => walk(p.need('x-list')).filter((n) => n.props.role === 'presentation').map(text)
const chips = (p: MountedPage) => walk(p.need('x-q').parent!.parent!).filter((n) => n.tag === 'button' && String(n.props['aria-label'] ?? '').startsWith('Bỏ '))

test('the chosen groups are chips with a remove button, labelled by the legend', async () => {
  const { page, lists } = await mount(['b'])
  assert.deepEqual(chips(page).map((c) => c.props['aria-label']), ['Bỏ Kế toán'])
  assert.equal(field(page).props.role, 'combobox')
  assert.equal(field(page).props['aria-labelledby'], 'x-legend')
  assert.equal(field(page).props.placeholder, 'Thêm nhóm…')
  assert.match(page.text, /1 \/ 5 nhóm/)
  await (chips(page)[0].props.onClick as (e: { stopPropagation: () => void }) => void)({ stopPropagation() {} })
  assert.deepEqual(lists, [[]])
})

test('focus opens a list under department headers, the ones with none first as "Chung"', async () => {
  const { page } = await mount([])
  assert.ok(!page.el('x-list'))
  assert.equal(field(page).props['aria-expanded'], 'false')
  await focus(page)
  assert.equal(field(page).props['aria-expanded'], 'true')
  assert.equal(field(page).props['aria-haspopup'], 'listbox')
  assert.deepEqual(headers(page), ['Chung', 'Phòng Đào tạo', 'Phòng Tài chính'])
  assert.deepEqual(names(page), ['Sinh viên', 'Trưởng phòng Đào tạo', 'Chuyên viên', 'Kế toán', 'Thủ quỹ'])
})

test('typing filters by name or department without diacritics', async () => {
  const { page } = await mount([])
  await page.input('x-q', 'dao tao')
  assert.deepEqual(names(page), ['Trưởng phòng Đào tạo', 'Chuyên viên'], 'a department match lists all of its groups')
  await page.input('x-q', 'thu quy')
  assert.deepEqual(names(page), ['Thủ quỹ'])
  assert.match(text(page.need('x-list')), /Thủ quỹ/)
  await page.input('x-q', 'zzz')
  assert.match(page.need('x-list').text + text(page.need('x-list')), /Không có nhóm nào khớp “zzz”\./)
})

test('Enter toggles the active option and keeps the list open; arrows move; the order follows the choices', async () => {
  const { page, lists } = await mount(['c'])
  await focus(page)
  assert.equal(field(page).props['aria-activedescendant'], 'x-o-sv')
  const enter = await key(page, 'Enter')
  assert.equal(enter.prevented, true, 'Enter must not submit the dialog form')
  assert.deepEqual(lists.at(-1), ['sv', 'c'])
  assert.ok(page.el('x-list'))
  await key(page, 'ArrowDown')
  await key(page, 'ArrowDown')
  assert.equal(field(page).props['aria-activedescendant'], 'x-o-d')
  await key(page, 'Enter')
  assert.deepEqual(lists.at(-1), ['c', 'd'], 'in the order of choices, not of picking')
  assert.equal(options(page)[2].props['aria-selected'], 'false')
  assert.equal(options(page)[3].props['aria-selected'], 'false')
  assert.equal(options(page)[4].props['aria-selected'], 'true')
})

test('Backspace on an empty box removes the last chip; with text it does not', async () => {
  const { page, lists } = await mount(['a', 'c'])
  await page.input('x-q', 'k')
  await key(page, 'Backspace')
  assert.deepEqual(lists, [])
  await page.input('x-q', '')
  await key(page, 'Backspace')
  assert.deepEqual(lists, [['a']])
})

test('Esc closes an open list and stops there, so the dialog stays; a closed list lets it through', async () => {
  const { page } = await mount([])
  await focus(page)
  const first = await key(page, 'Escape')
  assert.equal(first.stopped, true)
  assert.ok(!page.el('x-list'))
  const second = await key(page, 'Escape')
  assert.equal(second.stopped, false)
})

test('a press outside keeps the list where it is until the click has landed', async () => {
  const { page } = await mount([])
  const heard = new Map<string, () => void>()
  Object.assign(globalThis.document, { addEventListener: (type: string, f: () => void) => heard.set(type, f), removeEventListener: (type: string) => heard.delete(type) })
  await focus(page)
  heard.get('mousedown')!()
  ;(field(page).props.onBlur as () => void)()
  await page.settle()
  assert.ok(page.el('x-list'), 'nothing moves while the mouse is down')
  heard.get('mouseup')!()
  assert.ok(page.el('x-list'), 'nor before the click')
  await new Promise((done) => setTimeout(done, 5))
  await page.settle()
  assert.ok(!page.el('x-list'))
  assert.equal(heard.size, 0)
})

test('blur closes the list and clears the text; "Bỏ hết" clears; the empty warning shows only while nothing is chosen', async () => {
  const { page, lists } = await mount(['a'], { emptyWarn: 'Chưa có nhóm quản lý nào.' })
  await page.input('x-q', 'ke')
  ;(field(page).props.onBlur as () => void)()
  await page.settle()
  assert.ok(!page.el('x-list'))
  assert.equal(field(page).props.value, '')
  assert.doesNotMatch(page.text, /Chưa có nhóm quản lý nào/)
  await page.press('Bỏ hết')
  assert.deepEqual(lists, [[]])
  const none = await mount([], { emptyWarn: 'Chưa có nhóm quản lý nào.' })
  assert.match(none.page.text, /Chưa có nhóm quản lý nào\./)
  assert.match(none.page.text, /5 nhóm để chọn/)
  assert.equal(field(none.page).props.placeholder, 'Tìm và thêm nhóm…')
})

test('a group nobody is in says so in the list, and still once it is chosen', async () => {
  const { page } = await mount(['c'], { choices: choices.map((r) => (r.ma === 'c' ? { ...r, nobody: true } : r)) })
  assert.match(page.text, /Thủ quỹ\s*· chưa có ai/)
  await focus(page)
  assert.deepEqual(names(page).filter((n) => /Chưa có ai/.test(n)), ['Thủ quỹChưa có ai trong nhóm'])
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../dev/render-sfc.mts'
import { mountSfc, type MountedElement, type MountSfcOptions } from '../../../dev/mount-sfc.mts'

const options = [{ value: 'a', label: 'Một' }, { value: 'b', label: 'Hai' }, { value: 'c', label: 'Ba' }]

// Strings and primitives only: a failing assert on a fake-DOM node would print the whole tree.
async function mount(extra: MountSfcOptions = {}) {
  const picked: unknown[] = []
  const page = await mountSfc('ui/UiSelect.vue', { spec: null, id: 's', options, modelValue: 'b', 'onUpdate:modelValue': (v: unknown) => picked.push(v), ...extra })
  const btn = () => page.need('s').props
  const key = async (k: string) => { let prevented = false; (btn().onKeydown as (e: { key: string; preventDefault: () => void; stopPropagation: () => void }) => void)({ key: k, preventDefault: () => { prevented = true }, stopPropagation() {} }); await page.settle(); return prevented }
  return { page, picked, btn, key, shown: () => !!page.find((p) => p.role === 'listbox') }
}

test('renders a combobox button named by its label, showing the selected label', async () => {
  const html = await renderSfc('ui/UiSelect.vue', { id: 's', options, modelValue: 'b' })
  const btn = tagWith(html, 'id="s"')
  assert.match(btn, /role="combobox"/)
  assert.match(btn, /aria-expanded="false"/)
  assert.match(html, /<span class="truncate[^"]*">Hai<\/span>/)
  assert.equal(html.match(/aria-selected="true"/g), null, 'closed: no list')
  assert.match(await renderSfc('ui/UiSelect.vue', { options, modelValue: '', placeholder: 'Chọn…' }), /text-fog">Chọn…</)
  assert.match(tagWith(await renderSfc('ui/UiSelect.vue', { id: 's', options, disabled: true }), 'id="s"'), /disabled/)
})

test('click opens, picking emits the value and closes', async () => {
  const { page, picked, btn, shown } = await mount()
  assert.equal(shown(), false)
  ;(btn().onClick as () => void)(); await page.settle()
  assert.equal(shown(), true)
  assert.equal(btn()['aria-expanded'], true)
  assert.equal((page.find((p) => p.role === 'option' && p['aria-selected'] === true)!.props.id as string).endsWith('-o1'), true)
  ;(page.find((p) => p.role === 'option' && p['aria-selected'] === false)!.props.onClick as () => void)(); await page.settle()
  assert.deepEqual(picked, ['a'])
  assert.equal(shown(), false)
})

test('keyboard: arrows and Home/End move, Enter picks, Escape and Tab close', async () => {
  const { picked, key, shown, btn } = await mount()
  assert.equal(await key('ArrowDown'), true)
  assert.equal(shown(), true)
  await key('ArrowDown'); await key('ArrowDown') // clamped at the last option
  assert.match(btn()['aria-activedescendant'] as string, /-o2$/)
  await key('Home'); assert.match(btn()['aria-activedescendant'] as string, /-o0$/)
  await key('End'); assert.match(btn()['aria-activedescendant'] as string, /-o2$/)
  await key('ArrowUp'); await key('Enter')
  assert.deepEqual(picked, ['b'])
  assert.equal(shown(), false)
  await key(' '); assert.equal(shown(), true)
  await key('Escape'); assert.equal(shown(), false)
  await key('ArrowUp'); assert.equal(shown(), true)
  await key('Tab'); assert.equal(shown(), false)
})

test('a disabled select does not open', async () => {
  const { page, btn, shown } = await mount({ disabled: true })
  assert.equal(btn().disabled, true)
  ;(btn().onClick as () => void)(); await page.settle()
  assert.equal(shown(), false)
})

test('typing the first letters goes to that option, with or without its accents', async () => {
  const people = [{ value: 'a', label: 'An' }, { value: 'b', label: 'Bình' }, { value: 'd', label: 'Đức', disabled: true }, { value: 'e', label: 'Đạt' }, { value: 'f', label: 'Bảo Châu' }]
  const { key, btn, picked, shown } = await mount({ options: people, modelValue: 'a' })
  assert.equal(await key('b'), true)
  assert.equal(shown(), true, 'typing opens a closed list')
  assert.match(btn()['aria-activedescendant'] as string, /-o1$/)
  await key('a'); await key('o'); await key(' '); await key('c')
  assert.match(btn()['aria-activedescendant'] as string, /-o4$/, 'a space inside the letters does not pick')
  await key('Enter')
  assert.deepEqual(picked, ['f'])
  const second = await mount({ options: people, modelValue: 'a' })
  await second.key('d')
  assert.match(second.btn()['aria-activedescendant'] as string, /-o3$/, 'đ reads as d, and an option that is off is passed over')
})

test('class lands on the root, aria-label on the button', async () => {
  const html = await renderSfc('ui/UiSelect.vue', { id: 's', options, class: 'sm:w-40', 'aria-label': 'Số ngày' })
  assert.match(html, /^<div class="[^"]*sm:w-40/)
  assert.match(tagWith(html, 'id="s"'), /aria-label="Số ngày"/)
  assert.doesNotMatch(html.slice(0, html.indexOf('<button')), /aria-label/)
})

test('required adds aria-required and a hidden required input carrying the value', async () => {
  const html = await renderSfc('ui/UiSelect.vue', { id: 's', options, modelValue: 'b', required: true })
  assert.match(tagWith(html, 'id="s"'), /aria-required="true"/)
  const hidden = html.match(/<input[^>]*>/)![0]
  assert.match(hidden, /required/); assert.match(hidden, /value="b"/); assert.match(hidden, /tabindex="-1"/); assert.match(hidden, /aria-hidden="true"/)
  const plain = await renderSfc('ui/UiSelect.vue', { id: 's', options })
  assert.equal(plain.includes('<input'), false)
  assert.doesNotMatch(tagWith(plain, 'id="s"'), /aria-required/)
})

test('the empty string is a real option and shows its label', async () => {
  const opts = [{ value: '', label: 'Tất cả' }, ...options]
  const html = await renderSfc('ui/UiSelect.vue', { id: 's', options: opts, modelValue: '', placeholder: 'Chọn…' })
  assert.match(html, /<span class="truncate">Tất cả<\/span>/)
  const { page, picked, btn } = await mount({ options: opts, modelValue: 'a' })
  ;(btn().onClick as () => void)(); await page.settle()
  ;(page.find((p) => p.role === 'option' && (p.id as string).endsWith('-o0'))!.props.onClick as () => void)(); await page.settle()
  assert.deepEqual(picked, [''])
})

test('a disabled option is muted, cannot be picked and is skipped by the keyboard', async () => {
  const opts = [{ value: 'a', label: 'Một' }, { value: 'b', label: 'Hai', disabled: true }, { value: 'c', label: 'Ba' }]
  const { page, picked, btn, key } = await mount({ options: opts, modelValue: 'a' })
  await key('ArrowDown'); await key('ArrowDown')
  assert.match(btn()['aria-activedescendant'] as string, /-o2$/, 'jumped over o1')
  await key('ArrowUp'); assert.match(btn()['aria-activedescendant'] as string, /-o0$/)
  const dis = page.find((p) => p.role === 'option' && p['aria-disabled'] === true)!.props
  assert.match(dis.class as string, /text-silver/)
  ;(dis.onClick as () => void)(); await page.settle()
  assert.deepEqual(picked, [])
  assert.equal(btn()['aria-expanded'], true, 'still open')
})

test('the list is position:fixed with an inline position, and closes on resize', async () => {
  globalThis.innerHeight = 600
  const listeners: Record<string, () => void> = {}
  globalThis.addEventListener = (n: string, f: EventListenerOrEventListenerObject) => { listeners[n] = f as () => void }
  globalThis.removeEventListener = (n: string) => { delete listeners[n] }
  const { page: p2, btn: b2, shown: s2 } = await mount()
  const ul = () => p2.find((p) => p.role === 'listbox')!.props
  ;(b2().onClick as () => void)(); await p2.settle()
  assert.match(ul().class as string, /\bfixed\b/)
  assert.equal(typeof ul().style, 'object')
  assert.equal(typeof listeners.resize, 'function')
  listeners.resize(); await p2.settle()
  assert.equal(s2(), false)
  delete (globalThis as Partial<typeof globalThis>).innerHeight; delete (globalThis as Partial<typeof globalThis>).addEventListener; delete (globalThis as Partial<typeof globalThis>).removeEventListener
})

test('a scroll closes the list only when it moves the field: not something else on the page, not the end of a scroll before the press', async () => {
  globalThis.innerHeight = 600
  const listeners: Record<string, (e: { target: unknown }) => void> = {}
  globalThis.addEventListener = (n: string, f: EventListenerOrEventListenerObject) => { listeners[n] = f as (e: { target: unknown }) => void }
  globalThis.removeEventListener = (n: string) => { delete listeners[n] }
  const { page, btn, shown } = await mount()
  const field = page.find((p) => p.role === 'combobox')!.parent as unknown as { getBoundingClientRect: () => object }
  let top = 100
  field.getBoundingClientRect = () => ({ left: 10, top, right: 210, bottom: top + 40, width: 200, height: 40 })
  ;(btn().onClick as () => void)(); await page.settle()
  listeners.scroll!({ target: {} }); await page.settle()
  assert.equal(shown(), true)
  top = 60
  listeners.scroll!({ target: {} }); await page.settle()
  assert.equal(shown(), false)
  delete (globalThis as Partial<typeof globalThis>).innerHeight; delete (globalThis as Partial<typeof globalThis>).addEventListener; delete (globalThis as Partial<typeof globalThis>).removeEventListener
})

test('the list lives in body; mousedown outside closes it, mousedown inside the list does not', async () => {
  const listeners: Record<string, (e: { target: unknown }) => void> = {}
  const { page, btn, shown } = await mount()
  globalThis.document.addEventListener = (n: string, f: EventListenerOrEventListenerObject) => { listeners[n] = f as (e: { target: unknown }) => void }
  globalThis.document.removeEventListener = (n: string) => { delete listeners[n] }
  ;(btn().onClick as () => void)(); await page.settle()
  const list = page.find((p) => p.role === 'listbox')!
  const within = (root: MountedElement) => (t: MountedElement | null) => { for (let n: MountedElement | null = t; n; n = n.parent) if (n === root) return true; return false }
  list.contains = within(list)
  const root = page.need('s').parent!
  root.contains = within(root)
  assert.equal(root.contains(list), false, 'teleported out of the component root')
  assert.equal(typeof listeners.mousedown, 'function')
  listeners.mousedown({ target: list.children[0] }); await page.settle()
  assert.equal(shown(), true, 'inside the list: stays open')
  listeners.mousedown({ target: { parent: null } }); await page.settle()
  assert.equal(shown(), false, 'outside: closes')
})

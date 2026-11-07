// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../dev/render-sfc.mjs'
import { mountSfc } from '../../../dev/mount-sfc.mjs'

const options = [{ value: 'a', label: 'Một' }, { value: 'b', label: 'Hai' }, { value: 'c', label: 'Ba' }]

// Strings and primitives only: a failing assert on a fake-DOM node would print the whole tree.
async function mount(extra = {}) {
  const picked = []
  const page = await mountSfc('ui/UiSelect.vue', { spec: null, id: 's', options, modelValue: 'b', 'onUpdate:modelValue': (v) => picked.push(v), ...extra })
  const btn = () => page.need('s').props
  const key = async (k) => { let prevented = false; btn().onKeydown({ key: k, preventDefault: () => { prevented = true }, stopPropagation() {} }); await page.settle(); return prevented }
  return { page, picked, btn, key, shown: () => !!page.find((p) => p.role === 'listbox') }
}

test('renders a combobox button named by its label, showing the selected label', async () => {
  const html = await renderSfc('ui/UiSelect.vue', { id: 's', options, modelValue: 'b' })
  const btn = tagWith(html, 'id="s"')
  assert.match(btn, /role="combobox"/)
  assert.match(btn, /aria-expanded="false"/)
  assert.match(html, /<span class="truncate[^"]*">Hai<\/span>/)
  assert.equal(html.match(/aria-selected="true"/g), null, 'closed: no list')
  assert.match(await renderSfc('ui/UiSelect.vue', { options, modelValue: '', placeholder: 'Chọn…' }), /text-silver">Chọn…</)
  assert.match(tagWith(await renderSfc('ui/UiSelect.vue', { id: 's', options, disabled: true }), 'id="s"'), /disabled/)
})

test('click opens, picking emits the value and closes', async () => {
  const { page, picked, btn, shown } = await mount()
  assert.equal(shown(), false)
  btn().onClick(); await page.settle()
  assert.equal(shown(), true)
  assert.equal(btn()['aria-expanded'], true)
  assert.equal(page.find((p) => p.role === 'option' && p['aria-selected'] === true).props.id.endsWith('-o1'), true)
  page.find((p) => p.role === 'option' && p['aria-selected'] === false).props.onClick(); await page.settle()
  assert.deepEqual(picked, ['a'])
  assert.equal(shown(), false)
})

test('keyboard: arrows and Home/End move, Enter picks, Escape and Tab close', async () => {
  const { picked, key, shown, btn } = await mount()
  assert.equal(await key('ArrowDown'), true)
  assert.equal(shown(), true)
  await key('ArrowDown'); await key('ArrowDown') // clamped at the last option
  assert.match(btn()['aria-activedescendant'], /-o2$/)
  await key('Home'); assert.match(btn()['aria-activedescendant'], /-o0$/)
  await key('End'); assert.match(btn()['aria-activedescendant'], /-o2$/)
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
  btn().onClick(); await page.settle()
  assert.equal(shown(), false)
})

// SPDX-License-Identifier: Apache-2.0
// What the shared components promise to every screen: names, states and keys.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { h } from 'vue'
import { renderSfc, tagWith } from '../../../dev/render-sfc.mts'
import { mountSfc, type MountedElement, type MountedPage } from '../../../dev/mount-sfc.mts'

const slot = (text: string) => ({ default: () => text })
const ITEMS = [{ id: 'a', label: 'Một', count: 3 }, { id: 'b', label: 'Hai', count: 0 }, { id: 'c', label: 'Ba' }]
const all = (page: MountedPage, test: (p: Record<string, unknown>) => boolean): Record<string, unknown>[] => {
  const found: Record<string, unknown>[] = []
  page.find((p) => { if (test(p)) found.push(p); return false })
  return found
}

test('UiButton: loading keeps it in place, busy and locked; with href it is a link that is off when disabled', async () => {
  const busy = await renderSfc('ui/UiButton.vue', { loading: true, icon: 'check' }, slot('Lưu'))
  assert.match(busy, /^<button type="button" disabled aria-busy="true"/)
  assert.match(busy, /data-icon="loader-circle"[\s\S]*Lưu/)
  assert.doesNotMatch(busy, /data-icon="check"/)
  const link = await renderSfc('ui/UiButton.vue', { href: '#/viec' }, slot('Mở'))
  assert.match(link, /^<a href="#\/viec"/)
  assert.doesNotMatch(link, /type=|disabled=/)
  const off = await renderSfc('ui/UiButton.vue', { href: '#/viec', disabled: true }, slot('Mở'))
  assert.match(off, /^<a role="link" aria-disabled="true"/)
  assert.doesNotMatch(off, /href=/)
})

test('UiIconButton: its label is its name and its tip', async () => {
  const html = await renderSfc('ui/UiIconButton.vue', { icon: 'x', label: 'Đóng' })
  assert.match(html, /^<button type="button" aria-label="Đóng" title="Đóng"/)
  assert.match(html, /<svg data-icon="x"[^>]*aria-hidden="true"/)
})

test('UiTabs: one tab stop, arrows wrap, Home and End jump; items with an address are links', async () => {
  const seen: string[] = []
  const page = await mountSfc('ui/UiTabs.vue', { id: 't', items: ITEMS, label: 'Phần', modelValue: 'a', 'onUpdate:modelValue': (v: string) => seen.push(v) })
  assert.deepEqual(all(page, (p) => p.role === 'tab').map((p) => [p.id, p['aria-selected'], p.tabindex]), [['t-tab-a', true, 0], ['t-tab-b', false, -1], ['t-tab-c', false, -1]])
  assert.equal(page.need('t-tab-a').props['aria-controls'], 't-panel-a')
  const keys = page.find((p) => p.role === 'tablist')!.props.onKeydown as (e: { key: string; preventDefault: () => void }) => void
  for (const key of ['ArrowRight', 'ArrowLeft', 'End', 'Home', 'x']) keys({ key, preventDefault() {} })
  assert.deepEqual(seen, ['b', 'c', 'c', 'a'], 'from the first: on, back round to the last, last, first')
  const links = await renderSfc('ui/UiTabs.vue', { id: 't', items: [{ id: 'a', label: 'Một', href: '#/a' }, { id: 'b', label: 'Hai', href: '#/b' }], label: 'Phần', modelValue: 'b' })
  assert.match(links, /^<nav aria-label="Phần"/)
  assert.match(links, /href="#\/b" aria-current="page"/)
  assert.doesNotMatch(links, /role="tab/)
})

test('UiFilterTabs and UiSegment: a named group whose chosen button is pressed; a count of zero is shown', async () => {
  for (const file of ['UiFilterTabs', 'UiSegment']) {
    const seen: string[] = []
    const page = await mountSfc(`ui/${file}.vue`, { id: 'f', items: ITEMS, label: 'Lọc', modelValue: 'a', 'onUpdate:modelValue': (v: string) => seen.push(v) })
    assert.ok(page.find((p) => p.role === 'group' && p['aria-label'] === 'Lọc'), file)
    assert.deepEqual(['a', 'b', 'c'].map((x) => page.need('f-' + x).props['aria-pressed']), [true, false, false], file)
    await page.click('f-b')
    assert.deepEqual(seen, ['b'], file)
  }
  assert.match(await renderSfc('ui/UiFilterTabs.vue', { items: ITEMS, label: 'Lọc', modelValue: 'a' }), />0</)
})

test('UiPager: the ends are off, the current page is marked, everything is off while a page loads', async () => {
  const seen: number[] = []
  const at = (modelValue: number, extra = {}) => mountSfc('ui/UiPager.vue', { modelValue, pages: 3, note: '25 người', 'onUpdate:modelValue': (v: number) => seen.push(v), ...extra })
  const first = await at(1)
  assert.match(first.text, /25 người/)
  assert.equal(all(first, (p) => p['aria-current'] === 'page')[0]!['aria-label'], 'Trang 1')
  await first.press('Trang sau')
  const last = await at(3)
  await last.press('Trang trước')
  assert.deepEqual(seen, [2, 2])
  assert.equal(all(first, (p) => p.disabled === true).length, 1)
  assert.equal(all(last, (p) => p.disabled === true).length, 1)
  assert.equal(all(await at(2, { disabled: true }), (p) => p.disabled === true).length, 5)
})

test('UiField: the hint and the error are both read with the control', async () => {
  const control = { default: ({ attrs }: { attrs: Record<string, string> }) => h('input', { id: 'x', ...attrs }) }
  const html = await renderSfc('ui/UiField.vue', { id: 'x', label: 'Tên', hint: 'Như trong hợp đồng', error: 'Thiếu tên' }, control)
  assert.match(tagWith(html, 'id="x"'), /aria-describedby="x-hint x-error"/)
  assert.match(html, /id="x-hint"[^>]*>Như trong hợp đồng/)
})

test('UiSheet: a named dialog; Enter submits, the shade closes it, and nothing closes it while it works', async () => {
  const seen: string[] = []
  const on = { open: true, title: 'Bộ lọc', onClose: () => seen.push('close'), onSubmit: () => seen.push('submit') }
  const page = await mountSfc('ui/UiSheet.vue', on)
  const box = page.find((p) => p.role === 'dialog')!
  assert.equal(page.need(box.props['aria-labelledby'] as string).text, 'Bộ lọc')
  ;(box.props.onSubmit as (e: { preventDefault: () => void }) => void)({ preventDefault() {} })
  const shade = (p: MountedPage): MountedElement => p.find((x) => String(x.class ?? '').includes('bg-ink/45'))!
  ;(shade(page).props.onClick as () => void)()
  assert.deepEqual(seen, ['submit', 'close'])
  const busy = await mountSfc('ui/UiSheet.vue', { ...on, busy: true })
  ;(shade(busy).props.onClick as () => void)()
  assert.deepEqual(seen, ['submit', 'close'])
  assert.equal(busy.find((p) => p['aria-label'] === 'Đóng')!.props.disabled, true)
  assert.equal((await mountSfc('ui/UiSheet.vue', { ...on, open: false })).find((p) => p.role === 'dialog'), null)
})

test('UiActionBar: a named group; without the app shell it stays where it is written', async () => {
  const html = await renderSfc('ui/UiActionBar.vue', { label: 'Quyết định' }, { default: () => 'Xác nhận', info: () => 'Còn thiếu 1 mục' })
  assert.match(html, /role="group" aria-label="Quyết định"/)
  assert.match(html, /Còn thiếu 1 mục[\s\S]*Xác nhận/)
})

test('UiPageHeader: one h1 that can take the focus, and a named way back', async () => {
  const html = await renderSfc('ui/UiPageHeader.vue', { title: 'Đơn nghỉ phép', back: { label: 'Về việc cần làm', href: '#/viec' } })
  assert.equal(html.match(/<h1/g)!.length, 1)
  assert.match(html, /<h1[^>]*tabindex="-1"[^>]*>[^<]*Đơn nghỉ phép/)
  assert.match(html, /href="#\/viec"[\s\S]*Về việc cần làm/)
})

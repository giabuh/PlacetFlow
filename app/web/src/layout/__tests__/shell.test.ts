// SPDX-License-Identifier: Apache-2.0
// The page frame: a full-bleed page (the canvas) drops the heading block but keeps one h1 for screen readers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../dev/mount-sfc.mts'
import { renderSfc, tagWith } from '../../../dev/render-sfc.mts'
import { toasts } from '../../ui/toast.ts'

const props = { groups: [], current: 'x', title: 'Khung vẽ', desc: 'Mô tả trang', user: { username: 'a', name: 'A' } }
const h1s = (html: string) => html.match(/<h1/g)?.length ?? 0

test('a bleed page has no description or heading row, and one sr-only h1', async () => {
  const html = await renderSfc('layout/AppShell.vue', { ...props, bleed: true })
  assert.doesNotMatch(html, /Mô tả trang/)
  assert.equal(h1s(html), 1)
  assert.match(html, /<h1[^>]*sr-only[^>]*>Khung vẽ/)
  assert.doesNotMatch(html, /max-w-wide/)
})

test('a normal page keeps its heading, description and padding', async () => {
  const html = await renderSfc('layout/AppShell.vue', props)
  assert.match(html, /Mô tả trang/)
  assert.equal(h1s(html), 1)
  assert.match(html, /max-w-wide/)
})

test('good news takes the place of the search field in the top bar, on a phone a row above the daily places; only failures stay in the corner', async (t) => {
  t.after(() => { toasts.length = 0 })
  toasts.push({ id: 1, tone: 'good', title: 'Đã lưu', message: '' }, { id: 2, tone: 'bad', title: 'Chưa gửi được', message: '' })
  const html = await renderSfc('layout/AppShell.vue', props)
  const bar = html.slice(html.indexOf('<header'), html.indexOf('</header>'))
  assert.match(bar, /Đã lưu/)
  assert.doesNotMatch(bar, /Chưa gửi được/)
  assert.match(bar, /id="open-search"[^>]*\bsm:invisible\b/, 'nothing lies over a control')
  assert.match(bar, /aria-live="polite" class="[^"]*max-sm:hidden/, 'on a phone the search and the assistant stay')
  const rest = html.slice(html.indexOf('</header>'))
  assert.match(rest, /Chưa gửi được/)
  assert.match(rest, /class="action-bar"><div class="relative"><div aria-live="polite" class="[^"]*pointer-events-none absolute[^"]*sm:hidden[^"]*">[\s\S]*Đã lưu/)
  assert.doesNotMatch(rest.slice(rest.lastIndexOf('aria-live')), /Đã lưu/)
})

test('Topbar exposes the desktop sidebar toggle with matching aria-label, expanded state, and shortcut', async () => {
  const openHtml = await renderSfc('layout/Topbar.vue', { sidebarCollapsed: false })
  assert.match(openHtml, /aria-label="Thu gọn thanh bên"/)
  assert.match(openHtml, /aria-expanded="true"/)
  assert.match(openHtml, /aria-keyshortcuts="Control\+B Meta\+B"/)
  assert.match(openHtml, /m16 15-3-3 3-3/)

  const closedHtml = await renderSfc('layout/Topbar.vue', { sidebarCollapsed: true })
  assert.match(closedHtml, /aria-label="Mở rộng thanh bên"/)
  assert.match(closedHtml, /aria-expanded="false"/)
  assert.match(closedHtml, /m14 9 3 3-3 3/)
})

test('Sidebar collapses to a 72px icon rail that keeps the way home, sr-only labels, titles and counts', async () => {
  const groups = [{ id: 'work', label: 'Làm việc', items: [
    { id: 'tasks', title: 'Việc cần làm', icon: 'inbox', href: '#/viec', count: 5 },
    { id: 'overview', title: 'Tổng quan', icon: 'layout-dashboard', href: '#/tong-quan', count: 120 },
  ] }]
  const base = { groups, current: 'tasks', user: { username: 'giamdoc', name: 'Nguyễn Văn An' }, unit: 'Ban Giám đốc', canCreate: true }

  const expanded = await renderSfc('layout/Sidebar.vue', { ...base, collapsed: false })
  assert.doesNotMatch(expanded, /data-collapsed="true"|md:w-18|SSO/)
  assert.match(expanded, /Nguyễn Văn An[\s\S]*Ban Giám đốc/)
  assert.match(expanded, /href="#\/quy-trinh"[\s\S]*Tạo đề nghị/)

  assert.match(tagWith(await renderSfc('layout/Sidebar.vue', { ...base, canCreate: true, current: 'catalog' }), 'id="nav-create"'), /bg-blue-tint/, 'creating looks chosen on its page')
  assert.doesNotMatch(tagWith(await renderSfc('layout/Sidebar.vue', { ...base, canCreate: true, current: 'home' }), 'id="nav-create"'), /bg-blue-tint/)
  const collapsed = await renderSfc('layout/Sidebar.vue', { ...base, collapsed: true })
  assert.match(collapsed, /data-collapsed="true"/)
  assert.match(collapsed, /md:w-18/)
  assert.match(collapsed, /aria-label="Về trang chính"/)
  assert.match(collapsed, /aria-label="Làm việc"/)
  assert.match(collapsed, /title="Việc cần làm \(5\)"/)
  assert.match(collapsed, /<span class="sr-only">Việc cần làm<\/span>/)
  assert.match(collapsed, />99\+</)
  assert.match(collapsed, /aria-label="Tạo đề nghị"/)
  assert.doesNotMatch(collapsed, />Nguyễn Văn An</)
})

test('with no news the search field takes the click, not the empty place of the news over it', async () => {
  assert.match(await renderSfc('layout/Topbar.vue', { busy: '' }), /<div(?=[^>]*aria-live="polite")(?=[^>]*pointer-events-none)/)
})

test('the entries of the menu come all at once, when it is known which there are', async () => {
  const groups = [{ id: 'work', label: 'Làm việc', items: [{ id: 'home', title: 'Trang chính', icon: 'house', href: '#/' }] }]
  const page = await mountSfc('layout/Sidebar.vue', { groups, user: { name: 'A' }, canCreate: true, ready: false })
  assert.doesNotMatch(page.text, /Trang chính|Tạo đề nghị/)
  await page.give({ ready: true })
  assert.match(page.text, /Tạo đề nghị[\s\S]*Trang chính/)
  page.unmount()
})

test('managing folds away when asked, stays as it was left, and never hides the open page', async (t) => {
  const kept: Record<string, string> = {}, before = globalThis.localStorage
  globalThis.localStorage = { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => { kept[k] = v } } as unknown as Storage
  t.after(() => { globalThis.localStorage = before })
  const item = (id: string, title: string) => ({ id, title, icon: 'inbox', href: '#/' + id })
  const manage = { id: 'manage', label: 'Quản lý', items: [item('overview', 'Tổng quan'), item('admin', 'Quản lý quy trình')] }
  const apps = { id: 'apps', label: 'Ứng dụng', items: [item('app:kho', 'Nhập kho')] }
  const mount = (props: object) => mountSfc('layout/Sidebar.vue', { groups: [manage], user: { name: 'A' }, ...props })
  const busy = await mount({ groups: [apps, manage], current: 'admin' })
  assert.match(busy.text, /Tổng quan/, 'nothing is hidden from somebody new')
  await busy.click('nav-fold-manage')
  assert.doesNotMatch(busy.text, /Tổng quan/)
  assert.match(busy.text, /Quản lý quy trình/)
  busy.unmount()
  const again = await mount({ groups: [apps, manage] })
  assert.doesNotMatch(again.text, /Tổng quan/)
  again.unmount()
})

test('the bar of a phone holds the daily places and is not on a full-bleed page', async () => {
  const daily = [{ id: 'home', title: 'Trang chính', icon: 'house', href: '#/' }, { id: 'tasks', title: 'Việc cần làm', icon: 'inbox', href: '#/viec', count: 3 }]
  const html = await renderSfc('layout/AppShell.vue', { ...props, daily, current: 'tasks' })
  assert.match(html, /<nav[^>]*id="bottom-nav"[\s\S]*href="#\/viec" aria-current="page"[\s\S]*Việc cần làm/)
  assert.doesNotMatch(await renderSfc('layout/AppShell.vue', { ...props, daily, bleed: true }), /bottom-nav/)
})

test('the way back is in the page header, by the name of the place', async () => {
  assert.match(await renderSfc('layout/AppShell.vue', { ...props, back: { label: 'Việc cần làm', href: '#/viec' } }), /<main[\s\S]*href="#\/viec"[\s\S]*Việc cần làm[\s\S]*<h1/)
})

test('AppShell applies expanded margin by default and collapsed margin when stored in localStorage', async () => {
  const prev = globalThis.localStorage
  try {
    globalThis.localStorage = { getItem: () => null, setItem: () => {} } as unknown as Storage
    const expanded = await renderSfc('layout/AppShell.vue', props)
    assert.match(expanded, /md:ml-60/)
    assert.doesNotMatch(expanded, /md:ml-18/)

    globalThis.localStorage = { getItem: (k: string) => (k === 'placetflow-sidebar-collapsed' ? '1' : null), setItem: () => {} } as unknown as Storage
    const collapsed = await renderSfc('layout/AppShell.vue', props)
    assert.match(collapsed, /md:ml-18/)
    assert.match(collapsed, /data-collapsed="true"/)
    assert.match(collapsed, /aria-label="Mở rộng thanh bên"/)
  } finally {
    globalThis.localStorage = prev
  }
})

test('on a full-bleed page the menu stands as the icon rail; opening it there is not kept', async (t) => {
  const before = { matchMedia: globalThis.matchMedia, localStorage: globalThis.localStorage }
  t.after(() => { Object.assign(globalThis, before) })
  const stored: string[] = []
  Object.assign(globalThis, { matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }), localStorage: { getItem: () => null, setItem: (k: string) => { stored.push(k) }, removeItem() {} } })
  const page = await mountSfc('layout/AppShell.vue', { spec: null, ...props, bleed: true })
  const wide = () => !!page.find((p) => String(p.class ?? '').includes('md:ml-60'))
  assert.equal(wide(), false)
  ;(page.find((p) => p['aria-controls'] === 'sidebar' && p['aria-keyshortcuts'])!.props.onClick as () => void)()
  await page.settle()
  assert.equal(wide(), true)
  assert.deepEqual(stored, [])
})

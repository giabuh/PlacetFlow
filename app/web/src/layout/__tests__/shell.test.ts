// SPDX-License-Identifier: Apache-2.0
// The page frame: a full-bleed page (the canvas) drops the heading block but keeps one h1 for screen readers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mts'
import { toasts } from '../../ui/toast.ts'

const props = { groups: [], current: 'x', title: 'Khung vẽ', desc: 'Mô tả trang', crumb: 'x', user: { username: 'a', name: 'A' } }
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

test('a noHeader page drops the heading row and description, keeps padding and one sr-only h1', async () => {
  const html = await renderSfc('layout/AppShell.vue', { ...props, noHeader: true })
  assert.doesNotMatch(html, /Mô tả trang/)
  assert.equal(h1s(html), 1)
  assert.match(html, /<h1[^>]*sr-only[^>]*>Khung vẽ/)
  assert.match(html, /max-w-wide/)
})

test('good news takes the room of the breadcrumb in the top bar; only failures stay in the corner', async (t) => {
  t.after(() => { toasts.length = 0 })
  toasts.push({ id: 1, tone: 'good', title: 'Đã lưu', message: '' }, { id: 2, tone: 'bad', title: 'Chưa gửi được', message: '' })
  const html = await renderSfc('layout/AppShell.vue', props)
  const bar = html.slice(html.indexOf('<header'), html.indexOf('</header>'))
  assert.match(bar, /Đã lưu/)
  assert.doesNotMatch(bar, /Chưa gửi được/)
  const rest = html.slice(html.indexOf('</header>'))
  assert.match(rest, /Chưa gửi được/)
  assert.doesNotMatch(rest, /Đã lưu/)
})

test('Topbar exposes the desktop sidebar toggle with matching aria-label, expanded state, and shortcut', async () => {
  const openHtml = await renderSfc('layout/Topbar.vue', { crumb: 'Tổng quan', sidebarCollapsed: false })
  assert.match(openHtml, /aria-label="Thu gọn thanh bên"/)
  assert.match(openHtml, /aria-expanded="true"/)
  assert.match(openHtml, /aria-keyshortcuts="Control\+B Meta\+B"/)
  assert.match(openHtml, /m16 15-3-3 3-3/)

  const closedHtml = await renderSfc('layout/Topbar.vue', { crumb: 'Tổng quan', sidebarCollapsed: true })
  assert.match(closedHtml, /aria-label="Mở rộng thanh bên"/)
  assert.match(closedHtml, /aria-expanded="false"/)
  assert.match(closedHtml, /m14 9 3 3-3 3/)
})

test('Sidebar collapses to a 72px icon rail while preserving portal link, sr-only labels, titles, and count badges', async () => {
  const sampleGroups = [{ label: 'Làm việc', items: [
    { id: 'tasks', title: 'Hộp việc', icon: 'inbox', count: 5 },
    { id: 'overview', title: 'Tổng quan', icon: 'layout-dashboard', count: 120 },
  ] }]
  const base = { groups: sampleGroups, current: 'tasks', user: { username: 'giamdoc', name: 'Nguyễn Văn An' }, unit: 'Ban Giám đốc' }

  const expanded = await renderSfc('layout/Sidebar.vue', { ...base, collapsed: false })
  assert.doesNotMatch(expanded, /data-collapsed="true"/)
  assert.doesNotMatch(expanded, /md:w-18/)
  assert.match(expanded, /SSO · Đã xác thực/)
  assert.match(expanded, /Nguyễn Văn An/)

  const collapsed = await renderSfc('layout/Sidebar.vue', { ...base, collapsed: true })
  assert.match(collapsed, /data-collapsed="true"/)
  assert.match(collapsed, /md:w-18/)
  assert.match(collapsed, /aria-label="Về cổng ứng dụng"/)
  assert.match(collapsed, /<p class="sr-only">Làm việc<\/p>/)
  assert.match(collapsed, /title="Hộp việc \(5\)"/)
  assert.match(collapsed, /<span class="sr-only">Hộp việc<\/span>/)
  assert.match(collapsed, />99\+</)
  assert.doesNotMatch(collapsed, />SSO · Đã xác thực</)
  assert.doesNotMatch(collapsed, />Nguyễn Văn An</)
})

test('AppShell applies expanded margin by default and collapsed margin when stored in localStorage', async () => {
  const prev = globalThis.localStorage
  try {
    globalThis.localStorage = { getItem: () => null, setItem: () => {} } as unknown as Storage
    const expanded = await renderSfc('layout/AppShell.vue', props)
    assert.match(expanded, /md:ml-68/)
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

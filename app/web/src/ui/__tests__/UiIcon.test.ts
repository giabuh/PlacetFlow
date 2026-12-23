// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mts'

test('UiIcon draws the named icon at 18px, stroke 2, hidden from assistive tech', async () => {
  const html = await renderSfc('ui/UiIcon.vue', { name: 'inbox' })
  assert.ok(html.includes('width="18"') && html.includes('stroke-width="2"') && html.includes('aria-hidden="true"'))
  assert.ok(html.includes('<polyline'))
})

test('every icon name nav.ts uses is drawn by UiIcon, not the square fallback (the only 18-wide rect)', async () => {
  const { navGroups } = await import('../../layout/nav.ts')
  const names = new Set(navGroups({ roles: ['ban-giam-doc', 'quan-tri-quy-trinh', 'quan-tri-he-thong'], taskCount: 1, hasInsights: true, lienThong: true, hoiDap: true, reviewer: true, capPhat: true, processes: [{ key: 'a', name: 'A' }] }).flatMap((g) => g.items.map((i) => i.icon)))
  assert.equal(names.size, 14, 'Vai trò is a tab of Người dùng and Hỏi đáp lives on Tổng quan: neither has a sidebar icon')
  assert.ok(names.has('waypoints'))
  for (const name of names) assert.ok(!(await renderSfc('ui/UiIcon.vue', { name })).includes('<rect width="18" height="18" x="3"'), name)
})

test('UiIcon: an unknown name is a plain square', async () => {
  const html = await renderSfc('ui/UiIcon.vue', { name: 'nope' })
  assert.ok(html.includes('<rect') && !html.includes('<path'))
})

test('git-compare is the Lucide drawing: two circles and two paths', async () => {
  const html = await renderSfc('ui/UiIcon.vue', { name: 'git-compare' })
  assert.equal(html.match(/<circle/g)!.length, 2)
  assert.ok(html.includes('M13 6h3a2 2 0 0 1 2 2v7') && html.includes('M11 18H8a2 2 0 0 1-2-2V9'))
})

test('panel-left-close and panel-left-open draw the Lucide sidebar toggle icons', async () => {
  const close = await renderSfc('ui/UiIcon.vue', { name: 'panel-left-close' })
  const open = await renderSfc('ui/UiIcon.vue', { name: 'panel-left-open' })
  assert.ok(close.includes('M9 3v18') && close.includes('m16 15-3-3 3-3'))
  assert.ok(open.includes('M9 3v18') && open.includes('m14 9 3 3-3 3'))
})

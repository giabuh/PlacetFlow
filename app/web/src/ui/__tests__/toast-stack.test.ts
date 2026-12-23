// SPDX-License-Identifier: Apache-2.0
// Good news stays off the controls of the page: with the top bar it shows there, in the room of the breadcrumb. A failure keeps its whole text in the
// corner and is never hidden.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../dev/mount-sfc.mts'
import { toasts } from '../toast.ts'

const three = () => toasts.push({ id: 1, tone: 'good', title: 'Một', message: '' }, { id: 2, tone: 'bad', title: 'Hai', message: '' }, { id: 3, tone: 'good', title: 'Ba', message: 'Phiếu 7' })
const live = (page: MountedPage) => page.find((p) => p['aria-live'] === 'polite')!

test('of several notices on a phone the last good one and every failure show', async (t) => {
  t.after(() => { toasts.length = 0 })
  three()
  const page = await mountSfc('ui/UiToastStack.vue', {})
  const stack = live(page)
  assert.match(String(stack.props.class), /(^| )top-3\.5 .*sm:top-auto/)
  assert.deepEqual(stack.children.filter((c) => /shadow-overlay/.test(String(c.props.class))).map((c) => /max-sm:not-last:hidden/.test(String(c.props.class))), [true, false, true])
  page.unmount()
})

test('with a top bar the corner holds failures only, and the bar the last good news until it is closed', async (t) => {
  t.after(() => { toasts.length = 0 })
  three()
  const stack = await mountSfc('ui/UiToastStack.vue', { topBar: true })
  assert.match(stack.text, /Hai/)
  assert.doesNotMatch(stack.text, /Một|Ba/)
  stack.unmount()
  const bar = await mountSfc('ui/UiNotice.vue', {})
  assert.match(bar.text, /Ba.*Phiếu 7/)
  assert.doesNotMatch(bar.text, /Một|Hai/)
  ;(bar.find((p) => p['aria-label'] === 'Đóng thông báo')!.props.onClick as () => void)()
  await bar.settle()
  assert.deepEqual(toasts.map((x) => x.id), [2], 'the older news it replaced does not come back')
  assert.doesNotMatch(bar.text, /Một|Ba/)
  assert.ok(live(bar), 'the region stays, so the next one is read out')
  bar.unmount()
})

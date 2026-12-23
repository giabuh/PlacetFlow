// SPDX-License-Identifier: Apache-2.0
// On a phone the notices stay off the main button at the bottom, and only the last good news shows; a failure is never hidden.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../dev/mount-sfc.mts'
import { toasts } from '../toast.ts'

test('of several notices on a phone the last good one and every failure show', async (t) => {
  t.after(() => { toasts.length = 0 })
  toasts.push({ id: 1, tone: 'good', title: 'Một', message: '' }, { id: 2, tone: 'bad', title: 'Hai', message: '' }, { id: 3, tone: 'good', title: 'Ba', message: '' })
  const page = await mountSfc('ui/UiToastStack.vue', {})
  const stack = page.find((p) => p['aria-live'] === 'polite')!
  assert.match(String(stack.props.class), /(^| )top-3\.5 .*sm:top-auto/)
  assert.deepEqual(stack.children.filter((c) => /shadow-overlay/.test(String(c.props.class))).map((c) => /max-sm:not-last:hidden/.test(String(c.props.class))), [true, false, true])
})

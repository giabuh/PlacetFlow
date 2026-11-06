// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mjs'

test('NavIcon draws the named icon at 17px, stroke 2, hidden from assistive tech', async () => {
  const html = await renderSfc('layout/NavIcon.vue', { name: 'inbox' })
  assert.ok(html.includes('size-4.25') && html.includes('stroke-width="2"') && html.includes('aria-hidden="true"'))
  assert.ok(html.includes('<polyline'))
})

test('NavIcon: an unknown name is a plain square', async () => {
  const html = await renderSfc('layout/NavIcon.vue', { name: 'nope' })
  assert.ok(html.includes('<rect') && !html.includes('<path'))
})

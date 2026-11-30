// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mts'

test('PageTabs: one link per tab to its own address, only the current one marked', async () => {
  const html = await renderSfc('layout/PageTabs.vue', { tabs: [{ id: 'admin', title: 'Quy trình' }, { id: 'quyChe', title: 'Quy chế' }], current: 'quyChe' })
  assert.ok(html.includes('href="#/quy-che"'))
  assert.equal(html.match(/aria-current="page"/g).length, 1)
})

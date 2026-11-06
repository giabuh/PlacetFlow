// SPDX-License-Identifier: Apache-2.0
// The canvas keeps its old look: the core components render today's classes under provide('legacyTheme', true).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { renderSfc } from '../../../dev/render-sfc.mjs'

const legacy = { legacyTheme: true }

test('UiButton primary: pill with a pressable edge, legacy keeps the old look', async () => {
  const slots = { default: () => 'Lưu' }
  const fresh = await renderSfc('ui/UiButton.vue', { variant: 'primary' }, slots)
  assert.match(fresh, /rounded-full/)
  assert.match(fresh, /shadow-press/)
  const old = await renderSfc('ui/UiButton.vue', { variant: 'primary' }, slots, legacy)
  assert.match(old, /rounded-button/)
  assert.match(old, /shadow-subtle/)
  assert.doesNotMatch(old, /shadow-press|rounded-full/)
})

test('UiPanel: 3D card, legacy keeps the flat border', async () => {
  const slots = { default: () => 'x' }
  const fresh = await renderSfc('ui/UiPanel.vue', { title: 'T' }, slots)
  assert.match(fresh, /border-2/)
  assert.match(fresh, /border-b-4/)
  const old = await renderSfc('ui/UiPanel.vue', { title: 'T' }, slots, legacy)
  assert.doesNotMatch(old, /border-2|border-b-4/)
})

test('UiDialog: the teleported root carries data-theme-legacy only under legacy (source text; Teleport is not in the HTML)', () => {
  const src = readFileSync(new URL('../UiDialog.vue', import.meta.url), 'utf8')
  assert.match(src, /inject\('legacyTheme', false\)/)
  assert.match(src, /:data-theme-legacy="legacy \? '' : undefined"/)
  assert.match(src, /border border-ash shadow-pop/)
  assert.match(src, /border-2 border-card-border shadow-overlay/)
})

// SPDX-License-Identifier: Apache-2.0
// The page frame: a full-bleed page (the canvas) drops the heading block but keeps one h1 for screen readers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mjs'

const props = { groups: [], current: 'x', title: 'Khung vẽ', desc: 'Mô tả trang', crumb: 'x', user: { username: 'a', name: 'A' } }
const h1s = (html) => html.match(/<h1/g)?.length ?? 0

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

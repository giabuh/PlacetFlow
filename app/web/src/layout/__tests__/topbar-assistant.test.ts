// SPDX-License-Identifier: Apache-2.0
// The assistant is opened from the top bar at every width, so nothing floats over the work.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mts'

test('the top bar offers the assistant by its name, and only to whoever has it', async () => {
  const button = async (props: Record<string, unknown>) => /<button[^>]*aria-controls="tro-ly"[^>]*>[\s\S]*?<\/button>/.exec(await renderSfc('layout/Topbar.vue', props))?.[0]
  assert.equal(await button({}), undefined)
  const closed = await button({ assistant: false })
  assert.match(closed!, /aria-expanded="false"[\s\S]*Trợ lý/)
  assert.doesNotMatch(closed!, /\b(?:sm|md|lg):hidden\b/)
  assert.match((await button({ assistant: true }))!, /aria-expanded="true"/)
})

test('an answer that came while the assistant was closed is marked on its button, for a reader too', async () => {
  assert.doesNotMatch(await renderSfc('layout/Topbar.vue', { assistant: false }), /câu trả lời mới/)
  assert.match(await renderSfc('layout/Topbar.vue', { assistant: false, unread: true }), /Trợ lý[\s\S]*, có câu trả lời mới[\s\S]*id="assistant-unread"/)
})

test('on a wide screen the page and the failures in its corner move aside for the open assistant', async () => {
  const props = { groups: [], title: 'Trang', user: { username: 'a', name: 'A' } }
  assert.match(await renderSfc('layout/AppShell.vue', { ...props, assistant: true }), /dock:mr-assistant[\s\S]*dock:right-beside-assistant/)
  assert.doesNotMatch(await renderSfc('layout/AppShell.vue', { ...props, assistant: false }), /dock:/)
})

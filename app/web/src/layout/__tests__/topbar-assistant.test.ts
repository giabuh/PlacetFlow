// SPDX-License-Identifier: Apache-2.0
// The assistant is opened from the top bar at every width, so nothing floats over the work.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mts'

test('the top bar offers the assistant by its name, and only to whoever has it', async () => {
  const button = async (props: Record<string, unknown>) => /<button[^>]*aria-controls="tro-ly-noi"[^>]*>[\s\S]*?<\/button>/.exec(await renderSfc('layout/Topbar.vue', props))?.[0]
  assert.equal(await button({}), undefined)
  const closed = await button({ assistant: false })
  assert.match(closed!, /aria-expanded="false"[\s\S]*Trợ lý/)
  assert.doesNotMatch(closed!, /\b(?:sm|md|lg):hidden\b/)
  assert.match((await button({ assistant: true }))!, /aria-expanded="true"/)
})

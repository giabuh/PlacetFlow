// SPDX-License-Identifier: Apache-2.0
// On a phone the assistant is opened from the top bar, so nothing floats over the work.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mts'

test('the top bar offers the assistant on phones only, and only to whoever has it', async () => {
  const button = async (props: object) => /<button[^>]*aria-controls="tro-ly-noi"[^>]*>/.exec(await renderSfc('layout/Topbar.vue', { crumb: 'Hộp việc', ...props }))?.[0]
  assert.equal(await button({}), undefined)
  const closed = await button({ assistant: false })
  assert.match(closed!, /\bsm:hidden\b/)
  assert.match(closed!, /aria-label="Mở trợ lý"/)
  assert.match(closed!, /aria-expanded="false"/)
  const open = await button({ assistant: true })
  assert.match(open!, /aria-label="Đóng trợ lý"/)
  assert.match(open!, /aria-expanded="true"/)
})

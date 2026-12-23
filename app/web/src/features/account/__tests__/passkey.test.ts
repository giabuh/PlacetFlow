// SPDX-License-Identifier: Apache-2.0
// Confirming with a fingerprint or a face: whether this person has it, and the one next step.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'

test('says whether it is set up, and offers the one next step', async () => {
  const none = await mountSfc('features/account/Passkey.vue', { callApi: async () => ({ registered: false }) })
  assert.match(none.text, /Chưa cài đặt[\s\S]*Cài đặt trên máy này/)
  const has = await mountSfc('features/account/Passkey.vue', { callApi: async () => ({ registered: true }) })
  assert.match(has.text, /Đã sẵn sàng[\s\S]*Về trang chính[\s\S]*Thêm thiết bị khác/)
})

test('an unread state is not called "not set up", and can be asked again', async () => {
  let down = true
  const page = await mountSfc('features/account/Passkey.vue', { callApi: async () => { if (down) throw new Error('x'); return { registered: true } } })
  assert.match(page.text, /Chưa kiểm tra được/)
  assert.doesNotMatch(page.text, /Chưa cài đặt/)
  assert.equal(page.el('passkey-add'), null)
  down = false
  await page.press('Thử lại')
  assert.match(page.text, /Đã sẵn sàng/)
})

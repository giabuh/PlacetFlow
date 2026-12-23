// SPDX-License-Identifier: Apache-2.0
// The tablet that gives numbers: a failed load can be tried again, and a visitor cannot walk out of it into the app of whoever set it up.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { apiError } from '../../../core/api-error.ts'
import { dichVuChiTiet } from '../../../../dev/fixtures.ts'

// After mount-sfc has registered the loader: the real client is for the browser only.
const { kc } = await import('../../../core/api.ts')
globalThis.location ??= { origin: 'http://may', hash: '' } as Location

test('a load that failed is tried again on the spot', async () => {
  let hong = true
  const page = await mountSfc('features/dich-vu/Kiosk.vue', { ma: 'ho-tich', callApi: async () => { if (hong) throw apiError(502, null); return dichVuChiTiet() } })
  assert.match(page.text, /Chưa tải được dịch vụ/)
  hong = false
  await page.press('Thử lại')
  assert.match(page.text, /Số căn cước công dân/)
  page.unmount()
})

test('a service that is not there has a way back instead of a second try', async () => {
  const page = await mountSfc('features/dich-vu/Kiosk.vue', { ma: 'x', callApi: async () => { throw apiError(404, null) } })
  assert.match(page.text, /Không tìm thấy dịch vụ này/)
  assert.doesNotMatch(page.text, /Thử lại/)
  assert.match(page.text, /Về trang chính/)
  page.unmount()
})

test('leaving asks first, then for the password of the account behind the screen', async () => {
  const asked: { prompt?: string; redirectUri?: string }[] = []
  Object.assign(kc, { login: async (o: { prompt?: string }) => { asked.push(o) } })
  const page = await mountSfc('features/dich-vu/Kiosk.vue', { ma: 'ho-tich', callApi: async () => dichVuChiTiet() })
  await page.press('Thoát')
  assert.equal(asked.length, 0, 'one touch does not leave')
  assert.match(page.text, /mật khẩu của tài khoản/)
  await page.press('Ở lại')
  assert.doesNotMatch(page.text, /mật khẩu của tài khoản/)
  await page.press('Thoát')
  await page.press('Nhập mật khẩu để thoát')
  assert.equal(asked[0].prompt, 'login')
  assert.match(asked[0].redirectUri!, /\/#\/$/)
  page.unmount()
})

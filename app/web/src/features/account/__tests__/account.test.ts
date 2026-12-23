// SPDX-License-Identifier: Apache-2.0
// The account page: what it shows, what each button asks Keycloak for, and what it says when the person comes back.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { noteAction } from '../../../core/account-action.ts'
import { parseRoute, routeOf } from '../../../core/router.ts'

const { kc } = await import('../../../core/api.ts') // after the hook of mount-sfc, which swaps it
const HERE = 'http://x/#/tai-khoan'
async function open(t: TestContext, ended?: { status: string; action: string; from?: string }) {
  const asked: unknown[] = []
  Object.assign(kc, { authServerUrl: '/auth', realm: 'placetflow', login: async (o: unknown) => { asked.push(o) },
    tokenParsed: { family_name: 'Hoàng', given_name: 'Thu Hà', preferred_username: 'tp.mkt', email: 'tp.mkt@x.vn' } })
  const before = globalThis.location
  t.after(() => { globalThis.location = before })
  const at = (hash: string) => { globalThis.location = { hash, href: 'http://x/' + hash } as Location }
  if (ended) { at(ended.from ?? '#/tai-khoan'); noteAction(ended.status, ended.action) }
  at('#/tai-khoan')
  const page = await mountSfc('features/account/Account.vue', {})
  await page.settle()
  return { page, asked }
}

test('it says who the person is and that only an administrator changes it', async (t) => {
  const { page } = await open(t)
  for (const s of ['Hoàng Thu Hà', 'tp.mkt', 'tp.mkt@x.vn', 'Chỉ người quản trị sửa được họ tên và email', 'Chưa cài đặt', 'Cài đặt trên máy này']) assert.ok(page.text.includes(s), s)
  assert.doesNotMatch(page.text, /passkey|Đã đổi mật khẩu/i)
})

test('each button opens its Keycloak page and comes back here', async (t) => {
  const { page, asked } = await open(t)
  await page.click('change-password')
  await page.click('passkey-add')
  assert.deepEqual(asked, [{ action: 'UPDATE_PASSWORD', redirectUri: HERE }, { action: 'webauthn-register-passwordless', redirectUri: HERE }])
})

test('coming back says how it ended, once, and only where it started', async (t) => {
  for (const [status, action, said] of [
    ['success', 'UPDATE_PASSWORD', /Đã đổi mật khẩu/], ['cancelled', 'UPDATE_PASSWORD', /Mật khẩu cũ vẫn dùng được/], ['error', 'UPDATE_PASSWORD', /Chưa đổi được mật khẩu/],
    ['success', 'webauthn-register-passwordless', /Đã cài đặt trên máy này/], ['cancelled', 'webauthn-register-passwordless', /chưa được cài đặt/]] as const) {
    assert.match((await open(t, { status, action })).page.text, said)
    assert.doesNotMatch((await open(t)).page.text, said, 'the second visit is quiet')
  }
  // A passkey registered from a task is told there, not on a later visit here.
  assert.doesNotMatch((await open(t, { status: 'cancelled', action: 'webauthn-register-passwordless', from: '#/viec/1' })).page.text, /dừng giữa chừng/)
})

test('an unread state is not called "not set up", and can be asked again', async (t) => {
  let down = true
  Object.assign(kc, { tokenParsed: {} })
  const page = await mountSfc('features/account/Account.vue', { callApi: async () => { if (down) throw new Error('x'); return { registered: true } } })
  assert.match(page.text, /Chưa kiểm tra được/)
  assert.doesNotMatch(page.text, /Chưa cài đặt/)
  assert.equal(page.el('passkey-add'), null)
  down = false
  await page.press('Thử lại')
  assert.match(page.text, /Đã sẵn sàng[\s\S]*Thêm thiết bị khác/)
})

test('the old address still opens the page', () => {
  assert.equal(parseRoute('#/passkey').name, 'account')
  assert.equal(routeOf('account'), '#/tai-khoan')
})

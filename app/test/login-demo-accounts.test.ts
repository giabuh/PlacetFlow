// SPDX-License-Identifier: Apache-2.0
// The sign-in page's sample-account list names exactly the users of each demo realm.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import vm from 'node:vm'

const platform = new URL('../../platform/keycloak/', import.meta.url)
const script = new URL('themes/placetflow/login/resources/js/demo-accounts.js', platform)
const skip = existsSync(script) ? false : 'platform/ is outside the Docker build context'

test('each demo realm and its sample-account list hold the same users', { skip }, () => {
  // Run the script with a stub document so its ACCOUNTS table is read as the page would; start() stops at the missing form.
  const src = readFileSync(script, 'utf8').replace('function show(list)', 'globalThis.ACCOUNTS = ACCOUNTS; function show(list)')
  const ctx: { document: { readyState: string; getElementById: () => null }; ACCOUNTS?: Record<string, Array<[string, ...unknown[]]>> } = { document: { readyState: 'complete', getElementById: () => null } }
  vm.runInNewContext(src, ctx)
  for (const [mau, file] of [['doanh-nghiep', 'realm-doanh-nghiep.json'], ['truong', 'realm-placetflow.json']]) {
    const realm = JSON.parse(readFileSync(new URL(file, platform), 'utf8')) as { users: Array<{ username: string }> }
    const users = realm.users.map((u) => u.username).filter((u) => !u.startsWith('service-account')).sort()
    assert.deepEqual(Array.from(ctx.ACCOUNTS![mau], (a) => a[0]).sort(), users, mau) // Array.from: a vm array has another prototype
  }
  const sach = JSON.parse(readFileSync(new URL('realm-sach.json', platform), 'utf8')) as { loginTheme: string }
  assert.equal(sach.loginTheme, 'placetflow') // the clean realm shares the theme; /public/to-chuc answers mau = null there
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const dir = new URL('../../platform/keycloak/', import.meta.url)
const skip = existsSync(dir) ? false : 'platform/ is outside the Docker build context'
const load = name => JSON.parse(readFileSync(new URL(name, dir), 'utf8'))
const demo = skip ? null : load('realm-dxos.json')
const sach = skip ? null : load('realm-sach.json')

test('clean realm has the same clients as the demo realm', { skip }, () => {
  assert.deepEqual(sach.clients, demo.clients)
  assert.equal(sach.realm, demo.realm)
})

test('clean realm has a single administrator user', { skip }, () => {
  assert.deepEqual(sach.users.map(u => u.username), ['quan.tri'])
})

test('every role a user holds is defined in the realm', { skip }, () => {
  const defined = new Set(sach.roles.realm.map(r => r.name))
  for (const u of sach.users) {
    for (const r of u.realmRoles.filter(r => r !== 'default-roles-dxos')) assert.ok(defined.has(r), `${u.username} holds undefined role ${r}`)
  }
})

test('clean realm carries no school roles', { skip }, () => {
  const names = sach.roles.realm.map(r => r.name)
  assert.ok(!names.includes('sinh-vien') && !names.includes('ctsv'))
  assert.ok(!sach.users.some(u => u.realmRoles.some(r => r === 'sinh-vien' || r === 'ctsv')))
})

test('both realms use the Vietnamese login theme, which names no organization', { skip }, () => {
  for (const realm of [demo, sach]) {
    assert.equal(realm.loginTheme, 'dxos')
    assert.equal(realm.internationalizationEnabled, true)
    assert.equal(realm.defaultLocale, 'vi')
    assert.deepEqual(realm.supportedLocales, ['vi'])
  }
  // The realm is imported once: a name changed in the app could not follow it here.
  const messages = readFileSync(new URL('themes/dxos/login/messages/messages_vi.properties', dir), 'utf8')
  for (const line of ['loginTitle=Đăng nhập', 'loginTitleHtml=Đăng nhập', 'loginAccountTitle=Đăng nhập']) assert.ok(messages.includes(line), line)
  assert.ok(!messages.includes('{0}'))
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

type RealmClient = {
  clientId: string
  redirectUris: string[]
  webOrigins: string[]
  publicClient?: boolean
  serviceAccountsEnabled?: boolean
  standardFlowEnabled?: boolean
  directAccessGrantsEnabled?: boolean
  secret?: string
}

type RealmRole = {
  name: string
  description?: string
  composite?: boolean
  composites?: { realm?: string[] }
}

type RealmUser = {
  username: string
  serviceAccountClientId?: string
  realmRoles: string[]
  clientRoles?: Record<string, string[]>
}

type RealmConfig = {
  realm: string
  attributes?: { frontendUrl?: string }
  clients: RealmClient[]
  roles: { realm: RealmRole[] }
  users: RealmUser[]
  loginTheme?: string
  internationalizationEnabled?: boolean
  defaultLocale?: string
  supportedLocales?: string[]
  adminEventsEnabled?: boolean
  adminEventsDetailsEnabled?: boolean
  bruteForceProtected?: boolean
  permanentLockout?: boolean
  failureFactor: number
  passwordPolicy: string
}

const dir = new URL('../../platform/keycloak/', import.meta.url)
const skip = existsSync(dir) ? false : 'platform/ is outside the Docker build context'
const load: (name: string) => RealmConfig = name => JSON.parse(readFileSync(new URL(name, dir), 'utf8'))
const demo: RealmConfig = skip ? null! : load('realm-placetflow.json')
const sach: RealmConfig = skip ? null! : load('realm-sach.json')
const doanh: RealmConfig = skip ? null! : load('realm-doanh-nghiep.json')

test('clean realm has the same clients as the demo realm', { skip }, () => {
  assert.deepEqual(sach.clients, demo.clients)
  assert.equal(sach.realm, demo.realm)
})

test('both realms set frontendUrl to PUBLIC_URL/auth and placetflow-web redirects to 9080 and PUBLIC_URL', { skip }, () => {
  for (const realm of [demo, sach, doanh]) {
    assert.equal(realm.attributes?.frontendUrl, '${PUBLIC_URL}/auth')
    const web = realm.clients.find(c => c.clientId === 'placetflow-web')!
    for (const u of ['${PUBLIC_URL}/*', 'http://localhost:9080/*', 'http://127.0.0.1:9080/*', 'http://localhost:5173/*']) {
      assert.ok(web.redirectUris.includes(u), `missing redirectUri ${u}`)
    }
    assert.ok(!web.redirectUris.includes('http://localhost:8000/*'))
    for (const u of web.redirectUris) {
      assert.ok(!u.slice(0, -1).includes('*'), `wildcard in middle of ${u}`)
    }
    for (const o of ['${PUBLIC_URL}', 'http://localhost:9080', 'http://127.0.0.1:9080', 'http://localhost:5173']) {
      assert.ok(web.webOrigins.includes(o), `missing webOrigin ${o}`)
    }
    assert.ok(!web.webOrigins.includes('http://localhost:8000'))
  }
})

test('enterprise realm has the same clients and realm name as the demo realm', { skip }, () => {
  assert.deepEqual(doanh.clients, demo.clients)
  assert.equal(doanh.realm, demo.realm)
})

test('clean realm has a single administrator user', { skip }, () => {
  assert.deepEqual(sach.users.filter(u => !u.serviceAccountClientId).map(u => u.username), ['quan.tri'])
})

test('every role a user holds is defined in the realm', { skip }, () => {
  for (const realm of [sach, doanh]) {
    const defined = new Set(realm.roles.realm.map(r => r.name))
    for (const u of realm.users) {
      for (const r of u.realmRoles.filter(r => r !== 'default-roles-placetflow')) assert.ok(defined.has(r), `${u.username} holds undefined role ${r}`)
    }
    for (const r of realm.roles.realm.flatMap(r => r.composites?.realm ?? [])) assert.ok(defined.has(r), `composite holds undefined role ${r}`)
  }
})

test('enterprise realm has exactly the demo accounts of the plan', { skip }, () => {
  // default-roles-placetflow is Keycloak's own baseline role, not a plan role
  const users = doanh.users.filter(u => !u.serviceAccountClientId).map(u => [u.username, u.realmRoles.filter(r => r !== 'default-roles-placetflow').sort()])
  assert.deepEqual(Object.fromEntries(users), {
    admin: ['admin'], 'qt.hethong': ['quan-tri-he-thong'], 'qt.quytrinh': ['nhan-vien', 'qt-tai-chinh', 'quan-tri-quy-trinh'],
    giamdoc: ['ban-giam-doc', 'nhan-vien'], 'tp.mkt': ['nhan-vien', 'tp-mkt'], 'nv.mkt': ['nhan-vien'],
    'nv.kho': ['nhan-vien'], 'tp.kho': ['nhan-vien', 'tp-kho'], 'tp.mh': ['nhan-vien', 'tp-mh'], 'nv.mh': ['nhan-vien'],
    ketoan: ['ke-toan', 'nhan-vien', 'tp-ktoan'],
  })
})

test('clean realm carries no school roles', { skip }, () => {
  const names = sach.roles.realm.map(r => r.name)
  assert.ok(!names.includes('sinh-vien') && !names.includes('ctsv'))
  assert.ok(!sach.users.some(u => u.realmRoles.some(r => r === 'sinh-vien' || r === 'ctsv')))
})

test('both realms use the Vietnamese login theme, which names no organization', { skip }, () => {
  for (const realm of [demo, sach]) {
    assert.equal(realm.loginTheme, 'placetflow')
    assert.equal(realm.internationalizationEnabled, true)
    assert.equal(realm.defaultLocale, 'vi')
    assert.deepEqual(realm.supportedLocales, ['vi'])
  }
  // The realm is imported once: a name changed in the app could not follow it here.
  const messages = readFileSync(new URL('themes/placetflow/login/messages/messages_vi.properties', dir), 'utf8')
  for (const line of ['loginTitle=Đăng nhập', 'loginTitleHtml=Đăng nhập', 'loginAccountTitle=Đăng nhập']) assert.ok(messages.includes(line), line)
  // {0} is the client name on the consent page (or the account in differentUserAuthenticated); the login titles must not take any.
  assert.ok(!messages.split('\n').some(l => l.includes('{0}') && !/^(oauthGrant|differentUserAuthenticated|invalidPassword)/.test(l)))
})

type ProfileAttribute = { name: string; permissions: { view: string[]; edit: string[] } }
test('every realm: names and e-mail are changed by administrators only, weak passwords and guessing are refused', { skip }, () => {
  for (const realm of [demo, sach, doanh]) {
    const profile = (realm as unknown as { components: Record<string, { config: Record<string, string[]> }[]> }).components['org.keycloak.userprofile.UserProfileProvider']![0]!
    const attributes = (JSON.parse(profile.config['kc.user.profile.config']![0]!) as { attributes: ProfileAttribute[] }).attributes
    for (const name of ['firstName', 'lastName', 'email']) {
      const rights = attributes.find((a) => a.name === name)!.permissions
      assert.deepEqual([rights.edit, rights.view], [['admin'], ['admin', 'user']], name)
    }
    assert.equal(realm.passwordPolicy, 'length(8) and notUsername and notEmail')
    // Locked for a while, never for good: otherwise anybody could shut a colleague out.
    assert.deepEqual([realm.bruteForceProtected, realm.permanentLockout, realm.failureFactor], [true, false, 10])
  }
})

const saUser = (realm: RealmConfig, client: string): RealmUser | undefined => realm.users.find(u => u.serviceAccountClientId === client)

test('both realms define quan-tri-he-thong', { skip }, () => {
  for (const realm of [demo, sach]) {
    const role = realm.roles.realm.find(r => r.name === 'quan-tri-he-thong')
    assert.equal(role?.description, 'Quản trị người dùng và phân quyền')
  }
})

test('demo realm defines composite admin role and user; clean realm has neither', { skip }, () => {
  const superAdmin = demo.roles.realm.find(r => r.name === 'admin')
  assert.equal(superAdmin?.description, 'Quản trị toàn quyền hệ thống')
  assert.equal(superAdmin?.composite, true)
  for (const r of ['quan-tri-he-thong', 'quan-tri-quy-trinh', 'ban-giam-doc', 'ctsv', 'phong-dao-tao']) {
    assert.ok(superAdmin?.composites?.realm?.includes(r), `admin composite missing ${r}`)
  }
  const demoAdmin = demo.users.find(u => u.username === 'admin')
  assert.deepEqual(demoAdmin?.realmRoles, ['default-roles-placetflow', 'admin'])

  assert.equal(sach.roles.realm.find(r => r.name === 'admin'), undefined)
  assert.equal(sach.users.find(u => u.username === 'admin'), undefined)
})

test('placetflow-users is a service client only', { skip }, () => {
  const c = demo.clients.find(c => c.clientId === 'placetflow-users')!
  assert.equal(c.publicClient, false)
  assert.equal(c.serviceAccountsEnabled, true)
  assert.equal(c.standardFlowEnabled, false)
  assert.equal(c.directAccessGrantsEnabled, false)
  assert.equal(c.secret, '${USERS_CLIENT_SECRET}')
})

test('placetflow-users service account has user rights and manage-realm', { skip }, () => {
  for (const realm of [demo, sach]) {
    const roles = saUser(realm, 'placetflow-users')!.clientRoles!['realm-management']
    // view-clients/manage-clients: plugin clients (the gateway keeps them to plugin-* clients, platform/apisix/apisix.yaml).
    assert.ok(roles.every(r => ['view-users', 'query-users', 'manage-users', 'view-realm', 'manage-realm', 'view-clients', 'manage-clients'].includes(r)), roles.join())
    for (const r of ['view-users', 'query-users', 'manage-users', 'manage-realm', 'view-clients', 'manage-clients']) assert.ok(roles.includes(r), r)
  }
})

test('placetflow-bff has no realm-management rights', { skip }, () => {
  for (const realm of [demo, sach]) assert.ok(!saUser(realm, 'placetflow-bff')?.clientRoles?.['realm-management'])
})

test('admin events are on, without request details', { skip }, () => {
  for (const realm of [demo, sach]) {
    assert.equal(realm.adminEventsEnabled, true)
    assert.equal(realm.adminEventsDetailsEnabled, false)
  }
})

test('only the system administrators hold quan-tri-he-thong', { skip }, () => {
  const holders: (realm: RealmConfig) => string[] = realm => realm.users.filter(u => u.realmRoles?.includes('quan-tri-he-thong')).map(u => u.username)
  assert.deepEqual(holders(demo), ['qt.hethong'])
  assert.deepEqual(demo.users.find(u => u.username === 'qt.hethong')!.realmRoles, ['default-roles-placetflow', 'quan-tri-he-thong'])
  assert.ok(!holders(demo).includes('qt.quytrinh'))
  assert.deepEqual(holders(sach), ['quan.tri'])
})

test('no realm description exceeds the Keycloak varchar(255) column', { skip }, () => {
  const walk = (o: unknown, f: string): void => { if (o && typeof o === 'object') for (const k in o) typeof (o as Record<string, unknown>)[k] === 'string' && k === 'description' ? assert.ok(Buffer.byteLength((o as Record<string, string>)[k]) <= 255, `${f}: description of ${(o as Record<string, unknown>).clientId || (o as Record<string, unknown>).name} is too long`) : walk((o as Record<string, unknown>)[k], f) }
  for (const f of ['realm-placetflow.json', 'realm-sach.json']) walk(load(f), f)
})

test('both realms slow down password guessing and refuse short passwords', { skip }, () => {
  for (const realm of [demo, sach]) {
    assert.equal(realm.bruteForceProtected, true)
    // Temporary lockout only: a permanent one would let anyone lock the administrator out by guessing.
    assert.equal(realm.permanentLockout, false)
    assert.ok(realm.failureFactor > 0 && realm.failureFactor <= 10)
    assert.match(realm.passwordPolicy, /\blength\(8\)/)
    assert.match(realm.passwordPolicy, /\bnotUsername\b/)
  }
})

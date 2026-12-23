// SPDX-License-Identifier: Apache-2.0
// Users, units and roles as the administrator works them: who is told what after a save.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { ref } from 'vue'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { apiError, noAnswer } from '../../../core/api-error.ts'
import { NAVIGATE, RELOAD, RUN } from '../../../core/run.ts'

register('../../ekg/__tests__/api-feed-hook.mts', import.meta.url)
const { kc } = await import('../../../core/api.ts') as unknown as { kc: { tokenParsed?: unknown } }
kc.tokenParsed = { sub: 'me' }

type Call = { path: string; method: string; body?: Record<string, unknown> }
const PERSON = { id: 'u-1', username: 'an', firstName: 'An', lastName: 'Nguyễn', email: 'an@x.vn', enabled: true, roles: [], unit: null, title: '', hasPassword: true }
const LOCKED = { ...PERSON, id: 'u-0', username: 'khoa', firstName: 'Khóa', enabled: false }
const OTHER = { ...PERSON, id: 'u-2', username: 'binh', firstName: 'Bình', email: 'binh@x.vn' }
async function open(file: string, answer: (c: Call) => unknown, props: Record<string, unknown> = {}) {
  const calls: Call[] = []
  ;(globalThis as unknown as { __api: unknown }).__api = async (path: string, o: { method?: string; body?: Record<string, unknown> } = {}) => {
    const call = { path, method: o.method ?? 'GET', body: o.body }
    calls.push(call)
    return answer(call) ?? (path.startsWith('/users') ? { rows: [], total: 0 } : { rows: [], unlabeled: [], fallback: 'Ban Giám đốc' })
  }
  const page = await mountSfc(`features/org/${file}.vue`, { busy: '', ...props, provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0), [NAVIGATE]: () => {} } })
  const settle = async () => { for (let i = 0; i < 5; i++) await page.settle() }
  await settle()
  return { page, calls, settle, sent: () => calls.filter((c) => c.method !== 'GET') }
}
const type = async (page: MountedPage, id: string, value: string) => {
  const el = page.need(id)
  el.value = value
  ;(el.props['onUpdate:modelValue'] as (v: string) => void)(value)
  ;(el.props.onInput as (() => void) | undefined)?.()
  await page.settle()
}
const key = async (page: MountedPage, id: string, name: string) => {
  let prevented = false
  ;(page.need(id).props.onKeydown as (e: unknown) => void)({ key: name, preventDefault: () => { prevented = true }, stopPropagation() {} })
  for (let i = 0; i < 5; i++) await page.settle()
  return prevented
}

// --- a new account ---
const fillUser = async (page: MountedPage) => {
  await page.press('Thêm người dùng')
  for (const [id, v] of [['user-username', 'an.moi'], ['user-last', 'Lê'], ['user-first', 'An'], ['user-email', 'an.moi@x.vn']]) await type(page, id, v)
}
const MADE = { id: 'u-9', username: 'an.moi', firstName: 'An', lastName: 'Lê', email: 'an.moi@x.vn', enabled: true, roles: [] }

test('a new account shows its temporary password once, to copy with the name', async () => {
  const { page, sent, settle } = await open('Users', (c) => (c.method === 'POST' ? { ...MADE, password: 'ab2c-de3f-gh4k' } : undefined), { roles: [] })
  await fillUser(page)
  await page.press('Lưu')
  await settle()
  assert.equal(sent()[0].body?.firstPassword, true)
  assert.match(page.text, /Đã tạo tài khoản an\.moi/)
  assert.equal(page.need('user-created-password').text, 'ab2c-de3f-gh4k')
  let copied = ''
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (t: string) => { copied = t } } } })
  await page.click('user-created-copy')
  assert.equal(copied, 'Tên đăng nhập: an.moi\nMật khẩu tạm: ab2c-de3f-gh4k')
  await page.click('user-created-done')
  assert.doesNotMatch(page.text, /ab2c/)
})

test('an account made without a password says so and offers to set one', async () => {
  const { page, sent, settle } = await open('Users', (c) => (c.path === '/users' && c.method === 'POST' ? { ...MADE, password: null } : undefined), { roles: [] })
  await fillUser(page)
  await page.press('Lưu')
  await settle()
  assert.match(page.text, /chưa có mật khẩu/)
  await page.click('user-created-password-again')
  await type(page, 'user-password', 'Tam-2026-x')
  await page.press('Đặt mật khẩu')
  await settle()
  assert.deepEqual([sent()[1].path, sent()[1].body], ['/users/u-9/password', { password: 'Tam-2026-x' }])
})

test('a lost answer: the account that was made is found again; somebody else with that name is left alone', async () => {
  const lost = async (email: string) => {
    const { page, settle } = await open('Users', (c) => {
      if (c.method === 'POST') throw noAnswer(true)
      return c.path.includes('q=an.moi') ? { rows: [{ ...PERSON, ...MADE, email }], total: 1 } : undefined
    }, { roles: [] })
    await fillUser(page)
    await page.press('Lưu')
    await settle()
    return page
  }
  assert.ok((await lost('an.moi@x.vn')).el('user-created-password-again'))
  const other = await lost('khac@x.vn')
  assert.equal(other.el('user-created-password-again'), null)
  assert.match(other.text, /Mất kết nối khi đang gửi/)
  assert.ok(other.el('user-username'), 'what was typed stays')
})

test('a refusal stays in the form', async () => {
  const { page, settle } = await open('Users', (c) => { if (c.method === 'POST') throw apiError(409, { message: 'Tên đăng nhập hoặc email đã được dùng' }) }, { roles: [] })
  await fillUser(page)
  await page.press('Lưu')
  await settle()
  assert.match(page.text, /Tên đăng nhập hoặc email đã được dùng/)
  assert.ok(page.el('user-username'))
})

test('the list marks an account without a password, and only when that is known', async () => {
  const said = async (hasPassword: boolean | null) => (await open('Users', (c) => (c.path.startsWith('/users') ? { rows: [{ ...PERSON, hasPassword }], total: 1 } : undefined), { roles: [] })).page.text
  assert.match(await said(false), /Chưa có mật khẩu/)
  assert.doesNotMatch(await said(true), /Chưa có mật khẩu/)
  assert.doesNotMatch(await said(null), /Chưa có mật khẩu/)
})

// --- the approver search of a unit ---
const openUnit = async (rows: unknown[] = [LOCKED, PERSON, OTHER]) => {
  const all = await open('Units', (c) => (c.path.startsWith('/users') ? { rows, total: rows.length } : undefined))
  await all.page.press('Thêm đơn vị')
  await type(all.page, 'unit-name', 'Kho')
  await type(all.page, 'unit-search', 'nguyễn')
  return all
}

test('Enter in the approver search looks, then picks the first person who can approve, and never submits', async () => {
  const { page, sent } = await openUnit()
  assert.equal(await key(page, 'unit-search', 'Enter'), true)
  assert.equal(sent().length, 0)
  assert.ok(page.el('unit-found-u-1'), 'the list is shown before anybody is picked')
  assert.equal(await key(page, 'unit-search', 'Enter'), true)
  assert.ok(page.find((p) => p['aria-label'] === 'Bỏ Nguyễn An'))
  assert.equal(page.el('unit-found'), null)
  assert.equal(await key(page, 'unit-search', 'Enter'), true, 'nor with an empty box')
  assert.equal(sent().length, 0)
  await page.press('Lưu')
  assert.deepEqual(sent()[0].body?.approvers, ['u-1'])
})

test('arrows move over the people who can approve, a locked one is passed by, Escape closes the search only', async () => {
  const { page } = await openUnit()
  await key(page, 'unit-search', 'Enter')
  const active = () => page.need('unit-search').props['aria-activedescendant']
  assert.equal(active(), 'unit-found-u-1')
  await key(page, 'unit-search', 'ArrowDown')
  assert.equal(active(), 'unit-found-u-2')
  await key(page, 'unit-search', 'ArrowDown')
  assert.equal(active(), 'unit-found-u-1')
  await key(page, 'unit-search', 'Escape')
  assert.equal(page.el('unit-found'), null)
  assert.ok(page.el('unit-name'))
})

test('a text changed after the answer is asked again instead of picking from the old list; nobody found is said', async () => {
  const { page } = await openUnit([PERSON])
  await key(page, 'unit-search', 'Enter')
  await type(page, 'unit-search', 'bình')
  await key(page, 'unit-search', 'Enter')
  assert.equal(page.find((p) => p['aria-label'] === 'Bỏ Nguyễn An'), null)
  const none = await openUnit([])
  await key(none.page, 'unit-search', 'Enter')
  assert.match(none.page.text, /Không tìm thấy ai khớp “nguyễn”/)
})

// --- names of roles used elsewhere ---
test('a saved role and a saved unit are announced, so the other screens read the role names again', async () => {
  let heard = 0
  const onChanged = () => { heard++ }
  const roles = await open('Roles', () => undefined, { onChanged })
  await roles.page.press('Thêm vai trò')
  await type(roles.page, 'role-name', 'Thủ quỹ')
  await roles.page.press('Lưu')
  await roles.settle()
  assert.equal(heard, 1)
  const units = await open('Units', () => undefined, { onChanged })
  await units.page.press('Thêm đơn vị')
  await type(units.page, 'unit-name', 'Kho')
  await units.page.press('Lưu')
  await units.settle()
  assert.equal(heard, 2)
})

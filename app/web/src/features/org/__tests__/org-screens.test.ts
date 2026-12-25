// SPDX-License-Identifier: Apache-2.0
// People, units and roles as the administrator works them: who is told what after a save.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { ref } from 'vue'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { apiError, noAnswer } from '../../../core/api-error.ts'
import { NAVIGATE, RELOAD, ROUTE, RUN } from '../../../core/run.ts'
import { loginOf, personErrors } from '../people.ts'

register('../../ekg/__tests__/api-feed-hook.mts', import.meta.url)
const { kc } = await import('../../../core/api.ts') as unknown as { kc: { tokenParsed?: unknown } }
kc.tokenParsed = { sub: 'me' }
;(globalThis as unknown as { location: unknown }).location = { origin: 'https://pf.congty.vn', pathname: '/' }

type Call = { path: string; method: string; body?: Record<string, unknown> }
const PERSON = { id: 'u-1', username: 'an', firstName: 'An', lastName: 'Nguyễn', email: 'an@x.vn', enabled: true, roles: ['nhan-vien'], unit: null, title: '', hasPassword: true }
const LOCKED = { ...PERSON, id: 'u-0', username: 'khoa', firstName: 'Khóa', enabled: false }
const OTHER = { ...PERSON, id: 'u-2', username: 'binh', firstName: 'Bình', email: 'binh@x.vn' }
const KHO = { ma: 'kho', ten: 'Kho', role: 'truong-kho', approvers: [{ id: 'u-2', username: 'binh', name: 'Nguyễn Bình', enabled: true }], members: 3, locked: null, roleMissing: false }
const XUONG = { ...KHO, ma: 'xuong', ten: 'Xưởng', role: null, approvers: [], members: 0 }
const ROLES = [{ ma: 'nhan-vien', ten: 'Nhân viên' }, { ma: 'ke-toan', ten: 'Kế toán', phong_ban: 'Phòng Kế toán' }, { ma: 'truong-kho', ten: 'Trưởng Kho', phong_ban: 'Kho' }, { ma: 'quan-tri-he-thong', ten: 'Quản trị hệ thống' }]
async function open(file: string, answer: (c: Call) => unknown, props: Record<string, unknown> = {}, query: Record<string, string> = {}) {
  const calls: Call[] = []
  ;(globalThis as unknown as { __api: unknown }).__api = async (path: string, o: { method?: string; body?: Record<string, unknown> } = {}) => {
    const call = { path, method: o.method ?? 'GET', body: o.body && JSON.parse(JSON.stringify(o.body)) }
    calls.push(call)
    return answer(call) ?? (path.startsWith('/users') ? { rows: [], total: 0 } : path === '/units' ? { rows: [KHO, XUONG], fallback: 'Ban Giám đốc' } : { rows: [], unlabeled: [] })
  }
  const route = ref({ name: 'users', params: {}, query })
  const navigate = (name: string, params = {}, q: Record<string, unknown> = {}) => { route.value = { name, params, query: Object.fromEntries(Object.entries(q).filter(([, v]) => v !== '').map(([k, v]) => [k, String(v)])) } }
  const page = await mountSfc(`features/org/${file}.vue`, { busy: '', roles: ROLES, ...props, provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0), [NAVIGATE]: navigate, [ROUTE]: route } })
  const settle = async () => { for (let i = 0; i < 5; i++) await page.settle() }
  await settle()
  return { page, calls, settle, route, sent: () => calls.filter((c) => c.method !== 'GET'), asked: () => calls.filter((c) => c.path.startsWith('/users?')).at(-1)!.path }
}
const people = (rows: unknown[]) => (c: Call) => (c.method === 'GET' && c.path.startsWith('/users') ? { rows, total: rows.length } : undefined)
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

// The main button of the dialog on screen.
const submit = async (page: MountedPage) => { (page.find((p) => p.role === 'dialog')!.props.onSubmit as (e: unknown) => void)({ preventDefault() {} }); for (let i = 0; i < 3; i++) await page.settle() }

// --- a new account ---
const fillUser = async (page: MountedPage) => {
  await page.click('person-add')
  for (const [id, v] of [['person-lastName', 'Lê Văn'], ['person-firstName', 'Đạt'], ['person-email', 'dat@x.vn']]) await type(page, id, v)
}
const MADE = { id: 'u-9', username: 'le.van.dat', firstName: 'Đạt', lastName: 'Lê Văn', email: 'dat@x.vn', enabled: true, roles: [] }
const isNew = (c: Call) => c.path === '/users' && c.method === 'POST'

test('a login is written from the name until somebody writes their own', async () => {
  assert.equal(loginOf('Đặng Thị  Ngọc', 'Ánh'), 'dang.thi.ngoc.anh')
  const { page } = await open('People', () => undefined)
  await fillUser(page)
  assert.equal(page.need('person-username').value, 'le.van.dat')
  await type(page, 'person-username', 'datlv')
  await type(page, 'person-firstName', 'Đạo')
  assert.equal(page.need('person-username').value, 'datlv')
})

test('a new account shows the three lines to pass on, once, to copy together', async () => {
  const { page, sent, settle } = await open('People', (c) => (isNew(c) ? { ...MADE, password: 'mau2-mau3-mau4' } : undefined))
  await fillUser(page)
  await page.press('Tạo tài khoản')
  await settle()
  assert.deepEqual(sent()[0].body, { username: 'le.van.dat', firstName: 'Đạt', lastName: 'Lê Văn', email: 'dat@x.vn', roles: ['nhan-vien'], unit: null, title: '', firstPassword: true })
  assert.match(page.text, /Đã tạo tài khoản cho Lê Văn Đạt/)
  assert.equal(page.need('handover-password').text, 'mau2-mau3-mau4')
  let copied = ''
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (t: string) => { copied = t } } } })
  await page.click('handover-copy')
  assert.equal(copied, 'Địa chỉ: https://pf.congty.vn/\nTên đăng nhập: le.van.dat\nMật khẩu tạm: mau2-mau3-mau4')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async () => { throw new Error('denied') } } } })
  await page.click('handover-copy')
  assert.match(page.text, /đã được chọn sẵn.*Ctrl\+C/, 'said where the lines are')
  await page.click('handover-done')
  assert.doesNotMatch(page.text, /ab2c|Ctrl/)
})

test('an account made without a password says so and makes one with one press', async () => {
  const { page, sent, settle } = await open('People', (c) => (isNew(c) ? { ...MADE, password: null } : c.path.endsWith('/password') ? { ok: true, password: 'new2-new3-new4' } : undefined))
  await fillUser(page)
  await page.press('Tạo tài khoản')
  await settle()
  assert.match(page.text, /chưa có mật khẩu/)
  await page.click('handover-make')
  await settle()
  assert.deepEqual([sent()[1].path, sent()[1].body], ['/users/u-9/password', {}])
  assert.equal(page.need('handover-password').text, 'new2-new3-new4')
})

test('a lost answer: the account that was made is found again; somebody else with that name is left alone', async () => {
  const lost = async (email: string) => {
    const { page, settle } = await open('People', (c) => {
      if (c.method === 'POST') throw noAnswer(true)
      return c.path.includes('q=le.van.dat') ? { rows: [{ ...PERSON, ...MADE, email }], total: 1 } : undefined
    })
    await fillUser(page)
    await page.press('Tạo tài khoản')
    await settle()
    return page
  }
  assert.ok((await lost('dat@x.vn')).el('handover-make'))
  const other = await lost('khac@x.vn')
  assert.equal(other.el('handover-make'), null)
  assert.match(other.text, /Mất kết nối khi đang gửi/)
  assert.ok(other.el('person-username'), 'what was typed stays')
})

test('a refusal stays in the form, and what is missing is said under each field before anything is sent', async () => {
  const { page, sent, settle } = await open('People', (c) => { if (c.method === 'POST') throw apiError(409, { message: 'Tên đăng nhập hoặc email đã được dùng' }) })
  await page.click('person-add')
  await page.press('Tạo tài khoản')
  for (const s of ['Nhập họ và tên đệm.', 'Nhập tên.', 'Nhập email.']) assert.ok(page.text.includes(s), s)
  assert.equal(sent().length, 0)
  for (const [id, v] of [['person-lastName', 'Lê'], ['person-firstName', 'An'], ['person-email', 'an@x.vn']]) await type(page, id, v)
  assert.doesNotMatch(page.text, /Nhập email\./)
  await page.press('Tạo tài khoản')
  await settle()
  assert.match(page.text, /Tên đăng nhập hoặc email đã được dùng/)
  assert.ok(page.el('person-username'))
  assert.deepEqual(personErrors({ username: 'x', lastName: 'a', firstName: 'b', email: 'a@b', unit: 'kho', title: ' ', roles: [] }, true), {
    username: 'Từ 3 đến 60 ký tự, chỉ gồm chữ thường không dấu, số và các dấu . _ -', email: 'Email chưa đúng, ví dụ an@congty.vn.', title: 'Nhập chức vụ.' })
})

// --- rights ---
test('an administering role is apart from the others, and is given only after a question that names the person', async () => {
  const { page, sent, settle } = await open('People', people([PERSON]))
  await page.click('person-an')
  const role = page.need('person-role')
  await (role.props.onClick as () => void)()
  await settle()
  const offered = page.find((p) => p.role === 'listbox')!
  const words = (n: { text: string; children: unknown[] }): string => n.text + (n.children as typeof n[]).map(words).join('|')
  assert.match(words(offered as never), /Kế toán/)
  assert.doesNotMatch(words(offered as never), /Quản trị hệ thống|Trưởng Kho/)
  const box = page.need('person-right-quan-tri-he-thong')
  ;(box.props['onUpdate:modelValue'] as (v: string[]) => void)(['nhan-vien', 'quan-tri-he-thong'])
  await settle()
  await page.press('Lưu')
  await settle()
  assert.equal(sent().length, 0)
  assert.match(page.text, /Trao quyền quản trị cho Nguyễn An\?/)
  await page.press('Trao quyền')
  await settle()
  assert.deepEqual([sent()[0].path, sent()[0].body?.roles], ['/users/u-1', ['nhan-vien', 'quan-tri-he-thong']])
})

test('who already administers is saved without that question, and the role of a unit is shown but not sent', async () => {
  const { page, sent, settle } = await open('People', people([{ ...PERSON, roles: ['truong-kho', 'quan-tri-he-thong'] }]))
  await page.click('person-an')
  assert.match(page.text, /Trưởng Kho: đổi ở phần người duyệt của đơn vị/)
  await type(page, 'person-firstName', 'Ân')
  await page.press('Lưu')
  await settle()
  assert.deepEqual(sent()[0].body?.roles, ['quan-tri-he-thong'])
})

test('the account that may do everything is shown as that, and saving it sends nothing of it; nobody is offered it (K2.1)', async () => {
  const { page, sent, settle } = await open('People', people([{ ...PERSON, roles: ['nhan-vien'], full: true }]), { roles: [...ROLES, { ma: 'admin', ten: 'Quản trị toàn quyền hệ thống' }] })
  assert.match(page.text, /Toàn quyền, Nhân viên/)
  await page.click('person-an')
  assert.ok(page.el('person-full'))
  assert.match(page.text, /Quyền quản trị: Toàn quyền.*Có mọi vai trò trong hệ thống/)
  assert.equal(page.el('person-right-quan-tri-he-thong'), null, 'no box that says less than the line above it')
  await (page.need('person-role').props.onClick as () => void)()
  await settle()
  const words = (n: { text: string; children: unknown[] }): string => n.text + (n.children as typeof n[]).map(words).join('|')
  assert.doesNotMatch(words(page.find((p) => p.role === 'listbox')! as never), /toàn quyền/i)
  await type(page, 'person-firstName', 'Ân')
  await page.press('Lưu')
  await settle()
  assert.deepEqual([sent()[0].body?.roles, sent()[0].body?.had], [['nhan-vien'], ['nhan-vien']])
})

test('a locked person keeps their title only as what it was', async () => {
  const { page } = await open('People', people([{ ...LOCKED, unit: 'kho', title: 'Trưởng Kho' }, { ...OTHER, unit: 'kho', title: 'Thủ kho' }]))
  assert.match(page.text, /Trước khi khóa: Trưởng Kho/)
  assert.doesNotMatch(page.text, /Trước khi khóa: Thủ kho/)
})

test('closing with something typed asks first; with nothing typed it closes', async () => {
  const { page } = await open('People', people([PERSON]))
  await page.click('person-an')
  await page.press('Đóng')
  assert.equal(page.el('person-email'), null)
  await page.click('person-an')
  await type(page, 'person-email', 'khac@x.vn')
  await page.press('Hủy')
  assert.match(page.text, /Bỏ những gì vừa nhập\?/)
  await page.press('Tiếp tục nhập')
  assert.ok(page.el('person-email'))
  await page.press('Hủy')
  await page.press('Bỏ')
  assert.equal(page.el('person-email'), null)
})

// --- the account ---
test('a new password is made by the server and handed over like the first one', async () => {
  const { page, sent, settle } = await open('People', (c) => (c.path.endsWith('/password') ? { ok: true, password: 'new2-new3-new4' } : people([PERSON])(c)))
  await page.click('person-an')
  await page.click('person-password')
  await page.press('Tạo mật khẩu tạm')
  await settle()
  assert.deepEqual([sent()[0].path, sent()[0].body], ['/users/u-1/password', {}])
  assert.equal(page.need('handover-password').text, 'new2-new3-new4')
})

test('locking an approver warns first, leads to the unit, and locks on the second press', async () => {
  const { page, sent, settle } = await open('People', (c) => {
    if (c.path.endsWith('/enabled') && !c.body?.force) throw apiError(409, { code: 'DANG_DUYET', message: 'x', units: [{ id: 'kho', name: 'Kho' }], openTasks: 2 })
    return people([PERSON])(c)
  })
  await page.click('person-an')
  await page.click('person-lock')
  await page.press('Khóa')
  await settle()
  assert.match(page.text, /Nguyễn An là người duyệt của đơn vị Kho và còn 2 việc đang chờ/)
  assert.ok(page.el('person-approvers'))
  await page.press('Vẫn khóa')
  await settle()
  assert.deepEqual(sent().map((c) => c.body), [{ enabled: false }, { enabled: false, force: true }])
})

// The whole way the first administrator lost: the approver leaves, somebody else is named, and the account is locked.
const LEAVING = { ...PERSON, id: 'u-2', username: 'binh', firstName: 'Bình', unit: 'kho', title: 'Thủ kho' }
async function toUnit() {
  let approvers = KHO.approvers
  const open2 = await open('People', (c) => {
    if (c.path === '/units') return { rows: [{ ...KHO, approvers }, XUONG], fallback: 'Ban Giám đốc' }
    if (c.path === '/units/kho') { approvers = (c.body!.approvers as string[]).map((id) => ({ id, username: 'an', name: 'Nguyễn An', enabled: true })); return KHO }
    if (c.path.endsWith('/enabled')) { if (approvers[0]?.id === 'u-2' && !c.body?.force) throw apiError(409, { code: 'DANG_DUYET', message: 'x', units: [{ id: 'kho', name: 'Kho' }], openTasks: 0 }); return { ok: true } }
    return people([LEAVING, { ...PERSON, unit: 'kho', title: 'Nhân viên' }])(c)
  })
  await open2.page.click('person-binh')
  await open2.page.click('person-lock')
  return open2
}

test('the first question says already what an approver leaves behind, and one press answers it', async () => {
  const { page, sent, settle } = await toUnit()
  assert.match(page.text, /Nguyễn Bình là người duyệt của đơn vị Kho\. Khóa xong, đề nghị mới của đơn vị này sẽ không có ai duyệt/)
  await page.press('Khóa')
  await settle()
  assert.deepEqual(sent().map((c) => c.body), [{ enabled: false }, { enabled: false, force: true }])
  assert.equal(page.el('person-not-locked'), null)
})

test('changing the approver on the way comes back to the question, and the account ends locked', async () => {
  const { page, sent, settle } = await toUnit()
  await page.click('person-approvers')
  assert.match(page.text, /Chọn người duyệt thay Nguyễn Bình/)
  assert.equal(page.find((p) => p['aria-label'] === 'Bỏ Nguyễn Bình'), null)
  await type(page, 'unit-search', 'an')
  await key(page, 'unit-search', 'Enter')
  await key(page, 'unit-search', 'Enter')
  await submit(page)
  await settle()
  assert.match(page.text, /Khóa tài khoản của Nguyễn Bình\?/)
  assert.doesNotMatch(page.text, /không có ai duyệt/)
  await page.press('Khóa')
  await settle()
  assert.deepEqual(sent().at(-1), { path: '/users/u-2/enabled', method: 'POST', body: { enabled: false } })
  assert.equal(page.el('not-locked'), null)
})

test('after somebody is taken off as approver, the panel shows the person as they are now', async () => {
  let off = false
  const { page, sent, settle } = await open('People', (c) => {
    if (c.path === '/units') return { rows: [off ? { ...KHO, role: null, approvers: [] } : KHO, XUONG], fallback: 'Ban Giám đốc' }
    if (c.path === '/units/kho') { off = true; return KHO }
    return people([{ ...LEAVING, roles: off ? ['nhan-vien'] : ['nhan-vien', 'truong-kho'] }])(c)
  })
  await page.click('person-binh')
  assert.match(page.text, /Trưởng Kho/)
  await page.click('person-lock')
  await page.click('person-approvers')
  await submit(page)
  await settle()
  assert.match(page.text, /Khóa tài khoản của Nguyễn Bình\?/)
  assert.doesNotMatch(page.text, /Trưởng Kho/)
  await page.press('Hủy')
  await type(page, 'person-title', 'Nhân viên')
  await submit(page)
  await settle()
  assert.deepEqual([sent().at(-1)!.body!.roles, sent().at(-1)!.body!.had], [['nhan-vien'], ['nhan-vien']])
})

test('a unit renamed says nothing of its approvers', async () => {
  const { page, sent, settle } = await open('People', people([]), {}, { 'don-vi': 'kho' })
  await page.click('unit-edit')
  await type(page, 'unit-name', 'Kho vận')
  await submit(page)
  await settle()
  assert.deepEqual(sent()[0].body, { ten: 'Kho vận' })
})

test('whoever gives up on the way reads in red that the account is still open, and can go on from there', async () => {
  const { page, sent, settle } = await toUnit()
  await page.click('person-approvers')
  await page.press('Hủy')
  await settle()
  assert.match(page.text, /Khóa tài khoản của Nguyễn Bình\?/)
  await page.press('Hủy')
  assert.match(page.text, /Chưa khóa: Nguyễn Bình vẫn đăng nhập được/)
  await page.press('Đóng')
  assert.equal(page.need('not-locked').props.role, 'alert')
  await page.click('lock-again')
  await page.press('Khóa')
  await settle()
  assert.equal(sent().at(-1)!.body!.enabled, false)
  await page.press('Đóng')
  assert.equal(page.el('not-locked'), null)
})

test('a lock that failed says so in red; one whose answer was lost is looked up', async () => {
  let enabled = true, lost = false
  const at = await open('People', (c) => {
    if (c.path.endsWith('/enabled')) { if (lost) { enabled = false; throw noAnswer(true) } throw apiError(502, { message: 'Hệ thống từ chối' }) }
    return people([{ ...PERSON, enabled }])(c)
  })
  await at.page.click('person-an')
  await at.page.click('person-lock')
  await at.page.press('Khóa')
  await at.settle()
  assert.match(at.page.text, /Chưa khóa được: Hệ thống từ chối/)
  lost = true
  await at.page.press('Khóa')
  await at.settle()
  assert.ok(at.page.el('person-unlock'))
  assert.equal(at.page.el('person-not-locked'), null)
})

// --- somebody who has an account comes to a unit ---
test('a unit takes somebody who has an account already, keeping their roles', async () => {
  const { page, sent, settle } = await open('People', (c) => (c.path.includes('unit=xuong') ? { rows: [], total: 0 } : people([{ ...PERSON, roles: ['nhan-vien', 'truong-kho'], unit: 'kho', title: 'Thủ kho' }])(c)), {}, { 'don-vi': 'xuong' })
  await page.click('unit-move')
  await type(page, 'move-search', 'an')
  await key(page, 'move-search', 'Enter')
  await key(page, 'move-search', 'Enter')
  assert.match(page.text, /Nguyễn An đang ở Kho, Thủ kho\. Người này sẽ rời Kho/)
  await submit(page)
  await settle()
  assert.deepEqual([sent()[0].path, sent()[0].body], ['/users/u-1', { firstName: 'An', lastName: 'Nguyễn', email: 'an@x.vn', roles: ['nhan-vien'], had: ['nhan-vien'], unit: 'xuong', title: 'Thủ kho' }])
  assert.equal(page.el('move-title'), null)
})

test('naming an approver who works elsewhere asks whether to move them; who works there already is not asked about', async () => {
  const made = async (unit: string, answer: string) => {
    const at = await open('People', (c) => (c.path === '/units' && c.method === 'POST' ? { ...XUONG, ma: 'cskh' } : people([{ ...PERSON, unit }])(c)))
    await at.page.click('unit-add')
    await type(at.page, 'unit-name', 'Chăm sóc khách hàng')
    await type(at.page, 'unit-search', 'an')
    await key(at.page, 'unit-search', 'Enter')
    await key(at.page, 'unit-search', 'Enter')
    await submit(at.page)
    await at.settle()
    if (answer) await at.page.press(answer)
    await at.settle()
    return at
  }
  const yes = await made('kho', '')
  assert.match(yes.page.text, /Chuyển Nguyễn An vào Chăm sóc khách hàng\?/)
  await yes.page.press('Chuyển vào đây')
  await yes.settle()
  assert.deepEqual([yes.sent()[1].path, yes.sent()[1].body?.unit, yes.sent()[1].body?.title], ['/users/u-1', 'cskh', 'Trưởng Chăm sóc khách hàng'])
  assert.equal((await made('kho', 'Để nguyên')).sent().length, 1)
  assert.equal((await made('cskh', '')).page.el('move-title'), null)
})

// --- the list ---
test('the list marks an account without a password, and only when that is known', async () => {
  const said = async (hasPassword: boolean | null) => (await open('People', people([{ ...PERSON, hasPassword }]))).page.text
  assert.match(await said(false), /Chưa có mật khẩu/)
  assert.doesNotMatch(await said(true), /Chưa có mật khẩu/)
  assert.doesNotMatch(await said(null), /Chưa có mật khẩu/)
})

test('the address says which unit, role, narrowing and page are asked for', async () => {
  const at = async (query: Record<string, string>) => new URLSearchParams((await open('People', () => undefined, {}, query)).asked().split('?')[1])
  assert.deepEqual(Object.fromEntries(await at({ 'don-vi': 'kho', loc: 'ngung', trang: '2' })), { page: '2', unit: 'kho', state: 'locked' })
  assert.deepEqual(Object.fromEntries(await at({ 'don-vi': '_', 'vai-tro': 'ke-toan' })), { page: '1', unit: '', role: 'ke-toan' })
  assert.deepEqual(Object.fromEntries(await at({ loc: 'linh-tinh' })), { page: '1' })
})

test('a unit says who approves for it, or who does instead, and who has no account yet', async () => {
  const kho = await open('People', people([PERSON]), {}, { 'don-vi': 'kho' })
  assert.match(kho.page.text, /Người duyệt: *Nguyễn Bình/)
  assert.match(kho.page.text, /Còn 2 người trong danh sách nhân sự của Kho chưa có tài khoản đăng nhập/)
  const xuong = await open('People', () => undefined, {}, { 'don-vi': 'xuong' })
  assert.match(xuong.page.text, /Chưa có người duyệt: Ban Giám đốc duyệt thay/)
  assert.match(xuong.page.text, /Chưa có tài khoản nào ở Xưởng/)
  await xuong.page.press('Tạo tài khoản mới ở đây')
  await type(xuong.page, 'person-lastName', 'Lê')
  await type(xuong.page, 'person-firstName', 'An')
  await type(xuong.page, 'person-email', 'an@x.vn')
  await xuong.page.press('Tạo tài khoản')
  assert.deepEqual([xuong.sent()[0].body?.unit, xuong.sent()[0].body?.title], ['xuong', 'Nhân viên'])
})

test('a list that did not load says so and is asked again; it never reads as empty', async () => {
  let down = true
  const { page, settle } = await open('People', (c) => { if (down && c.path.startsWith('/users')) throw new Error('mất mạng'); return people([PERSON])(c) })
  assert.match(page.text, /Chưa tải được danh sách: mất mạng/)
  assert.doesNotMatch(page.text, /Chưa có tài khoản|Đang tải/)
  down = false
  await page.press('Thử lại')
  await settle()
  assert.ok(page.el('person-an'))
  assert.doesNotMatch(page.text, /mất mạng/)
})

// --- the approver search of a unit ---
const openUnit = async (rows: unknown[] = [LOCKED, PERSON, OTHER]) => {
  const all = await open('People', people(rows))
  await all.page.click('unit-add')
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
  await submit(page)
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

// --- units and roles saved ---
test('a new unit opens in the list; one whose approvers were not saved is not made twice', async () => {
  const { page, route, settle, sent } = await open('People', (c) => (c.method === 'POST' ? { ...XUONG, ma: 'moi' } : undefined))
  await page.click('unit-add')
  await submit(page)
  assert.match(page.text, /Nhập tên đơn vị\./)
  await type(page, 'unit-name', 'Mới')
  await submit(page)
  await settle()
  assert.deepEqual([route.value.query, page.el('unit-name'), sent().length], [{ 'don-vi': 'moi' }, null, 1])
  const half = await open('People', (c) => { if (c.method === 'POST') throw apiError(502, { message: 'Đã tạo đơn vị nhưng chưa lưu xong người duyệt, hãy chọn lại người duyệt' }) })
  await half.page.click('unit-add')
  await type(half.page, 'unit-name', 'Mới')
  await submit(half.page)
  await half.settle()
  assert.equal(half.page.el('unit-name'), null)
})

test('a saved role and a saved unit are announced, so the other screens read the role names again', async () => {
  let heard = 0
  const onChanged = () => { heard++ }
  const roles = await open('Roles', () => undefined, { onChanged })
  await roles.page.click('role-add')
  await submit(roles.page)
  assert.match(roles.page.text, /Nhập tên vai trò\./)
  await type(roles.page, 'role-name', 'Thủ quỹ')
  await submit(roles.page)
  await roles.settle()
  assert.equal(heard, 1)
  const units = await open('People', () => undefined, { onChanged })
  await units.page.click('unit-add')
  await type(units.page, 'unit-name', 'Kho 2')
  await submit(units.page)
  await units.settle()
  assert.equal(heard, 2)
})

test('a role says what it opens and which steps it does; a role that does nothing yet says that too', async () => {
  const role = (ma: string, more = {}) => ({ ma, ten: ma, phong_ban: '', kind: 'custom', holders: 1, steps: [], ...more })
  const about = async (r: object) => (await open('Roles', (c) => (c.path === '/role-admin' ? { rows: [r], unlabeled: [] } : undefined))).page.text
  assert.match(await about(role('quan-tri-he-thong', { kind: 'system' })), /Mở được .*Người và đơn vị.*Trạng thái hệ thống, Tên tổ chức/)
  assert.match(await about(role('ke-toan', { steps: [1, 2, 3, 4].map((n) => ({ process: `Loại ${n}`, step: 'Kế toán kiểm tra' })) })), /Làm bước Kế toán kiểm tra \(Loại 1\), .* và 1 bước khác\./)
  assert.match(await about(role('truong-kho', { kind: 'unit', unit: 'kho', phong_ban: 'Kho' })), /Duyệt đề nghị của Kho ở các bước dành cho người đứng đầu đơn vị\. .*Dữ liệu của phòng/)
  assert.match(await about(role('thu-quy')), /Chỉ dùng các trang chung\. Chưa có bước nào/)
  const unread = await about(role('thu-quy', { steps: null }))
  assert.match(unread, /Chưa đọc được các bước/)
  assert.doesNotMatch(unread, /Chưa có bước nào/)
})

test('the unit of a role is chosen from the units; a name that is no unit stays for its own role only (K2.12)', async () => {
  const { page, settle, sent } = await open('Roles', (c) => (c.path === '/role-admin' ? { rows: [{ ma: 'thu-ky', ten: 'Thư ký', phong_ban: 'Văn phòng cũ', kind: 'custom', holders: 0, steps: [] }], unlabeled: [] } : undefined))
  const words = (n: { text: string; children: unknown[] }): string => n.text + (n.children as typeof n[]).map(words).join('|')
  const choices = async () => { await (page.need('role-group').props.onClick as () => void)(); await settle(); return words(page.find((p) => p.role === 'listbox')! as never) }
  await page.press('Đổi tên')
  assert.match(await choices(), /Không thuộc đơn vị nào.*Văn phòng cũ.*Kho.*Xưởng/)
  await page.press('Hủy')
  await page.click('role-add')
  const fresh = await choices()
  assert.match(fresh, /Không thuộc đơn vị nào.*Kho.*Xưởng/)
  assert.doesNotMatch(fresh, /Văn phòng cũ/)
  await type(page, 'role-name', 'Thủ quỹ')
  await submit(page)
  assert.deepEqual(sent()[0]!.body, { ten: 'Thủ quỹ', phong_ban: '' })
})

test('the holders of a role lead to those people, and a role with no name yet is asked for one', async () => {
  const { page } = await open('Roles', (c) => (c.path !== '/role-admin' ? undefined : { rows: [{ ma: 'ke-toan', ten: 'Kế toán', phong_ban: '', kind: 'custom', holders: 4, steps: [] }, { ma: 'kho', ten: 'Kho', phong_ban: '', kind: 'custom', holders: 0, steps: [] }], unlabeled: ['khao-thi'] }))
  assert.equal(page.find((p) => String(p.href).includes('vai-tro='))!.props.href, '#/nguoi-dung?vai-tro=ke-toan')
  assert.match(page.text, /Chưa có ai/)
  assert.match(page.text, /khao-thi/)
})

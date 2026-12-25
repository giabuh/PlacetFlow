// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pages, navGroups, accountLinks, canCreate, canReview, dailyBar, initials, itemOf, pageOf, processTitle, routeOfItem, roleLabel, roleName, tabsOf, searchItems, shown, foldItems, type NavContext } from '../nav.ts'

const PROCESSES = [{ key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên' }, { key: 'duyet-de-cuong', name: 'Duyệt đề cương học phần' }]
const route = (name: string, params: Record<string, string> = {}, query: Record<string, string> = {}) => ({ name, params, query })

const ids = (items: { id: string }[]) => items.map((i) => i.id)
test('everybody has the same daily places by the same names; creating is a button, not an item', () => {
  const ctx = { roles: ['sinh-vien'], reviewer: false, taskCount: 1, hasInsights: false, processes: PROCESSES }
  const groups = navGroups(ctx)
  assert.deepEqual(ids(groups), ['work'])
  assert.deepEqual(groups[0].items.map((i) => [i.title, i.count, i.href]), [['Trang chính', undefined, '#/'], ['Việc cần làm', 1, '#/viec'], ['Đề nghị của tôi', undefined, '#/de-nghi']])
  assert.equal(canCreate(ctx), true)
  assert.equal(canCreate({ processes: [] }), false)
  assert.equal(canCreate({ processes: [], processesFailed: true }), true, 'the page itself says that the list did not load')
  assert.deepEqual(dailyBar(ctx).map((i) => i.title), ['Trang chính', 'Việc cần làm', 'Tạo', 'Của tôi'])
  assert.deepEqual(ids(dailyBar({ ...ctx, processes: [] })), ['home', 'tasks', 'mine'])
})

test('the account menu: the account, the outside assistant, then what else is listed', () => {
  const app = (id: string, name: string, external = true) => ({ id, name, url: '/' + id, external })
  assert.deepEqual(accountLinks([app('chat', 'Chat'), app('mcp', 'Kết nối trợ lý AI', false), app('tai-khoan', 'Tài khoản và mật khẩu', false)]).map((l) => [l.label, l.href, l.external]), [
    ['Tài khoản và mật khẩu', '#/tai-khoan', undefined], ['Kết nối trợ lý AI', '/mcp', false], ['Chat', '/chat', true]])
  assert.deepEqual(ids(accountLinks([])), ['account'], 'nothing is listed: what the web has itself stays')
})

test('managing and administration follow the role', () => {
  const groups = navGroups({ roles: ['ctsv', 'quan-tri-quy-trinh'], taskCount: 7, hasInsights: true, processes: PROCESSES })
  assert.deepEqual(groups.map((g) => g.label), ['Công việc hằng ngày', 'Quản lý'])
  assert.deepEqual(groups[1].items.map((i) => i.title), ['Tổng quan', 'Theo dõi tiến độ', 'Quản lý quy trình', 'Dữ liệu tổ chức', 'Nhật ký quyết định'])
  assert.deepEqual(ids(navGroups({ roles: ['nhan-vien'], reviewer: false, registers: true })[1].items), ['registers'])
  const board = navGroups({ roles: ['ban-giam-doc'], taskCount: 0, hasInsights: false })
  assert.deepEqual(ids(board[1].items), ['overview', 'operations', 'admin', 'banSao', 'hopDen'])
  assert.deepEqual(board[2], { id: 'system', label: 'Hệ thống', items: [{ id: 'settings', title: 'Tên tổ chức', icon: 'building-2', href: '#/cai-dat' }] })
  const sys = navGroups({ roles: ['quan-tri-he-thong'], reviewer: false, taskCount: 0, hasInsights: false })
  assert.deepEqual(sys.map((g) => g.label), ['Công việc hằng ngày', 'Quản lý', 'Hệ thống'])
  assert.deepEqual(sys[1].items.map((i) => i.href), ['#/lien-thong/cau-hinh'])
  assert.deepEqual(ids(navGroups({ roles: ['quan-tri-he-thong', 'ban-giam-doc'], taskCount: 0, hasInsights: false }).at(-1)!.items), ['users', 'plugins', 'system', 'settings'])
})

test('a hub of which one page is visible is that page, by its name, icon and address', () => {
  const item = navGroups({ roles: ['ban-giam-doc'] })[1].items.find((i) => i.id === 'admin')!
  assert.deepEqual([item.title, item.icon, item.href], ['Quy chế', 'scroll-text', '#/quy-che'])
  assert.equal(tabsOf('quyChe', { roles: ['ban-giam-doc'] })!.title, 'Quy chế')
  assert.equal(navGroups({ roles: ['tp-kho'], reviewer: true, lienThong: true })[1].items.at(-1)!.title, 'Dữ liệu của phòng')
})

test('the quick search shows what a page is for, finds it by its older names too, and what is only in the account menu', () => {
  const found = searchItems({ roles: ['quan-tri-quy-trinh'], hasInsights: true, processes: PROCESSES, mcp: true })
  const sub = (id: string) => found.find((i) => i.id === id)?.words
  assert.equal(found.find((i) => i.id === 'catalog')!.sub, 'Bạn muốn gửi gì?')
  assert.ok(found.every((i) => !i.sub?.includes('Tên cũ')))
  assert.match(sub('tasks')!, /Hộp việc/)
  assert.match(sub('operations')!, /Vận hành/)
  assert.match(sub('insights')!, /Vướng mắc/)
  assert.match(sub('catalog')!, /Danh mục quy trình/)
  assert.match(sub('account')!, /vân tay.*Passkey/)
  assert.ok(found.some((i) => i.id === 'ketNoiAI'))
  assert.ok(!searchItems({ roles: [], processes: [] }).some((i) => ['catalog', 'ketNoiAI', 'operations'].includes(i.id)))
})

test('canReview: a role with a department reviews, read from the role list, so any organization\'s own roles work', () => {
  const catalog = [{ ma: 'ke-toan', phong_ban: 'Phòng Kế toán' }, { ma: 'nhan-vien', phong_ban: '' }, { ma: 'quan-tri-he-thong', phong_ban: '' }]
  assert.equal(canReview(['nhan-vien'], catalog), false)
  assert.equal(canReview(['default-roles-placetflow', 'offline_access', 'quan-tri-he-thong'], catalog), false)
  assert.equal(canReview(['nhan-vien', 'ke-toan'], catalog), true)
  assert.equal(canReview(['nhan-vien'], null), true, 'before the role list loads')
  assert.equal(canReview(['nhan-vien'], []), true, 'an unreadable role list')
})

test('every item carries a Lucide icon name, pages do not, and processes are not listed one by one', () => {
  const groups = navGroups({ roles: ['sinh-vien', 'quan-tri-quy-trinh', 'ban-giam-doc', 'quan-tri-he-thong'], taskCount: 3, hasInsights: true, processes: PROCESSES })
  const items = groups.flatMap((g) => g.items)
  assert.ok(items.every((i) => typeof i.icon === 'string' && i.icon))
  assert.ok(items.every((i) => !i.id.startsWith('start:')))
  assert.ok(Object.values(pages()).every((p) => !('icon' in p)))
})

test('process title: the name, else the key', () => {
  assert.equal(processTitle({ key: 'a', name: 'Bê' }), 'Bê')
  assert.equal(processTitle({ key: 'a', name: '' }), 'a')
  assert.equal(processTitle({ key: 'a' }), 'a')
  assert.equal(processTitle(undefined), '')
})

test('a hub shows iff one of its tabs shows; its tabs and first tab follow the role', () => {
  const ctx = (roles: string[], over: Partial<NavContext> = {}): NavContext => ({ roles, reviewer: false, hasInsights: false, ...over })
  const tabs = (route: string, c: NavContext) => tabsOf(route, c)!.tabs.map((x) => x.id)
  // leadership
  assert.deepEqual(tabs('admin', ctx(['ban-giam-doc'])), ['quyChe'])
  assert.deepEqual(routeOfItem('admin', ctx(['ban-giam-doc'])), { name: 'quyChe', params: {} })
  assert.deepEqual(routeOfItem('admin', ctx(['quan-tri-quy-trinh'])), { name: 'admin', params: {} })
  assert.deepEqual(tabs('admin', ctx(['quan-tri-quy-trinh'])), ['admin', 'quyChe'])
  assert.deepEqual(tabs('operations', ctx(['quan-tri-quy-trinh'])), ['operations', 'insights'])
  assert.deepEqual(tabs('banSao', ctx(['ban-giam-doc'])), ['banSao'])
  // Thiết bị only once a device sends readings, found by its name then
  assert.deepEqual(tabs('banSao', ctx(['ban-giam-doc'], { thietBi: true })), ['banSao', 'thietBi'])
  // every job in its order; a leader still lands on the look-up, the administrator on the data itself
  const all = ctx(['ban-giam-doc', 'quan-tri-he-thong'], { lienThong: true, thietBi: true })
  assert.deepEqual(tabs('banSao', all), ['lienThong', 'banSao', 'thietBi', 'cauHinhDuLieu'])
  assert.deepEqual(routeOfItem('banSao', all), { name: 'banSao', params: {} })
  assert.deepEqual(routeOfItem('banSao', ctx(['quan-tri-he-thong'], { lienThong: true })), { name: 'lienThong', params: {} })
  assert.deepEqual(tabs('banSao', ctx(['tp-mkt'], { lienThong: true, thietBi: true })), ['lienThong'])
  assert.ok(searchItems({ ...ctx(['ban-giam-doc'], { thietBi: true }), taskCount: 0 }).some((i) => i.id === 'thietBi' && i.title === 'Thiết bị'))
  // a unit head with insights and the integration map
  const mkt = ctx(['tp-mkt'], { reviewer: true, hasInsights: true, lienThong: true })
  assert.deepEqual(tabs('operations', mkt), ['operations', 'insights'])
  assert.deepEqual(tabs('banSao', mkt), ['lienThong'])
  assert.deepEqual(routeOfItem('banSao', mkt), { name: 'lienThong', params: {} })
  assert.deepEqual(navGroups({ ...mkt, taskCount: 0 })[1].items.map((i) => i.id), ['overview', 'operations', 'banSao'])
  // nobody sees a hub with no shown tab
  assert.deepEqual(navGroups({ ...ctx(['nhan-vien']), taskCount: 0 }).length, 1)
  assert.equal(shown('admin', ctx(['ban-giam-doc'])), false)
  // not a hub member
  assert.equal(tabsOf('hopDen', mkt), null)
  assert.equal(tabsOf('overview', mkt), null)
  assert.equal(tabsOf('admin', mkt)!.title, 'Quản lý quy trình')
  assert.equal(tabsOf('lienThong', mkt)!.title, 'Dữ liệu của phòng')
  // a hub id without ctx keeps the old one-argument behaviour
  assert.deepEqual(routeOfItem('admin'), { name: 'admin', params: {} })
})

test('quick search lists pages and every shown tab by its own name, with no id twice', () => {
  const ctx = { roles: ['ban-giam-doc'], reviewer: true, hasInsights: false, taskCount: 0 }
  const list = searchItems(ctx)
  const ids = list.map((i) => i.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(list.filter((i) => ['quyChe', 'theoNgay', 'thayDoi'].includes(i.id)).map((i) => [i.id, i.title]), [
    ['quyChe', 'Quy chế']])
  assert.ok(list.every((i) => i.icon))
  assert.ok(list.some((i) => i.id === 'banSao' && /Bản sao số/.test(i.words!)))
  assert.ok(ids.includes('overview') && ids.includes('settings') && ids.includes('hopDen'))
  assert.ok(!ids.includes('lienThong') && !ids.includes('baiHoc'))
})

test('the sidebar item of each route, and the route of each item', () => {
  assert.equal(itemOf(route('overview')), 'overview')
  assert.equal(itemOf(route('trinhDien')), 'banSao')
  assert.equal(pageOf(route('trinhDien')), 'banSao')
  assert.equal(itemOf(route('task', { id: 't1' })), 'tasks')
  assert.equal(itemOf(route('tasks', {}, { ai: 'hop-le' })), 'tasks')
  assert.equal(itemOf(route('track', { id: 'pi-1' })), 'mine')
  assert.deepEqual(['tasks', 'home', 'operations', 'la', ''].map((ve) => itemOf(route('appCase', { key: 'mua-sam', id: 'c' }, ve ? { ve } : {}))), ['tasks', 'home', 'operations', 'app:mua-sam', 'app:mua-sam'], 'the place its way back names')
  assert.equal(itemOf(route('start', { key: 'duyet-de-cuong' })), 'catalog')
  assert.equal(itemOf(route('catalog')), 'catalog')
  assert.deepEqual(routeOfItem('start:duyet-de-cuong'), { name: 'start', params: { key: 'duyet-de-cuong' } })
  assert.deepEqual(routeOfItem('docs'), { name: 'docs', params: {} })
})

test('role label under the logo', () => {
  const catalog = [{ ma: 'ctsv', ten: 'Cán bộ Công tác sinh viên' }, { ma: 'phong-dao-tao', ten: 'Chuyên viên Phòng Đào tạo' },
    { ma: 'quan-tri-quy-trinh', ten: 'Quản trị quy trình' }, { ma: 'giang-vien', ten: '' }]
  assert.equal(roleLabel(['default-roles-placetflow', 'quan-tri-quy-trinh', 'phong-dao-tao'], catalog), 'Chuyên viên Phòng Đào tạo')
  assert.equal(roleLabel(['ctsv', 'quan-tri-quy-trinh'], catalog), 'Cán bộ Công tác sinh viên')
  assert.equal(roleLabel(['giang-vien'], catalog), 'giang-vien')
  assert.equal(roleLabel(['default-roles-placetflow', 'offline-only'], catalog), 'offline-only')
  assert.equal(roleLabel(['default-roles-placetflow'], catalog), '')
  assert.equal(roleLabel(['ctsv'], null), '')
})

test('role label prefers a role of an office (phong_ban), then registry order', () => {
  // The rows of app/sql/005_vai_tro.sql these cases use, in /api/roles order (by ma).
  const catalog = [
    { ma: 'ctsv', ten: 'Cán bộ Công tác sinh viên', phong_ban: 'Phòng Công tác sinh viên' },
    { ma: 'nhan-vien', ten: 'Nhân viên', phong_ban: '' },
    { ma: 'phong-dao-tao', ten: 'Chuyên viên Phòng Đào tạo', phong_ban: 'Phòng Đào tạo' },
    { ma: 'quan-tri-quy-trinh', ten: 'Quản trị quy trình', phong_ban: '' },
    { ma: 'tp-hcth', ten: 'Trưởng phòng Hành chính - Tổng hợp', phong_ban: 'Phòng Hành chính - Tổng hợp' },
  ]
  assert.equal(roleLabel(['default-roles-placetflow', 'nhan-vien', 'tp-hcth'], catalog), 'Trưởng phòng Hành chính - Tổng hợp')
  assert.equal(roleLabel(['ctsv', 'quan-tri-quy-trinh'], catalog), 'Cán bộ Công tác sinh viên')
  assert.equal(roleLabel(['quan-tri-quy-trinh', 'phong-dao-tao'], catalog), 'Chuyên viên Phòng Đào tạo')
  assert.equal(roleLabel(['quan-tri-quy-trinh'], catalog), 'Quản trị quy trình')
  assert.equal(roleLabel(['giam-khao'], catalog), 'giam-khao')
  assert.equal(roleLabel(['giam-khao', 'nhan-vien'], catalog), 'Nhân viên')
})

test('role label skips Keycloak built-in roles', () => {
  const catalog = [{ ma: 'ctsv', ten: 'Cán bộ Công tác sinh viên' }]
  const builtIn = ['default-roles-placetflow', 'default-roles-master', 'offline_access', 'uma_authorization']
  assert.equal(roleLabel(builtIn, catalog), '')
  assert.equal(roleLabel(builtIn, []), '')
  assert.equal(roleLabel(['offline_access', 'uma_authorization', 'ctsv'], catalog), 'Cán bộ Công tác sinh viên')
  assert.equal(roleLabel(['offline_access', 'default-roles-khac', 'uma_authorization', 'giam-khao'], catalog), 'giam-khao')
  assert.equal(roleLabel([...builtIn, 'giam-khao'], []), 'giam-khao')
})

test('role name: label from the list, the code when unknown or unlabelled', () => {
  const catalog = [{ ma: 'ctsv', ten: 'Cán bộ Công tác sinh viên' }, { ma: 'giang-vien', ten: '' }]
  assert.equal(roleName('ctsv', catalog), 'Cán bộ Công tác sinh viên')
  assert.equal(roleName('giang-vien', catalog), 'giang-vien')
  assert.equal(roleName('ban-giam-doc', catalog), 'ban-giam-doc')
  assert.equal(roleName('ctsv', []), 'ctsv')
  assert.equal(roleName('ctsv', null), 'ctsv')
})

test('initials', () => {
  assert.equal(initials('Nguyễn Văn An'), 'NA')
  assert.equal(initials('canbo.ctsv'), 'C')
})

test('the settings page is for ban-giam-doc and quan-tri-he-thong, under Hệ thống', () => {
  const ids = (roles: string[]) => navGroups({ roles, taskCount: 0, hasInsights: false }).flatMap((g) => g.items).map((i) => i.id)
  assert.ok(ids(['ban-giam-doc']).includes('settings') && ids(['quan-tri-he-thong']).includes('settings'))
  assert.ok(!ids(['quan-tri-quy-trinh']).includes('settings'))
  assert.ok(!ids(['nhan-vien']).includes('settings'))
  assert.deepEqual(navGroups({ roles: ['ban-giam-doc'], taskCount: 0, hasInsights: false }).at(-1)!.label, 'Hệ thống')
  assert.equal(itemOf(route('settings')), 'settings')
})

test('the canvas is a page of its own, lit and named under process administration', () => {
  for (const name of ['canvas', 'canvasOpen']) {
    const r = route(name, name === 'canvasOpen' ? { key: 'a' } : {})
    assert.equal(pageOf(r), 'canvas')
    assert.equal(itemOf(r), 'admin')
  }
  assert.equal(pages().admin.desc, 'Tạo, sửa và theo dõi tình trạng các quy trình.')
  assert.equal(pages().canvas.title, 'Soạn quy trình')
})

test('the user page is for quan-tri-he-thong only, under Hệ thống', () => {
  const groups = (roles: string[]) => navGroups({ roles, taskCount: 0, hasInsights: false })
  const ids = (roles: string[]) => groups(roles).flatMap((g) => g.items).map((i) => i.id)
  assert.ok(groups(['quan-tri-he-thong']).find((g) => g.label === 'Hệ thống')!.items.some((i) => i.id === 'users'))
  assert.ok(!ids(['quan-tri-quy-trinh']).includes('users'))
  assert.equal(pages().users.title, 'Người và đơn vị')
  assert.equal(itemOf(route('users')), 'users')
})

test('the extensions and the system status are for quan-tri-he-thong only, after the people in Hệ thống', () => {
  const manage = (roles: string[]) => navGroups({ roles, taskCount: 0, hasInsights: false }).find((g) => g.label === 'Hệ thống') ?? { items: [] }
  assert.deepEqual(manage(['quan-tri-he-thong']).items.map((i) => i.id), ['users', 'plugins', 'system', 'settings'])
  assert.equal(manage(['quan-tri-quy-trinh']).items.some((i) => ['units', 'roles', 'system'].includes(i.id)), false)
  assert.equal(manage(['ban-giam-doc']).items.some((i) => i.id === 'system'), false)
  assert.deepEqual(manage(['ban-giam-doc']).items.map((i) => i.id), ['settings'])
  assert.equal(pages().roles.title, 'Vai trò')
  assert.equal(pages().system.title, 'Trạng thái hệ thống')
  assert.equal(itemOf(route('units')), 'users')
  assert.equal(itemOf(route('system')), 'system')
})

test('the unit word comes from the terms', async () => {
  const { applyConfig } = await import('../../core/terms.ts')
  applyConfig({ terms: { donVi: 'Phòng ban' } })
  try { assert.equal(pages().users.title, 'Người và phòng ban') } finally { applyConfig({}) }
})

test('hub member pages: every old route lights its hub, opens through its tab and keeps its own description', () => {
  const lit = { admin: 'admin', quyChe: 'admin', thayDoi: 'admin', operations: 'operations', insights: 'operations', baiHoc: 'operations', banSao: 'banSao', theoNgay: 'banSao', lienThong: 'banSao', trinhDien: 'banSao', xemTep: 'banSao', mucToChuc: 'banSao', napTep: 'banSao', xemDuLieu: 'banSao', cauHinhDuLieu: 'banSao' }
  for (const [name, hub] of Object.entries(lit)) assert.equal(itemOf(route(name)), hub, name)
  assert.equal(itemOf(route('canvas')), 'admin')
  assert.equal(itemOf(route('canvasOpen', { key: 'a' })), 'admin')
  assert.equal(itemOf(route('hopDenChiTiet', { seq: '5' })), 'hopDen')
  assert.equal(tabsOf('trinhDien', { roles: ['ban-giam-doc'] }), null)
  assert.deepEqual(routeOfItem('hopDen', { roles: ['ban-giam-doc'] }), { name: 'hopDen', params: {} })
})

test('visibility rules of every page (the sidebar and tab strips)', () => {
  const on = (id: string, roles: string[], over: Partial<NavContext> = {}) => shown(id, { roles, reviewer: false, hasInsights: false, ...over })
  for (const id of ['banSao', 'quyChe']) {
    assert.ok(on(id, ['ban-giam-doc']) && on(id, ['quan-tri-quy-trinh']) && !on(id, ['nhan-vien'], { reviewer: true }), id)
  }
  assert.equal(on('thietBi', ['ban-giam-doc']), false)
  assert.ok(on('cauHinhDuLieu', ['quan-tri-he-thong']) && !on('cauHinhDuLieu', ['ban-giam-doc', 'quan-tri-quy-trinh']))
  // Vướng mắc (the lessons engine): process admins act on it, reviewers of a process read it; #/bai-hoc is its old address.
  assert.ok(on('insights', ['quan-tri-quy-trinh']) && !on('insights', ['ban-giam-doc']) && on('insights', [], { hasInsights: true }))
  assert.equal(itemOf(route('baiHoc')), 'operations')
  assert.ok(on('operations', ['ctsv'], { hasInsights: true }) && !on('operations', ['sinh-vien']))
  assert.ok(on('insights', [], { hasInsights: true }) && !on('insights', ['ban-giam-doc']))
  assert.ok(!on('hopDen', [], { reviewer: true }) && on('hopDen', ['quan-tri-quy-trinh']) && on('hopDen', ['ban-giam-doc']))
  assert.ok(on('lienThong', ['tp-kho'], { lienThong: true }) && !on('lienThong', ['ban-giam-doc']))
  assert.ok(on('settings', ['ban-giam-doc']) && !on('settings', ['quan-tri-quy-trinh']))
  assert.ok(on('users', ['quan-tri-he-thong']) && !on('system', ['ban-giam-doc']))
  assert.equal(on('nonsense', ['ban-giam-doc']), false)
})

test('Hỏi đáp lives on Tổng quan and Theo ngày on Tra cứu tổ chức: no item of their own, their old addresses light the host', () => {
  const items = navGroups({ roles: ['ban-giam-doc'], taskCount: 0, hasInsights: false }).flatMap((g) => g.items).map((i) => i.id)
  assert.ok(!items.includes('hoiDap') && !items.includes('theoNgay'))
  assert.equal(itemOf(route('hoiDap')), 'overview')
  assert.equal(itemOf(route('theoNgay')), 'banSao')
  assert.deepEqual(tabsOf('banSao', { roles: ['ban-giam-doc'], lienThong: true })!.tabs.map((x) => x.id), ['lienThong', 'banSao'])
})

test('the sidebar follows the question each role asks: the overview for who needs the whole picture, documents for the issuing group, the black box for leaders', () => {
  const ctx = (roles: string[], extra: Partial<NavContext> = {}): NavContext => ({ roles, reviewer: false, taskCount: 0, hasInsights: false, processes: PROCESSES, ...extra })
  const work = (c: NavContext) => navGroups(c)[0].items.map((i) => i.id)
  assert.deepEqual(work(ctx(['nhan-vien'])), ['home', 'tasks', 'mine'])
  assert.equal(shown('docs', ctx(['nhan-vien'])), false, 'a holder takes papers from the tracking page')
  assert.equal(shown('docs', ctx(['ban-giam-doc'])), true, 'board sees organization-wide issued documents')
  assert.equal(shown('docs', ctx(['tp-hcth'], { capPhat: true })), true)
  assert.deepEqual(work(ctx(['ban-giam-doc'])), ['home', 'tasks', 'mine', 'docs'])
  assert.deepEqual(work(ctx(['tp-hcth'], { reviewer: true, capPhat: true })), ['home', 'tasks', 'mine', 'docs'])
  assert.equal(shown('overview', ctx(['tp-kho'], { reviewer: true })), true)
  assert.equal(shown('overview', ctx(['ban-giam-doc'])), true)
  assert.equal(shown('overview', ctx(['quan-tri-quy-trinh'])), true)
  assert.equal(shown('overview', ctx(['quan-tri-he-thong'])), false)
  assert.equal(shown('overview', { roles: ['nhan-vien'] }), true, 'before the role list loads nobody loses the overview')
  assert.equal(shown('hopDen', ctx(['tp-kho'], { reviewer: true })), false, 'the server answers 403 to reviewers')
  assert.equal(shown('hopDen', ctx(['ban-giam-doc'])), true)
  assert.equal(shown('hopDen', ctx(['quan-tri-quy-trinh'])), true)
})

test('roles stand below the people and setting up from files below the organization: found by the search, not in the sidebar', () => {
  const all = { roles: ['quan-tri-he-thong', 'ban-giam-doc', 'quan-tri-quy-trinh'] }
  assert.deepEqual([itemOf(route('roles')), itemOf(route('setup')), pageOf(route('units'))], ['users', 'settings', 'users'])
  assert.ok(['roles', 'setup'].every((id) => searchItems(all).some((i) => i.id === id)))
  assert.ok(!navGroups(all).flatMap((g) => g.items).some((i) => ['roles', 'setup', 'units'].includes(i.id)))
  assert.equal(shown('setup', { roles: ['ban-giam-doc'] }), false)
})

test('"Gọi số" shows for whoever has a line, with the number of people waiting', () => {
  const work = (hangCho?: number) => navGroups({ roles: ['quay-ho-tich'], reviewer: false, taskCount: 0, hasInsights: false, hangCho })[0].items
  assert.equal(work().some((i) => i.id === 'hangCho'), false)
  assert.deepEqual(work(4).find((i) => i.id === 'hangCho'), { id: 'hangCho', title: 'Gọi số', icon: 'megaphone', href: '#/hang-cho', count: 4 })
  assert.equal(work(0).find((i) => i.id === 'hangCho')!.count, undefined, 'an empty line keeps the item, without a count')
  assert.deepEqual(work(4).map((i) => i.id).at(-1), 'hangCho')
})

const APPS = [{ key: 'nhap-kho', name: 'Nhập kho', waiting: 3 }, { key: 'tuyen-dung', name: 'Tuyển dụng', waiting: 0 }]
  .map((a) => ({ ...a, subject: 'Việc', create: 'Tạo', palette: 'blue' as const, canStart: true, manage: false }))
test('the applications of the viewer are a group of their own, with what waits; without any the sidebar is as before', () => {
  const base = { roles: ['nhan-vien'], reviewer: false, taskCount: 0, hasInsights: false, processes: [] }
  const groups = navGroups({ ...base, apps: APPS })
  assert.deepEqual(groups.map((g) => g.label), ['Công việc hằng ngày', 'Ứng dụng'])
  assert.deepEqual(groups[1].items.map((i) => [i.id, i.title, i.count, i.letters]), [['app:nhap-kho', 'Nhập kho', 3, 'NK'], ['app:tuyen-dung', 'Tuyển dụng', undefined, 'TD']])
  assert.deepEqual(navGroups({ ...base, apps: [] }), navGroups(base))
})

test('an application item opens the application and stays lit on its pages and cases', () => {
  assert.deepEqual(routeOfItem('app:nhap-kho'), { name: 'app', params: { key: 'nhap-kho' } })
  for (const name of ['app', 'appPage', 'appCase']) {
    assert.equal(itemOf(route(name, { key: 'nhap-kho' })), 'app:nhap-kho')
    assert.ok(pages()[pageOf({ name })])
  }
})

test('a long list of applications folds, and the open one stays in sight', () => {
  const items = Array.from({ length: 9 }, (_, i) => ({ id: 'app:' + i, title: 'U' + i, icon: 'app-window', href: '#' }))
  assert.deepEqual(foldItems(items.slice(0, 7), undefined, false), { shown: items.slice(0, 7), more: 0 }, 'hiding one line would not save any')
  assert.deepEqual([foldItems(items, 'app:1', false).shown.length, foldItems(items, 'app:1', false).more], [6, 3])
  assert.deepEqual(foldItems(items, 'app:8', false).shown.map((i) => i.id).slice(-2), ['app:5', 'app:8'])
  assert.equal(foldItems(items, 'app:8', false).more, 2)
  assert.equal(foldItems(items, undefined, true).shown.length, 9)
})

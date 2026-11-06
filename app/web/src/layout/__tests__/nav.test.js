// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pages, navGroups, crumbOf, canReview, tasksTitle, SUPPLEMENT_TITLE, initials, itemOf, pageOf, processTitle, routeOfItem, roleLabel, roleName } from '../nav.js'

const PROCESSES = [{ key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên' }, { key: 'duyet-de-cuong', name: 'Duyệt đề cương học phần' }]
const route = (name, params = {}, query = {}) => ({ name, params, query })

test('student sees only the work group, with "Cần bổ sung" instead of the reviewers\' inbox; the catalog item counts the processes they may start', () => {
  const groups = navGroups({ roles: ['sinh-vien'], reviewer: false, taskCount: 0, hasInsights: false, processes: PROCESSES })
  assert.deepEqual(groups.map((g) => g.label), ['Công việc'])
  assert.deepEqual(groups[0].items.map((i) => i.id), ['overview', 'tasks', 'catalog', 'mine', 'docs'])
  assert.equal(groups[0].items.find((i) => i.id === 'tasks').title, 'Cần bổ sung')
  assert.equal(groups[0].items.find((i) => i.id === 'tasks').count, undefined)
  assert.deepEqual(groups[0].items.find((i) => i.id === 'catalog'), { id: 'catalog', title: 'Danh mục quy trình', icon: 'library-big', count: 2 })
})

test('canReview: a role with a department reviews, read from the role list, so any organization\'s own roles work', () => {
  const catalog = [{ ma: 'ke-toan', phong_ban: 'Phòng Kế toán' }, { ma: 'nhan-vien', phong_ban: '' }, { ma: 'quan-tri-he-thong', phong_ban: '' }]
  assert.equal(canReview(['nhan-vien'], catalog), false)
  assert.equal(canReview(['default-roles-dxos', 'offline_access', 'quan-tri-he-thong'], catalog), false)
  assert.equal(canReview(['nhan-vien', 'ke-toan'], catalog), true)
  assert.equal(canReview(['nhan-vien'], null), true, 'before the role list loads')
  assert.equal(canReview(['nhan-vien'], []), true, 'an unreadable role list')
})

test('requesters see "Cần bổ sung" in the sidebar, page title and breadcrumb; reviewers keep "Hộp việc"', () => {
  assert.equal(tasksTitle(false), SUPPLEMENT_TITLE)
  assert.equal(pages(false).tasks.title, 'Cần bổ sung')
  assert.equal(navGroups({ roles: [], reviewer: false, taskCount: 1, hasInsights: false })[0].items.find((i) => i.id === 'tasks').title, 'Cần bổ sung')
  assert.equal(crumbOf(route('tasks'), undefined, false), 'Công việc / Cần bổ sung')
  assert.equal(crumbOf(route('task', { id: 't1' }), 'Bổ sung thông tin', false), 'Cần bổ sung / Bổ sung thông tin')
  for (const reviewer of [true, undefined]) {
    assert.equal(tasksTitle(reviewer), 'Hộp việc')
    assert.equal(pages(reviewer).tasks.title, 'Hộp việc')
    assert.equal(navGroups({ roles: [], reviewer, taskCount: 1, hasInsights: false })[0].items.find((i) => i.id === 'tasks').title, 'Hộp việc')
    assert.equal(crumbOf(route('tasks'), undefined, reviewer), 'Công việc / Hộp việc')
    assert.equal(crumbOf(route('task', { id: 't1' }), 'Phòng CTSV duyệt', reviewer), 'Hộp việc / Phòng CTSV duyệt')
  }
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

test('no process to start: no catalog item', () => {
  const groups = navGroups({ roles: ['ctsv'], taskCount: 0, hasInsights: false, processes: [] })
  assert.deepEqual(groups.map((g) => g.label), ['Công việc'])
  assert.deepEqual(groups[0].items.map((i) => i.id), ['overview', 'tasks', 'mine', 'docs'])
})

test('design group follows roles and insights; system group only for system administrators', () => {
  const groups = navGroups({ roles: ['ctsv', 'quan-tri-quy-trinh'], taskCount: 7, hasInsights: true, processes: PROCESSES })
  assert.deepEqual(groups.map((g) => g.label), ['Công việc', 'Thiết kế & vận hành'])
  assert.deepEqual(groups[1], { label: 'Thiết kế & vận hành', items: [
    { id: 'admin', title: 'Quản lý quy trình', icon: 'workflow' }, { id: 'operations', title: 'Bản đồ vận hành', icon: 'activity' }, { id: 'hopDen', title: 'Hộp đen quyết định', icon: 'shield-check' }, { id: 'theoNgay', title: 'Tổ chức theo ngày', icon: 'history' }, { id: 'banSao', title: 'Bản sao số', icon: 'waypoints' }, { id: 'quyChe', title: 'Quy chế', icon: 'scroll-text' }, { id: 'vangMat', title: 'Thử vắng mặt', icon: 'user-x' }, { id: 'baiHoc', title: 'Bài học', icon: 'lightbulb' }, { id: 'thayDoi', title: 'Tác động thay đổi', icon: 'git-compare' }, { id: 'insights', title: 'Vướng mắc', icon: 'chart-column' }] })
  assert.equal(groups[0].items.find((i) => i.id === 'tasks').count, 7)
  assert.deepEqual(navGroups({ roles: ['ctsv'], taskCount: 0, hasInsights: true, processes: [] })[1].items.map((i) => i.id), ['operations', 'insights'])
  assert.deepEqual(navGroups({ roles: ['ban-giam-doc'], taskCount: 0, hasInsights: false })[1].items.map((i) => i.id), ['operations', 'hopDen', 'theoNgay', 'banSao', 'quyChe', 'vangMat', 'thayDoi', 'settings'])
  const sys = navGroups({ roles: ['quan-tri-he-thong'], taskCount: 0, hasInsights: false })
  assert.deepEqual(sys.map((g) => g.label), ['Công việc', 'Quản trị hệ thống'])
  assert.deepEqual(sys[1].items.map((i) => i.id), ['users', 'units', 'roles', 'system'])
})

test('the sidebar item of each route, and the route of each item', () => {
  assert.equal(itemOf(route('overview')), 'overview')
  assert.equal(itemOf(route('trinhDien')), 'banSao')
  assert.equal(pageOf(route('trinhDien')), 'banSao')
  assert.equal(itemOf(route('task', { id: 't1' })), 'tasks')
  assert.equal(itemOf(route('tasks', {}, { ai: 'hop-le' })), 'tasks')
  assert.equal(itemOf(route('track', { id: 'pi-1' })), 'mine')
  assert.equal(itemOf(route('start', { key: 'duyet-de-cuong' })), 'catalog')
  assert.equal(itemOf(route('catalog')), 'catalog')
  assert.deepEqual(routeOfItem('start:duyet-de-cuong'), { name: 'start', params: { key: 'duyet-de-cuong' } })
  assert.deepEqual(routeOfItem('docs'), { name: 'docs', params: {} })
})

test('crumbs follow the route', () => {
  assert.equal(crumbOf(route('tasks')), 'Công việc / Hộp việc')
  assert.equal(crumbOf(route('task', { id: 't1' }), 'Phòng CTSV duyệt'), 'Hộp việc / Phòng CTSV duyệt')
  assert.equal(crumbOf(route('task', { id: 't1' })), 'Công việc / Hộp việc')
  assert.equal(crumbOf(route('start', { key: 'duyet-de-cuong' }), 'Duyệt đề cương học phần'), 'Danh mục quy trình / Duyệt đề cương học phần')
  assert.equal(crumbOf(route('start', { key: 'x' })), 'Danh mục quy trình / Tạo đề nghị')
  assert.equal(crumbOf(route('catalog')), 'Công việc / Danh mục quy trình')
  assert.equal(crumbOf(route('overview')), 'Công việc / Tổng quan')
  assert.equal(crumbOf(route('track', { id: 'pi-1' })), 'Đề nghị của tôi / Theo dõi hồ sơ')
  assert.equal(crumbOf(route('admin')), 'Thiết kế & vận hành / Quản lý quy trình')
  assert.equal(crumbOf(route('insights')), 'Thiết kế & vận hành / Vướng mắc')
})

test('role label under the logo', () => {
  const catalog = [{ ma: 'ctsv', ten: 'Cán bộ Công tác sinh viên' }, { ma: 'phong-dao-tao', ten: 'Chuyên viên Phòng Đào tạo' },
    { ma: 'quan-tri-quy-trinh', ten: 'Quản trị quy trình' }, { ma: 'giang-vien', ten: '' }]
  assert.equal(roleLabel(['default-roles-dxos', 'quan-tri-quy-trinh', 'phong-dao-tao'], catalog), 'Chuyên viên Phòng Đào tạo')
  assert.equal(roleLabel(['ctsv', 'quan-tri-quy-trinh'], catalog), 'Cán bộ Công tác sinh viên')
  assert.equal(roleLabel(['giang-vien'], catalog), 'giang-vien')
  assert.equal(roleLabel(['default-roles-dxos', 'offline-only'], catalog), 'offline-only')
  assert.equal(roleLabel(['default-roles-dxos'], catalog), '')
  assert.equal(roleLabel(['ctsv'], null), '')
})

test('role label prefers a role of an office (phong_ban), then registry order', () => {
  // The rows of app/sql/005_vai_tro.sql these cases use, in /api/roles order (by ma).
  const catalog = [
    { ma: 'ctsv', ten: 'Cán bộ Công tác sinh viên', phong_ban: 'Phòng Công tác sinh viên' },
    { ma: 'nhan-vien', ten: 'Nhân viên', phong_ban: '' },
    { ma: 'phong-dao-tao', ten: 'Chuyên viên Phòng Đào tạo', phong_ban: 'Phòng Đào tạo' },
    { ma: 'quan-tri-quy-trinh', ten: 'Quản trị quy trình (tải BPMN/DMN)', phong_ban: '' },
    { ma: 'tp-hcth', ten: 'Trưởng phòng Hành chính - Tổng hợp', phong_ban: 'Phòng Hành chính - Tổng hợp' },
  ]
  assert.equal(roleLabel(['default-roles-dxos', 'nhan-vien', 'tp-hcth'], catalog), 'Trưởng phòng Hành chính - Tổng hợp')
  assert.equal(roleLabel(['ctsv', 'quan-tri-quy-trinh'], catalog), 'Cán bộ Công tác sinh viên')
  assert.equal(roleLabel(['quan-tri-quy-trinh', 'phong-dao-tao'], catalog), 'Chuyên viên Phòng Đào tạo')
  assert.equal(roleLabel(['quan-tri-quy-trinh'], catalog), 'Quản trị quy trình (tải BPMN/DMN)')
  assert.equal(roleLabel(['giam-khao'], catalog), 'giam-khao')
  assert.equal(roleLabel(['giam-khao', 'nhan-vien'], catalog), 'Nhân viên')
})

test('role label skips Keycloak built-in roles', () => {
  const catalog = [{ ma: 'ctsv', ten: 'Cán bộ Công tác sinh viên' }]
  const builtIn = ['default-roles-dxos', 'default-roles-master', 'offline_access', 'uma_authorization']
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

test('the settings page is for ban-giam-doc only, under Thiết kế & vận hành', () => {
  const ids = (roles) => navGroups({ roles, taskCount: 0, hasInsights: false }).flatMap((g) => g.items).map((i) => i.id)
  assert.ok(ids(['ban-giam-doc']).includes('settings'))
  assert.ok(!ids(['quan-tri-quy-trinh']).includes('settings'))
  assert.ok(!ids(['nhan-vien']).includes('settings'))
  assert.deepEqual(navGroups({ roles: ['ban-giam-doc'], taskCount: 0, hasInsights: false }).at(-1).label, 'Thiết kế & vận hành')
  assert.equal(crumbOf(route('settings')), 'Thiết kế & vận hành / Cài đặt')
  assert.equal(itemOf(route('settings')), 'settings')
})

test('the canvas is a page of its own, lit and named under process administration', () => {
  for (const name of ['canvas', 'canvasOpen']) {
    const r = route(name, name === 'canvasOpen' ? { key: 'a' } : {})
    assert.equal(pageOf(r), 'canvas')
    assert.equal(itemOf(r), 'admin')
    assert.equal(crumbOf(r), 'Thiết kế & vận hành / Khung vẽ quy trình')
  }
  assert.equal(pages().admin.desc, 'Tạo quy trình trên khung vẽ, sửa quy trình đã có và theo dõi tình trạng các quy trình đang chạy.')
  assert.equal(pages().canvas.desc, 'Vẽ và sửa quy trình bằng các khối.')
})

test('the user page is for quan-tri-he-thong only, under Quản trị hệ thống', () => {
  const groups = (roles) => navGroups({ roles, taskCount: 0, hasInsights: false })
  const ids = (roles) => groups(roles).flatMap((g) => g.items).map((i) => i.id)
  assert.ok(groups(['quan-tri-he-thong']).find((g) => g.label === 'Quản trị hệ thống').items.some((i) => i.id === 'users'))
  assert.ok(!ids(['quan-tri-quy-trinh']).includes('users'))
  assert.equal(pages().users.title, 'Người dùng')
  assert.equal(crumbOf(route('users')), 'Quản trị hệ thống / Người dùng')
  assert.equal(itemOf(route('users')), 'users')
})

test('units, roles and system status pages are for quan-tri-he-thong only, after users in Quản trị hệ thống', () => {
  const manage = (roles) => navGroups({ roles, taskCount: 0, hasInsights: false }).find((g) => g.label === 'Quản trị hệ thống') ?? { items: [] }
  assert.deepEqual(manage(['quan-tri-he-thong']).items.map((i) => i.id), ['users', 'units', 'roles', 'system'])
  assert.equal(manage(['quan-tri-quy-trinh']).items.some((i) => ['units', 'roles', 'system'].includes(i.id)), false)
  assert.equal(manage(['ban-giam-doc']).items.some((i) => i.id === 'system'), false)
  assert.equal(pages().units.title, 'Đơn vị')
  assert.equal(pages().roles.title, 'Vai trò')
  assert.equal(pages().system.title, 'Trạng thái hệ thống')
  assert.equal(pages().system.desc, 'Sức khỏe các dịch vụ lõi, đo lúc bạn mở trang.')
  assert.equal(crumbOf(route('units')), 'Quản trị hệ thống / Đơn vị')
  assert.equal(crumbOf(route('roles')), 'Quản trị hệ thống / Vai trò')
  assert.equal(crumbOf(route('system')), 'Quản trị hệ thống / Trạng thái hệ thống')
  assert.equal(itemOf(route('units')), 'units')
  assert.equal(itemOf(route('system')), 'system')
})

test('the unit word comes from the terms', async () => {
  const { applyConfig } = await import('../../core/terms.js')
  applyConfig({ terms: { donVi: 'Phòng ban' } })
  try { assert.equal(pages().units.title, 'Phòng ban') } finally { applyConfig({}) }
})

test('home page is in pages() and not listed as a sidebar item', () => {
  assert.deepEqual(pages().home, { title: 'Ứng dụng', desc: 'Các ứng dụng dùng chung một lần đăng nhập.' })
  for (const roles of [['sinh-vien'], ['ctsv'], ['quan-tri-he-thong']]) {
    const ids = navGroups({ roles, taskCount: 0, hasInsights: false }).flatMap((g) => g.items).map((i) => i.id)
    assert.ok(!ids.includes('home') && !ids.includes('apps'))
  }
})

test('operations board item is under Thiết kế & vận hành for leadership, process admins and reviewers', () => {
  assert.deepEqual(pages().operations, { title: 'Bản đồ vận hành', desc: 'Hồ sơ đang ở bước nào, hồ sơ nào chờ quá lâu.' })
  assert.equal(crumbOf(route('operations')), 'Thiết kế & vận hành / Bản đồ vận hành')
  assert.equal(itemOf(route('operations')), 'operations')
  const ids = (roles, hasInsights = false) => navGroups({ roles, taskCount: 0, hasInsights }).flatMap((g) => g.items).map((i) => i.id)
  assert.ok(ids(['ban-giam-doc']).includes('operations'))
  assert.ok(ids(['quan-tri-quy-trinh']).includes('operations'))
  assert.ok(ids(['ctsv'], true).includes('operations'))
  assert.ok(!ids(['sinh-vien'], false).includes('operations'))
})

test('the integration map: an item under Thiết kế & vận hành for whoever /api/lien-thong/quyen lets see it, a unit head included', () => {
  const design = (over) => navGroups({ roles: ['tp-kho'], taskCount: 0, hasInsights: false, ...over }).find((g) => g.label === 'Thiết kế & vận hành')
  assert.equal(design({}), undefined)
  assert.deepEqual(design({ lienThong: true }).items.map((i) => [i.id, i.title, i.icon]), [['lienThong', 'Bản đồ liên thông', 'network']])
  assert.deepEqual(navGroups({ roles: ['ban-giam-doc'], taskCount: 0, hasInsights: false, lienThong: true })[1].items.map((i) => i.id), ['operations', 'hopDen', 'theoNgay', 'banSao', 'quyChe', 'vangMat', 'thayDoi', 'lienThong', 'settings'])
  assert.equal(crumbOf({ name: 'lienThong', params: {} }), 'Thiết kế & vận hành / Bản đồ liên thông')
  assert.deepEqual(routeOfItem('lienThong'), { name: 'lienThong', params: {} })
  assert.equal(itemOf({ name: 'lienThong', params: {} }), 'lienThong')
  assert.equal(pages().lienThong.desc, 'Dữ liệu của các phòng ban nối với nhau ở đâu, và việc xác nhận nào đang chờ.')
})

test('Hỏi đáp: a Công việc item only when /api/hoi-dap/quyen says xem', () => {
  const work = (hoiDap) => navGroups({ roles: [], taskCount: 0, hasInsights: false, hoiDap })[0].items
  assert.ok(work(true).some((i) => i.id === 'hoiDap' && i.icon === 'message-circle-question' && i.title === 'Hỏi đáp'))
  assert.ok(!work(false).some((i) => i.id === 'hoiDap'))
  assert.equal(crumbOf({ name: 'hoiDap', params: {} }), 'Công việc / Hỏi đáp')
})

test('Bài học: an item under Thiết kế & vận hành for quan-tri-quy-trinh only', () => {
  const ids = (roles) => navGroups({ roles, taskCount: 0, hasInsights: false })[1]?.items.map((i) => i.id) ?? []
  assert.ok(ids(['quan-tri-quy-trinh']).includes('baiHoc'))
  assert.ok(!ids(['ban-giam-doc']).includes('baiHoc') && !ids(['ctsv']).includes('baiHoc'))
  assert.equal(crumbOf({ name: 'baiHoc', params: {} }), 'Thiết kế & vận hành / Bài học')
  assert.deepEqual(routeOfItem('baiHoc'), { name: 'baiHoc', params: {} })
  assert.equal(itemOf({ name: 'baiHoc', params: {} }), 'baiHoc')
})

test('the decision black box and organization by date: items next to the operations map', () => {
  const ids = (over) => navGroups({ roles: ['nhan-vien'], taskCount: 0, hasInsights: false, ...over }).flatMap((g) => g.items).map((i) => i.id)
  for (const roles of [['ban-giam-doc'], ['quan-tri-quy-trinh']]) {
    assert.ok(ids({ roles }).includes('hopDen') && ids({ roles }).includes('theoNgay'), roles.join())
  }
  assert.ok(ids({ reviewer: true }).includes('hopDen'))
  assert.ok(!ids({ reviewer: true }).includes('theoNgay'))
  assert.ok(!ids({}).includes('hopDen') && !ids({ reviewer: false }).includes('hopDen'))
  const design = navGroups({ roles: ['ban-giam-doc'], taskCount: 0, hasInsights: false })[1].items
  assert.deepEqual(design.filter((i) => ['hopDen', 'theoNgay'].includes(i.id)).map((i) => [i.title, i.icon]), [['Hộp đen quyết định', 'shield-check'], ['Tổ chức theo ngày', 'history']])
  assert.equal(crumbOf({ name: 'hopDenChiTiet', params: { seq: '5' } }), 'Thiết kế & vận hành / Hộp đen quyết định')
  assert.equal(itemOf({ name: 'hopDenChiTiet', params: {} }), 'hopDen')
  assert.deepEqual(routeOfItem('theoNgay'), { name: 'theoNgay', params: {} })
})

test('Bản sao số: an item under Thiết kế & vận hành for the leaders only, like theoNgay', () => {
  const ids = (roles) => navGroups({ roles, taskCount: 0, hasInsights: false }).flatMap((g) => g.items).map((i) => i.id)
  assert.ok(ids(['ban-giam-doc']).includes('banSao') && ids(['quan-tri-quy-trinh']).includes('banSao'))
  assert.ok(!ids(['nhan-vien']).includes('banSao'))
  assert.equal(crumbOf({ name: 'banSao', params: {} }), 'Thiết kế & vận hành / Bản sao số')
  assert.deepEqual(routeOfItem('banSao'), { name: 'banSao', params: {} })
  assert.equal(itemOf({ name: 'banSao', params: {} }), 'banSao')
})

test('Quy chế: an item for process admins and the leadership, with its icon, crumb and route', () => {
  const has = (roles) => navGroups({ roles, taskCount: 0, hasInsights: false }).flatMap((g) => g.items).some((i) => i.id === 'quyChe')
  assert.ok(has(['ban-giam-doc']) && has(['quan-tri-quy-trinh']))
  assert.ok(!has(['nhan-vien']))
  assert.equal(crumbOf({ name: 'quyChe', params: {} }), 'Thiết kế & vận hành / Quy chế')
  assert.deepEqual(routeOfItem('quyChe'), { name: 'quyChe', params: {} })
})

test('Tác động thay đổi: an item for process admins and the leadership, with its crumb and route', () => {
  const has = (roles) => navGroups({ roles, taskCount: 0, hasInsights: false }).flatMap((g) => g.items).some((i) => i.id === 'thayDoi')
  assert.ok(has(['ban-giam-doc']) && has(['quan-tri-quy-trinh']))
  assert.ok(!has(['nhan-vien']))
  assert.equal(crumbOf({ name: 'thayDoi', params: {} }), 'Thiết kế & vận hành / Tác động thay đổi')
  assert.deepEqual(routeOfItem('thayDoi'), { name: 'thayDoi', params: {} })
  assert.equal(itemOf({ name: 'thayDoi', params: {} }), 'thayDoi')
})

test('Thử vắng mặt: an item under Thiết kế & vận hành for the two leader roles only', () => {
  const ids = (roles) => navGroups({ roles, taskCount: 0, hasInsights: false, reviewer: true }).flatMap((g) => g.items).map((i) => i.id)
  assert.ok(ids(['ban-giam-doc']).includes('vangMat') && ids(['quan-tri-quy-trinh']).includes('vangMat'))
  assert.ok(!ids(['nhan-vien']).includes('vangMat') && !ids(['quan-tri-he-thong']).includes('vangMat'))
  assert.equal(crumbOf({ name: 'vangMat', params: {} }), 'Thiết kế & vận hành / Thử vắng mặt')
  assert.deepEqual(routeOfItem('vangMat'), { name: 'vangMat', params: {} })
  assert.equal(itemOf({ name: 'vangMat', params: {} }), 'vangMat')
  assert.equal(pages().vangMat.desc, 'Ai đang giữ một mình vai trò duyệt, và nếu người đó vắng thì bao nhiêu hồ sơ phải chờ.')
})

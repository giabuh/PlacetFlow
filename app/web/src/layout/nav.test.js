// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pages, navGroups, crumbOf, initials, itemOf, pageOf, processTitle, routeOfItem, roleLabel, roleName } from './nav.js'

const PROCESSES = [{ key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên' }, { key: 'duyet-de-cuong', name: 'Duyệt đề cương học phần' }]
const route = (name, params = {}, query = {}) => ({ name, params, query })

test('student sees the workspace and process groups', () => {
  const groups = navGroups({ roles: ['sinh-vien'], taskCount: 0, hasInsights: false, processes: PROCESSES })
  assert.deepEqual(groups.map((g) => g.label), ['Không gian', 'Quy trình'])
  assert.deepEqual(groups[0].items.map((i) => i.id), ['overview', 'mine', 'tasks', 'docs'])
  assert.equal(groups[0].items.find((i) => i.id === 'tasks').title, 'Hộp việc')
  assert.equal(groups[0].items.find((i) => i.id === 'tasks').count, undefined)
  assert.deepEqual(groups[1].items, [
    { id: 'start:xac-nhan-sinh-vien', title: 'Giấy xác nhận sinh viên', icon: '◦' },
    { id: 'start:duyet-de-cuong', title: 'Duyệt đề cương học phần', icon: '◦' },
    { id: 'catalog', title: 'Tất cả quy trình', icon: pages().catalog.icon }])
})

test('a process without a name is listed by its key', () => {
  const groups = navGroups({ roles: ['sinh-vien'], taskCount: 0, hasInsights: false, processes: [{ key: 'de-nghi-khac', name: '' }, { key: 'khac', name: null }] })
  assert.deepEqual(groups[1].items.slice(0, 2).map((i) => i.title), ['de-nghi-khac', 'khac'])
})

test('process title: the name, else the key', () => {
  assert.equal(processTitle({ key: 'a', name: 'Bê' }), 'Bê')
  assert.equal(processTitle({ key: 'a', name: '' }), 'a')
  assert.equal(processTitle({ key: 'a' }), 'a')
  assert.equal(processTitle(undefined), '')
})

test('no process to start: the process group is hidden', () => {
  const groups = navGroups({ roles: ['ctsv'], taskCount: 0, hasInsights: false, processes: [] })
  assert.deepEqual(groups.map((g) => g.label), ['Không gian'])
  assert.ok(groups.flatMap((g) => g.items).every((i) => i.id !== 'new'))
})

test('manager group follows roles and insights', () => {
  const groups = navGroups({ roles: ['ctsv', 'quan-tri-quy-trinh'], taskCount: 7, hasInsights: true, processes: PROCESSES })
  assert.deepEqual(groups.map((g) => g.label), ['Không gian', 'Quy trình', 'Quản lý'])
  assert.deepEqual(groups[2], { label: 'Quản lý', items: [
    { id: 'insights', title: 'Vướng mắc', icon: pages().insights.icon },
    { id: 'admin', title: 'Quản lý quy trình', icon: pages().admin.icon }] })
  assert.equal(groups[0].items.find((i) => i.id === 'tasks').count, 7)
  assert.deepEqual(navGroups({ roles: ['ctsv'], taskCount: 0, hasInsights: true, processes: [] })[1].items.map((i) => i.id), ['insights'])
})

test('the sidebar item of each route, and the route of each item', () => {
  assert.equal(itemOf(route('overview')), 'overview')
  assert.equal(itemOf(route('task', { id: 't1' })), 'tasks')
  assert.equal(itemOf(route('tasks', {}, { ai: 'hop-le' })), 'tasks')
  assert.equal(itemOf(route('track', { id: 'pi-1' })), 'mine')
  assert.equal(itemOf(route('start', { key: 'duyet-de-cuong' })), 'start:duyet-de-cuong')
  assert.equal(itemOf(route('catalog')), 'catalog')
  assert.deepEqual(routeOfItem('start:duyet-de-cuong'), { name: 'start', params: { key: 'duyet-de-cuong' } })
  assert.deepEqual(routeOfItem('docs'), { name: 'docs', params: {} })
})

test('crumbs follow the route', () => {
  assert.equal(crumbOf(route('tasks')), 'Không gian / Hộp việc')
  assert.equal(crumbOf(route('task', { id: 't1' }), 'Phòng CTSV duyệt'), 'Hộp việc / Phòng CTSV duyệt')
  assert.equal(crumbOf(route('task', { id: 't1' })), 'Không gian / Hộp việc')
  assert.equal(crumbOf(route('start', { key: 'duyet-de-cuong' }), 'Duyệt đề cương học phần'), 'Quy trình / Duyệt đề cương học phần')
  assert.equal(crumbOf(route('start', { key: 'x' })), 'Quy trình / Tạo đề nghị')
  assert.equal(crumbOf(route('catalog')), 'Quy trình / Danh mục quy trình')
  assert.equal(crumbOf(route('overview')), 'Không gian / Tổng quan')
  assert.equal(crumbOf(route('track', { id: 'pi-1' })), 'Đề nghị của tôi / Theo dõi hồ sơ')
  assert.equal(crumbOf(route('admin')), 'Quản lý / Quản lý quy trình')
  assert.equal(crumbOf(route('insights')), 'Quản lý / Vướng mắc')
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

test('the settings page is for ban-giam-doc only, under Quản lý', () => {
  const ids = (roles) => navGroups({ roles, taskCount: 0, hasInsights: false }).flatMap((g) => g.items).map((i) => i.id)
  assert.ok(ids(['ban-giam-doc']).includes('settings'))
  assert.ok(!ids(['quan-tri-quy-trinh']).includes('settings'))
  assert.ok(!ids(['nhan-vien']).includes('settings'))
  assert.deepEqual(navGroups({ roles: ['ban-giam-doc'], taskCount: 0, hasInsights: false }).at(-1).label, 'Quản lý')
  assert.equal(crumbOf(route('settings')), 'Quản lý / Cài đặt')
  assert.equal(itemOf(route('settings')), 'settings')
})

test('the designer is a page of its own, lit and named under process administration', () => {
  for (const name of ['designer', 'designerOpen']) {
    const r = route(name, name === 'designerOpen' ? { key: 'a' } : {})
    assert.equal(pageOf(r), 'designer')
    assert.equal(itemOf(r), 'admin')
    assert.match(crumbOf(r), /^Quản lý \//)
  }
})

test('the user page is for quan-tri-he-thong only, under Quản lý', () => {
  const groups = (roles) => navGroups({ roles, taskCount: 0, hasInsights: false })
  const ids = (roles) => groups(roles).flatMap((g) => g.items).map((i) => i.id)
  assert.ok(groups(['quan-tri-he-thong']).find((g) => g.label === 'Quản lý').items.some((i) => i.id === 'users'))
  assert.ok(!ids(['quan-tri-quy-trinh']).includes('users'))
  assert.equal(pages().users.title, 'Người dùng')
  assert.equal(crumbOf(route('users')), 'Quản lý / Người dùng')
  assert.equal(itemOf(route('users')), 'users')
})

test('units, roles and system status pages are for quan-tri-he-thong only, after users in Quản lý', () => {
  const manage = (roles) => navGroups({ roles, taskCount: 0, hasInsights: false }).find((g) => g.label === 'Quản lý')
  assert.deepEqual(manage(['quan-tri-he-thong']).items.map((i) => i.id), ['users', 'units', 'roles', 'system'])
  assert.equal(manage(['quan-tri-quy-trinh']).items.some((i) => ['units', 'roles', 'system'].includes(i.id)), false)
  assert.equal(manage(['ban-giam-doc']).items.some((i) => i.id === 'system'), false)
  assert.equal(pages().units.title, 'Đơn vị')
  assert.equal(pages().roles.title, 'Vai trò')
  assert.equal(pages().system.title, 'Trạng thái hệ thống')
  assert.equal(pages().system.desc, 'Sức khỏe các dịch vụ lõi, đo lúc bạn mở trang.')
  assert.equal(crumbOf(route('units')), 'Quản lý / Đơn vị')
  assert.equal(crumbOf(route('roles')), 'Quản lý / Vai trò')
  assert.equal(crumbOf(route('system')), 'Quản lý / Trạng thái hệ thống')
  assert.equal(itemOf(route('units')), 'units')
  assert.equal(itemOf(route('system')), 'system')
})

test('the unit word comes from the terms', async () => {
  const { applyConfig } = await import('../terms.js')
  applyConfig({ terms: { donVi: 'Phòng ban' } })
  try { assert.equal(pages().units.title, 'Phòng ban') } finally { applyConfig({}) }
})

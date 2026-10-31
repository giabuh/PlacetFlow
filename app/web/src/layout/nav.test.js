// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PAGES, navGroups, crumbOf, initials } from './nav.js'

test('student sees the workspace group only', () => {
  const groups = navGroups({ roles: ['sinh-vien'], taskCount: 0, hasInsights: false })
  assert.deepEqual(groups.map((g) => g.label), ['Không gian'])
  assert.deepEqual(groups[0].items.map((i) => i.id), ['new', 'mine', 'tasks', 'docs'])
  assert.equal(groups[0].items.find((i) => i.id === 'tasks').count, undefined)
})

test('manager group follows roles and insights', () => {
  const groups = navGroups({ roles: ['ctsv', 'quan-tri-quy-trinh'], taskCount: 7, hasInsights: true })
  assert.deepEqual(groups[1], { label: 'Quản lý', items: [
    { id: 'insights', title: 'Vướng mắc', icon: PAGES.insights.icon },
    { id: 'admin', title: 'Quản lý quy trình', icon: PAGES.admin.icon }] })
  assert.equal(groups[0].items.find((i) => i.id === 'tasks').count, 7)
  assert.deepEqual(navGroups({ roles: ['ctsv'], taskCount: 0, hasInsights: true })[1].items.map((i) => i.id), ['insights'])
})

test('crumbs and initials', () => {
  assert.equal(crumbOf('tasks'), 'Không gian / Việc cần xử lý')
  assert.equal(crumbOf('tasks', 'Phòng CTSV duyệt'), 'Việc cần xử lý / Phòng CTSV duyệt')
  assert.equal(crumbOf('admin'), 'Quản lý / Quản lý quy trình')
  assert.equal(initials('Nguyễn Văn An'), 'NA')
  assert.equal(initials('canbo.ctsv'), 'C')
})

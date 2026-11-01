// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADMIN_ROLE, NOT_ADMIN, manages, uploadRefusal } from './ownership.js'

const label = (g) => ({ ctsv: 'Cán bộ Công tác sinh viên', 'ban-giam-doc': 'Ban Giám đốc' }[g] ?? g)

test('the admin role is the process administrator group', () => {
  assert.equal(ADMIN_ROLE, 'quan-tri-quy-trinh')
})

test('an admin manages a process when it names one of their groups, or names none', () => {
  assert.equal(manages(['quan-tri-quy-trinh', 'ctsv'], ['ctsv']), true)
  assert.equal(manages(['quan-tri-quy-trinh'], ['ctsv']), false)
  assert.equal(manages(['quan-tri-quy-trinh'], []), true) // undeclared: any admin (older BPMN)
  assert.equal(manages(['ctsv'], ['ctsv']), false) // not an admin
})

test('a deployed process can be replaced only by a group that manages it', () => {
  assert.equal(
    uploadRefusal({ roles: ['quan-tri-quy-trinh', 'phong-dao-tao'], key: 'xac-nhan-sinh-vien', deployedManagers: ['ctsv'], uploadedManagers: ['phong-dao-tao'], label }),
    'Quy trình xac-nhan-sinh-vien do nhóm Cán bộ Công tác sinh viên quản lý')
  // The owner may hand it over to another group.
  assert.equal(
    uploadRefusal({ roles: ['quan-tri-quy-trinh', 'ctsv'], key: 'xac-nhan-sinh-vien', deployedManagers: ['ctsv'], uploadedManagers: ['phong-dao-tao'] }),
    null)
})

test('a new process cannot be given to a group the uploader is not in', () => {
  assert.equal(
    uploadRefusal({ roles: ['quan-tri-quy-trinh', 'ctsv'], key: 'moi', deployedManagers: null, uploadedManagers: ['ban-giam-doc'], label }),
    'Quy trình mới chỉ được giao cho nhóm bạn thuộc về (Ban Giám đốc)')
  assert.equal(uploadRefusal({ roles: ['quan-tri-quy-trinh', 'ctsv'], key: 'moi', deployedManagers: null, uploadedManagers: [] }), null)
  assert.equal(uploadRefusal({ roles: ['quan-tri-quy-trinh', 'ctsv'], key: 'moi', deployedManagers: null, uploadedManagers: ['ctsv', 'ban-giam-doc'] }), null)
})

test('a non-administrator is refused with the one shared sentence', () => {
  assert.equal(NOT_ADMIN, 'Chỉ quản trị quy trình được dùng chức năng này')
  assert.equal(uploadRefusal({ roles: ['ctsv'], key: 'moi', deployedManagers: null, uploadedManagers: [] }), NOT_ADMIN)
})

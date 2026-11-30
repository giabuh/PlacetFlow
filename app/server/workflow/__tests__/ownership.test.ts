// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADMIN_ROLE, NOT_ADMIN, manages, uploadRefusal } from '../ownership.ts'
import { buildApp } from '../../index.ts'
import type { AuthUser } from '../../infra/platform.ts'

const label = (g: string) => ({ ctsv: 'Cán bộ Công tác sinh viên', 'ban-giam-doc': 'Ban Giám đốc' }[g as 'ctsv' | 'ban-giam-doc'] ?? g)

test('the admin role is the process administrator group', () => {
  assert.equal(ADMIN_ROLE, 'quan-tri-quy-trinh')
})

test('a bare admin role has no code-level bypass without its composite roles', () => {
  assert.equal(manages(['admin'], ['ctsv']), false)
  assert.equal(manages(['admin'], ['phong-dao-tao']), false)
  assert.equal(uploadRefusal({ roles: ['admin'], key: 'xac-nhan-sinh-vien', deployedManagers: ['ctsv'], uploadedManagers: ['phong-dao-tao'], label }), NOT_ADMIN)
  assert.equal(uploadRefusal({ roles: ['admin'], key: 'moi', deployedManagers: null, uploadedManagers: ['ban-giam-doc'], label }), NOT_ADMIN)
})

test('routes do not inject roles or bypass candidate groups for a bare admin role', async (t) => {
  const gw = async <T = unknown>(_tok: string, path: string): Promise<T> => {
    if (path === '/workflow/runtime/tasks/t1') return { id: 't1', name: 'Duyệt', taskDefinitionKey: 'step1', processInstanceId: 'pi1', assignee: null } as T
    if (path === '/workflow/runtime/tasks/t1/identitylinks') return [{ type: 'candidate', group: 'ctsv' }] as T
    return [] as T
  }
  const app = await buildApp({
    logger: false,
    bffToken: async () => 'svc',
    gw,
    verifyUser: async () => ({ id: 'u1', username: 'admin', name: 'Admin', roles: ['admin'], token: 'tok' } as AuthUser),
  })
  t.after(() => app.close())

  const check = await app.inject({
    method: 'POST',
    url: '/api/admin/canvas/check',
    headers: { authorization: 'Bearer x' },
    payload: { graph: {} },
  })
  assert.equal(check.statusCode, 403)
  assert.equal(check.json().message, NOT_ADMIN)

  const complete = await app.inject({
    method: 'POST',
    url: '/api/tasks/t1',
    headers: { authorization: 'Bearer x' },
    payload: { values: { decision: 'duyet' } },
  })
  assert.equal(complete.statusCode, 403)
  assert.equal(complete.json().message, 'Bạn không có quyền xử lý việc này')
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

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterWorkspaceProcesses, HIDDEN_ERP_PROCESS_KEYS } from '../workspace-mode.ts'

test('filterWorkspaceProcesses keeps mua-sam and growth processes while hiding nghi-phep and tam-ung in focused mode', () => {
  const all = [
    { key: 'duyet-truyen-thong', name: 'Duyệt bài truyền thông' },
    { key: 'ghi-danh-hoc-vien', name: 'Tiếp nhận ghi danh học viên' },
    { key: 'mua-sam', name: 'Đề nghị mua sắm' },
    { key: 'tu-van-khach-hang', name: 'Tiếp nhận & tư vấn khách hàng' },
    { key: 'nghi-phep', name: 'Đơn xin nghỉ phép' },
    { key: 'tam-ung', name: 'Đề nghị tạm ứng' },
  ]
  assert.ok(HIDDEN_ERP_PROCESS_KEYS.has('nghi-phep') && HIDDEN_ERP_PROCESS_KEYS.has('tam-ung'))
  assert.deepEqual(
    filterWorkspaceProcesses(all, false).map((p) => p.key),
    ['duyet-truyen-thong', 'ghi-danh-hoc-vien', 'mua-sam', 'tu-van-khach-hang'],
  )
  assert.deepEqual(
    filterWorkspaceProcesses(all, true).map((p) => p.key),
    all.map((p) => p.key),
  )
})

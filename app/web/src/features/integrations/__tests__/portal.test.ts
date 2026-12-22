// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { WorkspaceSummary } from '../../../../../server/workspaces/types.ts'
import { appAction, byWaiting, workspaceUrl, portalApps, portalDomainTools } from '../portal.ts'

const BASE_APPS = [
  { id: 'placetflow', name: 'Đề nghị và phê duyệt', url: '#/tong-quan', icon: 'workspace' },
  { id: 'mcp', name: 'Kết nối trợ lý AI', url: '#/ket-noi-ai', icon: 'app' },
  { id: 'tai-khoan', name: 'Tài khoản của tôi', url: '/auth/realms/placetflow/account/', icon: 'account', external: true },
]

test('nhan-vien without overview permission lands on #/de-nghi, keeps MCP card when enabled, and sees zero Zone 2 cards', () => {
  const ctx = { roles: ['nhan-vien'], reviewer: false, hasInsights: false, lienThong: false }
  assert.equal(workspaceUrl(ctx), '#/de-nghi')
  const apps = portalApps(BASE_APPS, ctx)
  assert.equal(apps.find((a) => a.id === 'placetflow')!.url, '#/de-nghi')
  assert.ok(apps.some((a) => a.id === 'mcp' && a.url === '#/ket-noi-ai'))
  assert.deepEqual(portalDomainTools(ctx), [])
})

test('unit head sees overview and only Liên thông dữ liệu in Zone 2', () => {
  const ctx = { roles: ['nhan-vien', 'tp-mkt'], reviewer: true, hasInsights: true, lienThong: true }
  assert.equal(workspaceUrl(ctx), '#/tong-quan')
  const tools = portalDomainTools(ctx)
  assert.deepEqual(tools.map((x) => [x.id, x.url, x.displayUrl]), [['ekg', '#/lien-thong', '#/lien-thong']])
})

test('ban-giam-doc sees Bản sao số, Quy chế nội bộ, and Hộp đen — never Khung vẽ or Liên thông when lienThong is off', () => {
  const ctx = { roles: ['ban-giam-doc'], reviewer: true, hasInsights: false, lienThong: false }
  assert.equal(workspaceUrl(ctx), '#/tong-quan')
  const tools = portalDomainTools(ctx)
  assert.deepEqual(tools.map((x) => [x.id, x.url, x.displayUrl]), [
    ['ekg', '#/ban-sao', '#/ban-sao'],
    ['workflow', '#/quy-che', '#/quy-che'],
    ['ledger', '#/hop-den', '#/hop-den · /v/:id'],
  ])
})

test('quan-tri-quy-trinh sees all 3 core domain cards pointing to routes they can open', () => {
  const ctx = { roles: ['quan-tri-quy-trinh'], reviewer: false, hasInsights: true, lienThong: true }
  const tools = portalDomainTools(ctx)
  assert.deepEqual(tools.map((x) => [x.id, x.url, x.displayUrl]), [
    ['ekg', '#/ban-sao', '#/ban-sao · #/lien-thong'],
    ['workflow', '#/quan-ly', '#/quan-ly · #/khung-ve'],
    ['ledger', '#/hop-den', '#/hop-den · /v/:id'],
  ])
})

test('quan-tri-he-thong lands on #/nguoi-dung and sees only system admin + permitted lienThong cards in Zone 2', () => {
  const ctx = { roles: ['quan-tri-he-thong'], reviewer: false, hasInsights: false, lienThong: true }
  assert.equal(workspaceUrl(ctx), '#/nguoi-dung')
  assert.equal(portalApps(BASE_APPS, ctx)[0].url, '#/nguoi-dung')
  const tools = portalDomainTools(ctx)
  assert.deepEqual(tools.map((x) => [x.id, x.url]), [
    ['ekg', '#/lien-thong'],
    ['system', '#/nguoi-dung'],
  ])
})

const app = (over: Partial<WorkspaceSummary> = {}): WorkspaceSummary => ({ key: 'nhap-kho', name: 'Nhập kho', subject: 'Phiếu nhập', create: 'Tạo phiếu nhập', palette: 'teal', waiting: 0, canStart: true, manage: false, ...over })

test('an application offers one main action: the waiting work, else a new case, else opening it', () => {
  assert.deepEqual(appAction(app({ waiting: 3 })), { label: 'Xử lý 3 việc', url: '#/ung-dung/nhap-kho', urgent: true })
  assert.deepEqual(appAction(app()), { label: 'Tạo phiếu nhập', url: '#/ung-dung/nhap-kho/create', urgent: false })
  assert.deepEqual(appAction(app({ canStart: false })), { label: 'Mở ứng dụng', url: '#/ung-dung/nhap-kho', urgent: false })
})

test('applications with waiting work come first, the others by name', () => {
  const list = [app({ key: 'c', name: 'Cấp phát' }), app({ key: 'b', name: 'Bảo trì' }), app({ key: 'd', name: 'Đặt phòng', waiting: 1 }), app({ key: 'x', name: 'Xe', waiting: 4 })]
  assert.deepEqual(byWaiting(list).map((a) => a.key), ['x', 'd', 'b', 'c'])
})

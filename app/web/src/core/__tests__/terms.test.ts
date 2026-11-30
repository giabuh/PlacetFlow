// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_TERMS as SERVER_TERMS } from '../../../../server/org/terms.ts'
import { DEFAULT_TERMS, config, t, T, applyConfig, startupConfig } from '../terms.ts'
import { pages, navGroups } from '../../layout/nav.ts'
import { requestStatus } from '../../ui/status.ts'

afterEach(() => applyConfig({ orgName: '', terms: {}, printNationalHeader: true }))

test('the two copies of the defaults are equal, and they are the words before an answer', () => {
  assert.deepEqual({ ...DEFAULT_TERMS }, { ...SERVER_TERMS })
  assert.equal(t('hoSo'), 'hồ sơ')
  assert.equal(T('donVi'), 'Đơn vị')
  assert.equal(pages().tasks.title, 'Hộp việc')
})

test('an answer changes the words every caller reads, also a page list built after import', () => {
  applyConfig({ orgName: 'Công ty', terms: { hopViec: 'việc của tôi', deNghi: 'Yêu cầu', hoSo: 'KPI' }, printNationalHeader: false })
  assert.equal(config.value.orgName, 'Công ty')
  assert.equal(pages().tasks.title, 'Việc của tôi')
  assert.equal(t('deNghi'), 'yêu cầu')
  assert.equal(t('hoSo'), 'KPI')
  assert.equal(navGroups({ roles: [], taskCount: 0, hasInsights: false }).flatMap((g) => g.items).find((i) => i.id === 'tasks').title, 'Việc của tôi')
})

test('a running request reads without "Đang chờ" whatever hồ sơ is called', () => {
  assert.equal(requestStatus({ done: false, running: true, status: 'Phiếu yêu cầu đang được xử lý' }), 'Phiếu yêu cầu đang được xử lý')
})

test('the app still mounts when /api/config fails or never answers', async () => {
  await startupConfig(async () => { throw new Error('down') })
  assert.equal(t('hoSo'), 'hồ sơ')
  const started = Date.now()
  await startupConfig(() => new Promise(() => {}), 20)
  assert.ok(Date.now() - started < 2000)
  assert.equal(t('hoSo'), 'hồ sơ')
  await startupConfig(async () => ({ orgName: 'A', terms: { hoSo: 'phiếu' }, printNationalHeader: true }))
  assert.equal(t('hoSo'), 'phiếu')
})

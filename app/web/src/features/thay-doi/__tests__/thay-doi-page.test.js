// SPDX-License-Identifier: Apache-2.0
// The page as a viewer sees it (server-rendered strings, never fake DOM nodes), fed with the mock's own answers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mjs'
import * as F from '../../../../dev/fixtures.js'

const page = (who, over = {}, props = {}) => {
  const { processes } = F.thayDoiList(who)
  return renderSfc('features/thay-doi/ThayDoi.vue', { userRoles: F.USERS[who].realm_access.roles, username: 'qt', start: { processes, key: 'mua-sam', ...over }, ...props })
}

test('before a query: the form with one primary button, no result', async () => {
  const html = await page('admin')
  assert.match(html, /Đề nghị mua sắm/)
  assert.match(html, />Xem tác động</)
  assert.equal(html.match(/border-blue bg-blue /g).length, 1)
  assert.doesNotMatch(html, /Bước<\/h3>/)
})

test('a version comparison: steps, rules, clauses, running work and units', async () => {
  const result = F.thayDoiCompare('admin', 'mua-sam', { tu: '1', den: '2' })
  const html = await page('admin', { result })
  assert.match(html, /aria-live="polite">Thay đổi chạm/)
  assert.match(html, />Đổi</)
  assert.match(html, /Tên: Trưởng phòng xem xét → Trưởng phòng duyệt/)
  assert.match(html, /Theo dữ liệu: cb_nhom_truong_don_vi/)
  assert.match(html, />Cần xem lại</)
  assert.match(html, />Mất chỗ thực thi</)
  assert.match(html, /Phòng Marketing/)
  assert.match(html, /Còn thay đổi khác/)
  assert.match(html, /Mở khung vẽ/)
  assert.match(html, /Mở Quy chế/)
})

test('a stale draft and a cut-short answer show their alerts; a director sees no canvas link', async () => {
  const result = F.thayDoiCompare('admin', 'mua-sam', { draft: { baseVersion: 1, graph: { format: 'dxos-canvas/1' } }, limited: true })
  const html = await page('admin', { result })
  assert.match(html, /Bản nháp dựa trên phiên bản 1, đã có phiên bản 2/)
  assert.match(html, /chỉ tính một phần/)
  const lead = await page('lead', { result: F.thayDoiCompare('lead', 'mua-sam', {}) })
  assert.doesNotMatch(lead, /Mở khung vẽ/)
})

test('actual paths: designed and off-design edges, the loop, the unused edges and the hours', async () => {
  const html = await page('admin', { paths: F.thayDoiPaths('admin', 'mua-sam', '1') })
  assert.match(html, />Theo thiết kế</)
  assert.match(html, />Ngoài thiết kế</)
  assert.match(html, /Chưa ai đi qua/)
  assert.match(html, /Lặp lại/)
  assert.match(html, /22 giờ/)
})

test('the announcing region is there before any result and holds only the sentence; paths name their version', async () => {
  const before = await page('admin')
  assert.match(before, /<p class="sr-only" aria-live="polite"><\/p>/)
  const shown = await page('admin', { result: F.thayDoiCompare('admin', 'mua-sam', { tu: '1', den: '2' }), paths: F.thayDoiPaths('admin', 'mua-sam', '1') })
  assert.equal(shown.match(/aria-live/g).length, 1)
  assert.match(shown, /Phiên bản 1: 5 /)
})

test('a process with one version says there is nothing to compare', async () => {
  const html = await page('admin', { key: 'tam-ung' })
  assert.match(html, /Chỉ có một phiên bản, chưa có gì để so/)
})

test('the mock answers as the routes do', () => {
  assert.deepEqual(F.thayDoiList('qtdt').processes, [])
  assert.deepEqual(F.thayDoiList('admin').processes.map((p) => p.key), ['mua-sam', 'tam-ung', 'thanh-toan'])
  assert.throws(() => F.thayDoiList('tp'), { status: 403 })
  assert.throws(() => F.thayDoiCompare('lead', 'mua-sam', { draft: { baseVersion: 1, graph: { format: 'dxos-canvas/1' } } }), { status: 403, body: { message: 'Chỉ quản trị quy trình được dùng chức năng này' } })
  assert.throws(() => F.thayDoiCompare('admin', 'tam-ung', {}), { status: 400, body: { message: F.ONE_VERSION } })
  assert.throws(() => F.thayDoiCompare('admin', 'khong-co', {}), { status: 404 })
  assert.throws(() => F.thayDoiCompare('admin', 'mua-sam', { tu: '2', den: '1' }), { status: 400 })
  assert.throws(() => F.thayDoiCompare('admin', 'mua-sam', { tu: '1', den: '9' }), { status: 404 })
  assert.equal(F.thayDoiPaths('admin', 'mua-sam', '2').soHoSo, 0)
})

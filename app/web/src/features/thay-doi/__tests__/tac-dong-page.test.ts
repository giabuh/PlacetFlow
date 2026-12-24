// SPDX-License-Identifier: Apache-2.0
// The impact view (shown in the canvas deploy confirm and from the process list) and the actual paths, as a viewer sees them
// (server-rendered strings, never fake DOM nodes), fed with the mock's own answers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import * as F from '../../../../dev/fixtures.ts'

const impact = (result: unknown, props: Record<string, unknown> = {}) => renderSfc('features/thay-doi/TacDong.vue', { result, ...props })

test('a version comparison: steps, rules, clauses, running work and units', async () => {
  const html = await impact(F.thayDoiCompare('admin', 'mua-sam', { tu: '1', den: '2' }), { canvasLink: true })
  assert.match(html, /aria-live="polite">Thay đổi chạm/)
  assert.equal(html.match(/aria-live/g)!.length, 1)
  assert.match(html, />Đổi</)
  assert.match(html, /Tên: Trưởng phòng xem xét → Trưởng phòng duyệt/)
  const read = html.replace(/<[^>]+>/g, '')
  assert.match(read, /Trước: Trưởng phòng Marketing duyệt\./)
  assert.match(html, /<del[^>]*>[^<]*Marketing/, 'the words that changed are marked')
  assert.ok(read.indexOf('Trưởng đơn vị của người gửi duyệt.') > 0 && read.indexOf('Trưởng đơn vị của người gửi duyệt.') < read.indexOf('Chi tiết'), 'the sentences come before the tables')
  assert.doesNotMatch(html, /cb_|nguong_|soTien/)
  assert.match(html, />Cần xem lại</)
  assert.match(html, />Mất chỗ thực thi</)
  assert.match(html, /Phòng Marketing/)
  assert.doesNotMatch(html, /Còn thay đổi khác/, 'the sentences list it')
  assert.match(html, /Mở quy trình</)
  assert.match(html, /Mở Quy chế/)
})

test('a stale draft and a cut-short answer show their alerts; no canvas link unless asked', async () => {
  const html = await impact(F.thayDoiCompare('admin', 'mua-sam', { draft: { baseVersion: 1, graph: { format: 'placetflow-canvas/1' } }, limited: true }))
  assert.match(html, /Bản nháp dựa trên phiên bản 1, đã có phiên bản 2/)
  assert.match(html, /chỉ tính một phần/)
  assert.doesNotMatch(html, /Mở quy trình</)
})

test('a version the canvas cannot read still says that something else changed, with no sentences', async () => {
  const html = await impact({ ...F.thayDoiCompare('admin', 'mua-sam', { tu: '1', den: '2' }), cau: null })
  assert.match(html, /Còn thay đổi khác/)
  assert.doesNotMatch(html, /Trưởng phòng Marketing duyệt\./)
})

test('no result: only the empty announcing region', async () => {
  assert.match(await impact(null), /<p class="sr-only" aria-live="polite"><\/p>/)
})

test('actual paths: designed and off-design edges, the loop, the unused edges and the hours', async () => {
  const html = await renderSfc('features/thay-doi/DuongDi.vue', { paths: F.thayDoiPaths('admin', 'mua-sam', '1') })
  assert.match(html, /Phiên bản 1: 5 /)
  assert.match(html, />Theo thiết kế</)
  assert.match(html, />Ngoài thiết kế</)
  assert.match(html, /Chưa ai đi qua/)
  assert.match(html, /Lặp lại/)
  assert.match(html, /22 giờ/)
})

test('the mock answers as the routes do', () => {
  assert.deepEqual(F.thayDoiList('qtdt').processes, [])
  assert.deepEqual(F.thayDoiList('admin').processes.map((p) => p.key), ['mua-sam', 'tam-ung', 'thanh-toan'])
  assert.throws(() => F.thayDoiList('tp'), { status: 403 })
  assert.throws(() => F.thayDoiCompare('lead', 'mua-sam', { draft: { baseVersion: 1, graph: { format: 'placetflow-canvas/1' } } }), { status: 403, body: { message: 'Chỉ quản trị quy trình được dùng chức năng này' } })
  assert.throws(() => F.thayDoiCompare('admin', 'tam-ung', {}), { status: 400, body: { message: F.ONE_VERSION } })
  assert.throws(() => F.thayDoiCompare('admin', 'khong-co', {}), { status: 404 })
  assert.throws(() => F.thayDoiCompare('admin', 'mua-sam', { tu: '2', den: '1' }), { status: 400 })
  assert.throws(() => F.thayDoiCompare('admin', 'mua-sam', { tu: '1', den: '9' }), { status: 404 })
  assert.equal(F.thayDoiPaths('admin', 'mua-sam', '2').soHoSo, 0)
})

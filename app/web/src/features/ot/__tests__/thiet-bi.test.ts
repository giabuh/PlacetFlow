// SPDX-License-Identifier: Apache-2.0
// The device page's pure parts and its markup (server-rendered strings, never fake DOM nodes).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { renderSfc, tagWith } from '../../../../dev/render-sfc.mts'
import { RELOAD } from '../../../core/run.ts'
import { thietBi } from '../../../../dev/fixtures.ts'
import { breachedFirst, firstOpen, incidentOf, spark, stateOf, threshold, withUnit, type OtResponse } from '../thiet-bi.ts'

const NOW = Date.parse('2026-12-03T02:00:00Z')
const at = (ago: number) => new Date(NOW - ago).toISOString()

test('values, thresholds and states read as words', () => {
  assert.equal(withUnit(29.6, '°C'), '29,6 °C')
  assert.equal(withUnit(84, '%'), '84 %')
  assert.equal(threshold({ toiThieu: 18, toiDa: 27, donVi: '°C' }), '18–27 °C')
  assert.equal(threshold({ toiThieu: null, toiDa: 6, donVi: 'kW' }), '≤ 6 kW')
  assert.equal(threshold({ toiThieu: 30, toiDa: null, donVi: '' }), '≥ 30')
  assert.equal(threshold({ toiThieu: null, toiDa: null, donVi: '%' }), 'Chưa đặt mức cho phép')
  assert.deepEqual(stateOf({ vuot: true, luc: at(5000) }, NOW), { tone: 'bad', label: 'Vượt mức cho phép' })
  assert.deepEqual(stateOf({ vuot: false, luc: at(5000) }, NOW), { tone: 'good', label: 'Trong mức cho phép' })
  assert.deepEqual(stateOf({ vuot: true, luc: at(61_000) }, NOW), { tone: 'neutral', label: 'Không có số liệu mới' })
  assert.deepEqual(stateOf({ vuot: false, luc: 'x' }, NOW).tone, 'neutral')
})

test('what is over its threshold comes first: the device, and the metric in it', () => {
  const m = (chiSo: string, vuot: boolean) => ({ chiSo, ten: chiSo, giaTri: 1, donVi: '', luc: at(0), toiThieu: null, toiDa: null, vuot, lichSu: [], suCo: null })
  const d = (id: string, ...chiSo: ReturnType<typeof m>[]) => ({ id, ten: id, viTri: '', donVi: '', chiSo })
  assert.deepEqual(breachedFirst([d('a', m('x', false)), d('b', m('y', false), m('z', true))]).map((x) => [x.id, x.chiSo.map((y) => y.chiSo)]), [['b', ['z', 'y']], ['a', ['x']]])
})

test('an incident reads as its request', () => {
  const base = { tieuDe: 'Sửa điều hòa', taoLuc: at(0), loi: null }
  assert.equal(incidentOf(null), null)
  assert.deepEqual(incidentOf({ ...base, mo: true, pid: 'p1', href: '#/de-nghi/p1' }), { tone: 'current', label: 'Đề nghị đã mở', href: '#/de-nghi/p1', title: 'Sửa điều hòa' })
  assert.deepEqual(incidentOf({ ...base, mo: true, pid: null }), { tone: 'system', label: 'Đang mở đề nghị' })
  assert.deepEqual(incidentOf({ ...base, mo: false, pid: 'p1', tieuDe: null, href: null }), { tone: 'good', label: 'Đề nghị đã kết thúc', href: null, title: 'p1' })
  assert.deepEqual(incidentOf({ ...base, mo: false, pid: null, loi: 'quy trình mua-sam chưa được triển khai' }), { tone: 'bad', label: 'Chưa mở được đề nghị', detail: 'quy trình mua-sam chưa được triển khai' })
})

test('the breach opens first, else an open request, else nothing', () => {
  const data = thietBi() as OtResponse
  assert.equal(firstOpen(data.thietBi), 'phong-may-chu/nhiet-do')
  const calm = data.thietBi.map((d) => ({ ...d, chiSo: d.chiSo.map((m) => ({ ...m, vuot: false })) }))
  assert.equal(firstOpen(calm), 'phong-may-chu/nhiet-do', 'its request is still open')
  assert.equal(firstOpen(calm.map((d) => ({ ...d, chiSo: d.chiSo.map((m) => ({ ...m, suCo: null })) }))), null)
  assert.equal(firstOpen([]), null)
})

test('the sparkline takes the threshold into its range', () => {
  assert.deepEqual(spark([], 100, 20), { d: '', ys: [] })
  const one = spark([5], 100, 20)
  assert.match(one.d, /^M50,10$/)
  const s = spark([20, 22, 30], 100, 50, [27, null])
  assert.equal(s.d.split(' ').length, 3)
  assert.equal(s.ys.length, 1)
  const y30 = Number(s.d.split(' ')[2].split(',')[1])
  assert.ok(y30 < s.ys[0] && s.ys[0] > 0 && s.ys[0] < 50, 'the breaching reading sits above its line, inside the box')
})

test('the view: devices, values, sparklines, the open metric with history and its linked request', async () => {
  const data = thietBi() as OtResponse
  const html = await renderSfc('features/ot/ThietBiView.vue', { data, open: 'phong-may-chu/nhiet-do', live: 'live', now: Date.now() })
  for (const s of ['Đang nhận trực tiếp', 'Phòng máy chủ', 'Kho hàng trung tâm', 'Tầng 3, trụ sở chính · Phòng Kế toán', 'Công suất điện', 'Ngưỡng 18–27 °C',
    'Vượt mức cho phép', 'Trong mức cho phép', 'Lịch sử nhiệt độ (60 lần đo gần nhất)', 'Thấp nhất', 'Cao nhất', 'Đề nghị đã mở', 'Sửa điều hòa Phòng máy chủ']) assert.ok(html.includes(s), s)
  assert.ok(!html.includes('Đề nghị đã kết thúc'), 'a closed metric shows its request only when opened')
  assert.equal(html.split('Lịch sử ').length, 2, 'one metric open')
  const { suCo } = data.thietBi[1].chiSo[2]
  assert.ok(html.includes(`href="${suCo!.href}"`), 'the request links where the server says this person may open it')
  suCo!.href = null
  const closed = await renderSfc('features/ot/ThietBiView.vue', { data, open: 'phong-may-chu/nhiet-do', live: 'live', now: Date.now() })
  assert.ok(closed.includes('Sửa điều hòa Phòng máy chủ') && !closed.includes('#/de-nghi/'), 'without an address it is named, not linked')
  assert.ok(tagWith(html, 'aria-controls="ot-phong-may-chu-nhiet-do"').includes('aria-expanded="true"'))
  assert.ok(tagWith(html, 'aria-controls="ot-kho-hang-do-am"').includes('aria-expanded="false"'))
  assert.ok(html.includes('role="img"') && html.includes('stroke-dasharray'), 'history chart with its threshold line')
  assert.ok(!html.includes('Chưa có thiết bị nào'))
  assert.ok(!/class="[^"]*\b(?:bg|text|fill|stroke)-\[/.test(html), 'design tokens only')
})

test('the view with no readings is the empty state, and before the first answer it is quiet', async () => {
  const html = await renderSfc('features/ot/ThietBiView.vue', { data: thietBi(true), open: null, live: 'live' })
  assert.ok(html.includes('Chưa có thiết bị nào gửi số đo') && !/Node-RED|cổng API|bản sao số/i.test(html))
  assert.ok(!html.includes('Phòng máy chủ'))
  const none = await renderSfc('features/ot/ThietBiView.vue', { data: null, live: 'connecting' })
  assert.ok(none.includes('Đang kết nối') && !none.includes('Chưa có thiết bị nào'))
})

test('a read that fails says so and offers another try, over the last data', async () => {
  const html = await renderSfc('features/ot/ThietBiView.vue', { data: thietBi(), failed: 'Mạng chậm' })
  assert.ok(html.includes('Chưa đọc được số đo mới: Mạng chậm') && html.includes('Thử lại') && html.includes('Phòng máy chủ'))
})

test('the page renders its view', async () => {
  const html = await renderSfc('features/ot/ThietBi.vue', {}, {}, { [RELOAD]: ref(0) })
  assert.ok(html.includes('role="status"') && html.includes('Đang kết nối'))
})

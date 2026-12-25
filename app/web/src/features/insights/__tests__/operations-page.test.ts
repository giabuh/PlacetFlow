// SPDX-License-Identifier: Apache-2.0
// Theo dõi tiến độ as a person uses it: the list, its filters, a reminder, and what it says when there is nothing or no answer.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import type { ProgressResponse, ProgressRow } from '../../../../../server/insights/types.ts'
import { thayDoiPaths } from '../../../../dev/fixtures.ts'
import { NAVIGATE, RELOAD, ROUTE, RUN } from '../../../core/run.ts'
import { apiError } from '../../../core/api-error.ts'
import type { RouteQuery } from '../../../core/router.ts'

const row = (id: string, over: Partial<ProgressRow> = {}): ProgressRow => ({ id, processKey: 'to-trinh', process: 'Duyệt tờ trình', title: 'Hồ sơ ' + id, initiator: 'nv1', initiatorName: 'Đỗ Minh Hải', step: 'Trưởng phòng duyệt', waitsFor: 'group', holder: { name: 'Trưởng phòng Kho' },
  startTime: null, since: new Date(Date.now() - 80 * 3_600_000).toISOString(), hours: 80, overdue: true, taskId: null, href: null, remind: null, ...over })
const answer = (rows: ProgressRow[], over: Partial<ProgressResponse> = {}): ProgressResponse => ({ slowest: [], processes: [{ key: 'to-trinh', name: 'Duyệt tờ trình' }, { key: 'giay', name: 'Xin giấy' }], counts: { open: 14, overdue: 2, sender: 1 }, step: null, rows, total: rows.length, page: 1, size: 50, limited: false, ...over })
const KEY = 'overdue:to-trinh:tpReview'

async function open(reply: (path: string, body?: unknown) => unknown, query: RouteQuery = {}, props: object = {}) {
  const route = ref({ name: 'operations', params: {}, query }), asked: string[] = []
  const page = await mountSfc('features/insights/Operations.vue', { ...props,
    provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0), [ROUTE]: route, [NAVIGATE]: (name: string, _: unknown, q: RouteQuery = {}) => { route.value = { name, params: {}, query: q } } },
    callApi: async (path: string, options?: { body?: unknown }) => { asked.push(path); const r = reply(path, options?.body); if (r instanceof Error) throw r; return r } })
  await page.settle()
  return { page, route, asked }
}

test('one list over all processes: what, whose, where, with whom, how long; a case that may not be read is no link', async () => {
  const { page, asked } = await open(() => answer([row('1', { taskId: 't1' }), row('2', { href: '#/ung-dung/to-trinh/ho-so/2' }), row('3')]))
  assert.deepEqual(asked, ['/progress'])
  assert.match(page.text, /Duyệt tờ trình · Đỗ Minh Hải gửi/)
  assert.match(page.text, /Trưởng phòng Kho đang xem · bước “Trưởng phòng duyệt”/)
  assert.match(page.text, /Quá hạn · Chờ 3 ngày/)
  assert.ok(page.find((p) => p.href === '#/viec/t1?tu=operations'))
  assert.ok(page.find((p) => p.href === '#/ung-dung/to-trinh/ho-so/2?ve=operations'))
  assert.equal(page.el('tien-do-3')!.children.length > 0 && page.find((p) => String(p.href).includes('ho-so/3')), null)
  assert.equal(page.text.match(/Hồ sơ có ổ khóa: chỉ người gửi, người duyệt và quản trị mở được\./g)?.length, 1, 'who can open a locked line is said once')
  assert.equal(page.el('xem-cot'), null, 'columns are of one process')
})

test('each process says its slowest step now, three first, and leads to that step', async () => {
  const slowest = ['a', 'b', 'c', 'd'].map((key) => ({ key, process: 'Quy trình ' + key, step: 's', name: 'Trưởng phòng duyệt', waiting: 9, since: new Date(Date.now() - 6.5 * 86_400_000).toISOString() }))
  const { page } = await open(() => answer([row('1')], { slowest }))
  assert.match(page.text, /Trưởng phòng duyệt: 9 đang chờ, lâu nhất 6 ngày/)
  assert.ok(page.find((p) => String(p.href).startsWith('#/van-hanh?') && String(p.href).includes('quy-trinh=a') && String(p.href).includes('buoc=s')))
  assert.equal(page.el('cham-d'), null)
  await page.click('cham-nhat-them')
  assert.ok(page.el('cham-d'))
})

test('the step that is usually slow stands on the first page, in minutes when it is quick, and leads to the times of every step', async () => {
  const usual = [{ key: 'to-trinh', process: 'Duyệt tờ trình', step: 'tpReview', name: 'Trưởng phòng duyệt', hours: 0.05, done: 9, next: 0.02 }, { key: 'giay', process: 'Xin giấy', step: 'ct', name: 'CTSV duyệt', hours: 0.02, done: 3, next: null }]
  const reply = (path: string) => (path === '/progress/thuong-cham' ? usual : path.startsWith('/operations/') ? { key: 'giay', name: 'Xin giấy', columns: [], open: 0, overdue: 0, limited: false } : path.endsWith('/duong-di') ? { ...thayDoiPaths('admin', 'mua-sam', 1), thoiGian: [{ buoc: 'ct', ten: 'CTSV duyệt', so: 3, gioTrungBinh: 0.02, dangCho: 0, choLauNhat: null }] } : answer([row('1')]))
  const { page, route, asked } = await open(reply, {}, { leader: true })
  assert.match(page.text, /Tính riêng các lượt đã xong, bước thường lâu nhất là Trưởng phòng duyệt của Duyệt tờ trình: trung bình 3 phút, 9 lượt\. Hồ sơ đang chờ không nằm trong số này\./)
  assert.ok(page.find((p) => p.href === '#/van-hanh?quy-trinh=to-trinh&xem=cot&mo=thoi-gian'))
  route.value = { ...route.value, query: { 'quy-trinh': 'giay' } }
  await page.settle()
  assert.match(page.text, /bước thường lâu nhất là CTSV duyệt: trung bình 1 phút/)
  route.value = { ...route.value, query: { 'quy-trinh': 'giay', xem: 'cot', mo: 'thoi-gian' } }
  await page.settle()
  await page.settle()
  assert.ok(asked.includes('/thay-doi/giay/duong-di'), 'the times are open already')
  assert.match(page.text, /Thời gian trung bình ở mỗi bước[\s\S]*Chỉ tính các lượt đã xong[\s\S]*CTSV duyệt \(3 lượt\)[\s\S]*1 phút/)
  page.unmount()
  const other = await open(reply)
  assert.ok(!other.asked.includes('/progress/thuong-cham') && !/thường lâu nhất/.test(other.page.text), 'only for who may open the times')
  const lost = await open((path) => (path === '/progress/thuong-cham' ? new Error('x') : answer([row('1')])), {}, { leader: true })
  assert.match(lost.page.text, /Hồ sơ 1/, 'the list stands without the line')
})

test('two steps that read the same are not one slower than the other, and under a minute nothing is slow', async () => {
  const said = async (hours: number, next: number | null) => {
    const usual = [{ key: 'to-trinh', process: 'Duyệt tờ trình', step: 'a', name: 'Trưởng phòng duyệt', hours, done: 9, next }]
    const { page } = await open((path) => (path === '/progress/thuong-cham' ? usual : answer([row('1')])), {}, { leader: true })
    const there = !!page.el('thuong-cham')
    page.unmount()
    return there
  }
  assert.deepEqual([await said(0.01, 0.001), await said(0.051, 0.05), await said(5, 5), await said(5, 4.9)], [false, false, false, true])
})

test('the figures are the filters: pressing one asks for that list and puts it in the address', async () => {
  const { page, route, asked } = await open(() => answer([row('1')]))
  assert.equal(page.need('loc-qua-han').props['aria-pressed'], false)
  await page.click('loc-qua-han')
  assert.deepEqual(route.value.query, { loc: 'qua-han' })
  assert.equal(asked.at(-1), '/progress?loc=qua-han')
  assert.equal(page.need('loc-qua-han').props['aria-pressed'], true)
})

test('a link from the bulletin narrows the list to the step, by its name, and lets go of it', async () => {
  const { page, route, asked } = await open(() => answer([row('1')], { step: 'Trưởng phòng duyệt' }), { 'quy-trinh': 'to-trinh', buoc: 'tpReview' })
  assert.deepEqual(asked, ['/progress?quyTrinh=to-trinh&buoc=tpReview'])
  assert.match(page.text, /Bước: Trưởng phòng duyệt/)
  await page.click('bo-buoc')
  assert.deepEqual(route.value.query, { 'quy-trinh': 'to-trinh' })
  await page.click('xem-cot')
  assert.deepEqual(route.value.query, { 'quy-trinh': 'to-trinh', xem: 'cot' })
})

test('Nhắc names who gets the message before it is sent, then the row says what was done and the step is not reminded twice', async () => {
  const sent: unknown[] = []
  const { page } = await open((path, body) => {
    if (path.startsWith('/ban-tin/nhac?')) { assert.equal(path, '/ban-tin/nhac?key=' + encodeURIComponent(KEY)); return { nguoiNhan: [{ username: 'a', ten: 'Trần Văn Bình', soHoSo: 2 }], daNhac: [] } }
    if (path === '/ban-tin/nhac') { sent.push(body); return { daGui: 1, trangThai: 'da-xep-hang', soHoSo: 2, daNhacTruocDo: 0, nguoiNhan: [], daNhac: [], thongBao: 'Bạn đã nhắc Trần Văn Bình về 2 hồ sơ quá hạn. Lời nhắc đã hiện trên việc của họ.' } }
    return answer([row('1', { remind: KEY }), row('2', { remind: KEY })])
  })
  await page.click('nhac-1')
  await page.settle()
  assert.match(page.text, /mọi hồ sơ quá hạn ở bước “Trưởng phòng duyệt”/)
  assert.match(page.text, /Trần Văn Bình/)
  assert.deepEqual(sent, [])
  await page.press('Gửi lời nhắc')
  await page.settle()
  assert.deepEqual(sent, [{ key: KEY }])
  assert.match(page.text, /Bạn đã nhắc Trần Văn Bình về 2 hồ sơ quá hạn/)
  assert.equal(page.focused, 'da-nhac-1')
  assert.deepEqual([page.el('nhac-1'), page.el('nhac-2')], [null, null])
  assert.match(page.text, /Đã nhắc/)
})

test('nobody to remind, or a reminder that fails, is said in the dialog and nothing is sent', async () => {
  const none = await open((path) => path.startsWith('/ban-tin') ? { nguoiNhan: [], daNhac: [] } : answer([row('1', { remind: KEY })]))
  await none.page.click('nhac-1')
  await none.page.settle()
  assert.match(none.page.text, /Không có ai khác để nhắc/)
  assert.ok(none.page.find((p) => 'data-confirm' in p)!.props.disabled)
  const down = await open((path) => path.startsWith('/ban-tin') ? apiError(404, { message: 'Mục này không còn trong bản tin của bạn' }) : answer([row('1', { remind: KEY })]))
  await down.page.click('nhac-1')
  await down.page.settle()
  assert.match(down.page.text, /không còn trong bản tin/)
})

test('nothing watched, nothing found and no answer are three different things', async () => {
  assert.match((await open(() => answer([], { processes: [] }))).page.text, /Bạn chưa theo dõi quy trình nào/)
  assert.match((await open(() => answer([]), { loc: 'qua-han' })).page.text, /Không có hồ sơ nào quá hạn/)
  let up = false
  const { page } = await open(() => up ? answer([row('1')]) : apiError(502, { message: 'Nền tảng từ chối yêu cầu' }))
  assert.match(page.text, /Chưa tải được tiến độ: Nền tảng từ chối yêu cầu/)
  assert.doesNotMatch(page.text, /chưa theo dõi|Không có hồ sơ/)
  up = true
  await page.press('Thử lại')
  assert.match(page.text, /Hồ sơ 1/)
})

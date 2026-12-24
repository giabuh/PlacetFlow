// SPDX-License-Identifier: Apache-2.0
// The page "Việc cần làm" as the person on it reads and works through it.
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc, type MountedElement, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, REFRESH, ROUTE, RUN } from '../../../core/run.ts'
import { done } from '../done.ts'
import type { WorkItem } from '../inbox.ts'

beforeEach(() => { done.value = null })
const row = (n: number, more: object = {}) => ({ id: 't' + n, name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processKey: 'mua-sam', process: 'Mua sắm', title: 'Mua ghế số ' + n, initiator: 'nv.kho', initiatorName: 'Vũ Thu Trang', createTime: new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString(), mode: 'review', review: true, aiVerdict: 'hop-le', impactLevel: 'thap', amount: 1_000_000, ...more })

async function open(tasks: object[], { query = {}, callApi = async () => ({}), ...props }: { query?: Record<string, string>; callApi?: (path: string, o?: { method?: string; body?: { ids: string[] } }) => Promise<unknown>; [k: string]: unknown } = {}) {
  const went: unknown[][] = [], route = ref({ name: 'tasks', params: {}, query })
  let read = 0
  const page = await mountSfc('features/requests/Tasks.vue', { tasks: tasks as WorkItem[], handled: [], busy: '', callApi, ...props,
    provide: { [RUN]: async (_: string, fn: () => unknown) => { await fn() }, [REFRESH]: async () => { read++ }, [NAVIGATE]: (...a: unknown[]) => went.push(a), [ROUTE]: route } } as Parameters<typeof mountSfc>[1]) as MountedPage
  await page.settle()
  return Object.assign(page, { went, route, reads: () => read, titles: () => page.text.match(/Mua ghế số \d+/g) ?? [] })
}

test('a row is a link that says who asks for what, how much, and only then what is wrong', async () => {
  const page = await open([row(1), row(2, { impactLevel: 'cao', impactWhy: 'Ngân sách 109% sau khoản này' })])
  assert.equal(page.need('open-t1').props.href, '#/viec/t1')
  assert.match(page.text, /Vũ Thu Trang · Trưởng phòng duyệt · 1\.000\.000\sđ/)
  assert.doesNotMatch(page.text, /nv\.kho|Đạt kiểm tra|Ảnh hưởng thấp/)
  assert.match(page.text, /Ngân sách 109% sau khoản này/)
  page.unmount()
})

test('register rows that are due are counted with the work; with nothing else there is no empty list under them', async () => {
  const dues = { value: [{ book: 'b1', name: 'Thiết bị', item: 'i1', code: 'TB-01', label: 'Máy in', due: '2020-01-20', recipient: 'ctsv' }], loaded: true, failed: '' }
  const page = await open([], { dues })
  assert.match(page.text, /Đang chờ bạn1[\s\S]*Đến hạn trong sổ dữ liệu \(1\)[\s\S]*Máy in · TB-01/)
  assert.ok(page.el('checked-i1'))
  assert.equal(page.el('viec-list'), null)
  page.unmount()
  const both = await open([row(1)], { dues: { ...dues, value: [], failed: 'Mất kết nối' } })
  assert.ok(both.el('viec-list'))
  assert.match(both.text, /Chưa (tải|cập nhật) được các dòng đến hạn trong sổ dữ liệu/)
  both.unmount()
})

test('a filter an old link brought is shown and can be let go of', async () => {
  const page = await open([row(1), row(2, { name: 'Ban Giám đốc duyệt', taskDefinitionKey: 'bgdReview' })], { query: { 'quy-trinh': 'mua-sam', buoc: 'tpReview' } })
  assert.deepEqual(page.titles(), ['Mua ghế số 1'])
  assert.match(page.text, /Bước: Trưởng phòng duyệt/)
  await page.click('bo-loc-buoc')
  assert.deepEqual(page.went.at(-1), ['tasks', {}, { 'quy-trinh': 'mua-sam', buoc: '', ai: '', muc: '', han: '' }])
  page.unmount()
})

test('what the overview leads to: only the late ones of that step, the lit count is theirs, and each filter can be let go of', async () => {
  const other = { processKey: 'nghi', process: 'Nghỉ phép' }
  const rows = [row(1, { overdue: true }), row(2), row(3, { overdue: true, taskDefinitionKey: 'bgdReview', name: 'Ban Giám đốc duyệt' }), row(4, { ...other, overdue: true })]
  const page = await open(rows, { query: { 'quy-trinh': 'mua-sam', buoc: 'tpReview', han: 'qua' } })
  const said = (id: string) => { const all = (n: MountedElement): string => n.text + n.children.map(all).join(''); return all(page.need(id)).trim() }
  assert.deepEqual(page.titles(), ['Mua ghế số 1'])
  assert.deepEqual([said('loc-#qua'), said('loc-mua-sam'), said('bo-loc-process'), said('bo-loc-buoc')], ['Quá hạn1', 'Mua sắm3', 'Quy trình: Mua sắm', 'Bước: Trưởng phòng duyệt'])
  await page.click('bo-loc-process')
  assert.deepEqual(page.went.at(-1), ['tasks', {}, { 'quy-trinh': '', buoc: '', ai: '', muc: '', han: 'qua' }])
  page.unmount()
  const step = await open(rows, { query: { 'quy-trinh': 'mua-sam', buoc: 'tpReview' } })
  assert.match(step.text, /Mua sắm2[\s\S]*Nghỉ phép1/, 'two stand below, not the three of the process')
  step.unmount()
})

test('a few processes are chips, many are a list to choose from', async () => {
  const few = await open([row(1), row(2, { processKey: 'nghi', process: 'Nghỉ phép' }), row(3, { overdue: true })])
  await few.click('loc-nghi')
  assert.equal((few.went.at(-1)![2] as Record<string, string>)['quy-trinh'], 'nghi')
  await few.click('loc-#qua')
  assert.deepEqual([(few.went.at(-1)![2] as Record<string, string>).han, (few.went.at(-1)![2] as Record<string, string>)['quy-trinh']], ['qua', ''])
  few.unmount()
  const many = await open(Array.from({ length: 7 }, (_, i) => row(i, { processKey: 'p' + i, process: 'Quy trình số ' + i })))
  assert.ok(many.el('tasks-process'))
  assert.equal(many.el('loc-p1'), null)
  many.unmount()
})

test('the tab, the chips and the list hold what waits for this person, not what they sent', async () => {
  const page = await open([row(1), row(2, { ownRequest: true }), row(3, { processKey: 'nghi', process: 'Nghỉ phép', ownRequest: true }), row(4, { processKey: 'chi', process: 'Đề nghị chi' })])
  const said = (id: string) => { const all = (n: MountedElement): string => n.text + n.children.map(all).join(''); return all(page.need(id)) }
  assert.match(page.text, /Đang chờ bạn2/)
  assert.match(said('loc-mua-sam'), /^Mua sắm1/)
  assert.equal(page.el('loc-nghi'), null)
  assert.deepEqual(page.titles(), ['Mua ghế số 1', 'Mua ghế số 4'])
  page.unmount()
})

test('a long list is read page by page, and the page is part of the address', async () => {
  const tasks = Array.from({ length: 45 }, (_, i) => row(i + 1))
  const page = await open(tasks)
  assert.equal(page.titles().length, 20)
  await page.press('Trang sau')
  assert.equal((page.went.at(-1)![2] as Record<string, unknown>).trang, 2)
  page.unmount()
  const last = await open(tasks, { query: { trang: '3' } })
  assert.deepEqual(last.titles(), [41, 42, 43, 44, 45].map((n) => 'Mua ghế số ' + n))
  last.unmount()
})

const approve = async (page: MountedPage) => { (page.find((p) => p.role === 'dialog')!.props.onSubmit as (e: object) => void)({ preventDefault() {} }); for (let i = 0; i < 4; i++) await page.settle() }
test('several are approved only after they were chosen and named; what may not go this way is not among them', async () => {
  const sent: string[][] = []
  const callApi = async (path: string, o?: { body?: { ids: string[] } }) => { if (path !== '/tasks/batch') return {}; sent.push(o!.body!.ids); return { done: ['t1'], skipped: [{ id: 't2', message: 'Ngân sách không đủ' }], unconfirmed: [{ id: 't4', message: 'x' }] } }
  const page = await open([row(1), row(2), row(3), row(4), row(5, { impactLevel: 'cao' }), row(6, { ownRequest: true }), row(7, { aiVerdict: 'can-luu-y' })], { callApi })
  await page.click('duyet-nhieu')
  assert.deepEqual(page.titles(), [1, 2, 3, 4].map((n) => 'Mua ghế số ' + n))
  assert.deepEqual(sent, [])
  await page.check('chon-t3', false)
  assert.match(page.text, /Đã chọn 3 · 3\.000\.000/)
  await page.click('duyet-da-chon')
  assert.deepEqual(sent, [], 'they are named first')
  assert.match(page.text, /Duyệt 3 hồ sơ\?/)
  await approve(page)
  assert.deepEqual(sent, [['t1', 't2', 't4']])
  assert.equal(done.value!.text, 'Đã duyệt 1 hồ sơ')
  assert.deepEqual(done.value!.left, [{ title: 'Mua ghế số 2', why: 'Ngân sách không đủ', href: '#/viec/t2' }, { title: 'Mua ghế số 4', why: 'chưa rõ đã duyệt chưa, bạn mở ra để xem', href: '#/viec/t4' }])
  assert.equal(page.reads(), 1)
  assert.equal(page.el('duyet-da-chon'), null, 'back to the list')
  page.unmount()
})

test('choosing several starts with those on this page; the dialog names five and counts the rest', async () => {
  const page = await open(Array.from({ length: 25 }, (_, i) => row(i + 1)))
  await page.click('duyet-nhieu')
  assert.match(page.text, /Đã chọn 20/)
  await page.click('chon-tat-ca')
  await page.click('duyet-da-chon')
  assert.match(page.text, /và 20 hồ sơ khác/)
  assert.match(page.text, /Tổng: 25\.000\.000/)
  await page.press('Xem lại')
  await page.click('thoi-duyet-nhieu')
  assert.equal(page.el('duyet-da-chon'), null)
  page.unmount()
  const one = await open([row(1), row(2, { review: null })])
  assert.equal(one.el('duyet-nhieu'), null, 'one alone is simply opened')
  one.unmount()
})

test('nothing left: what was handled is one press away; nothing found: the whole list is', async () => {
  const empty = await open([], { handled: [{ processInstanceId: 'x', process: 'Mua sắm', title: 'A', decision: 'duyet', decidedAt: null, waitingFor: null, ending: 'Đã duyệt', endedAt: null, escalation: null, issueError: null, href: null }] })
  assert.match(empty.text, /Bạn đã xử lý hết việc\./)
  assert.equal(empty.need('xem-da-xu-ly').props.href, '#/viec?xem=da-xu-ly')
  empty.unmount()
  const none = await open([row(1)], { query: { 'quy-trinh': 'nghi' } })
  assert.match(none.text, /Không có hồ sơ nào đang chờ bạn\./)
  await none.click('bo-loc')
  assert.deepEqual(none.went.at(-1), ['tasks'])
  none.unmount()
})

test('what was handled is found by its name and by what this person decided, among the older ones too', async () => {
  const past = (id: string, title: string, decision: string, more: object = {}) => ({ processInstanceId: id, process: 'Mua sắm', title, decision, decidedAt: '2026-12-01T00:00:00Z', waitingFor: null, ending: 'Đã duyệt', endedAt: null, escalation: null, issueError: null, href: null, initiatorName: 'Vũ Đức Long', ...more })
  const handled = [past('a', 'Mua máy chủ', 'duyet'), past('b', 'Tạm ứng đi Đà Nẵng', 'tu-choi'), past('c', 'Mua đồ', 'bo-sung')]
  let all = 0
  const page = await open([], { handled, handledMore: true, query: { xem: 'da-xu-ly' }, onAllHandled: () => { all++ } })
  assert.equal(all, 0)
  await page.click('chon-tu-choi')
  assert.deepEqual(page.went.at(-1), ['tasks', {}, { xem: 'da-xu-ly', chon: 'tu-choi' }])
  page.route.value = { name: 'tasks', params: {}, query: { xem: 'da-xu-ly', chon: 'tu-choi' } }
  await page.settle()
  assert.match(page.text, /Tạm ứng đi Đà Nẵng/)
  assert.doesNotMatch(page.text, /Mua máy chủ|Mua đồ/)
  assert.equal(all, 1)
  assert.match(page.text, /Đang tìm trong những hồ sơ cũ hơn/)
  page.unmount()
  const found = await open([], { handled, query: { xem: 'da-xu-ly' } })
  const type = async (text: string) => { (found.need('tim-da-xu-ly').props['onUpdate:modelValue'] as (v: string) => void)(text); await found.settle() }
  await type('may chu')
  assert.match(found.text, /Mua máy chủ/)
  assert.doesNotMatch(found.text, /Tạm ứng/)
  await type('khong co')
  assert.match(found.text, /Không tìm thấy hồ sơ phù hợp/)
  await found.click('xem-het-da-xu-ly')
  assert.match(found.text, /Tạm ứng/)
  found.unmount()
  const years = await open([], { handled: Array.from({ length: 45 }, (_, i) => past('p' + i, 'Mua ghế số ' + i, 'duyet')), query: { xem: 'da-xu-ly', chon: 'duyet' } })
  assert.equal(years.titles().length, 20)
  await years.click('tim-them')
  assert.equal(years.titles().length, 40)
  assert.match(years.text, /Xem thêm 5 trong 45 hồ sơ/)
  years.unmount()
  const failed = await open([], { handled, handledMore: true, handledRest: 'failed', query: { xem: 'da-xu-ly', chon: 'duyet' }, onAllHandled: () => { all++ } })
  assert.match(failed.text, /Chưa tìm được trong những hồ sơ cũ hơn/)
  const before = all
  await failed.click('tim-lai')
  assert.equal(all, before + 1)
  failed.unmount()
})

test('the arrow keys go from row to row', async () => {
  const page = await open([row(1), row(2)])
  const list = page.need('open-t1').parent!.parent!, links = ['t1', 't2'].map((id) => Object.assign(page.need('open-' + id), { focus: () => { page.focused = id } }))
  const press = (key: string, target: MountedElement) => (list.props.onKeydown as (e: object) => void)({ key, target, currentTarget: { querySelectorAll: () => links }, preventDefault() {} })
  press('ArrowDown', links[0]!)
  assert.equal(page.focused, 't2')
  press('ArrowDown', links[1]!)
  assert.equal(page.focused, 't2')
  press('Home', links[1]!)
  assert.equal(page.focused, 't1')
  page.unmount()
})

test('the inbox offers the assistant hint, which asks at once, and keeps the suggested order until it is dropped', async () => {
  const { asked } = await import('../../tro-ly/ask.ts')
  const { sapXep } = await import('../../tro-ly/lam-giup.ts')
  const tasks = ['a', 'b', 'c'].map((id) => ({ id, name: 'Duyệt', title: `Hồ sơ ${id}`, processKey: 'mua-sam', aiVerdict: 'hop-le' }))
  const callApi = async (path: string) => (path === '/tro-ly/goi-y-viec?trang=hop-viec' ? { cau: 'duyệt giúp các hồ sơ hợp lệ', nhan: 'Có 3 hồ sơ duyệt nhanh được, xem?' } : {})
  sapXep.value = { ids: ['c', 'a'], at: 1 }
  const page = await mountSfc('features/requests/Tasks.vue', { tasks, handled: [], busy: '', callApi,
    provide: { [RUN]: () => {}, [REFRESH]: () => {}, [NAVIGATE]: () => {}, [ROUTE]: ref({ name: 'tasks', params: {}, query: {} }) } } as Parameters<typeof mountSfc>[1])
  await page.settle()
  const order = () => page.text.match(/Hồ sơ [abc]/g)!.slice(0, 3).join(',')
  assert.equal(order(), 'Hồ sơ c,Hồ sơ a,Hồ sơ b')
  await page.click('goi-y-lam-giup')
  assert.equal(asked.value!.text, 'duyệt giúp các hồ sơ hợp lệ')
  assert.equal(asked.value!.gui, true)
  await page.click('bo-sap-xep')
  assert.equal(sapXep.value, null)
  assert.equal(order(), 'Hồ sơ a,Hồ sơ b,Hồ sơ c')
  page.unmount()
})

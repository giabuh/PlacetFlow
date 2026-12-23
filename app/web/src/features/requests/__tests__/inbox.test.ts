// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AI_FILTERS, IMPACT_FILTERS, batchable, BATCH_LIMIT, approveInBatches, batches, filterQuery, filterTasks, processCounts, processName, processOptions, readFilter, senderName } from '../inbox.ts'
import { routeOf } from '../../../core/router.ts'

const tasks = [
  { id: 1, processKey: 'a', process: 'Bê', aiVerdict: 'hop-le' },
  { id: 2, processKey: 'b', process: 'An', aiVerdict: 'can-luu-y' },
  { id: 3, processKey: 'a', process: 'Bê' },
]
const ids = <T extends { id: number | string }>(list: T[]) => list.map((t) => t.id)

test('filterTasks filters by process and by AI verdict', () => {
  assert.deepEqual(ids(filterTasks(tasks, { process: 'a' })), [1, 3])
  assert.deepEqual(ids(filterTasks(tasks, { ai: 'hop-le' })), [1])
  assert.deepEqual(ids(filterTasks(tasks)), [1, 2, 3])
})

test('filterTasks combines both filters and keeps the order', () => {
  assert.deepEqual(ids(filterTasks(tasks, { process: 'a', ai: 'hop-le' })), [1])
  assert.deepEqual(ids(filterTasks(tasks, { process: 'b', ai: 'hop-le' })), [])
})

test('processCounts groups by process and sorts by name', () => {
  assert.deepEqual(processCounts(tasks), [{ key: 'b', name: 'An', count: 1 }, { key: 'a', name: 'Bê', count: 2 }])
  assert.deepEqual(processCounts([]), [])
})

test('AI_FILTERS lists the verdict choices', () => {
  assert.deepEqual(AI_FILTERS, [
    ['', 'Tất cả'],
    ['hop-le', 'Đạt kiểm tra'],
    ['can-luu-y', 'Cần xem kỹ'],
    ['khong-du-dieu-kien', 'Không đủ điều kiện'],
    ['khong-kha-dung', 'Chưa có nhận xét'],
  ])
})

test('readFilter reads process, step (buoc), and AI filters from the route query', () => {
  assert.deepEqual(readFilter({ 'quy-trinh': 'a', buoc: 'tpReview', ai: 'hop-le' }), { process: 'a', buoc: 'tpReview', ai: 'hop-le', muc: '' })
  assert.deepEqual(readFilter({ 'quy-trinh': 'a', ai: 'hop-le' }), { process: 'a', buoc: '', ai: 'hop-le', muc: '' })
  assert.deepEqual(readFilter({}), { process: '', buoc: '', ai: '', muc: '' })
  assert.deepEqual(readFilter(), { process: '', buoc: '', ai: '', muc: '' })
})

test('readFilter ignores an unknown AI value but keeps an unknown process key', () => {
  assert.deepEqual(readFilter({ 'quy-trinh': 'khong-co', ai: 'bay-ba' }), { process: 'khong-co', buoc: '', ai: '', muc: '' })
})

test('filterQuery is the inverse of readFilter through the route', () => {
  assert.equal(routeOf('tasks', {}, filterQuery({ process: 'a', ai: 'hop-le' })), '#/viec?quy-trinh=a&ai=hop-le')
  assert.equal(routeOf('tasks', {}, filterQuery({ process: 'mua-sam', buoc: 'tpReview' })), '#/viec?quy-trinh=mua-sam&buoc=tpReview')
  assert.equal(routeOf('tasks', {}, filterQuery({ process: '', ai: 'hop-le' })), '#/viec?ai=hop-le')
  assert.equal(routeOf('tasks', {}, filterQuery({})), '#/viec')
})

test('processOptions counts every task under "all" and one entry per process', () => {
  const withBare = [...tasks, { id: 4, aiVerdict: 'hop-le' }]
  assert.deepEqual(processOptions(withBare), [
    { value: '', label: 'Tất cả quy trình (4)' },
    { value: 'b', label: 'An (1)' },
    { value: 'a', label: 'Bê (2)' },
  ])
  assert.deepEqual(processOptions([]), [{ value: '', label: 'Tất cả quy trình (0)' }])
})

test('processOptions shows a selected key without tasks by a readable label, never the key', () => {
  const options = processOptions(tasks, 'khong-co')
  assert.deepEqual(options.at(-1), { value: 'khong-co', label: 'Quy trình đã chọn (0)' })
  assert.equal(options.filter((o) => o.value === 'a').length, 1)
  assert.equal(processOptions(tasks, 'a').length, 3)
})

test('processName falls back like processCounts', () => {
  assert.equal(processName({ process: 'Bê', processKey: 'a' }), 'Bê')
  assert.equal(processName({ process: '', processKey: 'a' }), 'a')
  assert.equal(processName({}), '—')
})

test('batches splits ids into calls of at most BATCH_LIMIT', () => {
  assert.equal(BATCH_LIMIT, 100)
  const ids = Array.from({ length: 250 }, (_, i) => i)
  assert.deepEqual(batches(ids).map((b) => b.length), [100, 100, 50])
  assert.deepEqual(batches(ids).flat(), ids)
  assert.deepEqual(batches([]), [])
  assert.deepEqual(batches([1, 2, 3], 2), [[1, 2], [3]])
})

test('approveInBatches sends chunks and adds up the answers', async () => {
  const sent: string[][] = []
  const send = async (ids: string[]) => { sent.push(ids); return { done: ids.slice(1), skipped: ids.slice(0, 1).map((id) => ({ id })) } }
  assert.deepEqual(await approveInBatches(['a', 'b', 'c', 'd', 'e'], send, 2), { done: 2, skipped: 3 })
  assert.deepEqual(sent, [['a', 'b'], ['c', 'd'], ['e']])
})

test('approveInBatches: a failure part-way says what already went through', async () => {
  let calls = 0
  const send = async (ids: string[]) => {
    if (++calls === 3) throw new Error('Mất kết nối')
    return { done: ids.slice(1), skipped: ids.slice(0, 1).map((id) => ({ id })) }
  }
  await assert.rejects(approveInBatches(['a', 'b', 'c', 'd', 'e', 'f'], send, 2), { message: 'Đã duyệt 2, bỏ qua 2 trước khi gặp lỗi: Mất kết nối' })
  // An error without a message still reads as a sentence.
  let n = 0
  const empty = async (ids: string[]) => { if (++n === 2) throw new Error(''); return { done: ids, skipped: [] } }
  await assert.rejects(approveInBatches(['a', 'b', 'c'], empty, 2), { message: 'Đã duyệt 2, bỏ qua 0 trước khi gặp lỗi: Lỗi không rõ' })
})

test('approveInBatches: a failure on the first call is passed on as it is', async () => {
  const boom = new Error('Hãy chọn từ 1 đến 100 hồ sơ')
  await assert.rejects(approveInBatches(['a'], async () => { throw boom }), (e) => e === boom)
})

test('the impact filter reads, writes and filters by level; an unknown level is ignored', () => {
  const rows = [{ id: 'a', impactLevel: 'cao' }, { id: 'b', impactLevel: null }, { id: 'c', impactLevel: 'thap' }]
  assert.deepEqual(filterTasks(rows, { muc: 'cao' }).map((t) => t.id), ['a'])
  assert.deepEqual(readFilter({ muc: 'nghiem-trong' }), { process: '', buoc: '', ai: '', muc: 'nghiem-trong' })
  assert.deepEqual(readFilter({ muc: 'rat-cao' }), { process: '', buoc: '', ai: '', muc: '' })
  assert.equal(routeOf('tasks', {}, filterQuery({ muc: 'cao' })), '#/viec?muc=cao')
  assert.deepEqual(IMPACT_FILTERS.map(([v]) => v), ['', 'thap', 'trung-binh', 'cao', 'nghiem-trong'])
})

test('step filter (buoc) narrows inbox to the process step and Tasks.vue shows a removable step chip', async () => {
  const { mountSfc } = await import('../../../../dev/mount-sfc.mts')
  const { ref } = await import('vue')
  const { RUN, REFRESH, NAVIGATE, ROUTE } = await import('../../../core/run.ts')
  type FakeNode = { text: string; children: FakeNode[] }
  type MountedPage = Omit<Awaited<ReturnType<typeof mountSfc>>, 'el'> & { el: (id: string) => FakeNode | null }
  const rows = [
    { id: 't1', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', title: 'Mua giấy in', processKey: 'mua-sam', process: 'Mua sắm', aiVerdict: 'hop-le' },
    { id: 't2', name: 'Ban Giám đốc duyệt', taskDefinitionKey: 'bgdReview', title: 'Mua server', processKey: 'mua-sam', process: 'Mua sắm', aiVerdict: 'hop-le' },
  ]
  assert.deepEqual(filterTasks(rows, { process: 'mua-sam', buoc: 'tpReview' }).map((t) => t.id), ['t1'])
  const navCalls: unknown[][] = []
  const textOf = (n: FakeNode | null): string => (n ? n.text + n.children.map(textOf).join('') : '')
  const page = await mountSfc('features/requests/Tasks.vue', {
    tasks: rows, handled: [], busy: '', callApi: async () => ({}),
    provide: {
      [RUN]: () => {}, [REFRESH]: async () => {},
      [NAVIGATE]: (...a: unknown[]) => navCalls.push(a),
      [ROUTE]: ref({ name: 'tasks', params: {}, query: { 'quy-trinh': 'mua-sam', buoc: 'tpReview' } }),
    },
  } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.match(page.text, /Mua giấy in/)
  assert.doesNotMatch(page.text, /Mua server/)
  assert.match(textOf(page.el('tasks-step-chip')), /Bước: Trưởng phòng duyệt/)
  await page.click('bo-loc-buoc')
  assert.deepEqual(navCalls.at(-1), ['tasks', {}, { 'quy-trinh': 'mua-sam', buoc: '', ai: '', muc: '' }])
})

test('bulk approval takes confirmed review tasks that are AI-valid below Cao', () => {
  const t = (aiVerdict: string, impactLevel: string | null, review: boolean | null = true) => ({ aiVerdict, impactLevel, review })
  assert.deepEqual([t('hop-le', null), t('hop-le', 'trung-binh'), t('hop-le', 'cao'), t('hop-le', 'nghiem-trong'), t('can-luu-y', 'thap'),
    t('hop-le', null, false), t('hop-le', null, null), { aiVerdict: 'hop-le', impactLevel: null }].map(batchable),
    [true, true, false, false, false, false, false, false])
  assert.equal(batchable({ aiVerdict: 'hop-le', impactLevel: null, impactFailed: true, review: true }), false, 'a level that could not be computed is read one by one')
})

test('a system task (no initiator) is sent by "Hệ thống"', () => {
  assert.equal(senderName({ initiator: 'sv1' }), 'sv1')
  assert.equal(senderName({}), 'Hệ thống')
})

test('the inbox row of a system task names no sender after "từ" and shows "Hệ thống"; a failed level reads "Chưa tính được"', async () => {
  const { renderSfc } = await import('../../../../dev/render-sfc.mts')
  const { ref } = await import('vue')
  const { RUN, REFRESH, NAVIGATE, ROUTE } = await import('../../../core/run.ts')
  const row = { id: 't1', name: 'Xác nhận nguồn', title: 'Nguồn tp.kho', processKey: 'xac-nhan-lien-thong', aiVerdict: 'hop-le', impactLevel: null, impactFailed: true }
  const html = await renderSfc('features/requests/Tasks.vue', { tasks: [row], handled: [], busy: '' }, {},
    { [RUN]: () => {}, [REFRESH]: () => {}, [NAVIGATE]: () => {}, [ROUTE]: ref({ name: 'tasks', params: {}, query: {} }) })
  assert.match(html, /Nguồn tp\.kho/)
  assert.doesNotMatch(html, /· từ/)
  assert.match(html, />Hệ thống</)
  assert.match(html, />Chưa tính được</)
})

test('register rows that are due stand in the inbox; with no other work there is no empty list under them', async () => {
  const { mountSfc } = await import('../../../../dev/mount-sfc.mts')
  const { ref } = await import('vue')
  const { RUN, REFRESH, NAVIGATE, ROUTE } = await import('../../../core/run.ts')
  const dues = { value: [{ book: 'b1', name: 'Thiết bị', item: 'i1', code: 'TB-01', label: 'Máy in', due: '2020-01-20', recipient: 'ctsv' }], loaded: true, failed: '', load: async () => {} }
  const page = await mountSfc('features/requests/Tasks.vue', { tasks: [], dues, loaded: true, handled: [], busy: '', callApi: async () => ({}),
    provide: { [RUN]: () => {}, [REFRESH]: () => {}, [NAVIGATE]: () => {}, [ROUTE]: ref({ name: 'tasks', params: {}, query: {} }) } } as Parameters<typeof mountSfc>[1])
  assert.match(page.text, /Đến hạn trong sổ dữ liệu \(1\)[\s\S]*Máy in · TB-01/)
  assert.ok(page.el('checked-i1'))
  assert.equal(page.el('viec-list'), null)
  page.unmount()
})

test('the inbox offers the assistant hint, which asks at once, and keeps the suggested order until it is dropped', async () => {
  const { mountSfc } = await import('../../../../dev/mount-sfc.mts')
  const { ref } = await import('vue')
  const { RUN, REFRESH, NAVIGATE, ROUTE } = await import('../../../core/run.ts')
  const { asked } = await import('../../tro-ly/ask.ts')
  const { sapXep } = await import('../../tro-ly/lam-giup.ts')
  const tasks = ['a', 'b', 'c'].map((id) => ({ id, name: 'Duyệt', title: `Hồ sơ ${id}`, processKey: 'mua-sam', aiVerdict: 'hop-le' }))
  const callApi = async (path: string) => (path === '/tro-ly/goi-y-viec?trang=hop-viec' ? { cau: 'duyệt giúp các hồ sơ hợp lệ', nhan: 'Có 3 hồ sơ duyệt nhanh được, xem?' } : {})
  sapXep.value = { ids: ['c', 'a'], at: 1 }
  const page = await mountSfc('features/requests/Tasks.vue', { tasks, handled: [], busy: '', callApi,
    provide: { [RUN]: () => {}, [REFRESH]: () => {}, [NAVIGATE]: () => {}, [ROUTE]: ref({ name: 'tasks', params: {}, query: {} }) } } as Parameters<typeof mountSfc>[1]) as Awaited<ReturnType<typeof mountSfc>> & { unmount: () => void }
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

test('a case the user sent is never batchable', () => {
  assert.equal(batchable({ aiVerdict: 'hop-le', impactLevel: 'thap', ownRequest: true }), false)
})

test('staff inbox distinguishes enrollments with a shared phone, searches by step and offers no review tools', async () => {
  const { tasks, taskDetail } = await import('../../../../dev/fixtures.ts')
  const { mountSfc } = await import('../../../../dev/mount-sfc.mts')
  const { ref } = await import('vue')
  const { RUN, REFRESH, NAVIGATE, ROUTE } = await import('../../../core/run.ts')
  const rows = tasks('staff')
  assert.equal(taskDetail(rows[0].id).details.find((d) => d.id === 'phone')?.value, '0900000000')
  assert.equal(taskDetail(rows[1].id).details.find((d) => d.id === 'phone')?.value, '0900000000')
  let opened = ''
  const page = await mountSfc('features/requests/Tasks.vue', { tasks: rows, handled: [], query: 'Xếp lớp',
    onOpenTask: (id: string) => { opened = id },
    provide: { [RUN]: () => {}, [REFRESH]: () => {}, [NAVIGATE]: () => {}, [ROUTE]: ref({ query: {} }) } })
  await page.click('toggle-filters')
  assert.match(page.text, /TS-001 · Nguyễn Minh An/)
  assert.match(page.text, /TS-002 · Nguyễn Minh Bình/)
  assert.match(page.text, /Xử lý/)
  assert.match(page.text, /Nhận \d\d\/\d\d/)
  assert.doesNotMatch(page.text, /duyệt hàng loạt|Kết quả kiểm tra|Mức tác động|0900000000/)
  await page.click('open-task-staff-1')
  assert.equal(opened, 'task-staff-1')
  page.unmount()
})

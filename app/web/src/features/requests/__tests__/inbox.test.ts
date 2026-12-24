// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AI_FILTERS, IMPACT_FILTERS, batchable, BATCH_LIMIT, approveInBatches, batches, filterQuery, filterTasks, forMe, fromWorkbench, inboxRows, processCounts, processName, readFilter, reminded, rowNote, senderName, waited, type WorkItem } from '../inbox.ts'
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
  assert.deepEqual(readFilter({ 'quy-trinh': 'a', buoc: 'tpReview', ai: 'hop-le' }), { process: 'a', buoc: 'tpReview', ai: 'hop-le', muc: '', han: '' })
  assert.deepEqual(readFilter({ 'quy-trinh': 'a', ai: 'hop-le' }), { process: 'a', buoc: '', ai: 'hop-le', muc: '', han: '' })
  assert.deepEqual(readFilter({}), { process: '', buoc: '', ai: '', muc: '', han: '' })
  assert.deepEqual(readFilter(), { process: '', buoc: '', ai: '', muc: '', han: '' })
})

test('readFilter ignores an unknown AI value but keeps an unknown process key', () => {
  assert.deepEqual(readFilter({ 'quy-trinh': 'khong-co', ai: 'bay-ba' }), { process: 'khong-co', buoc: '', ai: '', muc: '', han: '' })
})

test('filterQuery is the inverse of readFilter through the route', () => {
  assert.equal(routeOf('tasks', {}, filterQuery({ process: 'a', ai: 'hop-le' })), '#/viec?quy-trinh=a&ai=hop-le')
  assert.equal(routeOf('tasks', {}, filterQuery({ process: 'mua-sam', buoc: 'tpReview' })), '#/viec?quy-trinh=mua-sam&buoc=tpReview')
  assert.equal(routeOf('tasks', {}, filterQuery({ process: '', ai: 'hop-le' })), '#/viec?ai=hop-le')
  assert.equal(routeOf('tasks', {}, filterQuery({})), '#/viec')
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
  assert.deepEqual(readFilter({ muc: 'nghiem-trong' }), { process: '', buoc: '', ai: '', muc: 'nghiem-trong', han: '' })
  assert.deepEqual(readFilter({ muc: 'rat-cao' }), { process: '', buoc: '', ai: '', muc: '', han: '' })
  assert.equal(routeOf('tasks', {}, filterQuery({ muc: 'cao' })), '#/viec?muc=cao')
  assert.deepEqual(IMPACT_FILTERS.map(([v]) => v), ['', 'thap', 'trung-binh', 'cao', 'nghiem-trong'])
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

test('a case the user sent is never batchable', () => {
  assert.equal(batchable({ aiVerdict: 'hop-le', impactLevel: 'thap', ownRequest: true }), false)
})

const HOUR = 36e5, NOW = Date.parse('2026-12-23T08:00:00Z')
const row = (id: string, hours: number, more: Partial<WorkItem> = {}): WorkItem => ({ id, name: 'Duyệt', taskDefinitionKey: 'duyet', processKey: 'a', process: 'Mua sắm', title: 'Hồ sơ ' + id, createTime: new Date(NOW - hours * HOUR).toISOString(), ownRequest: false, escalation: null, impactLevel: null, impactFailed: false, review: true, ...more })

test('whoever waited longest comes first, and the cases this person sent are not in the list', () => {
  const rows = [row('new', 1), row('own', 90, { ownRequest: true }), row('old', 80), row('mid', 5)]
  assert.deepEqual(inboxRows(rows, {}, '').map((x) => x.id), ['old', 'mid', 'new'])
  assert.deepEqual(inboxRows(rows, {}, '', ['new']).map((x) => x.id), ['new', 'old', 'mid'], 'the order the assistant proposed goes before')
  assert.deepEqual(forMe(rows).map((x) => x.id), ['new', 'old', 'mid'])
  assert.deepEqual(inboxRows([row('x', 1, { initiatorName: 'Đỗ Minh Hải' }), row('y', 2)], {}, 'do minh').map((x) => x.id), ['x'])
  assert.deepEqual(filterTasks([row('x', 80, { overdue: true }), row('y', 1)], { han: 'qua' }).map((x) => x.id), ['x'])
  assert.equal(readFilter({ han: 'qua' }).han, 'qua')
  assert.equal(readFilter({ han: 'x' }).han, '')
})

test('what is late stands first, then what came back to its sender, then the longest wait', () => {
  const rows = [row('new', 1), row('asked', 2, { mode: 'supplement' }), row('old', 50), row('late', 80, { overdue: true }), row('late-asked', 90, { overdue: true, mode: 'supplement' })]
  assert.deepEqual(inboxRows(rows, {}, '').map((x) => x.id), ['late-asked', 'late', 'asked', 'old', 'new'])
})

test('how long a case waits reads in hours, then in days', () => {
  const at = (hours: number) => waited(new Date(NOW - hours * HOUR).toISOString(), NOW)
  assert.deepEqual([at(0.2), at(5), at(23.9), at(24), at(80), waited(undefined, NOW)], ['Vừa đến', 'Chờ 5 giờ', 'Chờ 23 giờ', 'Chờ 1 ngày', 'Chờ 3 ngày', ''])
})

test('a row says one thing that is out of order, and red is only for a case that failed its rules', () => {
  const note = (over: object) => { const n = rowNote(row('a', 1, over)); return n && [n.tone, n.text] }
  assert.equal(note({ aiVerdict: 'hop-le', impactLevel: 'thap' }), null)
  assert.deepEqual(note({ impactLevel: 'cao', impactWhy: 'Ngân sách 109% sau khoản này', aiVerdict: 'can-luu-y' }), ['wait', 'Ngân sách 109% sau khoản này'])
  assert.deepEqual(note({ impactLevel: 'nghiem-trong', impactWhy: 'Ngân sách 109% sau khoản này', aiVerdict: 'khong-du-dieu-kien' }), ['bad', 'Không đủ điều kiện'])
  assert.deepEqual(note({ aiVerdict: 'khong-du-dieu-kien', ruleWhy: 'Vượt định mức còn lại' }), ['bad', 'Không đủ điều kiện: Vượt định mức còn lại'])
  assert.deepEqual(note({ impactLevel: 'cao' }), ['wait', 'Ảnh hưởng cao'])
  assert.deepEqual(note({ impactFailed: true }), ['neutral', 'Chưa tính được ảnh hưởng'])
})

test('a reminder says who and when, with the day when it is not of today', () => {
  const at = '2026-12-23T06:58:00Z'
  assert.equal(reminded({ by: 'Ban Giám đốc', at }, NOW), 'Ban Giám đốc nhắc lúc 13:58')
  assert.equal(reminded({ by: 'Lan', at }, NOW + 24 * HOUR), 'Lan nhắc lúc 13:58 ngày 23/12')
})

test('the row shows the reminder beside the one thing that is out of order', async () => {
  const { mountSfc } = await import('../../../../dev/mount-sfc.mts')
  const page = await mountSfc('features/requests/TaskRows.vue', { rows: [row('a', 80, { reminder: { by: 'Ban Giám đốc', at: '2026-01-02T06:58:00Z' }, aiVerdict: 'khong-du-dieu-kien' }), row('b', 1, {})] })
  assert.match(page.text, /Ban Giám đốc nhắc lúc 13:58 ngày 02\/01\s*Không đủ điều kiện/)
  assert.equal(page.text.match(/nhắc lúc/g)!.length, 1)
})

test('what came back says what is asked, or that opening it tells', async () => {
  const { mountSfc } = await import('../../../../dev/mount-sfc.mts')
  const page = await mountSfc('features/requests/TaskRows.vue', { rows: [row('a', 1, { mode: 'supplement', question: 'Cần giấy mời của ban tổ chức' }), row('b', 2, { mode: 'supplement' }), row('c', 3)] })
  assert.match(page.text, /Hồ sơ a[\s\S]*Cần bạn bổ sung: Cần giấy mời của ban tổ chức[\s\S]*Hồ sơ b[\s\S]*Cần bạn bổ sung: mở ra để xem người duyệt cần gì[\s\S]*Hồ sơ c/)
  assert.equal(page.text.match(/Cần bạn bổ sung/g)!.length, 2)
})

test('a sender is told by name; the login stands in for a name nobody knows', () => {
  assert.equal(senderName({ initiator: 'nv.hcth', initiatorName: 'Đỗ Minh Hải' }), 'Đỗ Minh Hải')
})

test('the addresses of the old page by process still open the work they named', () => {
  assert.deepEqual(fromWorkbench({ mot: 'a', viec: 't1' }), { name: 'task', params: { id: 't1' }, query: {} })
  assert.deepEqual(fromWorkbench({ mot: 'a' }), { name: 'tasks', params: {}, query: { 'quy-trinh': 'a' } })
  assert.deepEqual(fromWorkbench({ mot: 'a', hai: 'b' }).query, {})
  assert.deepEqual(fromWorkbench({ kieu: 'panel' }).query, {})
})

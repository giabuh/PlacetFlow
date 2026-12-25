// SPDX-License-Identifier: Apache-2.0
// The everyday screens speak the words of an application, and look as before for a process that declares none.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { defaultWorkspace } from '../../../../../server/studio/workspace.ts'
import type { WorkspaceSummary } from '../../../../../server/workspaces/types.ts'
import { APPLICATIONS, applicationsOf, nounOf, pathOf } from '../applications.ts'
import { NAVIGATE, REFRESH, RELOAD, ROUTE, RUN } from '../../../core/run.ts'
import { taskDetail } from '../../../../dev/fixtures.ts'

const workspace = { ...defaultWorkspace(), subject: 'Phiếu nhập', create: 'Tạo phiếu nhập' }
const summary = (key: string): WorkspaceSummary => ({ key, name: 'Nhập kho', subject: 'Phiếu nhập', create: 'Tạo phiếu nhập', palette: 'blue', waiting: 1, canStart: true, manage: false })
const process = (key: string, name: string, extra: object = {}) => ({ id: key + ':1:a', key, name, fields: [], description: '', department: 'Kho', starters: ['nv'], steps: [{ id: 'dem', name: 'Kiểm đếm', state: 'next' as const }, { id: 'duyet', name: 'Duyệt', state: 'next' as const }], document: null, congKhai: null, ...extra })
const store = process('nhap-kho', 'Nhập kho', { workspace })
const leave = process('nghi-phep', 'Nghỉ phép')
const task = (id: string, key: string, extra: object = {}) => ({ id, name: 'Kiểm đếm', title: 'Lô ' + id, taskDefinitionKey: 'dem', processKey: key, process: key === 'nhap-kho' ? 'Nhập kho' : 'Nghỉ phép', mode: 'staff' as const, initiator: 'an', ...(key === 'nhap-kho' && { workspace }), ...extra })
const request = (id: string, key: string, extra: object = {}) => ({ process_instance_id: id, process_key: key, process: key === 'nhap-kho' ? 'Nhập kho' : 'Nghỉ phép', title: 'Hồ sơ ' + id, status: 'Kiểm đếm (bản cũ)', done: false, created_at: '2026-12-01T00:00:00Z', guidance: { nextAction: 'wait', label: '', summary: '' }, ...extra })
const apps = applicationsOf([store, leave], [], [summary('nhap-kho'), summary('nghi-phep')])

async function mount(file: string, props: object, { query = {}, known = apps }: { query?: Record<string, string>; known?: typeof apps } = {}) {
  const went: unknown[][] = []
  const page = await mountSfc('features/requests/' + file, { busy: '', ...props, provide: { [RUN]: async (_: string, fn: () => unknown) => { await fn() }, [REFRESH]: async () => {}, [RELOAD]: ref(0),
    [NAVIGATE]: (...a: unknown[]) => went.push(a), [ROUTE]: ref({ name: 'tasks', params: {}, query }), [APPLICATIONS]: ref(known) } } as Parameters<typeof mountSfc>[1])
  await page.settle()
  return { page, went }
}

test('only a process that declares a workspace is an application, and only one the viewer may open links there', () => {
  assert.deepEqual([...apps.values()], [{ key: 'nhap-kho', name: 'Nhập kho', subject: 'Phiếu nhập', create: 'Tạo phiếu nhập', open: true }])
  assert.equal(applicationsOf([store], [], []).get('nhap-kho')!.open, false)
  assert.equal(applicationsOf([], [task('1', 'nhap-kho')], []).get('nhap-kho')!.name, 'Nhập kho', 'known from an open task alone')
  assert.equal(nounOf(apps.get('nhap-kho'), 'hồ sơ'), 'phiếu nhập')
  assert.equal(nounOf(undefined, 'hồ sơ'), 'hồ sơ')
  assert.equal(applicationsOf([process('x', 'X', { workspace: defaultWorkspace() })], [], []).get('x')!.create, 'Gửi đề nghị')
})

test('inbox: a hidden title reads as the subject of the application', async () => {
  const { page } = await mount('Tasks.vue', { tasks: [task('1', 'nhap-kho'), task('2', 'nghi-phep'), task('3', 'nhap-kho', { title: undefined })], handled: [] })
  assert.match(page.text, /Phiếu nhập/)
})

test('inbox filtered to an application: its words in the search, the empty list and the way into it', async () => {
  const none = await mount('Tasks.vue', { tasks: [task('2', 'nghi-phep')], handled: [] }, { query: { 'quy-trinh': 'nhap-kho' } })
  assert.match(none.page.text, /Không có phiếu nhập nào đang chờ bạn/)
  assert.equal(none.page.need('open-app').props.href, '#/ung-dung/nhap-kho')
  const plain = await mount('Tasks.vue', { tasks: [], handled: [] }, { known: new Map() })
  assert.match(plain.page.text, /Không có việc nào đang chờ bạn/)
  assert.equal(plain.page.el('open-app') == null, true)
})

test('catalog: an application begins with its own verb, inside it', async () => {
  const { page } = await mount('Catalog.vue', { processes: [store, leave], loaded: true })
  assert.equal(page.need('create-nhap-kho').props.href, '#/ung-dung/nhap-kho/create')
  assert.match(page.text, /Tạo phiếu nhập/)
  assert.match(page.text, /bước “Kiểm đếm”, rồi bước “Duyệt”/)
  assert.equal(page.need('create-nghi-phep').props.href, '#/quy-trinh/nghi-phep')
})

test('my requests: filtered by application, opened in it when allowed, tracked as before otherwise', async () => {
  const requests = [request('p1', 'nhap-kho'), request('p2', 'nghi-phep')]
  const { page } = await mount('MyRequests.vue', { requests })
  assert.match(page.text, /Kiểm đếm \(bản cũ\)/, "the step's name as its own definition has it")
  assert.equal(page.need('case-p1').props.href, '#/ung-dung/nhap-kho/ho-so/p1?ve=mine')
  assert.equal(page.need('case-p2').props.href, '#/de-nghi/p2')
  const closed = await mount('MyRequests.vue', { requests }, { known: applicationsOf([store], [], []) })
  assert.equal(closed.page.need('case-p1').props.href, '#/de-nghi/p1')
  const filtered = await mount('MyRequests.vue', { requests }, { query: { 'quy-trinh': 'nhap-kho' } })
  assert.match(filtered.page.text, /Hồ sơ p1/)
  assert.doesNotMatch(filtered.page.text, /Hồ sơ p2/)
  const old = await mount('MyRequests.vue', { requests }, { known: new Map() })
  assert.equal(old.page.el('mine-app') == null, true, 'no filter without an application')
})

test('tracking tells whose process the request is of, for the way into its application', async () => {
  const told: unknown[] = []
  const callApi = async () => ({ processInstanceId: 'p1', process: 'Nhập kho', processKey: 'nhap-kho', title: 'Lô 1', status: 'x', done: false, running: true, waitingSince: null, overdue: false, taskId: null, documentId: null, steps: [], progress: null, events: [], seals: [] })
  const { page } = await mount('RequestTrack.vue', { id: 'p1', callApi, onTitle: (of: { processKey: unknown }) => { told.push(of.processKey) } })
  assert.match(page.text, /Hệ thống đang kiểm tra/)
  assert.deepEqual(told, ['nhap-kho'])
})

test('a list that never arrived is not called empty', async () => {
  for (const [file, props] of [['Tasks.vue', { tasks: [], handled: [] }], ['MyRequests.vue', { requests: [] }], ['Catalog.vue', { processes: [] }]] as const) {
    const failed = (await mount(file, { ...props, loaded: false, failed: 'Nền tảng từ chối yêu cầu' })).page.text
    assert.match(failed, /Chưa tải được .*: Nền tảng từ chối yêu cầu/, file)
    assert.match(failed, /Thử lại/, file)
    assert.doesNotMatch(failed, /Bạn chưa gửi|đang chờ bạn\.|chưa có việc|Hiện chưa có|Đang tải/, file)
    const waiting = (await mount(file, { ...props, loaded: false })).page.text
    assert.match(waiting, /Đang tải/, file)
    assert.doesNotMatch(waiting, /Thử lại/, file)
  }
})

test('an open task calls the case what its application calls it', async () => {
  const callApi = async () => { throw new Error('không cần') }
  const own = await mount('TaskDetail.vue', { callApi, task: { ...taskDetail('task-1'), processKey: 'nhap-kho', ownRequest: true } })
  assert.match(own.page.text, /người gửi phiếu nhập này nên không tự duyệt được/)
  const plain = await mount('TaskDetail.vue', { callApi, task: { ...taskDetail('task-1'), ownRequest: true } })
  assert.match(plain.page.text, /người gửi hồ sơ này nên không tự duyệt được/)
})

test('a list that failed after it was read once keeps its last answer, and says that it is the last one', async () => {
  const { page } = await mount('Tasks.vue', { tasks: [task('1', 'nhap-kho')], handled: [], loaded: true, failed: 'Mất kết nối' })
  assert.match(page.text, /Chưa cập nhật được việc đang chờ bạn: Mất kết nối/)
  assert.match(page.text, /Lô 1/)
})

test('what the person handled opens where the server says it may, finished or not, and older ones come on request', async () => {
  const row = (id: string, over: object = {}) => ({ processInstanceId: id, process: 'Nhập kho', title: 'Lô ' + id, decision: 'duyet', decidedAt: '2026-12-01T00:00:00Z', waitingFor: null, ending: 'Đã duyệt', endedAt: '2026-12-02T00:00:00Z', escalation: null, issueError: null, href: '#/ung-dung/nhap-kho/ho-so/' + id, ...over })
  let more = 0
  const { page } = await mount('Tasks.vue', { tasks: [], handled: [row('a'), row('b', { ending: null, waitingFor: 'Kế toán duyệt', holder: { name: 'Kế toán' }, href: null })], handledTotal: 30, handledMore: true, onMoreHandled: () => { more++ } }, { query: { xem: 'da-xu-ly' } })
  assert.match(page.text, /Đã xử lý30/)
  assert.ok(page.find((p) => p.href === '#/ung-dung/nhap-kho/ho-so/a?ve=tasks'))
  assert.ok(!page.find((p) => String(p.href).endsWith('/b')), 'no address, no link')
  assert.match(page.text, /Đã duyệt/)
  assert.match(page.text, /Kế toán đang xem/)
  await page.click('handled-more')
  assert.equal(more, 1)
  const { page: whole } = await mount('Tasks.vue', { tasks: [], handled: [row('a')], handledTotal: 30, handledMore: false }, { query: { xem: 'da-xu-ly' } })
  assert.equal(whole.el('handled-more'), null, 'nothing older to read')
})

test('who a request goes to is a sentence: a choice for steps only some pass, never "nếu cần"; a step nobody is known for has its name', () => {
  const step = (name: string, state: string, who?: string, review = true, id = name) => ({ id, name, state, ...(who && { who }), review })
  const TP = step('Trưởng phòng duyệt', 'maybe', 'Trưởng đơn vị của bạn'), BGD = step('Duyệt', 'maybe', 'Ban Giám đốc'), money = [{ type: 'long', name: 'Số tiền (đồng)' }]
  assert.deepEqual(pathOf({ steps: [TP, BGD, step('Cấp phiếu', 'next', undefined, false, 'issue')], document: 'Phiếu phê duyệt', fields: money }), { people: 'Trưởng đơn vị của bạn hoặc Ban Giám đốc duyệt, tùy số tiền và nội dung', paper: 'Phiếu phê duyệt', higher: '' })
  const rule = 'khi vượt phần ngân sách còn lại của đơn vị'
  assert.equal(pathOf({ steps: [TP, { ...BGD, when: rule }] }).higher, 'Ban Giám đốc duyệt khi vượt phần ngân sách còn lại của đơn vị.')
  assert.equal(pathOf({ steps: [step('Trưởng phòng duyệt', 'maybe', 'Ban Giám đốc'), { ...BGD, when: rule }] }).higher, '', 'they decide in any case')
  assert.equal(pathOf({ steps: [step('Duyệt một', 'maybe', 'Ban Giám đốc hoặc Trưởng đơn vị của bạn'), BGD] }).people, 'Ban Giám đốc hoặc Trưởng đơn vị của bạn duyệt, tùy nội dung', 'each name once')
  assert.equal(pathOf({ steps: [TP, BGD, step('Chi tiền', 'next', 'Phòng Kế toán', false)] }).people, 'Trưởng đơn vị của bạn hoặc Ban Giám đốc duyệt, tùy nội dung, rồi Phòng Kế toán làm bước “Chi tiền”')
  assert.equal(pathOf({ steps: [step('Trưởng phòng duyệt', 'maybe', 'Ban Giám đốc'), BGD], fields: money }).people, 'Ban Giám đốc duyệt', 'the head of a unit sends')
  assert.equal(pathOf({ steps: [TP, step('Duyệt đơn', 'next', 'Phòng Đào tạo')] }).people, 'có thể Trưởng đơn vị của bạn duyệt, rồi Phòng Đào tạo duyệt')
  assert.equal(pathOf({ steps: [step('Kiểm đếm', 'maybe'), step('Đóng gói', 'maybe')] }).people, 'bước “Kiểm đếm” hoặc bước “Đóng gói”, tùy nội dung')
  assert.equal(pathOf({ steps: [step('Kiểm đếm', 'maybe')] }).people, 'có thể qua bước “Kiểm đếm”')
})

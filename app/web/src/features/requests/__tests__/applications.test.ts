// SPDX-License-Identifier: Apache-2.0
// The everyday screens speak the words of an application, and look as before for a process that declares none.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { defaultWorkspace } from '../../../../../server/studio/workspace.ts'
import type { WorkspaceSummary } from '../../../../../server/workspaces/types.ts'
import { APPLICATIONS, applicationsOf, nounOf } from '../applications.ts'
import { NAVIGATE, REFRESH, RELOAD, ROUTE, RUN } from '../../../core/run.ts'
import { processOptions } from '../inbox.ts'
import { waitingLine } from '../waiting.ts'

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

test('inbox: an application opens itself, names its cases, and a plain process keeps its way in', async () => {
  const { page, went } = await mount('Tasks.vue', { tasks: [task('1', 'nhap-kho'), task('2', 'nghi-phep'), task('3', 'nhap-kho', { title: undefined })], handled: [] })
  assert.equal(page.need('open-app-nhap-kho').props.href, '#/ung-dung/nhap-kho')
  assert.match(page.text, /Phiếu nhập/, 'a hidden title reads as the subject')
  await page.click('open-work-nghi-phep')
  assert.deepEqual(went.at(-1), ['workbench', {}, { mot: 'nghi-phep' }])
})

test('inbox filtered to an application: its words in the search, the empty list and the way into it', async () => {
  const none = await mount('Tasks.vue', { tasks: [task('2', 'nghi-phep')], handled: [] }, { query: { 'quy-trinh': 'nhap-kho' } })
  assert.match(none.page.text, /Không có phiếu nhập nào đang chờ bạn/)
  assert.equal(none.page.need('open-app').props.href, '#/ung-dung/nhap-kho')
  const plain = await mount('Tasks.vue', { tasks: [], handled: [] }, { known: new Map() })
  assert.match(plain.page.text, /Không có việc nào đang chờ bạn/)
  assert.equal(plain.page.el('open-app') == null, true)
})

test('the filter says "ứng dụng" only when everything listed is one', () => {
  assert.equal(processOptions([task('1', 'nhap-kho')], '')[0]!.label, 'Tất cả ứng dụng (1)')
  assert.equal(processOptions([task('1', 'nhap-kho'), task('2', 'nghi-phep')], '')[0]!.label, 'Tất cả quy trình (2)')
})

test('catalog: the application first, its create label second, its subject and steps in sight; a plain process as before', async () => {
  const { page, went } = await mount('Catalog.vue', { processes: [store, leave], loaded: true, roles: [], tasks: [task('1', 'nhap-kho'), task('2', 'nghi-phep')] })
  assert.equal(page.need('app-nhap-kho').props.href, '#/ung-dung/nhap-kho')
  assert.match(page.text, /Phiếu nhập · 2 bước: Kiểm đếm, Duyệt/)
  assert.match(page.text, /1 việc đang chờ bạn/)
  await page.click('create-nhap-kho')
  assert.deepEqual(went.at(-1), ['appPage', { key: 'nhap-kho', page: 'create' }])
  assert.match(page.text, /1 việc cần xử lý/)
  await page.click('create-nghi-phep')
  assert.deepEqual(went.at(-1), ['start', { key: 'nghi-phep' }])
  assert.equal(page.el('app-nghi-phep') == null, true)
})

test('my requests: filtered by application, opened in it when allowed, tracked as before otherwise', async () => {
  const requests = [request('p1', 'nhap-kho'), request('p2', 'nghi-phep')]
  const { page, went } = await mount('MyRequests.vue', { requests })
  assert.match(page.text, /Kiểm đếm \(bản cũ\)/, "the step's name as its own definition has it")
  await page.click('case-p1')
  assert.deepEqual(went.at(-1), ['appCase', { key: 'nhap-kho', id: 'p1' }])
  await page.click('case-p2')
  assert.deepEqual(went.at(-1), ['track', { id: 'p2' }])
  await page.click('track-p1')
  assert.deepEqual(went.at(-1), ['track', { id: 'p1' }])
  const closed = await mount('MyRequests.vue', { requests }, { known: applicationsOf([store], [], []) })
  await closed.page.click('case-p1')
  assert.deepEqual(closed.went.at(-1), ['track', { id: 'p1' }])
  const filtered = await mount('MyRequests.vue', { requests }, { query: { 'quy-trinh': 'nhap-kho' } })
  assert.match(filtered.page.text, /Hồ sơ p1/)
  assert.doesNotMatch(filtered.page.text, /Hồ sơ p2/)
  const old = await mount('MyRequests.vue', { requests }, { known: new Map() })
  assert.equal(old.page.el('mine-app') == null, true, 'no filter without an application')
})

test('tracking: a link into the application, and its word while the system works', async () => {
  const callApi = async () => ({ processInstanceId: 'p1', process: 'Nhập kho', title: 'Lô 1', status: 'x', done: false, running: true, waitingSince: null, overdue: false, taskId: null, documentId: null, steps: [], progress: null, events: [], seals: [] })
  const { page, went } = await mount('RequestTrack.vue', { id: 'p1', processKey: 'nhap-kho', callApi })
  assert.match(page.text, /Hệ thống đang kiểm tra phiếu nhập/)
  await page.click('track-open-app')
  assert.deepEqual(went.at(-1), ['appCase', { key: 'nhap-kho', id: 'p1' }])
  const plain = await mount('RequestTrack.vue', { id: 'p1', callApi })
  assert.equal(plain.page.el('track-open-app') == null, true)
  assert.equal(waitingLine({ running: true }), 'Hệ thống đang kiểm tra hồ sơ')
})

test('the focused list of one application uses its label to create and leads into it', async () => {
  const { page, went } = await mount('Workbench.vue', { tasks: [], processes: [store], requests: [], loaded: true, error: '' }, { query: { mot: 'nhap-kho' } })
  assert.match(page.text, /Không có phiếu nhập nào đang chờ bạn/)
  assert.equal(page.need('open-app').props.href, '#/ung-dung/nhap-kho')
  await page.click('work-create')
  assert.deepEqual(went.at(-1), ['appPage', { key: 'nhap-kho', page: 'create' }])
})

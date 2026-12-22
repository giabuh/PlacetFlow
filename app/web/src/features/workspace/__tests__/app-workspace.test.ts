// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, REFRESH, RELOAD, ROUTE, RUN } from '../../../core/run.ts'
import { parseRoute, routeOf } from '../../../core/router.ts'
import { apiError } from '../../../core/api-error.ts'
import { flowOf, resolveApp } from '../../../../../server/studio/app.ts'
import { templates } from '../../../../../server/studio/templates.ts'
import { instantiate } from '../../../../../server/studio/solution.ts'
import type { WorkspaceView } from '../../../../../server/workspaces/types.ts'
import { sampleData } from '../data.ts'

const graph = instantiate(templates[1], 'quan-tri-quy-trinh', 'nhan-vien', ['kho', 'kho'])
const app = resolveApp(flowOf(graph), graph.process.workspace)
const view: WorkspaceView = { key: 'nhap-kho', name: app.name, subject: app.subject, create: app.create, palette: 'blue', waiting: 1, canStart: true, manage: false, definition: 'd:1', open: 'page', steps: app.steps, pages: app.pages }
const sample = sampleData(view)
const answers: Record<string, () => unknown> = {
  '/workspaces/nhap-kho': () => view,
  '/workspaces/nhap-kho/records': () => sample.records({}),
  '/workspaces/nhap-kho/records/mau-1': () => sample.record,
  '/tasks/mau-viec-1': () => ({ id: 'mau-viec-1', name: 'Kiểm đếm', mode: 'staff', processDefinitionId: 'd:1', form: [{ id: 'counted', name: 'Số cũ', type: 'long', required: true, writable: true }], details: [], staffData: [] }),
}
async function open(hash: string, over: Record<string, () => unknown> = {}, extra: Record<string, unknown> = {}, sent: Record<string, unknown>[] = []) {
  const route = ref(parseRoute(hash))
  const calls: string[] = []
  const callApi = async (path: string, o?: { method?: string; body?: unknown }) => {
    if (path === '/requests') sent.push(o!.body as Record<string, unknown>)
    const at = path.split('?')[0]!
    calls.push((o?.method ?? 'GET') + ' ' + path)
    const answer = { ...answers, ...over }[at]
    if (!answer) throw apiError(404, { message: 'Không có' })
    return structuredClone(await answer())
  }
  const navigate = (name: string, params = {}, query = {}) => { route.value = parseRoute(routeOf(name, params, query)) }
  const m = await mountSfc('features/workspace/AppWorkspace.vue', { processes: [], loaded: true, busy: '', callApi, ...extra,
    provide: { [ROUTE]: route, [NAVIGATE]: navigate, [REFRESH]: async () => {}, [RELOAD]: ref(0), [RUN]: async (_: string, fn: () => unknown) => { try { await fn() } catch { /* App.vue shows it */ } } } })
  for (let i = 0; i < 5; i++) await m.settle()
  return { m, route, calls }
}

test('an application shows its numbers, the work and the cases', async () => {
  const { m } = await open('#/ung-dung/nhap-kho')
  for (const words of ['Cần bạn xử lý', 'Lô hàng 1', 'Tạo phiếu nhập']) assert.ok(m.text.includes(words), words)
  m.unmount()
})

test('without access, or with an old link, the screen says so and leads out', async () => {
  const none = await open('#/ung-dung/la')
  assert.ok(none.m.text.includes('Không mở được ứng dụng này'))
  await none.m.press('Về cổng ứng dụng')
  assert.equal(none.route.value.name, 'home')
  none.m.unmount()
  const old = await open('#/ung-dung/nhap-kho/trang-cu')
  assert.ok(old.m.text.includes('Trang này không còn'))
  await old.m.press('Về trang chính của ứng dụng')
  assert.equal(old.route.value.name, 'app')
  old.m.unmount()
  const gone = await open('#/ung-dung/nhap-kho/ho-so/mat')
  assert.ok(gone.m.text.includes('không còn quyền xem'))
  gone.m.unmount()
})

test('a failed load is not "no access" and can be tried again', async () => {
  let fail = true
  const { m } = await open('#/ung-dung/nhap-kho', { '/workspaces/nhap-kho': () => { if (fail) throw apiError(503, { message: 'Hệ thống bận' }); return view } })
  assert.ok(m.text.includes('Hệ thống bận') && !m.text.includes('không có quyền'))
  fail = false
  await m.press('Thử lại')
  await m.settle()
  assert.ok(m.text.includes('Lô hàng 1'))
  m.unmount()
})

test('a step opens its form with the labels of its page, inside the case', async () => {
  const { m } = await open('#/ung-dung/nhap-kho/ho-so/mau-1?lam=1')
  assert.ok(m.el('f-counted'))
  assert.ok(m.text.includes('Số lượng thực nhận') && !m.text.includes('Số cũ'))
  m.unmount()
})

test('a step someone else finished is explained, and the case stays readable', async () => {
  const { m } = await open('#/ung-dung/nhap-kho/ho-so/mau-1?lam=1', { '/tasks/mau-viec-1': () => { throw apiError(404, null) } })
  assert.ok(m.text.includes('không còn chờ bạn xử lý') && m.text.includes('Quá trình xử lý'))
  m.unmount()
})

test('finishing a step sends it once, goes back to the application and reads it again', async () => {
  const { m, route, calls } = await open('#/ung-dung/nhap-kho/ho-so/mau-1?lam=1')
  const field = m.need('f-counted')
  field.value = '5'
  ;(field.props['onUpdate:modelValue'] as (v: string) => void)('5')
  await m.settle()
  const before = calls.filter((c) => c === 'GET /workspaces/nhap-kho').length
  await m.press('Hoàn thành')
  for (let i = 0; i < 5; i++) await m.settle()
  assert.equal(calls.filter((c) => c.startsWith('POST')).length, 1)
  assert.equal(route.value.name, 'app')
  assert.equal(calls.filter((c) => c === 'GET /workspaces/nhap-kho').length, before + 1)
  m.unmount()
})

test('sending again after an uncertain answer repeats the same request; the next form gets a new one, and what the register kept is shown', async () => {
  const processes = [{ id: 'd:1', key: 'nhap-kho', name: 'Nhập kho', fields: [{ id: 'title', name: 'Tên', type: 'string', required: false, writable: true }], steps: [], starters: [], description: '', department: '', document: null, congKhai: null }]
  const sent: Record<string, unknown>[] = []
  let fail = true
  const { m, route } = await open('#/ung-dung/nhap-kho/create', { '/requests': () => {
    if (fail) throw apiError(502, { code: 'start-uncertain', message: 'Chưa rõ đã tạo hay chưa' })
    return { process_instance_id: 'pi-9', record: { code: 'KH-1', created: false, differences: [{ field: 'title', name: 'Tên', kept: 'Bình', sent: 'An' }] } }
  } }, { processes }, sent)
  const send = async () => { await m.press('Gửi đề nghị'); for (let i = 0; i < 5; i++) await m.settle() }
  await send()
  assert.equal(route.value.name, 'appPage', 'the form stays')
  fail = false
  await send()
  assert.match(String(sent[0]!.requestId), /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
  assert.equal(sent[1]!.requestId, sent[0]!.requestId)
  assert.equal(route.value.name, 'app')
  assert.ok(m.text.includes('Bình') && m.text.includes('An'))
  route.value = parseRoute('#/ung-dung/nhap-kho/create')
  for (let i = 0; i < 3; i++) await m.settle()
  await send()
  assert.notEqual(sent[2]!.requestId, sent[0]!.requestId)
  m.unmount()
})

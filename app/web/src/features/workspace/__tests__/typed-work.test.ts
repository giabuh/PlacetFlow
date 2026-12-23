// SPDX-License-Identifier: Apache-2.0
// What a person typed on a step survives a refresh, an error, a visit elsewhere and a step somebody else finished.
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, REFRESH, RELOAD, ROUTE, RUN } from '../../../core/run.ts'
import { parseRoute, routeOf } from '../../../core/router.ts'
import { apiError, noAnswer } from '../../../core/api-error.ts'
import { flowOf, resolveApp, type ResolvedBlock } from '../../../../../server/studio/app.ts'
import { templates } from '../../../../../server/studio/templates.ts'
import { instantiate } from '../../../../../server/studio/solution.ts'
import type { WorkspaceView } from '../../../../../server/workspaces/types.ts'
import { draftOf } from '../../requests/start.ts'
import { forgetForms } from '../../requests/keep-forms.ts'
import { sampleData } from '../data.ts'

const graph = instantiate(templates[1], 'quan-tri-quy-trinh', 'nhan-vien', ['kho', 'kho'])
const app = resolveApp(flowOf(graph), graph.process.workspace)
const view: WorkspaceView = { key: 'nhap-kho', name: app.name, subject: app.subject, create: app.create, palette: 'blue', waiting: 7, canStart: true, manage: false, definition: 'd:1', open: 'page', steps: app.steps, pages: app.pages }
const sample = sampleData(view)
const task = (over: Record<string, unknown> = {}) => ({ id: 'mau-viec-1', name: 'Kiểm đếm', mode: 'staff', processDefinitionId: 'd:1', details: [], staffData: [],
  form: [{ id: 'counted', name: 'Số cũ', type: 'long', required: true, writable: true }, { id: 'anh', name: 'Ảnh kiện', type: 'string', device: 'photo', required: true, writable: true }], ...over })
type Answers = Record<string, (body?: unknown) => unknown>
async function open(hash: string, over: Answers = {}, extra: Record<string, unknown> = {}) {
  const route = ref(parseRoute(hash)), reloads = ref(0)
  const calls: string[] = []
  const answers: Answers = { '/workspaces/nhap-kho': () => view, '/workspaces/nhap-kho/records': () => sample.records({}), '/workspaces/nhap-kho/records/mau-1': () => sample.record, '/tasks/mau-viec-1': () => task(), ...over }
  const callApi = async (path: string, o?: { method?: string; body?: unknown }) => {
    calls.push((o?.method ?? 'GET') + ' ' + path)
    const answer = answers[(o?.method === 'POST' ? 'POST ' : '') + path.split('?')[0]!]
    if (!answer) throw apiError(404, { message: 'Không có' })
    return structuredClone(await answer(o?.body))
  }
  const navigate = (name: string, params = {}, query = {}) => { route.value = parseRoute(routeOf(name, params, query)) }
  const m = await mountSfc('features/workspace/AppWorkspace.vue', { processes: [], loaded: true, busy: '', callApi, ...extra,
    provide: { [ROUTE]: route, [NAVIGATE]: navigate, [REFRESH]: async () => {}, [RELOAD]: reloads, [RUN]: async (_: string, fn: () => unknown) => { try { await fn() } catch { /* App.vue shows it */ } } } })
  const settle = async () => { for (let i = 0; i < 8; i++) await m.settle() }
  await settle()
  const type = async (id: string, value: string) => { (m.need(id).props['onUpdate:modelValue'] as (v: string) => void)(value); await settle() }
  const press = async (label: string) => { await m.press(label); await settle() }
  return { m, route, calls, settle, type, press, refresh: async () => { reloads.value++; await settle() } }
}
const STEP = '#/ung-dung/nhap-kho/ho-so/mau-1?lam=1'
const closed = () => ({ ...sample.record!, row: { ...sample.record!.row, taskId: null, step: null, outcome: 'approved' } })
beforeEach(() => forgetForms())

test('a refresh keeps what was typed on the step', async () => {
  const { m, calls, type, refresh } = await open(STEP)
  await type('f-counted', '120')
  const before = calls.length
  await refresh()
  assert.equal(m.need('f-counted').value, '120')
  assert.ok(!m.text.includes('đã điền dở'), 'the same form stayed on screen, with its photos')
  assert.equal(calls.slice(before).filter((c) => c.endsWith('/tasks/mau-viec-1')).length, 1, 'the step is read once')
  m.unmount()
})

test('a refresh that fails keeps the form on screen, says so and can be tried again', async () => {
  let fail = false
  const { m, type, refresh, press } = await open(STEP, { '/workspaces/nhap-kho/records/mau-1': () => { if (fail) throw apiError(503, { message: 'Hệ thống bận' }); return sample.record } })
  await type('f-counted', '120')
  fail = true
  await refresh()
  assert.equal(m.need('f-counted').value, '120')
  assert.ok(m.text.includes('Hệ thống bận'))
  fail = false
  await press('Thử lại')
  assert.equal(m.need('f-counted').value, '120')
  assert.ok(!m.text.includes('Hệ thống bận'))
  m.unmount()
})

test('a step somebody else finished meanwhile says so, and what was typed stays readable until it is let go', async () => {
  let done = false
  const { m, type, refresh, press } = await open(STEP, { '/workspaces/nhap-kho/records/mau-1': () => done ? closed() : sample.record })
  await type('f-counted', '1234')
  done = true
  await refresh()
  assert.ok(!m.el('f-counted'))
  assert.ok(m.text.includes('không còn chờ bạn xử lý') && m.text.includes('Số lượng thực nhận') && m.text.includes('1234'))
  await refresh()
  assert.ok(m.text.includes('1234'))
  await press('Bỏ nội dung này')
  assert.ok(!m.text.includes('1234'))
  m.unmount()
})

test('a case that can no longer be opened still gives back what was typed on it', async () => {
  let gone = false
  const { m, type, refresh } = await open(STEP, { '/workspaces/nhap-kho/records/mau-1': () => { if (gone) throw apiError(404, null); return sample.record } })
  await type('f-counted', '1234')
  gone = true
  await refresh()
  assert.ok(m.text.includes('không còn quyền xem') && m.text.includes('1234'))
  m.unmount()
})

test('sending a step that is gone stays on the case with the typed values', async () => {
  let done = false
  const { m, route, type, press } = await open(STEP, { '/workspaces/nhap-kho/records/mau-1': () => done ? closed() : sample.record, '/tasks/mau-viec-1': () => task({ form: task().form.slice(0, 1) }),
    'POST /tasks/mau-viec-1': () => { done = true; throw apiError(404, { message: 'Việc không còn' }) } })
  await type('f-counted', '1234')
  await press('Hoàn thành')
  assert.equal(route.value.name, 'appCase')
  assert.ok(m.text.includes('không còn chờ bạn xử lý') && m.text.includes('1234'))
  m.unmount()
})

const button: ResolvedBlock = { id: 'xuat', type: 'button', title: 'Xuất kho lô này', action: { kind: 'start', workflow: 'xuat-kho', map: {} } }
const linked = { ...view, pages: view.pages.map((p) => p.kind === 'step' ? { ...p, blocks: [...p.blocks, button] } : p) }
const target = { id: 'xuat-kho:1', key: 'xuat-kho', name: 'Xuất kho', fields: [{ id: 'ten', name: 'Tên', type: 'string', required: false, readable: true, writable: true }], steps: [], starters: [], description: '', department: '', document: null, congKhai: null }

test('a linked start keeps the answers of the step it was pressed on', async () => {
  const { m, route, type, press, settle } = await open(STEP, { '/workspaces/nhap-kho': () => linked, 'POST /tasks/mau-viec-1': () => ({ ok: true }) }, { processes: [target] })
  await type('f-counted', '120')
  await press('Xuất kho lô này')
  route.value = draftOf('xuat-kho')!.from!.back
  await settle()
  assert.equal(m.need('f-counted').value, '120')
  assert.ok(m.text.includes('đã điền dở'))
  m.unmount()
})

test('a finished step keeps nothing', async () => {
  const one = task({ form: task().form.slice(0, 1) })
  const { m, route, type, press, settle } = await open(STEP, { '/tasks/mau-viec-1': () => one, 'POST /tasks/mau-viec-1': () => ({ ok: true }) })
  await type('f-counted', '120')
  await press('Hoàn thành')
  assert.equal(route.value.name, 'app')
  route.value = parseRoute(STEP)
  await settle()
  assert.ok(!m.need('f-counted').value)
  m.unmount()
})

test('figures limited to steps or to a part of the cases count what waits in the same cases', async () => {
  const step = view.steps[0]!.id
  const rows = [{ ...sample.record!.row, mine: true }, { ...sample.record!.row, id: 'x2', mine: false }]
  const figure = async (block: Partial<ResolvedBlock>) => {
    const home = { ...view, pages: view.pages.map((p) => p.kind === 'home' ? { ...p, blocks: [{ id: 's', type: 'stats' as const, ...block }] } : p) }
    const { m, calls } = await open('#/ung-dung/nhap-kho', { '/workspaces/nhap-kho': () => home, '/workspaces/nhap-kho/records': () => ({ rows, total: 2, counts: { [step]: 5 }, truncated: false }) })
    const text = m.text
    m.unmount()
    return { waiting: Number(/Cần bạn xử lý(\d+)/.exec(text)?.[1]), asked: calls.filter((c) => c.includes('scope=waiting')) }
  }
  assert.deepEqual(await figure({}), { waiting: 7, asked: [] })
  const steps = await figure({ stages: [step] })
  assert.equal(steps.waiting, 2)
  assert.ok(steps.asked[0]!.includes('stage=' + step))
  assert.equal((await figure({ scope: 'mine' })).waiting, 1, 'of the two that wait, one was sent by the viewer')
  assert.deepEqual(await figure({ scope: 'done' }), { waiting: NaN, asked: [] })
})

const counting = () => task({ form: [task().form[0]] })
const posts = (calls: string[]) => calls.filter((c) => c === 'POST /tasks/mau-viec-1').length
test('a step whose answer was lost is asked about before it can be sent again', async () => {
  let up = true
  const { m, calls, type, press } = await open(STEP, { '/tasks/mau-viec-1': () => { if (!up) throw noAnswer(false); return counting() }, 'POST /tasks/mau-viec-1': () => { up = false; throw noAnswer(true) } })
  await type('f-counted', '120')
  await press('Hoàn thành')
  assert.ok(m.text.includes('Chưa rõ lần gửi vừa rồi đã được nhận chưa'))
  await press('Hoàn thành')
  assert.equal(posts(calls), 1, 'no blind second press')
  await press('Kiểm tra lại')
  assert.ok(m.text.includes('Không kết nối được máy chủ') && m.text.includes('Chưa rõ lần gửi vừa rồi'), 'still unknown without a connection')
  up = true
  await press('Kiểm tra lại')
  assert.ok(m.text.includes('lần gửi trước chưa được nhận'))
  assert.equal(m.need('f-counted').value, '120')
  await press('Hoàn thành')
  assert.equal(posts(calls), 2)
  m.unmount()
})
test('a step that was received after all leaves the form, and its values are in the case', async () => {
  let done = false
  const { m, calls, type, press } = await open(STEP, { '/tasks/mau-viec-1': () => { if (done) throw apiError(404, { message: 'Đã xử lý' }); return counting() },
    '/workspaces/nhap-kho/records/mau-1': () => done ? { ...closed(), done: ['mau-viec-1'] } : sample.record, 'POST /tasks/mau-viec-1': () => { done = true; throw noAnswer(true) } })
  await type('f-counted', '120')
  await press('Hoàn thành')
  await press('Kiểm tra lại')
  assert.ok(m.text.includes('lần gửi trước của bạn đã được nhận') && !m.text.includes('Bỏ nội dung này'))
  assert.deepEqual([posts(calls), !!m.el('f-counted')], [1, false])
  m.unmount()
})
test('another refusal of a step shows beside its button, which stays usable', async () => {
  const { m, calls, type, press } = await open(STEP, { '/tasks/mau-viec-1': counting, 'POST /tasks/mau-viec-1': () => { throw apiError(400, { message: 'Số không hợp lệ' }) } })
  await type('f-counted', '120')
  await press('Hoàn thành')
  assert.ok(m.text.includes('Số không hợp lệ') && !m.text.includes('Chưa rõ lần gửi'))
  await press('Hoàn thành')
  assert.equal(posts(calls), 2)
  m.unmount()
})

// The step closes while its form is open; the case then stands on the next step, which waits for the same person.
async function closing({ done, values = {}, next = true }: { done: string[]; values?: Record<string, unknown>; next?: boolean }) {
  let over = false
  const after = () => ({ ...(next ? sample.record! : closed()), done, row: { ...(next ? sample.record! : closed()).row, ...(next && { taskId: 'mau-viec-2', step: { id: view.steps[1]!.id, name: view.steps[1]!.name } }), values: { ...sample.record!.row.values, ...values } } })
  const page = await open(STEP, { '/tasks/mau-viec-1': () => { if (over) throw apiError(404, { message: 'Đã xử lý' }); return counting() }, '/tasks/mau-viec-2': () => ({ ...counting(), id: 'mau-viec-2', name: view.steps[1]!.name }),
    '/workspaces/nhap-kho/records/mau-1': () => over ? after() : sample.record, 'POST /tasks/mau-viec-1': () => { over = true; throw noAnswer(true) } })
  await page.type('f-counted', '120')
  await page.press('Hoàn thành')
  await page.press('Kiểm tra lại')
  return page
}
test('a send that was received names the step it closed and the one open now, and hands back nothing', async () => {
  const { m } = await closing({ done: ['mau-viec-1'] })
  assert.ok(m.text.includes('“Kiểm đếm”') && m.text.includes('lần gửi trước của bạn đã được nhận') && m.text.includes('“' + view.steps[1]!.name + '”'), m.text)
  assert.ok(!m.text.includes('Bỏ nội dung này') && !m.text.includes('Có thể người khác'))
  assert.equal(m.need('f-counted').value ?? '', '', 'the next step starts empty')
  m.unmount()
  const over = await closing({ done: ['mau-viec-1'], next: false })
  assert.ok(over.m.text.includes('đã kết thúc') && !over.m.text.includes('Bỏ nội dung này'))
  over.m.unmount()
})
test('a step a colleague closed gives back what was typed, unless the case holds the same', async () => {
  const other = await closing({ done: [], values: { counted: 7 } })
  assert.ok(other.m.text.includes('nội dung bạn điền không được nhận') && other.m.text.includes('Bỏ nội dung này') && other.m.text.includes('120'))
  assert.ok(!other.m.text.includes('lần gửi trước của bạn'))
  other.m.unmount()
  forgetForms()
  const same = await closing({ done: [], values: { counted: 120 } })
  assert.ok(same.m.text.includes('đã có trong') && !same.m.text.includes('Bỏ nội dung này'))
  same.m.unmount()
})

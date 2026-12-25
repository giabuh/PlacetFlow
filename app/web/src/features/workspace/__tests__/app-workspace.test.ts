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
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { studioKey } from '../../../../../server/studio/workspace.ts'
import { draftOf } from '../../requests/start.ts'
import { tallyOf } from '../../../../../server/workspaces/tally.ts'
import { sampleData } from '../data.ts'
import { findBlock, findPage } from '../shape.ts'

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

test('an application opens on what waits for the person, with the figures of its cases as filters', async () => {
  const { m, route, calls } = await open('#/ung-dung/nhap-kho')
  for (const words of ['Chờ bạn', 'Đang xử lý', 'Tất cả', 'Lô hàng 1', 'Tạo phiếu nhập']) assert.ok(m.text.includes(words), words)
  assert.match(calls.at(-1)!, /records\?scope=waiting&limit=20$/)
  await m.press('Tất cả' + (await sample.records({})).tally.all)
  await settle(m)
  assert.deepEqual(route.value, { name: 'app', params: { key: 'nhap-kho' }, query: { buoc: 'tat-ca' } })
  assert.match(calls.at(-1)!, /records\?limit=20$/)
  ;(m.find((p) => p['data-case'] === 'mau-1')!.props.onClick as () => void)()
  await settle(m)
  assert.deepEqual(route.value, { name: 'appCase', params: { key: 'nhap-kho', id: 'mau-1' }, query: { buoc: 'tat-ca', lam: '1' } })
  m.unmount()
  const some = await open('#/ung-dung/nhap-kho?buoc=' + encodeURIComponent('cho-toi,' + view.steps[0]!.id))
  assert.ok(some.calls.some((c) => c.includes('scope=waiting&stage=' + view.steps[0]!.id + '&')))
  some.m.unmount()
})

test('an application that takes no new case says so on every one of its pages, and to its manager where to change it', async () => {
  const stopped = { '/workspaces/nhap-kho': () => ({ ...view, canStart: false, stopped: true }) }
  const { m } = await open('#/ung-dung/nhap-kho', stopped)
  assert.match(m.text, /Đang tạm ngừng nhận hồ sơ mới\. Hồ sơ đã gửi vẫn được xử lý bình thường\./)
  assert.doesNotMatch(m.text, /Mở Quản lý quy trình|Tạo phiếu nhập/)
  m.unmount()
  const own = await open('#/ung-dung/nhap-kho', { ...stopped, '/workspaces/nhap-kho': () => ({ ...view, canStart: false, manage: true, stopped: true }) })
  assert.match(own.m.text, /Mở Quản lý quy trình/)
  own.m.unmount()
  const running = await open('#/ung-dung/nhap-kho')
  assert.doesNotMatch(running.m.text, /tạm ngừng/)
  running.m.unmount()
})

test('the invented cases of a preview are believable: days within two weeks, sums from 1.500.000, small counts', async () => {
  const fields = [['tien', 'Số tiền (đồng)'], ['ngay', 'Số ngày nghỉ'], ['giaoVien', 'Số giáo viên'], ['hopDong', 'Số hợp đồng']].map(([id, name]) => ({ id: id!, name: name!, type: 'long', required: true }))
  const { rows } = await sampleData({ ...view, pages: [{ ...view.pages[0]!, blocks: [{ id: 'r', type: 'records', fields }] }] }).records({})
  for (const r of rows) {
    const days = (Date.now() - Date.parse(r.startedAt)) / 86_400_000
    assert.ok(days >= 0 && days <= 14, r.startedAt)
    assert.ok(Number(r.values.tien) >= 1_500_000)
    for (const small of ['ngay', 'giaoVien', 'hopDong']) assert.ok(Number(r.values[small]) >= 1 && Number(r.values[small]) <= 5, small)
  }
})

test('a finished step names the case that waits longest next', async () => {
  const told: unknown[] = []
  const { m } = await open('#/ung-dung/nhap-kho/ho-so/mau-1?lam=1', {}, { onNext: (href: unknown) => { told.push(href) } })
  await type(m, 'f-counted', '5')
  await m.press('Hoàn thành')
  await settle(m)
  assert.deepEqual(told, [undefined, '#/ung-dung/nhap-kho/ho-so/mau-1?lam=1'])
  m.unmount()
})

const timeline = (over: object) => ({ processInstanceId: 'mau-1', processKey: 'nhap-kho', process: 'Nhập kho', title: 'Lô 1', status: 'Từ chối', done: true, running: false, waitingSince: null, overdue: false, taskId: null, documentId: null, paper: null, steps: [], progress: null, events: [], seals: [], sent: [], resend: null, guidance: { label: 'Từ chối' }, canWithdraw: false, ...over })
test('the sender finds their own answer on the case page; everybody else reads where it stands', async () => {
  const mine = (over: object, own: object) => ({ '/workspaces/nhap-kho/records/mau-1': () => ({ ...sample.record!, row: { ...sample.record!.row, holder: { name: 'Tổ Kho', work: true }, taskId: null, mine: true, ...over } }), '/requests/mau-1/timeline': () => timeline(own) })
  const refused = await open('#/ung-dung/nhap-kho/ho-so/mau-1', mine({ outcome: 'rejected', step: null, ending: 'Từ chối' }, { steps: [{ id: 's', name: 'Duyệt', state: 'done', decision: 'tu-choi', comment: 'Thiếu số lượng', byName: 'Bình', at: '2026-12-01T00:00:00Z' }] }))
  assert.match(refused.m.text, /Thiếu số lượng/)
  assert.match(refused.m.text, /Bạn gửi lúc/)
  refused.m.unmount()
  const back = await open('#/ung-dung/nhap-kho/ho-so/mau-1', mine({}, { done: false, status: 'Kiểm đếm', canWithdraw: true, guidance: { label: '', holder: { name: 'Tổ Kho', work: true } } }))
  assert.match(back.m.text, /Tổ Kho đang xử lý/)
  assert.match(back.m.text, /Rút lại/)
  back.m.unmount()
  const lost = await open('#/ung-dung/nhap-kho/ho-so/mau-1', { ...mine({}, {}), '/requests/mau-1/timeline': () => { throw apiError(503, { message: 'Hệ thống bận' }) } })
  assert.match(lost.m.text, /Chưa tải được phần dành cho bạn/)
  assert.match(lost.m.text, /Tổ Kho đang xử lý/)
  lost.m.unmount()
  const other = await open('#/ung-dung/nhap-kho/ho-so/mau-1', { '/workspaces/nhap-kho/records/mau-1': () => ({ ...sample.record!, row: { ...sample.record!.row, mine: false } }) })
  assert.match(other.m.text, /Đang chờ bạn: Kiểm đếm/)
  assert.ok(!other.calls.some((c) => c.includes('timeline')), 'nobody else asks for the sender’s own part')
  other.m.unmount()
})

test('whoever decided reads their words again, opens the paper and knows the supplier by name', async () => {
  const field = Object.keys(sample.record!.row.values).find((id) => id !== 'title')!
  const row = { ...sample.record!.row, taskId: null, mine: false, step: null, outcome: 'approved', ending: 'Đã duyệt' }
  const record = { ...sample.record!, row, names: { [field]: 'Công ty An Phát (9900100003)' }, paper: { id: 'd-1', issuedAt: '2026-12-02T05:00:00Z', revoked: false },
    steps: [{ id: 's', name: 'Duyệt', state: 'done', decision: 'duyet', byName: 'Bạn', at: '2026-12-01T00:00:00Z', comment: 'Mua loại rẻ hơn', exception: 'Máy cũ hỏng' }] }
  const read: string[] = []
  const { m } = await open('#/ung-dung/nhap-kho/ho-so/mau-1', { '/workspaces/nhap-kho/records/mau-1': () => record, '/documents/d-1/pdf': () => { read.push('pdf'); return { type: 'text/plain' } } })
  for (const words of ['“Mua loại rẻ hơn”', 'Vẫn duyệt vì: “Máy cũ hỏng”', 'Xem văn bản', 'Công ty An Phát (9900100003)']) assert.ok(m.text.includes(words), words)
  m.unmount()
  const none = await open('#/ung-dung/nhap-kho/ho-so/mau-1', { '/workspaces/nhap-kho/records/mau-1': () => ({ ...record, paper: undefined }) })
  assert.equal(none.m.el('open-paper'), null)
  none.m.unmount()
})

test('a supplement stays on the case and says it was sent; it is not told as a step closed by somebody else', async () => {
  let sent = false
  const row = () => ({ ...sample.record!.row, mine: true, taskId: sent ? null : 'mau-viec-1' })
  const { m, route } = await open('#/ung-dung/nhap-kho/ho-so/mau-1', { '/workspaces/nhap-kho/records/mau-1': () => ({ ...sample.record!, row: row() }),
    '/requests/mau-1/timeline': () => timeline({ done: false, status: 'Bổ sung', taskId: sent ? null : 'mau-viec-1', steps: [{ id: 's', name: 'Duyệt', state: 'done', decision: 'bo-sung', comment: 'Ghi lại số', byName: 'Bình', at: '2026-12-01T00:00:00Z' }] }),
    '/tasks/mau-viec-1': () => ({ ...(answers['/tasks/mau-viec-1']!() as object), mode: 'supplement', changes: [] }) })
  assert.match(m.text, /Bình cần bạn bổ sung/)
  await type(m, 'f-counted', '5')
  sent = true
  await m.press('Gửi bổ sung')
  await settle(m)
  assert.equal(route.value.name, 'appCase')
  assert.match(m.text, /Đã gửi bổ sung\. .* sẽ được xem lại\./)
  assert.ok(!m.text.includes('không còn chờ bạn xử lý') && !m.el('f-counted'))
  m.unmount()
})

// The fake page has no focus of its own: this one records where it went. Only names are compared, never the elements.
function keyboard(m: Awaited<ReturnType<typeof open>>['m'], rows: () => { dataset: { case: string }; focus: () => void }[] = () => []) {
  const root = m.find((p) => p.tabindex === '-1' && String(p.class).includes('scroll-mt-below-topbar'))! as unknown as { focus: () => void; querySelectorAll: () => unknown[] }
  const body = globalThis.document.body as unknown
  const at = { now: body, body, seen: [] as string[] }
  Object.defineProperty(globalThis.document, 'activeElement', { configurable: true, get: () => at.now })
  // `this`: Vue hands the component a proxy of a plain object, which a real element never gets.
  root.focus = function (this: unknown) { at.now = this; at.seen.push('page') }
  root.querySelectorAll = rows
  return at
}

test('when the button pressed goes away with its page the keyboard goes on from the new page, and stays where it is otherwise', async () => {
  for (const kept of [false, true]) {
    const { m, route } = await open('#/ung-dung/nhap-kho')
    const at = keyboard(m)
    if (kept) at.now = {}
    await m.press('Tạo phiếu nhập')
    await settle(m)
    assert.equal(route.value.params.page, 'create')
    assert.deepEqual(at.seen, kept ? [] : ['page'])
    m.unmount()
  }
})

test('closing a case goes back to its row, also when the list reads a moment later; whoever moved on is left alone', async () => {
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
  for (const movedOn of [false, true]) {
    const { m, route } = await open('#/ung-dung/nhap-kho/ho-so/mau-1')
    let ready = false
    const row = (id: string) => ({ dataset: { case: id }, focus: () => { at.seen.push(id) } })
    const at = keyboard(m, () => (ready ? [row('mau-2'), row('mau-1')] : []))
    route.value = parseRoute('#/ung-dung/nhap-kho')
    await settle(m)
    assert.deepEqual(at.seen, ['page'])
    if (movedOn) at.now = {}
    ready = true
    await wait(250)
    assert.deepEqual(at.seen, movedOn ? ['page'] : ['page', 'mau-1'])
    m.unmount()
  }
})

test('a finished step goes back to the top of the page, not to the row of the case that is done', async () => {
  const { m, route } = await open('#/ung-dung/nhap-kho/ho-so/mau-1?lam=1')
  const at = keyboard(m, () => [{ dataset: { case: 'mau-1' }, focus: () => { at.seen.push('mau-1') } }])
  const field = m.need('f-counted')
  field.value = '5'
  ;(field.props['onUpdate:modelValue'] as (v: string) => void)('5')
  await m.settle()
  await m.press('Hoàn thành')
  await settle(m)
  assert.equal(route.value.name, 'app')
  assert.deepEqual(at.seen, ['page'])
  m.unmount()
})

test('a case that waits for the viewer shows its form, however it was opened', async () => {
  const { m } = await open('#/ung-dung/nhap-kho/ho-so/mau-1')
  assert.ok(m.el('f-counted') && m.text.includes('Đang chờ bạn: ' + view.steps[0]!.name))
  m.unmount()
})

test('without access, or with an old link, the screen says so and leads out', async () => {
  const none = await open('#/ung-dung/la')
  assert.ok(none.m.text.includes('Không mở được ứng dụng này'))
  await none.m.press('Về trang chính')
  assert.equal(none.route.value.name, 'home')
  none.m.unmount()
  const old = await open('#/ung-dung/nhap-kho/trang-cu')
  assert.ok(old.m.text.includes('Trang này không còn'))
  await old.m.press('Về trang đầu của ứng dụng')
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
  assert.ok(m.text.includes('không còn chờ bạn xử lý') && m.text.includes('Lịch sử xử lý'))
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
    return { process_instance_id: 'pi-9', record: { code: 'KH-1', created: false, differences: [{ field: 'title', name: 'Tên khách' }] } }
  } }, { processes }, sent)
  const send = async () => { await m.press('Gửi'); for (let i = 0; i < 5; i++) await m.settle() }
  await send()
  assert.equal(route.value.name, 'appPage', 'the form stays')
  fail = false
  await send()
  assert.match(String(sent[0]!.requestId), /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
  assert.equal(sent[1]!.requestId, sent[0]!.requestId)
  assert.deepEqual(route.value, { name: 'appCase', params: { key: 'nhap-kho', id: 'pi-9' }, query: {} }, 'its own page')
  assert.ok(m.text.includes('giữ nội dung cũ') && m.text.includes('Tên khách'))
  route.value = parseRoute('#/ung-dung/nhap-kho/create')
  for (let i = 0; i < 3; i++) await m.settle()
  await send()
  assert.notEqual(sent[2]!.requestId, sent[0]!.requestId)
  m.unmount()
})

const settle = async (m: { settle(): Promise<void> }) => { for (let i = 0; i < 5; i++) await m.settle() }
const type = async (m: Awaited<ReturnType<typeof open>>['m'], id: string, value: string) => {
  const el = m.need(id)
  el.value = value
  ;(el.props['onUpdate:modelValue'] as (v: string) => void)(value)
  await settle(m)
}
const field = (id: string, name: string, type = 'string', over: Record<string, unknown> = {}) => ({ id, name, type, required: false, readable: true, writable: true, ...over })
const process = (key: string, fields: ReturnType<typeof field>[]) => ({ id: key + ':1', key, name: key, fields, steps: [], starters: [], description: '', department: '', document: null, congKhai: null })
// The application with its pages changed as an administrator would.
const withPage = (kind: string, change: (blocks: ResolvedBlock[]) => ResolvedBlock[]): WorkspaceView => ({ ...view, pages: view.pages.map((p) => p.kind === kind ? { ...p, blocks: change(p.blocks) } : p) })
const goOut: ResolvedBlock = { id: 'xuat', type: 'button', title: 'Xuất kho lô này', action: { kind: 'start', workflow: 'xuat-kho', map: { ten: 'title', soLuong: 'quantity', anh: 'title', la: 'quantity' } } }

test('a button starts the linked workflow with the values of the open record, in memory, and leads back to it', async () => {
  const processes = [process('xuat-kho', [field('ten', 'Tên lô'), field('soLuong', 'Số xuất', 'long'), field('anh', 'Ảnh', 'string', { device: 'photo' })])]
  const linked = withPage('record', (b) => [...b, goOut])
  const { m, route } = await open('#/ung-dung/nhap-kho/ho-so/mau-1', { '/workspaces/nhap-kho': () => linked }, { processes })
  const row = sample.record!.row
  await m.press('Xuất kho lô này')
  assert.deepEqual(route.value, { name: 'start', params: { key: 'xuat-kho' }, query: {} }, 'no value in the address')
  assert.deepEqual({ ...draftOf('xuat-kho')!.values }, { ten: String(row.values.title), ...(row.values.quantity != null && { soLuong: String(row.values.quantity) }) })
  assert.equal(draftOf('xuat-kho')!.from!.title, row.title)
  assert.equal(draftOf('xuat-kho')!.from!.back.params.id, 'mau-1')
  m.unmount()
  // Inside its own application when the viewer has it.
  const inside = await open('#/ung-dung/nhap-kho/ho-so/mau-1', { '/workspaces/nhap-kho': () => linked }, { processes, apps: [{ key: 'xuat-kho', canStart: true }] })
  await inside.m.press('Xuất kho lô này')
  assert.deepEqual(inside.route.value.params, { key: 'xuat-kho', page: 'create' })
  inside.m.unmount()
})

test('a workflow the viewer may not start has no button', async () => {
  const { m } = await open('#/ung-dung/nhap-kho/ho-so/mau-1', { '/workspaces/nhap-kho': () => withPage('record', (b) => [...b, goOut]) })
  assert.ok(m.text.includes('Lịch sử xử lý') && !m.text.includes('Xuất kho lô này'))
  m.unmount()
})

test('what is typed on a step page shows and hides blocks at once, asks the server nothing and never takes the form away', async () => {
  const many: ResolvedBlock = { id: 'nhieu', type: 'text', text: 'Số lượng lớn, cần cân lại', when: [{ field: 'counted', op: 'gt', value: 100 }] }
  const inTabs = withPage('step', (b) => [many, { id: 'the', type: 'tabs', children: [{ id: 'mot', type: 'section', title: 'Phiếu', when: [{ field: 'counted', op: 'empty' }], children: b }] }])
  const { m, calls } = await open('#/ung-dung/nhap-kho/ho-so/mau-1?lam=1', { '/workspaces/nhap-kho': () => inTabs })
  assert.ok(!m.text.includes('cần cân lại'))
  const before = calls.length
  await type(m, 'f-counted', '120')
  assert.ok(m.text.includes('cần cân lại'))
  assert.equal(m.need('f-counted').value, '120')
  await type(m, 'f-counted', '20')
  assert.ok(!m.text.includes('cần cân lại'))
  assert.equal(calls.length, before)
  m.unmount()
})

test('what is typed on the create page drives its conditions, and is there again after leaving', async () => {
  const kinds = [{ id: 'k1', name: 'Hàng khô' }, { id: 'k2', name: 'Hàng lạnh' }]
  const start = findPage(view, 'create')!
  const fields = [{ id: 'nhom', name: 'Nhóm', type: 'enum', required: false }, { id: 'ghi', name: 'Ghi chú', type: 'string', required: false }]
  // A condition compares with the name of a choice, as a record shows it.
  const cold: ResolvedBlock = { id: 'lanh', type: 'text', text: 'Cần kho lạnh', when: [{ field: 'nhom', op: 'eq', value: 'Hàng lạnh' }] }
  const shaped = { ...view, key: 'kho-lanh', pages: view.pages.map((p) => p === start ? { ...p, blocks: [cold, { id: 'form', type: 'form' as const, fields }] } : p) }
  const { m, route } = await open('#/ung-dung/kho-lanh/create', { '/workspaces/kho-lanh': () => shaped, '/workspaces/kho-lanh/records': () => sample.records({}) },
    { processes: [process('kho-lanh', [field('nhom', 'Nhóm', 'enum', { enumValues: kinds }), field('ghi', 'Ghi chú')])] })
  assert.ok(!m.text.includes('Cần kho lạnh'))
  await type(m, 'f-ghi', 'Đang viết dở')
  draftOf('kho-lanh')!.values.nhom = 'k2'
  await settle(m)
  assert.ok(m.text.includes('Cần kho lạnh'))
  await m.press('Quay lại')
  await settle(m)
  assert.equal(route.value.name, 'app')
  route.value = parseRoute('#/ung-dung/kho-lanh/create')
  await settle(m)
  assert.equal(m.need('f-ghi').value, 'Đang viết dở')
  m.unmount()
})

test('someone who manages the application gets a way to change it, others do not', async () => {
  const none = await open('#/ung-dung/nhap-kho')
  assert.ok(!none.m.text.includes('Sửa ứng dụng'))
  none.m.unmount()
  const { m } = await open('#/ung-dung/nhap-kho', { '/workspaces/nhap-kho': () => ({ ...view, manage: true }) })
  assert.ok(m.find((p) => String(p.href).startsWith('#/khung-ve/nhap-kho')))
  m.unmount()
  // One that was released from the canvas opens as the application it is edited in, not as the process it became.
  const id = '0123abcd-4567-4def-8901-23456789abcd', key = studioKey(id)
  const released = await open('#/ung-dung/' + key, { ['/workspaces/' + key]: () => ({ ...view, key, manage: true }), [`/workspaces/${key}/records`]: () => sample.records({}),
    '/admin/studio': () => [{ id, name: 'Kho', kind: 'app', active: 1, revision: 1, pages: 1 }] })
  assert.ok(released.m.find((p) => String(p.href).startsWith('#/khung-ve?ung-dung=' + id)))
  released.m.unmount()
})

test('the facts of a step page stand after the form when the administrator put them there', async () => {
  const task = () => ({ ...(answers['/tasks/mau-viec-1']!() as object), details: [{ id: 'title', name: 'Tên', value: 'Lô A' }] })
  const step = view.pages.find((p) => p.kind === 'step')!
  const facts: ResolvedBlock = { id: 'tt', type: 'summary', fields: [{ id: 'title', name: 'Tên', type: 'string', required: true }] }
  const form = findBlock(step.blocks, 'form')!
  for (const [blocks, last] of [[[facts, form], false], [[form, facts], true]] as const) {
    const { m } = await open('#/ung-dung/nhap-kho/ho-so/mau-1?lam=1', { '/tasks/mau-viec-1': task, '/workspaces/nhap-kho': () => ({ ...view, pages: view.pages.map((p) => p === step ? { ...p, blocks: [...blocks] } : p) }) })
    assert.ok(m.text.includes('Lô A'))
    assert.equal([m.need('case-details').props.class].flat().includes('order-last') || String(m.need('case-details').props.class).includes('order-last'), last)
    m.unmount()
  }
})

test('a figure elsewhere opens the cases of one step, or every open one; opening a case and closing it comes back there', async () => {
  const step = view.steps[0]!
  const one = await open('#/ung-dung/nhap-kho?buoc=' + step.id)
  assert.ok(one.calls.some((c) => c.includes('/records?scope=open&stage=' + step.id + '&')))
  ;(one.m.find((p) => p['data-case'] === 'mau-1')!.props.onClick as () => void)()
  await settle(one.m)
  assert.deepEqual(one.route.value, { name: 'appCase', params: { key: 'nhap-kho', id: 'mau-1' }, query: { buoc: step.id, lam: '1' } })
  assert.equal(one.m.find((p) => p.href === '#/ung-dung/nhap-kho?buoc=' + step.id) !== null, true, 'the way back keeps the place')
  one.m.unmount()
  for (const [value, asked] of [['dang-mo', 'scope=open&'], ['cancelled', 'scope=done&stage=cancelled&'], ['khong-co', 'scope=waiting&'], ['constructor', 'scope=waiting&']] as const) {
    const { m, calls } = await open('#/ung-dung/nhap-kho?buoc=' + value)
    assert.ok(calls.some((c) => c.includes(asked)), value)
    m.unmount()
  }
  // A home page arranged without a list of every case gives way to one, with the way back.
  const bare = await open('#/ung-dung/nhap-kho?buoc=approved', { '/workspaces/nhap-kho': () => withPage('home', () => [{ id: 't', type: 'text', text: 'Chào' }]) })
  assert.ok(!bare.m.text.includes('Chào') && bare.calls.some((c) => c.includes('stage=approved')))
  await bare.m.press('Trang đầu của ' + view.name)
  await settle(bare.m)
  assert.ok(bare.m.text.includes('Chào'))
  bare.m.unmount()
})

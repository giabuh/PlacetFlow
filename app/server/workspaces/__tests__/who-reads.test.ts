// SPDX-License-Identifier: Apache-2.0
// Who may read a case, asked where the everyday screens ask it: what one sent, what one handled, the figures and the device page. An
// address is given only to someone it opens for, so every one that is given is opened here.
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type { HandledResponse, RequestTimelineResponse, TasksResponse } from '../../requests/types.ts'
import type { LineageResponse } from '../../insights/types.ts'
import type { RecordDetail } from '../types.ts'
import { checking, engine, KEY, NAMES, SECRETS, type FakeCase, type Person } from './engine.ts'

const V1 = KEY + ':1:a'
const row = (step: string, by: string, decision: string, at: string, comment = '') => ({ step, by, byName: by, at, decision, comment })
const refused = (over: Record<string, unknown> = {}): FakeCase => ({ id: 'r1', def: V1, at: '2026-12-06T01:00:00Z', end: '2026-12-07T05:00:00Z', endId: 'end-rejected',
  vars: { ...SECRETS, initiator: 'an', title: 'Máy cắt', item: 'Máy cắt giấy', price: 1200000, idCard: '***456', kind: 'm', check_by: 'kho.cu', counted: 3, ruleReasons: 'SECRET-rule', approvers: ',sep.cu,',
    approvalTrail: JSON.stringify([row('Duyệt cấp', 'sep.cu', 'tu-choi', '2026-12-07T04:00:00Z', 'Chưa cần')]), ...over } })
const supplement = (): FakeCase => ({ id: 's1', def: V1, at: '2026-12-08T01:00:00Z', task: { step: 'more', name: 'Bổ sung', groups: [], assignee: 'an' }, vars: { ...SECRETS, initiator: 'an', title: 'Tủ sắt', item: 'Tủ' } })

async function world(t: TestContext, extra: FakeCase[] = [], options: Parameters<typeof engine>[1] = {}) {
  const e = await engine(t, options)
  e.state.cases.push(...extra)
  // A release the engine lost has no definition to count with.
  e.state.deployed = e.state.deployed.filter((d) => !d.key.startsWith('pfapp-'))
  const ask = async <T>(person: Person, url: string, roles?: string[]) => {
    e.state.as = person
    e.state.roles = roles
    const res = await e.app.inject({ method: 'GET', url, headers: { authorization: 'Bearer x' } })
    return { status: res.statusCode, text: res.body, body: res.json() as T }
  }
  // Opens an address the way the page behind it does.
  const opens = async (person: Person, href: string, roles?: string[]) => {
    const [, page, key, , id] = /^#\/(ung-dung|de-nghi|viec)\/([^/]+)(\/ho-so\/([^/]+))?$/.exec(href)!
    return (await ask(person, page === 'ung-dung' ? `/api/workspaces/${key}/records/${id}` : page === 'de-nghi' ? `/api/requests/${key}/timeline` : `/api/workspaces/${KEY}/records/${key!.slice(2)}`, roles)).status
  }
  return { ...e, ask, opens }
}

test('a sender reads what they sent, with choices and numbers in words, and nobody else does', async (t) => {
  const { ask } = await world(t, [refused()])
  const { status, body, text } = await ask<RequestTimelineResponse>('an', '/api/requests/r1/timeline')
  assert.equal(status, 200, text)
  assert.deepEqual(body.sent?.map((f) => [f.id, f.name, f.value]), [['title', 'Nội dung', 'Máy cắt'], ['item', 'Thiết bị', 'Máy cắt giấy'], ['price', 'Giá', '1.200.000'], ['idCard', 'Số giấy tờ', '***456'], ['kind', 'Loại', 'Máy móc']])
  // Staff data, look-ups, the rule and the AI stay out.
  assert.doesNotMatch(text, /counted|SECRET|dữ liệu tra cứu|nhận xét nội bộ|can-luu-y/)
  for (const other of ['binh', 'dung', 'sep', 'sep.cu', 'kho.cu', 'quan.ly', 'khach'] as Person[]) assert.equal((await ask(other, '/api/requests/r1/timeline')).status, 403, other)
})

test('a field that staff fill in as well is not told as the sender\'s own', async (t) => {
  const { ask, state } = await world(t, [refused()])
  state.xml[V1] = state.xml[V1]!.replace('id="bin"', 'id="item"')
  const { body } = await ask<RequestTimelineResponse>('an', '/api/requests/r1/timeline')
  assert.ok(!body.sent!.some((f) => f.id === 'item'))
  assert.deepEqual([body.resend!.values.item, body.resend!.again.includes('Thiết bị')], [undefined, true])
})

test('a field that a form only shows is nobody\'s entry', async (t) => {
  const { ask, state } = await world(t, [refused(), { ...supplement(), end: '2026-12-09T01:00:00Z', endId: 'end-approved', task: undefined, vars: { ...supplement().vars, bin: 'Kệ 4', counted: 3 } }])
  const show = (from: string, id: string, name: string) => { state.xml[V1] = state.xml[V1]!.replace(from, `${from}<flowable:formProperty id="${id}" name="${name}" type="string" writable="false"/>`) }
  // The approval shows what the sender wrote; the supplement form shows what the staff wrote; the start form shows a value nobody typed.
  show('<userTask id="approve" name="Duyệt cấp" flowable:candidateGroups="truong-phong"><extensionElements>', 'item', 'Thiết bị')
  show('flowable:assignee="${initiator}"><extensionElements>', 'supplier', 'Nhà cung cấp')
  show('<startEvent id="start" name="Đề nghị thiết bị"><extensionElements>', 'rate', 'Đơn giá chuẩn')
  Object.assign(state.cases.find((c) => c.id === 'r1')!.vars, { supplier: 'Công ty B', rate: '5' })
  const { body } = await ask<RequestTimelineResponse>('an', '/api/requests/r1/timeline')
  assert.deepEqual(body.sent!.map((f) => f.id), ['title', 'item', 'price', 'idCard', 'kind'])
  assert.deepEqual([body.resend!.values.item, body.resend!.again, body.resend!.fields.some((f) => f.id === 'rate')], ['Máy cắt giấy', ['Số giấy tờ'], false])
})

test('only a refused request comes with its form filled, and what cannot be sent twice is named', async (t) => {
  const { ask } = await world(t, [refused()])
  const { body } = await ask<RequestTimelineResponse>('an', '/api/requests/r1/timeline')
  assert.deepEqual(body.resend, { definition: V1, again: ['Số giấy tờ'], values: { title: 'Máy cắt', item: 'Máy cắt giấy', price: '1200000', kind: 'm' },
    fields: [['title', 'Nội dung', 'string'], ['item', 'Thiết bị', 'string'], ['price', 'Giá', 'long'], ['idCard', 'Số giấy tờ', 'string'], ['kind', 'Loại', 'enum']].map(([id, name, type]) => ({ id, name, type })) })
  for (const id of ['c1', 'c3']) assert.equal((await ask<RequestTimelineResponse>('an', `/api/requests/${id}/timeline`)).body.resend, null, id)
})

test('the assistant\'s opinion never reaches the sender, at a supplement or at a step of their own group', async (t) => {
  const own: FakeCase = { id: 'o1', def: V1, at: '2026-12-08T02:00:00Z', task: { step: 'approve', name: 'Duyệt cấp', groups: ['truong-phong'] }, vars: { ...SECRETS, initiator: 'sep', title: 'Ghế' } }
  const { ask } = await world(t, [supplement(), own])
  const verdicts = async (person: Person) => (await ask<TasksResponse>(person, '/api/tasks')).body.map((x) => [x.id, x.aiVerdict ?? null, x.impactLevel, x.impactFailed])
  assert.deepEqual(await verdicts('an'), [['t-s1', null, null, false]])
  const sep = await verdicts('sep')
  assert.deepEqual(sep.find(([id]) => id === 't-o1')!.slice(1), [null, null, false])
  assert.equal(sep.find(([id]) => id === 't-c2')![1], 'can-luu-y', 'whoever decides on the case still gets it')
})

test('what I handled: the finished ones too, newest first, each with my decision and an address that opens', async (t) => {
  const { ask, opens } = await world(t, [refused(), { ...refused({ initiator: 'binh', approvalTrail: JSON.stringify([row('Duyệt cấp', 'sep.cu', 'duyet', '2026-12-09T04:00:00Z')]) }), id: 'r2', at: '2026-12-09T01:00:00Z', end: undefined, endId: undefined, task: checking }])
  const { body } = await ask<HandledResponse>('sep.cu', '/api/handled')
  assert.deepEqual(body.rows.map((r) => [r.processInstanceId, r.decision, r.decidedAt, r.waitingFor, r.ending]), [
    ['r2', 'duyet', '2026-12-09T04:00:00Z', 'Kiểm kho', null], ['r1', 'tu-choi', '2026-12-07T04:00:00Z', null, 'Từ chối'], ['c3', 'duyet', '2026-12-02T02:00:00Z', null, 'Đã duyệt']])
  assert.equal(body.total, 3)
  for (const r of body.rows) assert.equal(await opens('sep.cu', r.href!), 200, r.href!)
  // Read only, and by the read rules of the step they did.
  const read = (await ask<RecordDetail>('sep.cu', `/api/workspaces/${KEY}/records/r1`)).body
  assert.deepEqual([read.row.taskId, Object.hasOwn(read.row.values, 'bin'), read.row.values.price], [null, false, 1200000])
  // The same address is no way in for others.
  for (const other of ['khach', 'dung', 'quan.tri.khac', 'binh'] as Person[]) assert.equal(await opens(other, body.rows[1]!.href!), 404, other)
  for (const nobody of ['an', 'khach', 'dung', 'quan.ly'] as Person[]) assert.deepEqual((await ask<HandledResponse>(nobody, '/api/handled')).body, { rows: [], total: 0, next: null }, nobody)
})

test('whoever decided reads who sent the case, by name and never by login', async (t) => {
  const staff = async (path: string) => (path.startsWith('/data/ns_can_bo?') && decodeURIComponent(path).includes('"an"') ? [{ ma_cb: 'an', ho_ten: 'Nguyễn Văn An' }] : undefined)
  const { ask } = await world(t, [refused(), { ...refused({ initiator: 'la' }), id: 'r2' }], { first: staff })
  const sender = async (person: Person, id: string) => (await ask<RecordDetail>(person, `/api/workspaces/${KEY}/records/${id}`)).body.sender
  assert.deepEqual([await sender('sep.cu', 'r1'), await sender('sep.cu', 'r2'), await sender('an', 'r1')], ['Nguyễn Văn An', undefined, undefined])
})

test('a handled case says that it is back with its sender, or what the system does with it next', async (t) => {
  const mine = (decision: string) => ({ ...SECRETS, initiator: 'an', title: 'Tủ', approvers: ',sep.cu,', approvalTrail: JSON.stringify([row('Duyệt cấp', 'sep.cu', decision, '2026-12-09T04:00:00Z')]) })
  const { ask } = await world(t, [{ ...supplement(), vars: mine('bo-sung') }, { id: 'auto', def: V1, at: '2026-12-09T01:00:00Z', vars: mine('duyet') }], { first: NAMES })
  const rows = Object.fromEntries((await ask<HandledResponse>('sep.cu', '/api/handled')).body.rows.map((r) => [r.processInstanceId, r]))
  assert.deepEqual([rows.s1!.withSender, rows.s1!.ahead, rows.auto!.withSender, rows.c3!.withSender], [true, [], false, false])
  assert.ok(rows.auto!.ahead.length > 0 && rows.auto!.ahead.every((s) => s.name), JSON.stringify(rows.auto!.ahead))
})

test('what I handled is in the order of my decisions, whenever the cases were sent, also from one page to the next', async (t) => {
  const at = (day: number) => `2026-12-${String(day).padStart(2, '0')}T04:00:00Z`
  const mine = (step: string, day: number, name = 'Duyệt cấp') => ({ step, name, at: at(day), by: 'sep.cu' })
  // sent: when the case came in; the last of its steps by sep.cu is not always the decision.
  const decided = (id: string, sent: number, day: number, done: NonNullable<FakeCase['done']>): FakeCase => ({ ...refused({ approvalTrail: JSON.stringify([row('Duyệt cấp', 'sep.cu', 'duyet', at(day))]) }), id, at: at(sent), done })
  const { ask } = await world(t, [
    decided('new-early', 9, 10, [mine('approve', 10)]),
    decided('old-late', 1, 14, [mine('approve', 12), mine('approve', 14)]), // asked again in between
    decided('middle', 5, 11, [mine('approve', 11), mine('check', 15, 'Kiểm kho')]), // and a staff step after deciding
  ])
  const all = (await ask<HandledResponse>('sep.cu', '/api/handled')).body
  // c3 was decided before the engine kept who completed a step.
  assert.deepEqual(all.rows.map((r) => r.processInstanceId), ['old-late', 'middle', 'new-early', 'c3'])
  assert.deepEqual([all.total, all.next], [4, null])
  const seen: string[] = []
  for (let next: number | null = 0; next !== null;) {
    const { body }: { body: HandledResponse } = await ask<HandledResponse>('sep.cu', '/api/handled?limit=1&offset=' + next)
    seen.push(...body.rows.map((r) => r.processInstanceId))
    next = body.next
  }
  assert.deepEqual(seen, ['old-late', 'middle', 'new-early', 'c3'], 'each once, in the same order')
})

test('what I handled comes in pages, and can be asked for the running ones alone', async (t) => {
  const { ask, state } = await world(t, [refused()])
  const { body } = await ask<HandledResponse>('sep.cu', '/api/handled?limit=1')
  assert.deepEqual([body.rows.map((r) => r.processInstanceId), body.total, body.next], [['r1'], 2, 1])
  await ask('sep.cu', '/api/handled?limit=1&offset=1&dang-chay=1')
  const asked = state.calls.filter((c) => c.path === '/workflow/query/historic-process-instances' && c.body!.variables).at(-1)!.body!
  assert.deepEqual([asked.finished, asked.includeProcessVariables], [false, undefined])
  const whole = state.calls.filter((c) => c.path === '/workflow/query/historic-process-instances' && c.body!.includeProcessVariables).at(-1)!.body!
  assert.equal((whole.processInstanceIds as string[]).length, 1, 'only the cases of the page are read whole')
  for (const bad of ['limit=0', 'limit=101', 'limit=x', 'offset=-1', 'offset=1.5']) assert.equal((await ask('sep.cu', '/api/handled?' + bad)).status, 400, bad)
})

test('a page is filled although the search also finds people with a like name', async (t) => {
  const like = (i: number): FakeCase => ({ ...refused({ approvers: ',sepXcu,' }), id: 'x' + i, at: `2026-12-20T01:00:${String(i).padStart(2, '0')}Z` })
  const { ask, state } = await world(t, [refused(), { ...refused(), id: 'r0', at: '2026-12-05T01:00:00Z' }, ...Array.from({ length: 55 }, (_, i) => like(i))])
  // The engine's "like" takes "_" for any character; here it lets everyone with an approver through.
  state.looseLike = true
  const first = (await ask<HandledResponse>('sep.cu', '/api/handled?limit=2')).body
  assert.deepEqual(first.rows.map((r) => r.processInstanceId), ['r1', 'r0'])
  const second = (await ask<HandledResponse>('sep.cu', '/api/handled?limit=2&offset=' + first.next)).body
  assert.deepEqual([second.rows.map((r) => r.processInstanceId), second.next], [['c3'], null])
  const all = (await ask<HandledResponse>('sep.cu', '/api/handled')).body
  assert.deepEqual([all.rows.length, all.total, all.next], [3, 3, null])
})

test('an engine that answers more than was asked gives nobody a case they did not handle', async (t) => {
  const { ask, state } = await world(t)
  state.ignoreFilters = true
  assert.deepEqual((await ask<HandledResponse>('dung', '/api/handled')).body.rows, [])
})

test('the records behind a figure have an address only where the viewer may open it', async (t) => {
  const { ask, opens } = await world(t, [], {})
  const behind = async (person: Person, so: string, roles?: string[]) => (await ask<LineageResponse>(person, `/api/overview/nguon-goc?so=${so}`, roles)).body.items.map((m) => [m.id, m.href] as const)
  const at = (id: string) => `#/ung-dung/${KEY}/ho-so/${id}`
  // The leadership counts every case and may open the ones they have a part in: here none.
  const LEAD = ['ban-giam-doc']
  const lead = await behind('khach', 'running', LEAD)
  assert.ok(lead.length > 2 && lead.every(([, href]) => href === null))
  assert.ok((await behind('khach', 'stale', LEAD)).every(([, href]) => href === null))
  // The same leader who did a step, and one whose group holds an open one.
  assert.deepEqual(Object.fromEntries(await behind('kho.cu', 'running', LEAD)).c2, at('c2'))
  assert.equal(await opens('kho.cu', at('c2'), LEAD), 200)
  const holder = await behind('sep', 'running', [...LEAD, 'truong-phong'])
  assert.deepEqual([Object.fromEntries(holder).c2, Object.fromEntries(holder).c1], [at('c2'), null])
  const waiting = Object.fromEntries(await behind('sep', 'stale', [...LEAD, 'truong-phong']))
  if ('t-c2' in waiting) assert.equal(waiting['t-c2'], '#/viec/t-c2')
  // Whoever manages the process opens all of it; a manager of another process, nothing of this one.
  const manager = Object.fromEntries(await behind('quan.ly', 'running'))
  assert.deepEqual([manager.c1, manager.c2, manager.c4], [at('c1'), at('c2'), at('c4')])
  for (const id of ['c1', 'c2', 'c4']) assert.equal(await opens('quan.ly', at(id)), 200)
  // A sender keeps their own page.
  assert.deepEqual(Object.fromEntries(await behind('an', 'running')).c1, '#/de-nghi/c1')
})

test('behind a figure of open cases every row says who has it, the sender and the system too', async (t) => {
  const { ask } = await world(t, [supplement(), { id: 'auto', def: V1, at: '2026-12-09T01:00:00Z', vars: { ...SECRETS, initiator: 'binh', title: 'Máy hủy giấy' } }], { first: NAMES })
  const { body } = await ask<LineageResponse>('khach', '/api/overview/nguon-goc?so=running', ['ban-giam-doc'])
  const by = Object.fromEntries(body.items.map((m) => [m.id, m]))
  assert.deepEqual([by.s1!.with, by.s1!.holder, by.auto!.with, by.c1!.with, by.c1!.holder?.name], ['sender', null, 'system', undefined, 'Tổ Kho'])
  assert.ok(body.items.every((m) => m.holder || m.with), 'none is left without a word')
})

test('a figure still answers when the addresses cannot be worked out', async (t) => {
  const { ask, state } = await world(t)
  state.down = (path) => path === '/workflow/query/historic-task-instances'
  const { status, body } = await ask<LineageResponse>('quan.ly', '/api/overview/nguon-goc?so=running')
  assert.equal(status, 200)
  assert.ok(body.items.length > 0 && body.items.every((m) => m.href === null))
})

test('a request that a device opened has an address only for whoever may read it', async (t) => {
  const { ask, opens } = await world(t, [], { first: async (path) => (path !== '/data/rpc/ot_tong_quan' ? undefined : { coSoLieu: true, thietBi: [{ id: 'd', ten: 'Kho lạnh', viTri: '', donVi: '', chiSo: [
    { chiSo: 'nhiet', suCo: { mo: true, pid: 'c1', tieuDe: 'Máy in tầng 2', taoLuc: 'x', loi: null } }, { chiSo: 'am', suCo: null }] }] }) })
  const link = async (person: Person, roles: string[]) => (await ask<{ thietBi: { chiSo: { suCo: { href: string | null; pid: string } | null }[] }[] }>(person, '/api/thiet-bi', roles)).body.thietBi[0]!.chiSo.map((m) => m.suCo?.href)
  assert.deepEqual(await link('khach', ['ban-giam-doc']), [null, undefined])
  assert.deepEqual(await link('an', ['ban-giam-doc']), ['#/de-nghi/c1', undefined])
  const MANAGER = ['quan-tri-quy-trinh', 'quan-ly']
  const [href] = await link('quan.ly', MANAGER)
  assert.equal(href, `#/ung-dung/${KEY}/ho-so/c1`)
  assert.equal(await opens('quan.ly', href!, MANAGER), 200)
})

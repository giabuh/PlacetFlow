// SPDX-License-Identifier: Apache-2.0
// "Báo cho" (D62): who is told of a result, what they read, and everybody who is refused.
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { parseXml } from '../../workflow/bpmn.ts'
import { readable, rolesOn, type Ended } from '../access.ts'
import { readDefinition } from '../definition.ts'
import type { RecordDetail, ToldCase, WorkspaceView } from '../types.ts'
import { checking, engine, KEY, SECRETS, V1, V2, xmlOf, type FakeCase } from './engine.ts'

const DAY = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString()
const tell = (told: Record<string, string[]>) => `<dataObject id="toldGroups"><extensionElements><flowable:value>${JSON.stringify(told).replaceAll('"', '&quot;')}</flowable:value></extensionElements></dataObject>`
const BOTH = { 'end-approved': ['ke-toan', 'nhan-su'], 'end-rejected': ['nhan-su'] }
const def = (shape = V1, told: Record<string, string[]> | null = BOTH) => readDefinition(parseXml(xmlOf({ ...shape, extra: told ? tell(told) : '' })))
const nobody = { manager: false, starter: false, current: [], past: [] }

test('the right is given for the version of the case and the one in use together, and for nothing else', () => {
  const d = def(), vars = { initiator: 'an' }
  const told = (more: Partial<Ended> = {}, own = d) => rolesOn(own, vars, 'ke.toan', [], { end: ago(1), endId: 'end-approved', roles: ['ke-toan'], latest: d, ...more }).told
  assert.equal(told(), true)
  const refused: [string, boolean | undefined][] = [
    ['another group', told({ roles: ['kho'] })], ['no group', told({ roles: [] })], ['told of the other result only', told({ endId: 'end-rejected' })],
    ['still running', told({ end: null, endId: null })], ['taken back', told({ endId: null, why: 'rut-lai' })], ['removed at its end', told({ why: 'rut-lai' })], ['ended without a decision', told({ endId: 'end-het-gio' })],
    ['more than 30 days ago', told({ end: ago(31) })], ['a version that told nobody', told({}, def(V1, null))],
    ['the group was taken out since', told({ latest: def(V2, { 'end-approved': ['nhan-su'] }) })], ['the setting is gone', told({ latest: def(V2, null) })], ['the version in use cannot be read', told({ latest: null })],
  ]
  assert.deepEqual(refused.filter(([, given]) => given), [])
  assert.equal(rolesOn(d, vars, 'ke.toan').told, undefined, 'a caller that does not say how the case ended gives nothing')
  assert.equal(rolesOn(d, vars, '', [], { end: ago(1), endId: 'end-approved', roles: ['ke-toan'], latest: d }).told, undefined, 'an account without a name')
})

test('told people read what the sender filled in, less what a step is not shown and what is personal, and nothing of the staff', () => {
  assert.deepEqual([...readable(def(), { ...nobody, told: true })], ['title', 'item'])
  // Without read rules everything of the sender but the personal field, and still not what a step added.
  assert.deepEqual([...readable(def({ ...V1, rules: {} }), { ...nobody, told: true })], ['title', 'item', 'price', 'attachment', 'kind'])
  assert.deepEqual([...readable(def(), nobody)], [])
})

const ended = (id: string, more: Partial<FakeCase> = {}): FakeCase => ({ id, def: KEY + ':1:a', at: ago(5), end: ago(2), endId: 'end-approved', ...more,
  vars: { ...SECRETS, initiator: 'an', title: 'Máy in ' + id, item: 'Máy in', price: 900, idCard: '***456', counted: 7, approve_by: 'sep.cu', approvers: ',sep.cu,',
    approvalTrail: JSON.stringify([{ step: 'Duyệt cấp', by: 'sep.cu', at: ago(3), decision: 'duyet', comment: 'ý kiến riêng' }]), ...more.vars } })

async function office(t: TestContext, cases: FakeCase[], deps: object = {}) {
  const marks: { username: string; case_id: string }[] = [], swept: string[] = []
  const e = await engine(t, { deps, first: async (path, { method = 'GET', body }) => {
    if (path.startsWith('/data/ns_can_bo?')) return [{ ma_cb: 'an', ho_ten: 'Nguyễn Văn An' }]
    if (!path.startsWith('/data/told_read')) return undefined
    if (method === 'DELETE') { swept.push(path); return [] }
    if (method === 'POST') { const m = body as typeof marks[0]; if (!marks.some((x) => x.case_id === m.case_id && x.username === m.username)) marks.push(m); return null }
    return marks.filter((m) => path.endsWith('username=eq.' + m.username))
  } })
  e.state.xml[KEY + ':1:a'] = xmlOf({ ...V1, extra: tell(BOTH) })
  e.state.xml[KEY + ':2:b'] = xmlOf({ ...V2, extra: tell(BOTH) })
  e.state.cases = cases
  const as = async (roles: string[], url: string, method: 'GET' | 'POST' = 'GET') => {
    e.state.as = 'khach'; e.state.roles = roles
    const res = await e.app.inject({ method, url, headers: { authorization: 'Bearer x' } })
    return { status: res.statusCode, text: res.body, get body() { return res.json() } }
  }
  return { ...e, as, marks, swept, list: async (roles = ['ke-toan']) => (await as(roles, '/api/told')).body as ToldCase[] }
}

test('home names who sent what, the result and the day, newest first, until it is read', async (t) => {
  const { list, as, marks, swept } = await office(t, [ended('x1'), ended('x2', { end: ago(1) }), ended('x3', { endId: 'end-rejected' })])
  const rows = await list()
  assert.deepEqual(rows.map((r) => r.id), ['x2', 'x1'], 'the refusal is told to another group')
  assert.deepEqual({ ...rows[1], endedAt: '' }, { id: 'x1', key: KEY, title: 'Máy in x1', process: 'Cấp thiết bị', sender: 'Nguyễn Văn An', outcome: 'approved', ending: 'Đã duyệt', endedAt: '' })
  assert.deepEqual((await list(['nhan-su', 'ke-toan'])).map((r) => r.id).sort(), ['x1', 'x2', 'x3'], 'in two groups: each result once')
  assert.equal((await as(['ke-toan'], '/api/told/x2/read', 'POST')).status, 200)
  await as(['ke-toan'], '/api/told/x2/read', 'POST')
  assert.deepEqual(marks, [{ case_id: 'x2', username: 'khach' }])
  assert.deepEqual((await list()).map((r) => r.id), ['x1'])
  assert.match(swept[0]!, /^\/data\/told_read\?read_at=lt\./)
})

test('left out: what the reader sent or decided, what was taken back, what still runs, what is older than 30 days', async (t) => {
  const { list } = await office(t, [ended('ok'), ended('sent', { vars: { initiator: 'khach' } }), ended('decided', { vars: { approvers: ',khach,' } }), ended('did', { done: [{ step: 'handover', name: 'Bàn giao', at: ago(3), by: 'khach' }] }),
    ended('back', { endId: undefined, deleteReason: 'rut-lai' }), ended('open', { end: undefined, endId: undefined, task: checking }), ended('old', { at: ago(50), end: ago(31) })])
  assert.deepEqual((await list()).map((r) => r.id), ['ok'])
  assert.deepEqual(await list(['kho']), [])
  assert.deepEqual(await list([]), [])
})

test('the case page: the fields, the result and its day; no comments, no steps, no hidden or staff values', async (t) => {
  const { as } = await office(t, [ended('x1')])
  const view = await as(['ke-toan'], '/api/workspaces/' + KEY)
  assert.equal(view.status, 200)
  assert.ok((view.body as WorkspaceView).pages.every((p) => p.kind === 'record'), 'no list, no figures, no form')
  assert.deepEqual([(view.body as WorkspaceView).canStart, (view.body as WorkspaceView).manage], [false, false])
  const res = await as(['ke-toan'], `/api/workspaces/${KEY}/records/x1`), got = res.body as RecordDetail
  assert.deepEqual([res.status, got.row.values, got.row.ending, got.steps, got.events.length, got.told], [200, { title: 'Máy in x1', item: 'Máy in' }, 'Đã duyệt', [], 2, { sender: 'Nguyễn Văn An', read: false }])
  assert.doesNotMatch(res.text, /ý kiến riêng|sep\.cu|900|456|nhận xét nội bộ|dữ liệu tra cứu/)
  assert.equal((await as(['ke-toan'], `/api/workspaces/${KEY}/records`)).status, 404, 'the list of the application stays closed')
  assert.equal((await as(['ke-toan'], `/api/workspaces/${KEY}/measure`)).status, 404)
  assert.deepEqual((await as(['ke-toan'], '/api/workspaces')).body, [])
})

test('a file goes to told people only from a field without a read rule', async (t) => {
  const file = { attachment: '0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e2f/bao-gia.pdf' }
  const asked: string[] = []
  const { as, state } = await office(t, [ended('x1', { vars: file })], { getFile: async (key: string) => { asked.push(key); return new Response('pdf') } })
  assert.equal((await as(['ke-toan'], `/api/workspaces/${KEY}/records/x1/files/attachment`)).status, 404, 'the check step is not shown it')
  assert.deepEqual(asked, [])
  // The same case without the read rule. (A definition never changes, so this is another version.)
  state.xml[KEY + ':0:o'] = xmlOf({ ...V1, rules: {}, extra: tell(BOTH) })
  state.cases.push(ended('x0', { def: KEY + ':0:o', vars: file }))
  assert.equal((await as(['ke-toan'], `/api/workspaces/${KEY}/records/x0/files/attachment`)).status, 200)
  assert.equal(asked.length, 1)
})

test('one answer for a case that is not told and one that is not there, on every address', async (t) => {
  const { as, state } = await office(t, [ended('x1'), ended('open', { end: undefined, endId: undefined, task: checking }), ended('refused', { endId: 'end-rejected' }), ended('old', { at: ago(50), end: ago(31) })])
  const gone = await as(['ke-toan'], `/api/workspaces/${KEY}/records/khong-co`)
  for (const id of ['open', 'refused', 'old', 'khong-co']) {
    const page = await as(['ke-toan'], `/api/workspaces/${KEY}/records/${id}`), read = await as(['ke-toan'], `/api/told/${id}/read`, 'POST')
    assert.deepEqual([page.status, page.text, read.status, read.text], [404, gone.text, 404, gone.text], id)
  }
  assert.equal((await as(['kho.la'], `/api/workspaces/${KEY}/records/x1`)).status, 404, 'another group')
  // Taken out of the version in use: the earlier case closes too, and the application with it.
  state.xml[KEY + ':3:c'] = xmlOf({ ...V2, extra: tell({ 'end-approved': ['nhan-su'] }) })
  state.deployed[0] = { ...state.deployed[0]!, id: KEY + ':3:c', version: 3 }
  state.starters[KEY + ':3:c'] = ['nhan-vien']
  for (const path of ['', '/records/x1']) assert.equal((await as(['ke-toan'], '/api/workspaces/' + KEY + path)).status, 404, path)
  assert.deepEqual((await as(['ke-toan'], '/api/told')).body, [])
  assert.equal((await as(['nhan-su'], `/api/workspaces/${KEY}/records/x1`)).status, 200)
})

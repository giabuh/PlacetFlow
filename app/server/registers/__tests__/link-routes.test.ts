// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import { defaultWorkspace } from '../../studio/workspace.ts'
import { allowRecordLink } from '../link.ts'

type Json = any // any: JSON bodies that the assertions read field by field
const BOOK = '11111111-1111-4111-8111-111111111111', ROW = '22222222-2222-4222-8222-222222222222'
const workspace = { ...defaultWorkspace(), registers: [BOOK], record: { register: BOOK, code: 'ma', columns: { 0: 'ten', 1: 'dienThoai' } } }
const xml = '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="qt" name="Tiếp nhận">'
  + '<dataObject id="giaoDien" name="g" itemSubjectRef="xsd:string"><extensionElements><flowable:value>' + JSON.stringify(workspace).replaceAll('"', '&quot;')
  + '</flowable:value></extensionElements></dataObject><userTask id="xet"><extensionElements><flowable:formProperty id="decision"/></extensionElements></userTask></process></definitions>'
const ROLES: Record<string, string[]> = { chu: ['quan-tri-quy-trinh'], doc: ['xem'], lan: ['tiep-nhan'], la: ['khac'], gd: ['xem', 'ban-giam-doc'], xuly: ['xem', 'xu-ly'] }

async function fixture(t: TestContext) {
  const row = (code: string, ...fields: string[]) => ({ id: ROW, code, fields: [...fields, 'ghi chú riêng', 'Đang sử dụng'], linked: null })
  const state = {
    xml, withdrawn: [] as unknown[], grants: [{ owner: 'chu', columns: [0, 1], process_key: 'qt', allowed_at: '2026-12-01T00:00:00Z' }] as unknown[], down: false, attached: [] as unknown[],
    rows: [row('ĐT-01', 'Nguyễn An', '0901'), row('ĐT-02', 'Nguyễn An', '0902'), row('KH-9', 'Trần Bình', '0909')] as Json[],
    asked: [] as Json[], changes: [] as Json[], checked: 'ok',
    links: [] as Json[], instances: [] as Json[], pending: [] as Json[],
  }
  const book = { id: BOOK, name: 'Khách', owner: 'chu', readers: ['xem'], editor: null, parent: null, revision: 1, fields: [
    { name: 'Tên', type: 'text', required: true }, { name: 'Điện thoại', type: 'text', required: false }, { name: 'Ghi chú', type: 'text', required: false }, { name: 'Dùng', type: 'lifecycle', required: true }] }
  const app = await buildApp({ logger: false,
    verifyUser: async (h) => { const id = String(h).slice(7); return { id, username: id, name: id, roles: ROLES[id], token: 'user' } as AuthUser },
    bffToken: async () => 'service',
    idp: (async (path: string) => path === '/users/chu' ? { status: 200, body: { username: 'chu.so' } } : { status: 404, body: null }) as unknown as AppDeps['idp'], ekgSync: { run: async () => ({}), touch() {}, start() {} } as unknown as AppDeps['ekgSync'],
    gw: async <T = unknown>(_t: string, path: string, opts: GwOptions = {}): Promise<T> => {
      const answer = (): unknown => {
        const body = opts.body as Json
        if (opts.raw) return state.xml
        if (path.startsWith('/data/register_book')) return [book]
        if (path.startsWith('/data/register_workflow')) return state.grants
        if (path.startsWith('/data/register_row')) return state.rows
        if (path.startsWith('/data/register_case')) return state.links
        if (path === '/data/rpc/register_allow') { state.withdrawn.push(body); state.grants = []; return true }
        if (path === '/data/rpc/register_changes') { state.asked.push(body); return state.changes }
        if (path === '/data/rpc/register_care') { state.asked.push(body); return 'used' }
        if (path === '/data/rpc/register_checked') { state.asked.push(body); return state.checked }
        if (path.startsWith('/data/ns_can_bo')) return [{ ho_ten: 'Nguyễn Chủ' }]
        if (path === '/data/rpc/register_attach') { state.attached.push(body); return { id: 1 } }
        if (path === '/workflow/query/historic-process-instances') {
          if (state.down) throw new HttpError(502, 'Nền tảng từ chối yêu cầu')
          return { data: body.processBusinessKey ? state.pending.filter((h) => h.businessKey === body.processBusinessKey) : state.instances }
        }
        if (path.startsWith('/workflow/repository/process-definitions?latest')) return { data: [{ id: 'qt:1:x', key: 'qt', name: 'Tiếp nhận' }] }
        if (path.startsWith('/workflow/repository/process-definitions?key=')) return { data: [{ id: 'qt:1:x', key: 'qt', name: 'Tiếp nhận' }] }
        if (path.endsWith('process-definitions/qt%3A1%3Ax/identitylinks')) return [{ type: 'candidate', group: 'tiep-nhan' }]
        if (path.startsWith('/workflow/repository/process-definitions/')) return { id: 'qt:1:x', key: 'qt', name: 'Tiếp nhận' }
        if (path.startsWith('/workflow/runtime/tasks?')) return { data: [{ id: 't1', name: 'Xem xét' }] }
        if (path === '/workflow/runtime/tasks/t1') return { id: 't1', name: 'Xem xét', taskDefinitionKey: 'xet', processDefinitionId: 'qt:1:x', assignee: null }
        if (path === '/workflow/runtime/tasks/t1/identitylinks') return [{ type: 'candidate', group: 'xu-ly' }]
        if (path.startsWith('/data/')) return []
        throw new Error('unexpected ' + path)
      }
      return answer() as T
    } })
  t.after(() => app.close())
  const call = async (user: string, path: string, payload?: Record<string, unknown>) => {
    const r = await app.inject({ method: payload ? 'POST' : 'GET', url: '/api/registers/' + BOOK + path, headers: { authorization: 'Bearer ' + user }, ...(payload && { payload }) })
    return { status: r.statusCode, body: r.json() as Json }
  }
  const withdraw = async (user: string) => (await app.inject({ method: 'DELETE', url: '/api/registers/' + BOOK + '/workflows/qt', headers: { authorization: 'Bearer ' + user } })).statusCode
  return { state, call, book, withdraw }
}
const ask = (code: string, fields: Record<string, unknown> = {}) => ({ processId: 'qt:1:x', code, fields })

test('someone who may start the linked process sees near matches, limited to the code and mapped fields', async (t) => {
  const { state, call } = await fixture(t)
  assert.equal((await call('lan', '')).status, 404, 'no reading right on the register itself')
  const near = await call('lan', '/match', ask('dt 1'))
  assert.deepEqual(near, { status: 200, body: [{ code: 'ĐT-01', fields: {} }] }, 'a code alone does not open the row')
  assert.deepEqual((await call('lan', '/match', ask('dt 1', { ten: 'nguyen an', dienThoai: '0999' }))).body, [{ code: 'ĐT-01', fields: { ten: 'Nguyễn An' } }], 'only what the asker already knew')
  // The same person under a different code: both mapped values agree.
  assert.deepEqual((await call('lan', '/match', ask('ĐT-77', { ten: 'nguyen an', dienThoai: '0902' }))).body.map((c: Json) => c.code), ['ĐT-02'])
  assert.deepEqual((await call('lan', '/match', ask('ĐT-77', { ten: 'Nguyễn An' }))).body.map((c: Json) => c.code), ['ĐT-01', 'ĐT-02'])
  assert.deepEqual((await call('lan', '/match', ask('ĐT-77', { ten: 'Nguyễn An', dienThoai: '0999' }))).body, [])
  state.rows = Array.from({ length: 9 }, (_, i) => ({ ...state.rows[0], code: 'A' + i }))
  assert.equal((await call('lan', '/match', ask('x', { ten: 'Nguyễn An' }))).body.length, 5)
  state.rows = [{ ...state.rows[0], code: 'A1', fields: ['Nguyễn An', '', '', 'Đã ngừng sử dụng'] }]
  assert.deepEqual((await call('lan', '/match', ask('A1'))).body, [], 'a retired row cannot be chosen')
})
test('matching needs the right to start, a live link and the owner\'s permission', async (t) => {
  const { state, call } = await fixture(t)
  assert.equal((await call('la', '/match', ask('ĐT-01'))).status, 403)
  for (const bad of [{ code: 'x'.repeat(81) }, { code: 5 }, { code: '' }, { code: '  ' }, { fields: [] }, { fields: { ten: 'x'.repeat(501) } }, { fields: { ten: {} } },
    { fields: Object.fromEntries(Array.from({ length: 21 }, (_, i) => ['f' + i, 'x'])) }]) assert.equal((await call('lan', '/match', { ...ask('a'), ...bad })).status, 400)
  state.grants = []
  assert.equal((await call('lan', '/match', ask('ĐT-01'))).status, 404)
  state.grants = [{ owner: 'chu', columns: [0] }]
  assert.equal((await call('lan', '/match', ask('ĐT-01'))).status, 404, 'a column the owner did not open')
  state.grants = [{ owner: 'chu-cu', columns: [0, 1] }]
  assert.equal((await call('lan', '/match', ask('ĐT-01'))).status, 404, 'a grant of an earlier owner')
})
test('a row lists its cases, and details only for people who may see them', async (t) => {
  const { state, call } = await fixture(t)
  state.links = [{ id: 'l1', run: 'p1', process_key: 'qt', created_at: '2026-12-02T00:00:00Z' }, { id: 'l2', run: 'p2', process_key: 'qt', created_at: '2026-12-01T00:00:00Z' }]
  state.instances = [
    { id: 'p1', processDefinitionId: 'qt:1:x', processDefinitionName: 'Tiếp nhận', startTime: '2026-12-02T01:00:00Z', endTime: null, variables: [{ name: 'initiator', value: 'doc' }, { name: 'title', value: 'Hồ sơ mở' }] },
    { id: 'p2', processDefinitionId: 'qt:1:x', processDefinitionName: 'Tiếp nhận', startTime: '2026-12-01T01:00:00Z', endTime: '2026-12-03T01:00:00Z', endActivityId: 'end-rejected', variables: [{ name: 'initiator', value: 'mai' }, { name: 'title', value: 'Hồ sơ kín' }] },
  ]
  const path = '/rows/' + ROW + '/cases'
  const open = { href: '#/de-nghi/p1', process: 'Tiếp nhận', title: 'Hồ sơ mở', status: 'Xem xét', startedAt: '2026-12-02T01:00:00Z', endedAt: null }
  const hidden = (at: string) => ({ href: null, process: null, title: null, status: null, startedAt: at, endedAt: null })
  assert.deepEqual((await call('doc', path)).body, { cases: [open, hidden('2026-12-01T01:00:00Z')], more: false }, 'the sender')
  const all = await call('gd', path)
  assert.equal(all.body.cases[1].title, 'Hồ sơ kín')
  assert.equal(all.body.cases[1].status, 'Từ chối')
  assert.equal(all.body.cases[1].href, null, 'the leadership reads the list, not the page of the application')
  state.instances[1].endActivityId = null
  assert.equal((await call('gd', path)).body.cases[1].status, 'Đã hủy')
  state.instances[1].deleteReason = 'rut-lai'
  assert.equal((await call('gd', path)).body.cases[1].status, 'Đã rút lại')
  state.instances[1].endActivityId = 'end-approved'
  assert.equal((await call('gd', path)).body.cases[1].status, 'Hoàn thành', 'nobody approved it')
  state.instances[1].variables.push({ name: 'approvalTrail', value: '[{"step":"Duyệt","by":"a","decision":"duyet"}]' })
  assert.equal((await call('gd', path)).body.cases[1].status, 'Đã duyệt')
  state.instances[1].endActivityId = 'end-rejected'
  assert.deepEqual((await call('xuly', path)).body.cases, [{ ...open, href: '#/ung-dung/qt/ho-so/p1' }, hidden('2026-12-01T01:00:00Z')], 'the holder of the open step')
  assert.equal((await call('chu', path)).body.cases[0].title, 'Hồ sơ mở', 'who manages the process')
  assert.equal((await call('lan', path)).status, 404)
  assert.equal((await call('doc', '/rows/not-a-row/cases')).status, 404)
  assert.equal((await call('doc', '/rows/' + BOOK + '/cases')).status, 404)
  state.down = true
  assert.equal((await call('doc', path)).status, 502)
})
test('a title no step of theirs may read is worded by the application, for an approver as for the leadership', async (t) => {
  const { state, call } = await fixture(t)
  const rule = '<dataObject id="taskFields" name="r" itemSubjectRef="xsd:string"><extensionElements><flowable:value>{"xet":{"read":[],"write":["decision"]}}</flowable:value></extensionElements></dataObject>'
  state.xml = xml.replace('<userTask', rule + '<userTask')
  state.links = [{ id: 'l1', run: 'p1-23456789', process_key: 'qt', created_at: '2026-12-02T00:00:00Z' }]
  state.instances = [{ id: 'p1-23456789', processDefinitionId: 'qt:1:x', processDefinitionName: 'Tiếp nhận', startTime: '2026-12-02T01:00:00Z', endTime: null,
    variables: [{ name: 'initiator', value: 'mai' }, { name: 'approvers', value: ',doc,' }, { name: 'title', value: 'Hồ sơ kín' }] }]
  const title = async (user: string) => (await call(user, '/rows/' + ROW + '/cases')).body.cases[0].title
  for (const user of ['doc', 'gd', 'xuly']) assert.equal(await title(user), 'Tiếp nhận, mã p1-23456', user)
  assert.equal(await title('chu'), 'Hồ sơ kín', 'who manages the process')
})
test('opening the history completes a start whose answer was lost', async (t) => {
  const { state, call } = await fixture(t)
  state.links = [{ id: 'l1', run: null, process_key: 'qt', created_at: '2026-12-02T00:00:00Z' }, { id: 'l2', run: null, process_key: 'qt', created_at: '2026-12-01T00:00:00Z' }]
  const found = { id: 'p1', businessKey: 'l1', processDefinitionId: 'qt:1:x', processDefinitionName: 'Tiếp nhận', startTime: '2026-12-02T01:00:00Z', endTime: null, variables: [{ name: 'initiator', value: 'doc' }, { name: 'title', value: 'Hồ sơ mở' }] }
  state.pending = [found]
  state.instances = [found]
  const r = await call('doc', '/rows/' + ROW + '/cases')
  assert.deepEqual(r.body.cases.map((c: Json) => c.title), ['Hồ sơ mở'])
  assert.deepEqual(state.attached, [{ p_id: 'l1', p_run: 'p1', p_title: 'Hồ sơ mở' }])
})
test('only the owner sees and withdraws the processes a register is open to', async (t) => {
  const { state, call, book, withdraw } = await fixture(t)
  assert.deepEqual((await call('chu', '/workflows')).body, [{ key: 'qt', name: 'Tiếp nhận', columns: ['Tên', 'Điện thoại'], allowedAt: '2026-12-01T00:00:00Z' }])
  assert.equal((await call('doc', '/workflows')).status, 403)
  assert.equal((await call('lan', '/workflows')).status, 404)
  assert.equal(await withdraw('doc'), 403)
  assert.equal(await withdraw('lan'), 404)
  assert.deepEqual(state.withdrawn, [])
  assert.equal(await withdraw('chu'), 200)
  assert.deepEqual(state.withdrawn, [{ p_book: BOOK, p_actor: 'chu', p_process: 'qt', p_columns: null }])
  assert.deepEqual((await call('chu', '/workflows')).body, [])
  assert.equal((await call('lan', '/match', ask('ĐT-01'))).status, 404, 'the starter loses the lookup too')
  // A new owner has opened nothing yet.
  state.grants = [{ owner: 'chu', columns: [0, 1], process_key: 'qt', allowed_at: '2026-12-01T00:00:00Z' }]
  book.owner = 'gd'
  ROLES.gd.push('quan-tri-quy-trinh')
  assert.deepEqual((await call('gd', '/workflows')).body, [])
  ROLES.gd.pop()
})
test('the history names people as the staff list does, and is for the owner only', async (t) => {
  const { state, call } = await fixture(t)
  state.changes = [{ changed_at: '2026-12-03T00:00:00Z', actor: 'chu', action: 'rename', details: { before: 'Khách', after: 'Khách hàng' } }, { changed_at: '2026-12-02T00:00:00Z', actor: 'nghi-viec', action: 'insert', details: { count: 3 } }]
  assert.deepEqual((await call('chu', '/history?row=' + ROW)).body, [{ at: '2026-12-03T00:00:00Z', by: 'Nguyễn Chủ', me: true, action: 'rename', details: { before: 'Khách', after: 'Khách hàng' } },
    { at: '2026-12-02T00:00:00Z', by: null, me: false, action: 'insert', details: { count: 3 } }])
  assert.deepEqual(state.asked, [{ p_book: BOOK, p_owner: 'chu', p_item: ROW }])
  assert.equal((await call('doc', '/history')).status, 403)
  assert.equal((await call('lan', '/history')).status, 404)
  assert.equal((await call('chu', '/history?row=x')).status, 404)
})
test('a row that cases use is not deleted, and the refusal names those the person may read', async (t) => {
  const { state, call } = await fixture(t)
  state.links = ['p1', 'p2'].map((run) => ({ id: run, run, process_key: 'khac', created_at: '2026-12-02T00:00:00Z' }))
  state.instances = [['p1', 'chu'], ['p2', 'mai']].map(([id, initiator]) => ({ id, processDefinitionId: 'qt:1:x', startTime: '2026-12-02T01:00:00Z', endTime: null, variables: [{ name: 'initiator', value: initiator }, { name: 'title', value: 'Hồ sơ ' + id }] }))
  const refused = await call('chu', '', { revision: 1, action: 'remove', id: ROW, confirm: true })
  assert.deepEqual([refused.status, refused.body.message], [409, 'Chưa xóa được vì hồ sơ “Hồ sơ p1” và 1 hồ sơ khác đang dùng dòng này.'])
})
test('whoever is responsible writes the next day of a row that waits for them', async (t) => {
  const { state, call } = await fixture(t)
  const path = '/rows/' + ROW + '/checked', day = { due: '2026-12-01', next: '2027-12-01' }
  assert.equal((await call('doc', path, day)).status, 200)
  assert.deepEqual(state.asked, [{ p_book: BOOK, p_item: ROW, p_due: '2026-12-01', p_next: '2027-12-01', p_user: 'doc', p_roles: ['xem'], p_login: 'doc' }])
  for (const bad of [{}, { due: '2026-12-01' }, { due: '2026-12-01', next: '30/02/2027' }]) assert.equal((await call('doc', path, bad)).status, 400)
  state.checked = 'early'
  assert.match((await call('doc', path, day)).body.message, /sau hôm nay/)
  state.checked = 'gone'
  assert.equal((await call('doc', path, day)).status, 409)
})
test('publishing needs the register owner once', async () => {
  const asked: unknown[] = []
  const gw = (answer: boolean) => (async (_t: string, path: string, opts: GwOptions) => { asked.push([path, opts.body]); return answer }) as unknown as Parameters<typeof allowRecordLink>[0]
  await allowRecordLink(gw(false), 'svc', { id: 'chu' }, defaultWorkspace(), 'qt')
  assert.deepEqual(asked, [])
  await allowRecordLink(gw(true), 'svc', { id: 'chu' }, workspace, 'qt')
  assert.deepEqual(asked, [['/data/rpc/register_allow', { p_book: BOOK, p_actor: 'chu', p_process: 'qt', p_columns: [0, 1] }]])
  await assert.rejects(allowRecordLink(gw(false), 'svc', { id: 'la' }, workspace, 'qt'), { status: 403 })
})

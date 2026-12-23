// SPDX-License-Identifier: Apache-2.0
// Starting a case that belongs to a register row (Workspace.record). The SQL side is proved in register-link.sh.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import { defaultWorkspace } from '../../studio/workspace.ts'

type Json = any // any: JSON bodies that the assertions read field by field
const BOOK = '11111111-1111-4111-8111-111111111111', LINK = '22222222-2222-4222-8222-222222222222', REQUEST = '33333333-3333-4333-8333-333333333333'
const record = { register: BOOK, code: 'ma', columns: { 0: 'ten', 1: 'soLuong' } }
const object = (id: string, value: unknown) => '<dataObject id="' + id + '" name="' + id + '" itemSubjectRef="xsd:string"><extensionElements><flowable:value>'
  + JSON.stringify(value).replaceAll('"', '&quot;') + '</flowable:value></extensionElements></dataObject>'
const xmlOf = (...objects: string[]) => '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="qt">'
  + objects.join('') + '</process></definitions>'
const linked = object('giaoDien', { ...defaultWorkspace(), registers: [BOOK], record })
const refused = (status: number) => Object.assign(new HttpError(status === 404 ? 404 : 502, 'Nền tảng từ chối yêu cầu'), { detail: 'POST x -> ' + status + ' {}' })
const values = { title: 'Đề nghị', ma: ' ĐT-01 ', ten: 'An', soLuong: 3 }

async function fixture(t: TestContext, xml = xmlOf(linked)) {
  const state = {
    reserve: { state: 'reserved', id: LINK, code: 'ĐT-01', created: true, differences: [] } as Record<string, unknown>,
    book: { id: BOOK, name: 'Sổ A', owner: 'chu-so', reader: null, editor: null, parent: null, revision: 4,
      fields: [{ name: 'Tên', type: 'text', required: true }, { name: 'Số lượng', type: 'number', required: false }] } as Record<string, unknown> | null,
    start: null as Error | null, known: [] as unknown[], lookup: null as Error | null, attach: [] as (Error | 'gone')[], takeOver: 'wait', afterEnded: null as Record<string, unknown> | null, calls: [] as { path: string; body: Json }[],
  }
  const app = await buildApp({ logger: false,
    verifyUser: async () => ({ id: 'u-lan', username: 'lan', name: 'Lan', roles: ['nv'], token: 'user' }) as AuthUser,
    bffToken: async () => 'service', live: { publish() {} } as unknown as AppDeps['live'],
    ekgSync: { run: async () => ({}), touch() {}, start() {} } as unknown as AppDeps['ekgSync'],
    gw: async <T = unknown>(_t: string, path: string, opts: GwOptions = {}): Promise<T> => {
      const answer = (): unknown => {
        if (opts.raw) return xml
        if (path.startsWith('/workflow/form/form-data?processDefinitionId')) return { formProperties: [
          { id: 'title', name: 'Nội dung', type: 'string', writable: true, required: true }, { id: 'ma', name: 'Mã', type: 'string', writable: true },
          { id: 'ten', name: 'Tên', type: 'string', writable: true }, { id: 'soLuong', name: 'Số lượng', type: 'long', writable: true }] }
        if (path.startsWith('/workflow/repository/process-definitions?key=')) return { data: [] }
        if (path.endsWith('/identitylinks')) return []
        if (path.startsWith('/workflow/repository/process-definitions/')) return { id: 'qt:1:x', key: 'qt', name: 'Quy trình' }
        if (path.startsWith('/data/register_book')) return state.book ? [state.book] : []
        if (opts.method === 'POST') state.calls.push({ path: path.split('/').at(-1)!, body: opts.body })
        if (path === '/data/rpc/register_reserve') return state.reserve
        if (path === '/data/rpc/register_ended') { state.reserve = state.afterEnded!; return null }
        if (path === '/data/rpc/register_release') return true
        if (path === '/data/rpc/register_retry') return state.takeOver
        if (path === '/data/rpc/register_attach') {
          const next = state.attach.shift()
          if (next instanceof Error) throw next
          return next === 'gone' ? null : { id: 1, owner: 'lan', process_instance_id: (opts.body as Json).p_run, title: (opts.body as Json).p_title }
        }
        if (path === '/workflow/runtime/process-instances') { if (state.start) throw state.start; return { id: 'p1', processDefinitionKey: 'qt' } }
        if (path === '/workflow/query/historic-process-instances') { if (state.lookup) throw state.lookup; return { data: state.known } }
        if (path === '/data/requests') return [{ id: 1, process_instance_id: 'p1', title: 'Đề nghị' }]
        if (path.startsWith('/data/')) return []
        throw new Error('unexpected ' + path)
      }
      return answer() as T
    } })
  t.after(() => app.close())
  const send = async (body: Record<string, unknown> = {}) => {
    const r = await app.inject({ method: 'POST', url: '/api/requests', headers: { authorization: 'Bearer x' }, payload: { processId: 'qt:1:x', values, requestId: REQUEST, ...body } })
    return { status: r.statusCode, body: r.json() as Json }
  }
  const did = () => state.calls.map((c) => c.path)
  return { state, send, did, app }
}

test('the row is reserved before the case starts, and the instance carries the reservation', async (t) => {
  const { state, send, did } = await fixture(t)
  state.reserve.differences = [0]
  const r = await send()
  assert.equal(r.status, 200)
  assert.deepEqual(did(), ['register_reserve', 'process-instances', 'register_attach'])
  const { p_digest, ...reserved } = state.calls[0].body
  assert.match(p_digest, /^[a-f0-9]{64}$/)
  assert.deepEqual(reserved, { p_book: BOOK, p_actor: 'lan', p_user: 'u-lan', p_request: REQUEST, p_process: 'qt', p_definition: 'qt:1:x', p_code: 'ĐT-01', p_columns: { 0: 'An', 1: 3 } })
  assert.equal(state.calls[1].body.businessKey, LINK)
  assert.equal(r.body.process_instance_id, 'p1')
  assert.deepEqual(r.body.record, { code: 'ĐT-01', created: true, differences: [{ field: 'ten', name: 'Tên' }] }, 'which columns differ, never what the register holds: the code may be a guess')
})
test('the same submission with other values names the first one, which is in their own list', async (t) => {
  const { state, send, did } = await fixture(t)
  state.reserve = { state: 'conflict', id: LINK, run: 'p7' }
  const seen = await send()
  assert.deepEqual([seen.status, seen.body.code], [409, 'record-conflict'])
  assert.equal(seen.body.process_instance_id, 'p7')
  assert.match(seen.body.message, /với nội dung khác/)
  assert.deepEqual(did(), ['register_reserve', 'register_attach'])
  // Its answer was lost, so it is not in that list yet: it is put there before the person is sent to look.
  state.reserve = { state: 'conflict', id: LINK, run: null }
  state.known = [{ id: 'p7', businessKey: LINK, processDefinitionId: 'qt:1:x', variables: [{ name: 'title', value: 'Lần đầu' }] }]
  state.calls = []
  assert.match((await send()).body.message, /“Lần đầu”/)
  assert.deepEqual(did(), ['register_reserve', 'historic-process-instances', 'register_attach'])
  assert.deepEqual(state.calls.at(-1)!.body, { p_id: LINK, p_run: 'p7', p_title: 'Lần đầu' })
  state.known = []
  state.calls = []
  const unknown = await send()
  assert.deepEqual([unknown.status, unknown.body.code], [409, 'record-conflict'])
  assert.equal(Object.hasOwn(unknown.body, 'process_instance_id'), false)
  assert.match(unknown.body.message, /Đợi ít phút/)
  assert.deepEqual(did(), ['register_reserve', 'historic-process-instances'])
  state.reserve = { state: 'conflict', id: LINK, run: 'p7' }
  state.attach = ['gone']
  assert.equal((await send()).body.code, 'record-gone')
})
test('a person at the limit of new rows is refused only while the cases that made them are open', async (t) => {
  const { state, send, did } = await fixture(t)
  state.reserve = { state: 'many', runs: ['p1', 'p2'] }
  const r = await send()
  assert.deepEqual([r.status, r.body.code], [409, 'record-many'])
  assert.match(r.body.message, /chưa xong/)
  assert.deepEqual(did(), ['register_reserve', 'historic-process-instances'])
  assert.deepEqual(state.calls[1].body, { processInstanceIds: ['p1', 'p2'], finished: true, size: 2 })
  state.calls = []
  state.known = [{ id: 'p2', endTime: '2026-12-01T00:00:00Z' }, { id: 'p1', endTime: null }, { id: 'someone-else', endTime: '2026-12-01T00:00:00Z' }]
  state.afterEnded = { state: 'reserved', id: LINK, code: 'ĐT-01', created: true, differences: [] }
  assert.equal((await send()).status, 200)
  assert.deepEqual(did(), ['register_reserve', 'historic-process-instances', 'register_ended', 'register_reserve', 'process-instances', 'register_attach'])
  assert.deepEqual(state.calls[2].body, { p_runs: ['p2'] })
})
test('a process without a register starts exactly as before', async (t) => {
  const { send, did, state } = await fixture(t, xmlOf(object('giaoDien', defaultWorkspace())))
  assert.equal((await send({ requestId: undefined })).status, 200)
  assert.deepEqual(did(), ['process-instances', 'requests'])
  assert.equal(Object.hasOwn(state.calls[0].body, 'businessKey'), false)
})
test('a submission sent again returns its case and starts nothing', async (t) => {
  const { state, send, did } = await fixture(t)
  state.reserve = { state: 'repeat', id: LINK, run: 'p1', code: 'ĐT-01' }
  const r = await send()
  assert.equal(r.status, 200)
  assert.equal(r.body.process_instance_id, 'p1')
  assert.deepEqual(did(), ['register_reserve', 'register_attach'])
})
test('refusals start nothing and say what to do', async (t) => {
  const { state, send, did } = await fixture(t)
  for (const [reason, status, words] of [['missing', 409, /sổ/i], ['not-allowed', 409, /chủ sổ/i], ['retired', 409, /ngừng sử dụng/i],
    ['full', 409, /1\.000/], ['parent', 409, /mã liên kết/i], ['ambiguous', 409, /ĐT-01/], ['invalid', 409, /cấu hình/i]] as const) {
    state.reserve = { state: reason, id: LINK, run: 'p7' }
    const r = await send()
    assert.equal(r.status, status, reason)
    assert.match(r.body.message, words, reason)
    assert.equal(r.body.code, 'record-' + reason)
  }
  state.reserve = { state: 'required', column: 'Tên' }
  assert.match((await send()).body.message, /Tên/)
  assert.ok(did().every((c) => c === 'register_reserve'))
  state.calls = []
  state.book = null
  assert.equal((await send()).body.code, 'record-missing')
  assert.deepEqual(did(), [])
})
test('values the register cannot hold are refused before anything is reserved', async (t) => {
  const { state, send, did } = await fixture(t)
  for (const bad of [{ ma: '' }, { ma: 'x'.repeat(81) }, { ma: 'a\nb' }, { ten: 'x'.repeat(501) }]) assert.equal((await send({ values: { ...values, ...bad } })).status, 400)
  assert.equal((await send({ requestId: 'not-a-uuid' })).status, 400)
  state.book!.fields = [{ name: 'Duyệt', type: 'status', required: true }]
  assert.equal((await send()).body.code, 'record-invalid')
  assert.deepEqual(did(), [])
})
test('a system sender is recognised by its request id, whatever it measured since', async (t) => {
  const { state, app } = await fixture(t)
  const send = (ten: string, sameById?: boolean) => app.startRequest('service', 'lan', 'qt:1:x', { ...values, ten }, app.log, { requestId: REQUEST, sameById })
  await send('31 độ', true)
  await send('33 độ', true)
  await send('33 độ')
  const digests = state.calls.filter((c) => c.path === 'register_reserve').map((c) => c.body.p_digest)
  assert.equal(digests[0], digests[1])
  assert.notEqual(digests[1], digests[2])
})
test('a corrected personal number is another submission, though only its last digits are kept', async (t) => {
  process.env.DINH_DANH_SECRET = 'khoa-thu'
  t.after(() => { delete process.env.DINH_DANH_SECRET })
  const { state, send } = await fixture(t, xmlOf(linked, object('caNhan', { ten: { mode: 'hash' } })))
  for (const ten of ['0912345678', '0912345678', '0919345678']) await send({ values: { ...values, ten } })
  const [a, b, c] = state.calls.filter((x) => x.path === 'register_reserve').map((x) => x.body)
  assert.equal(a.p_digest, b.p_digest)
  assert.notEqual(b.p_digest, c.p_digest)
  assert.deepEqual(b.p_columns, c.p_columns, 'the register sees the last digits only')
})
test('a masked personal value never becomes the code of a row', async (t) => {
  const { send, did } = await fixture(t, xmlOf(linked, object('caNhan', { ma: { mode: 'mask' } })))
  assert.equal((await send()).body.code, 'record-invalid')
  assert.deepEqual(did(), [])
})
test('a start the engine refuses frees the submission', async (t) => {
  const { state, send, did } = await fixture(t)
  state.start = refused(400)
  assert.equal((await send()).status, 502)
  assert.deepEqual(did(), ['register_reserve', 'process-instances', 'register_release'])
})
test('an uncertain start is looked up, never repeated', async (t) => {
  const { state, send, did } = await fixture(t)
  state.start = new TypeError('fetch failed')
  const lost = await send()
  assert.equal(lost.status, 502)
  assert.equal(lost.body.code, 'start-uncertain')
  assert.deepEqual(did(), ['register_reserve', 'process-instances', 'historic-process-instances'])
  // The engine had committed it: the same call finds it.
  state.calls = []
  state.known = [{ id: 'p7', businessKey: LINK, processDefinitionId: 'qt:1:x' }]
  assert.equal((await send()).body.process_instance_id, 'p7')
  assert.deepEqual(did(), ['register_reserve', 'process-instances', 'historic-process-instances', 'register_attach'])
})
test('a pending submission is completed from the engine, waits, or is taken over once it is old', async (t) => {
  const { state, send, did } = await fixture(t)
  state.reserve = { state: 'repeat', id: LINK, run: null, code: 'ĐT-01' }
  const waiting = await send()
  assert.equal(waiting.status, 409)
  assert.equal(waiting.body.code, 'start-pending')
  assert.ok(!did().includes('process-instances'))
  state.known = [{ id: 'p7', businessKey: LINK, processDefinitionId: 'qt:1:x' }]
  assert.equal((await send()).body.process_instance_id, 'p7')
  assert.ok(!did().includes('process-instances'))
  state.known = []
  for (const reason of ['not-allowed', 'retired']) {
    state.takeOver = reason
    assert.equal((await send()).body.code, 'record-' + reason)
    assert.ok(!did().includes('process-instances'))
  }
  state.takeOver = 'retry'
  assert.equal((await send()).body.process_instance_id, 'p1')
  assert.equal(did().filter((c) => c === 'process-instances').length, 1)
})
test('an engine that ignores the filter never counts as "not started"', async (t) => {
  const { state, send, did } = await fixture(t)
  state.reserve = { state: 'repeat', id: LINK, run: null, code: 'ĐT-01' }
  state.known = [{ id: 'other', businessKey: 'someone-else', processDefinitionId: 'qt:1:x' }]
  state.takeOver = 'retry'
  assert.equal((await send()).body.code, 'start-uncertain')
  assert.ok(!did().includes('process-instances'))
  state.reserve = { state: 'reserved', id: LINK, code: 'ĐT-01', created: true, differences: [] }
  state.start = refused(500)
  assert.equal((await send()).body.code, 'start-uncertain')
  assert.ok(!did().includes('register_release'))
})
test('when the lookup itself fails nothing is started', async (t) => {
  const { state, send, did } = await fixture(t)
  state.reserve = { state: 'repeat', id: LINK, run: null, code: 'ĐT-01' }
  state.lookup = refused(503)
  state.takeOver = 'retry'
  assert.equal((await send()).body.code, 'start-uncertain')
  assert.ok(!did().includes('process-instances'))
})
test('a started case whose link was not saved stays recoverable', async (t) => {
  const { state, send, did } = await fixture(t)
  state.attach = [refused(503)]
  assert.equal((await send()).status, 200, 'one lost answer is tried again')
  state.calls = []
  state.attach = [refused(503), refused(503)]
  assert.equal((await send()).body.code, 'start-uncertain')
  assert.ok(!did().includes('register_release'))
})

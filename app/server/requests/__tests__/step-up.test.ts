// SPDX-License-Identifier: Apache-2.0
// Passkey step-up (device spec 4.2.1, 4.3, 4.5, 5.2): the token claims, the 401 before any write, batch, assistant, seal, status route.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions, IdpResponse } from '../../infra/platform.ts'
import { checkStepUp } from '../step-up.ts'
import type { StepUpUser, TaskDetailResponse } from '../types.ts'
import { HttpError } from '../../errors.ts'

const NOW = 1_800_000_000_000
const fresh = (o: Partial<StepUpUser> = {}): StepUpUser => ({ id: 'u-1', acr: 'passkey', authTime: NOW / 1000 - 10, sid: 's1', ...o })
const refused = (e: unknown) => e instanceof HttpError && e.status === 401 && e.code === 'CAN_XAC_THUC_PASSKEY' && e.message === 'Bước này cần xác nhận bằng vân tay / Face ID.'

test('checkStepUp: no acr, pw, stale, missing auth_time and a reused pair are refused; a fresh passkey passes once', () => {
  const used = new Map<string, number>()
  for (const u of [{ acr: null, authTime: NOW / 1000 }, fresh({ acr: 'pw' }), fresh({ authTime: NOW / 1000 - 301 }), fresh({ authTime: null }), {}]) {
    assert.throws(() => checkStepUp(u, { now: NOW, used }), refused)
  }
  assert.equal(used.size, 0)
  checkStepUp(fresh({ authTime: NOW / 1000 - 300 }), { now: NOW, used })
  assert.throws(() => checkStepUp(fresh({ authTime: NOW / 1000 - 300 }), { now: NOW, used }), refused)
  checkStepUp(fresh({ authTime: NOW / 1000 - 5 }), { now: NOW, used }) // a new touch is a new pair
  checkStepUp(fresh({ sid: 's2', authTime: NOW / 1000 - 300 }), { now: NOW, used }) // same time, another session
  checkStepUp(fresh({ id: 'u-2', authTime: NOW / 1000 - 300 }), { now: NOW, used }) // same time and sid, another person
  // the memory forgets after 10 minutes
  checkStepUp(fresh({ authTime: NOW / 1000 + 601 - 10 }), { now: NOW + 601_000, used })
  assert.equal(used.size, 1)
})

const XML = (kinds: string, steps: string) => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="p">
<dataObject id="deviceFields" name="d" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${kinds}</flowable:value></extensionElements></dataObject>
<dataObject id="passkeySteps" name="s" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${steps}</flowable:value></extensionElements></dataObject></process></definitions>`
const KEY = '0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e2f/anh.jpg'
const SIG = '0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e2f/ky.png'

type StepUpState = {
  user: AuthUser
  writes: string[]
  seals: Array<{ noi_dung: { xacThuc?: unknown; thietBi?: Record<string, unknown>; request?: unknown; decider?: unknown } }>
  task: Record<string, unknown>
  xml: string
  vars: Record<string, unknown>
  files: Record<string, string>
  ekg?: AppDeps['ekg']
  idp?: AppDeps['idp']
  evidenceMs?: number
  reads?: number
  getFile?: (k: string) => Promise<Response>
  unreadable?: boolean
  staff?: Array<{ ho_ten: string }>
  completeFails?: number | boolean
  completed?: { variables: Array<{ name: string; value: unknown }> }
  extraProps?: Record<string, unknown>[]
}

async function fixture(t: TestContext, o: Partial<StepUpState> = {}) {
  const state: StepUpState = { user: { id: 'u-tp', username: 'tp', name: 'Trưởng phòng', roles: ['tp'], token: 'u', ...fresh({ authTime: Date.now() / 1000 - 5 }) } as AuthUser, writes: [], seals: [],
    task: { id: 't1', taskDefinitionKey: 'duyet', processInstanceId: 'p1', processDefinitionId: 'qt:1:x', assignee: null, name: 'Duyệt' },
    xml: XML('{&quot;anh&quot;:&quot;photo&quot;,&quot;ky&quot;:&quot;signature&quot;,&quot;vt&quot;:&quot;location&quot;}', '[&quot;duyet&quot;]'),
    vars: { initiator: 'sv', title: 'Đề nghị', anh: JSON.stringify([KEY]), ky: SIG, vt: '{"lat":1,"lng":2}' }, files: { [KEY]: 'AAA', [SIG]: 'BBB' }, ...o }
  const app = await buildApp({ logger: false, bffToken: async () => 's', verifyUser: async () => state.user, ekgSync: { run: async () => ({}), touch() {}, start() {} } as unknown as AppDeps['ekgSync'],
    ekg: state.ekg, idp: state.idp, evidenceMs: state.evidenceMs,
    getFile: async (k) => { state.reads = (state.reads ?? 0) + 1; if (state.getFile) return state.getFile(k); if (state.files[k] === undefined) throw new HttpError(404, 'x'); if (state.unreadable) throw new Error('S3 down'); return new Response(state.files[k]) },
    gw: async <T = unknown>(_t: string, path: string, opts: GwOptions = {}): Promise<T> => {
      if (opts.raw) return state.xml as T
      if (opts.method && opts.method !== 'GET') {
        if (state.completeFails && path === '/workflow/runtime/tasks/t1') {
          const code = typeof state.completeFails === 'number' ? state.completeFails : 500
          throw Object.assign(new Error('x'), { detail: `POST -> ${code} {}` })
        }
        if (path === '/workflow/runtime/tasks/t1') state.completed = opts.body as StepUpState['completed']
        state.writes.push(path); if (path === '/data/rpc/ghi_hop_den') state.seals.push((opts.body as { p: StepUpState['seals'][number] }).p); return null as T
      }
      if (path.includes('/identitylinks')) return [{ type: 'candidate', group: 'tp' }] as T
      if (path.startsWith('/workflow/form/form-data?taskId')) return { processDefinitionId: 'qt:1:x', formProperties: [
        { id: 'decision', name: 'Quyết định', type: 'enum', writable: true, required: true, enumValues: [{ id: 'duyet' }, { id: 'tu-choi' }] }, ...(state.extraProps ?? [])] } as T
      if (path.endsWith('/variables')) return Object.entries(state.vars).map(([name, value]) => ({ name, value })) as T
      if (path === '/workflow/runtime/tasks/t1') return state.task as T
      if (path.startsWith('/workflow/runtime/process-instances/')) return { processDefinitionId: 'qt:1:x' } as T
      if (path.startsWith('/workflow/form/form-data?processDefinitionId')) return { formProperties: [] } as T
      if (path.startsWith('/workflow/query/tasks')) return { data: [] } as T
      if (path === '/data/ns_can_bo?select=ho_ten&ma_cb=eq.tp' && state.staff) return state.staff as T
      throw new Error(`unexpected ${path}`)
    } })
  t.after(() => app.close())
  const post = (url: string, payload: Record<string, unknown>) => app.inject({ method: 'POST', url, headers: { authorization: 'Bearer x' }, payload })
  return { state, post, app }
}
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

test('a passkey step: a password token is refused 401 with the code and nothing is written', async (t) => {
  for (const user of [{ acr: 'pw' }, { acr: null, authTime: null }, { authTime: Date.now() / 1000 - 400 }]) {
    const { state, post } = await fixture(t)
    state.user = { ...state.user, ...user }
    const res = await post('/api/tasks/t1', { values: { decision: 'duyet' } })
    assert.equal(res.statusCode, 401)
    assert.deepEqual(res.json(), { message: 'Bước này cần xác nhận bằng vân tay / Face ID.', code: 'CAN_XAC_THUC_PASSKEY' })
    assert.deepEqual(state.writes, [])
  }
})

test('a passkey step: a fresh token decides once, the seal holds xacThuc and the hashes; the same touch is refused after', async (t) => {
  const { state, post } = await fixture(t)
  const res = await post('/api/tasks/t1', { values: { decision: 'duyet' } })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(state.writes, ['/workflow/runtime/tasks/t1', '/data/rpc/ghi_hop_den'])
  const body = state.seals[0].noi_dung
  assert.deepEqual(body.xacThuc, { acr: 'passkey', authTime: state.user.authTime, sid: 's1' })
  assert.deepEqual(body.thietBi, { anh: { kind: 'photo', sha256: [sha('AAA')] }, ky: { kind: 'signature', sha256: [sha('BBB')] }, vt: { kind: 'location', value: '{"lat":1,"lng":2}' } })
  // the minimal body on a process the graph does not rate (includes decidedAt for late-recovery timestamp fidelity)
  assert.deepEqual(Object.keys(body).sort(), ['decidedAt', 'decider', 'request', 'step', 'thietBi', 'v', 'xacThuc', 'yKien'])
  assert.deepEqual(body.request, { pid: 'p1', key: 'qt', title: 'Đề nghị' })
  state.writes.length = 0
  const again = await post('/api/tasks/t1', { values: { decision: 'duyet' } })
  assert.equal(again.statusCode, 401)
  assert.deepEqual(state.writes, [])
})

test('the seal and the trail take the name of the staff list, never the one in the token', async (t) => {
  // tp called themself the director in Keycloak; the list knows better. Without a record, or when it cannot be read, the login stands.
  for (const [staff, name] of [[[{ ho_ten: 'Hoàng Thu Hà' }], 'Hoàng Thu Hà'], [[], 'tp'], [undefined, 'tp']] as const) {
    const { state, post } = await fixture(t, { staff: staff as StepUpState['staff'] })
    state.user = { ...state.user, name: 'Đỗ Minh Quân', firstName: 'Minh Quân', lastName: 'Đỗ', sid: `ten-${name}-${staff?.length}` }
    const res = await post('/api/tasks/t1', { values: { decision: 'duyet' } })
    assert.equal(res.statusCode, 200, res.body)
    assert.deepEqual(state.seals[0].noi_dung.decider, { username: 'tp', name })
    const trail = JSON.parse(state.completed!.variables.find((v) => v.name === 'approvalTrail')!.value as string)
    assert.deepEqual([trail[0].by, trail[0].byName], ['tp', name])
  }
})

test('an unreadable stored file is recorded as khong-doc-duoc and never blocks the decision', async (t) => {
  const { state, post } = await fixture(t)
  // no device value is submitted, so no head check runs: reading fails only while hashing
  state.unreadable = true
  const res = await post('/api/tasks/t1', { values: { decision: 'duyet' } })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(state.seals[0].noi_dung.thietBi!.anh, { kind: 'photo', loi: 'khong-doc-duoc' })
  assert.deepEqual(state.seals[0].noi_dung.thietBi!.ky, { kind: 'signature', loi: 'khong-doc-duoc' })
})

test('the assistant never decides a passkey step, and a step that is not a passkey step needs none', async (t) => {
  const { state, post } = await fixture(t)
  const res = await post('/api/tasks/t1', { values: { decision: 'duyet' }, troLy: { viec: 'duyet-nhanh', cau: 'x' } })
  assert.equal(res.statusCode, 403)
  assert.match((res.json() as { message: string }).message, /trợ lý không duyệt thay được/)
  assert.deepEqual(state.writes, [])
  const other = await fixture(t, { xml: XML('{}', '[]') })
  other.state.user = { ...other.state.user, acr: 'pw' }
  assert.equal((await other.post('/api/tasks/t1', { values: { decision: 'duyet' } })).statusCode, 200)
  assert.deepEqual(other.state.seals, [])
})

test('an unreadable definition fails the decision rather than reading as no passkey step', async (t) => {
  const { state, post } = await fixture(t, { xml: '<not xml' })
  const res = await post('/api/tasks/t1', { values: { decision: 'duyet' } })
  assert.ok(res.statusCode >= 400)
  assert.deepEqual(state.writes, [])
})

test('batch: the passkey task is refused per item; the task detail says needsPasskey', async (t) => {
  const { state, post, app } = await fixture(t)
  state.vars.aiVerdict = 'hop-le'
  const res = await post('/api/tasks/batch', { ids: ['t1'] })
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.json(), { done: [], skipped: [{ id: 't1', message: 'Bước này cần xác nhận bằng vân tay hoặc khuôn mặt, hãy duyệt từng hồ sơ.' }] })
  assert.deepEqual(state.writes, [])
  const detail = await app.inject({ method: 'GET', url: '/api/tasks/t1', headers: { authorization: 'Bearer x' } })
  assert.equal((detail.json() as TaskDetailResponse).needsPasskey, true)
})

test('GET /api/me/passkey: registered, not registered, and 503 when Keycloak cannot be read', async (t) => {
  const seen: string[] = []
  const mk = (r: unknown) => async <T = unknown>(path: string): Promise<IdpResponse<T>> => { seen.push(path); if (r instanceof Error) throw r; return r as IdpResponse<T> }
  const get = (app: FastifyInstance) => app.inject({ method: 'GET', url: '/api/me/passkey', headers: { authorization: 'Bearer x' } })
  let f = await fixture(t, { idp: mk({ status: 200, body: [{ type: 'password' }, { type: 'webauthn-passwordless' }] }) })
  f.state.user.id = 'u-1'
  assert.deepEqual((await get(f.app)).json(), { registered: true })
  assert.deepEqual(seen, ['/users/u-1/credentials'])
  f = await fixture(t, { idp: mk({ status: 200, body: [{ type: 'password' }, { type: 'webauthn' }] }) })
  assert.deepEqual((await get(f.app)).json(), { registered: false })
  for (const r of [{ status: 502, body: null }, { status: 403, body: {} }, new Error('down')]) {
    f = await fixture(t, { idp: mk(r) })
    const res = await get(f.app)
    assert.equal(res.statusCode, 503)
    assert.equal((res.json() as { message: string }).message, 'Chưa kiểm tra được vân tay hoặc khuôn mặt đã cài đặt, hãy thử lại')
  }
})

test('completeTask reads the instance variables first: an unchanged old location passes; a missing photo file is refused before any write', async (t) => {
  const old = JSON.stringify({ lat: 1, lng: 2, acc: 5, at: '2020-01-01T00:00:00.000Z' })
  const extraProps = [{ id: 'vt', name: 'Vị trí', type: 'string', writable: true }, { id: 'anh', name: 'Ảnh', type: 'string', writable: true }]
  const { state, post } = await fixture(t, { xml: XML('{&quot;vt&quot;:&quot;location&quot;,&quot;anh&quot;:&quot;photo&quot;}', '[]'), extraProps })
  state.vars.vt = old
  const missing = await post('/api/tasks/t1', { values: { decision: 'duyet', anh: ['0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e2f/none.jpg'] } })
  assert.equal(missing.statusCode, 400)
  assert.deepEqual(state.writes, [])
  const ok = await post('/api/tasks/t1', { values: { decision: 'duyet', vt: old } })
  assert.equal(ok.statusCode, 200, ok.body)
  const stale = await post('/api/tasks/t1', { values: { decision: 'duyet', vt: JSON.stringify({ lat: 1, lng: 2, acc: 5, at: '2020-01-02T00:00:00.000Z' }) } })
  assert.equal(stale.statusCode, 400)
})

test('a definite pre-commit Flowable rejection releases the touch; an unconfirmed 500 keeps the touch spent', async (t) => {
  // Definite pre-commit rejection (409 while task is confirmed still open): touch is released and retries cleanly.
  const openConflict = await fixture(t, { completeFails: 409 })
  assert.equal((await openConflict.post('/api/tasks/t1', { values: { decision: 'duyet' } })).statusCode, 409)
  assert.deepEqual(openConflict.state.writes, [])
  openConflict.state.completeFails = false
  assert.equal((await openConflict.post('/api/tasks/t1', { values: { decision: 'duyet' } })).statusCode, 200)

  // Ambiguous 500 during POST complete (Flowable may have committed): reports 502 unconfirmed and keeps the touch spent.
  const unconfirmed = await fixture(t, { completeFails: 500 })
  const r = await unconfirmed.post('/api/tasks/t1', { values: { decision: 'duyet' } })
  assert.equal(r.statusCode, 502)
  assert.equal((r.json() as { code: string }).code, 'TASK_UNCONFIRMED')
  assert.deepEqual(unconfirmed.state.writes, [])
  unconfirmed.state.completeFails = false
  assert.equal((await unconfirmed.post('/api/tasks/t1', { values: { decision: 'duyet' } })).statusCode, 401)
})

test('device files are read only when a seal will be written', async (t) => {
  const none = await fixture(t, { xml: XML('{&quot;anh&quot;:&quot;photo&quot;}', '[]') })
  assert.equal((await none.post('/api/tasks/t1', { values: { decision: 'duyet' } })).statusCode, 200)
  assert.equal(none.state.reads ?? 0, 0)
  assert.deepEqual(none.state.seals, [])
  const sealed = await fixture(t)
  await sealed.post('/api/tasks/t1', { values: { decision: 'duyet' } })
  assert.ok(sealed.state.reads! >= 2)
})

test('evidence reads are bounded: an oversize file or a hanging read is recorded as khong-doc-duoc and the decision goes through', async (t) => {
  const big = await fixture(t, { getFile: async () => new Response('x', { headers: { 'content-length': String(50 * 1024 * 1024) } }) })
  assert.equal((await big.post('/api/tasks/t1', { values: { decision: 'duyet' } })).statusCode, 200)
  assert.deepEqual(big.state.seals[0].noi_dung.thietBi!.anh, { kind: 'photo', loi: 'khong-doc-duoc' })
  const slow = await fixture(t, { evidenceMs: 50, getFile: async () => new Response(new ReadableStream({ start() { /* never ends */ } })) })
  assert.equal((await slow.post('/api/tasks/t1', { values: { decision: 'duyet' } })).statusCode, 200)
  assert.deepEqual(slow.state.seals[0].noi_dung.thietBi!.ky, { kind: 'signature', loi: 'khong-doc-duoc' })
})

test('the task detail marks device fields on its form and a passkey step with needsPasskey', async (t) => {
  const extraProps = [{ id: 'anh', name: 'Ảnh', type: 'string', writable: false }]
  const { state, app } = await fixture(t, { extraProps })
  const get = () => app.inject({ method: 'GET', url: '/api/tasks/t1', headers: { authorization: 'Bearer x' } })
  const ok = (await get()).json() as TaskDetailResponse
  assert.equal(ok.form.find((p) => p.id === 'anh')!.device, 'photo')
  assert.equal(ok.needsPasskey, true)
  assert.equal(state.writes.length, 0)
})

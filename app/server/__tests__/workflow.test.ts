// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import type { HTTPMethods } from 'fastify'
import { buildApp } from '../index.ts'
import type { AppDeps } from '../index.ts'
import type { GwOptions } from '../infra/platform.ts'
import { HttpError } from '../errors.ts'
import { readFileSync } from 'node:fs'
import { SOURCES, ENTERPRISE_SOURCES } from '../../test/support/test-sources.ts'
import { bundleName, pinDecisions } from '../workflow/deploy.ts'
import { readZip } from '../../web/src/features/canvas/model/zip-read.ts'
import { NOT_ADMIN } from '../workflow/ownership.ts'
import { validateBpmn } from '../workflow/validate.ts'
import { ORG_NAME, NATIONAL_HEADER, clearConfigCache } from '../org/config.ts'
import { DEFAULT_TERMS } from '../org/terms.ts'

const BPMN_XML = readFileSync(new URL('../../processes/xac-nhan-sinh-vien.bpmn20.xml', import.meta.url), 'utf8')

const fields = [
  { id: 'docType', name: 'Loại giấy', writable: true, required: true, type: 'enum', enumValues: [{ id: 'xe-buyt', name: 'Đi xe buýt' }] },
  { id: 'title', name: 'Mục đích', writable: true, required: true, type: 'string' },
  { id: 'note', name: 'Ghi chú', writable: true, type: 'string' },
]

type WorkflowOpts = Omit<GwOptions, 'body'> & { body?: Record<string, unknown> }
type WorkflowState = {
  writes: ({ path: string } & WorkflowOpts)[]
  paths: { token: string | null; path: string; body?: Record<string, unknown> }[]
  user: { username: string; name?: string; roles: string[]; token?: string }
  task: { id: string; taskDefinitionKey: string; processInstanceId: string; processDefinitionId?: string; assignee: string | null; name?: string }
  vars: Record<string, unknown>
  logger?: boolean | Record<string, unknown>
  tokenDown?: boolean
  reviewContent?: (input: unknown, deps: { readAttachment: (key: string) => Promise<unknown> }) => Promise<unknown>
  suggestClarification?: (details: unknown, review: unknown, opts: { huong: string }) => Promise<unknown>
  file?: { key: string; body: unknown }
  liveFails?: boolean
  events?: unknown[]
  reissued?: { doc: unknown; values: Record<string, unknown>; who: unknown }
  touchFails?: boolean
  touches?: number
  route?: (path: string, opts: WorkflowOpts) => unknown
  bpmnXml?: string
  tickets?: unknown[]
  noKey?: boolean
  failInsert?: boolean
  requests?: Record<string, unknown>[]
  histories?: Record<string, Record<string, unknown>>
  currentTasks?: Record<string, unknown>[]
  documents?: Record<string, unknown>[]
  publicDocument?: Record<string, unknown>
  failSources?: boolean
  roles?: string[]
  dmnInput?: { decisionKey: string; inputVariables: { name: string; value: unknown }[] }
  dmnReasons?: string[]
  handledQuery?: { variables?: unknown[]; finished?: boolean; [key: string]: unknown }
  handled?: Record<string, unknown>[]
  history?: Record<string, unknown>[]
  variablesByProcess?: Record<string, Record<string, unknown>>
  queryTasks?: Record<string, unknown>[]
  ledger?: Record<string, unknown>[]
  docEvents?: Record<string, unknown>[]
  quotas?: Record<string, unknown>[]
  configWrite?: WorkflowOpts
  failConfig?: boolean
  configRow?: Record<string, unknown>
  revoked?: unknown
  issued?: Record<string, unknown>[]
  deployed?: number
  holders?: Record<string, string[]> // who holds a role in Keycloak
}

async function fixture(t: TestContext, options: Partial<WorkflowState> = {}) {
  const state: WorkflowState = {
    writes: [], paths: [], user: { username: 'sv1', name: 'Nguyễn Văn An', roles: ['sinh-vien'], token: 'user' },
    task: { id: 't1', taskDefinitionKey: 'ctsvReview', processInstanceId: 'p1', assignee: null, name: 'Phòng CTSV duyệt' },
    vars: { initiator: 'sv1', docType: 'xe-buyt', title: 'Đi xe buýt', note: 'Cũ', aiVerdict: 'hop-le', comment: 'Nêu rõ tuyến xe' },
    ...options,
  }
  const app = await buildApp({ logger: state.logger ?? false,
    verifyUser: async (header: string | undefined) => { if (!header) throw new HttpError(401, 'Chưa đăng nhập'); return state.user },
    bffToken: async () => { if (state.tokenDown) throw new Error('keycloak down'); return 'service' },
    reviewContent: state.reviewContent ?? (async () => ({ flag: false, reason: '' })),
    suggestClarification: state.suggestClarification ?? (async () => ({ comment: 'Em bổ sung mục đích cụ thể giúp phòng.' })),
    draftForm: async () => ({ docType: 'xe-buyt', title: 'Đi xe buýt' }),
    idp: async (path: string) => { const people = state.holders?.[path.split('/')[2]!]; return people ? { status: 200, body: people.map((username) => ({ username, enabled: true })) } : { status: 404, body: null } },
    putFile: async (key: string, body: unknown) => { state.file = { key, body } },
    getFile: async () => new Response('%PDF-test', { headers: { 'Content-Type': 'application/pdf', 'x-amz-meta-owner': 'sv1' } }),
    live: { publish: (e: unknown) => { if (state.liveFails) throw new Error('boom'); (state.events ??= []).push(e) } },
    reissue: async (doc: unknown, values: Record<string, unknown>, who: unknown) => { state.reissued = { doc, values, who }; return 'new-id' },
    reissueFields: async () => ({ note: '', fields: [{ id: 'title', name: 'Nội dung', type: 'string', value: 'Cũ' }] }),
    ekgSync: { run: async () => ({}), touch: () => { if (state.touchFails) throw new Error('boom'); state.touches = (state.touches ?? 0) + 1 }, start() {} },
    gw: async (token: string | null, path: string, opts: WorkflowOpts = {}) => {
      state.paths.push({ token, path, body: opts.body })
      if (state.route) {
        const routed = await state.route(path, opts)
        if (routed !== undefined) return routed
      }
      if (opts.raw) return state.bpmnXml ?? BPMN_XML
      if (opts.method && opts.method !== 'GET') state.writes.push({ path, ...opts })
      if (path.startsWith('/data/hop_den?')) return []
      if (path.startsWith('/data/phieu_du_lieu?ho_so=')) return state.tickets ?? []
      if (path.includes('/identitylinks')) return [{ type: 'candidate', group: path.includes('process-definitions') ? 'sinh-vien' : 'ctsv' }]
      if (path.startsWith('/workflow/repository/process-definitions?key=')) return { total: 0, data: [] }
      if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 1, data: [{ id: 'xac-nhan-sinh-vien:2:1', key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên' }] }
      if (path.startsWith('/workflow/repository/process-definitions/')) return { id: 'xac-nhan-sinh-vien:2:1', key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên' }
      if (path.startsWith('/workflow/form/form-data?processDefinitionId')) return { formProperties: fields }
      if (path.startsWith('/workflow/form/form-data?taskId')) return { formProperties: state.task.taskDefinitionKey === 'supplement' ? fields : [
        { id: 'decision', name: 'Quyết định', type: 'enum', writable: true, required: true, enumValues: [{ id: 'duyet' }, { id: 'bo-sung' }, { id: 'tu-choi' }] },
        { id: 'comment', name: 'Ý kiến', type: 'string', writable: true },
      ] }
      if (path.endsWith('/variables')) return Object.entries(state.vars).map(([name, value]) => ({ name, value }))
      if (path === '/workflow/runtime/tasks/t1') {
        if (!opts.method) return state.task
        state.vars = { ...state.vars, ...Object.fromEntries((opts.body!.variables as { name: string; value: unknown }[]).map((v) => [v.name, v.value])) }
        state.task = (opts.body!.variables as { name: string; value: unknown }[]).some((v) => v.name === 'decision' && v.value === 'bo-sung')
          ? { ...state.task, taskDefinitionKey: 'supplement', assignee: 'sv1', name: 'Bổ sung thông tin' }
          : { ...state.task, taskDefinitionKey: 'ctsvReview', assignee: null, name: 'Phòng CTSV duyệt' }
        return null
      }
      if (path === '/workflow/runtime/process-instances/p1') return { processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionName: 'Giấy xác nhận sinh viên' }
      if (path === '/workflow/runtime/process-instances' && opts.method === 'POST') return state.noKey ? { id: 'p1' } : { id: 'p1', processDefinitionKey: 'xac-nhan-sinh-vien' }
      if (path === '/data/requests') {
        if (state.failInsert) throw new Error('database down')
        return [{ id: 1, ...opts.body }]
      }
      if (path.startsWith('/data/requests?')) return state.requests ?? []
      if (path === '/data/ns_can_bo?select=ho_ten&ma_cb=eq.officer') return [{ ho_ten: 'Trần Thị Bình' }]
      if (path.startsWith('/workflow/history/historic-process-instances/')) return state.histories?.[path.split('/').at(-1)!] ?? { processDefinitionName: 'Giấy xác nhận sinh viên' }
      if (path.startsWith('/workflow/runtime/tasks?')) return { data: state.currentTasks ?? [state.task] }
      if (path.startsWith('/data/document_list?')) return state.documents ?? []
      if (path === '/data/rpc/verify_document') return state.publicDocument ?? { status: 'khong-ton-tai' }
      if (path === '/data/nguon_du_lieu') {
        if (state.failSources) throw new Error('registry down')
        return Object.values(SOURCES)
      }
      if (path === '/data/vai_tro?select=ma,ten,phong_ban&order=ma') return [{ ma: 'ctsv', ten: 'Phòng Công tác sinh viên', phong_ban: 'Phòng CTSV' }]
      if (path === '/data/vai_tro?select=ma,ten') return [{ ma: 'ctsv', ten: 'Phòng Công tác sinh viên' }]
      if (path === '/data/vai_tro?select=ma') return (state.roles ?? ['ctsv']).map((ma) => ({ ma }))
      if (path.startsWith('/data/han_muc_giay?')) return [{ student_id: 'sv1', so_giay_vay_von: 0, so_giay_nvqs: 0 }]
      if (path === '/workflow-dmn/dmn-rule/execute') { state.dmnInput = opts.body as WorkflowState['dmnInput']; return { resultVariables: (state.dmnReasons ?? []).map((r) => [{ name: 'reason', value: r }]) } }
      if (path === '/workflow/query/historic-process-instances') { if ((opts.body as { variables?: unknown }).variables) state.handledQuery = opts.body as WorkflowState['handledQuery']; return { data: state.handled ?? [] } }
      if (path === '/workflow/query/historic-task-instances') return { data: [] }
      if (path.startsWith('/data/students?')) return [{ student_id: 'sv1', status: 'dang-hoc' }]
      if (path.startsWith('/workflow/history/historic-process-instances?')) return { total: state.history?.length ?? 0, data: state.history ?? [] }
      if (path.startsWith('/workflow/history/historic-variable-instances?')) {
        const id = new URLSearchParams(path.split('?')[1]).get('processInstanceId')!
        return { data: Object.entries(state.variablesByProcess?.[id] ?? state.vars).map(([name, value]) => ({ variable: { name, value } })) }
      }
      // Tasks made at the same moment have no order of their own: the real engine may answer the next page differently.
      if (path === '/workflow/query/tasks') return { data: (opts.body!.start ? (state.queryTasks ?? []).toReversed() : state.queryTasks ?? []).slice((opts.body!.start as number) ?? 0, ((opts.body!.start as number) ?? 0) + ((opts.body!.size as number) ?? Infinity)) }
      if (path.startsWith('/data/documents?')) return state.ledger ?? []
      if (path.startsWith('/data/document_events?')) return state.docEvents ?? []
      if (path === '/data/dinh_muc_con_lai') return state.quotas ?? []
      if (path === '/data/cau_hinh?on_conflict=id') { state.configWrite = opts; return [opts.body] }
      if (path.startsWith('/data/cau_hinh?')) {
        if (state.failConfig || !token) throw new Error('settings down')
        return state.configRow ? [state.configRow] : []
      }
      throw new Error(`Unexpected gateway request: ${path}`)
    },
  } as unknown as AppDeps)
  t.after(() => app.close())
  const call = (url: string, payload?: Record<string, unknown>, method: HTTPMethods = 'POST') => app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...(payload === undefined ? {} : { payload }) })
  return { app, state, call }
}

test('preflight looks up data and runs the DMN as the caller, only once the required fields are there', async (t) => {
  const { state, call } = await fixture(t)
  const partial = await call('/api/agent/preflight', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', initiator: 'sv2' } })
  assert.equal(partial.statusCode, 200, partial.body)
  assert.deepEqual(partial.json().missing, [{ id: 'title', name: 'Mục đích' }])
  assert.equal(partial.json().rule, null)
  assert.equal(state.dmnInput, undefined)
  const full = await call('/api/agent/preflight', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'Đi học', initiator: 'sv2' } })
  assert.equal(full.statusCode, 200, full.body)
  assert.equal(state.dmnInput!.decisionKey, 'xacNhanSinhVien_dieuKien')
  const sent = Object.fromEntries(state.dmnInput!.inputVariables.map((v) => [v.name, v.value]))
  assert.equal(sent.initiator, 'sv1')
  assert.equal(sent.sv_found, true)
  assert.equal(sent.hm_so_giay_vay_von, 0)
  assert.equal(state.writes.some((w) => w.path === '/workflow/runtime/process-instances'), false)
  assert.equal((await call('/api/agent/preflight', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'fake' } })).statusCode, 400)
})

test('preflight without a model says the result of the rules first, and names the process that adds a missing supplier only to whoever can open it', async (t) => {
  const supplier = { id: 'dang-ky-nha-cung-cap:1:1', key: 'dang-ky-nha-cung-cap', name: 'Đăng ký nhà cung cấp mới' }
  const own = { id: 'xac-nhan-sinh-vien:2:1', key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên' }
  let known = false
  let deployed = true
  let opener = 'sinh-vien'
  const { call } = await fixture(t, {
    bpmnXml: BPMN_XML.replace('students:student_id=initiator', 'students:student_id=initiator</flowable:value></extensionElements></dataObject><dataObject id="lookup_3_ncc" name="lookup_3_ncc" itemSubjectRef="xsd:string"><extensionElements><flowable:value>mh_ncc_mst:mst=title'),
    reviewContent: async () => { throw new Error('no model') },
    dmnReasons: ['Nhà cung cấp chưa có trong danh sách'],
    route: (path) => {
      if (path === '/data/nguon_du_lieu') return [...Object.values(SOURCES), ENTERPRISE_SOURCES.mh_ncc_mst]
      if (path.startsWith('/data/mh_ncc_mst?')) return known ? [{ mst: 'x', ma_ncc: 'NCC-01', ten: 'A' }] : []
      if (path === '/data/rpc/mh_ncc_mst_loi') return null
      if (path === '/workflow/repository/process-definitions?latest=true&size=1000&sort=name') return { total: 2, data: deployed ? [own, supplier] : [own] }
      if (path.startsWith('/workflow/repository/process-definitions/dang-ky') && path.endsWith('/identitylinks')) return [{ type: 'candidate', group: opener }]
    },
  })
  const ask = async () => (await call('/api/agent/preflight', { processId: own.id, values: { docType: 'xe-buyt', title: '0310999888' } })).json()
  const first = await ask()
  assert.deepEqual([first.verdict, first.by, first.rule.ok], ['khong-du-dieu-kien', 'luat', false])
  assert.match(first.review, /Nhà cung cấp chưa có trong danh sách/)
  assert.doesNotMatch(JSON.stringify(first), /\bAI\b/)
  const named = (r: { nextSteps: string[] }) => r.nextSteps.some((s) => s.includes('Đăng ký nhà cung cấp mới'))
  assert.equal(named(first), true)
  opener = 'khac'
  assert.equal(named(await ask()), false, 'not theirs to open')
  opener = 'sinh-vien'
  deployed = false
  assert.equal(named(await ask()), false, 'not installed here')
  deployed = true
  known = true
  assert.equal(named(await ask()), false, 'the supplier is there')
})

test('preflight respects start permissions and new routes require authentication', async (t) => {
  const { state, app, call } = await fixture(t)
  state.user = { username: 'officer', roles: ['ctsv'] }
  assert.equal((await call('/api/agent/preflight', { processId: 'xac-nhan-sinh-vien:2:1', values: {} })).statusCode, 403)
  assert.equal((await app.inject({ method: 'GET', url: '/api/insights/processes' })).statusCode, 401)
})

test('a refusal needs a reason the sender can read, unless the form has no place for one', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'], token: 'user' } as WorkflowState['user'] })
  for (const values of [{ decision: 'tu-choi' }, { decision: 'tu-choi', comment: '  ' }]) {
    const res = await call('/api/tasks/t1', { values })
    assert.deepEqual([res.statusCode, res.json().message], [400, 'Hãy nêu lý do từ chối để người gửi được biết'])
  }
  assert.deepEqual(state.writes, [])
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'tu-choi', comment: 'Hết hạn mức' } })).statusCode, 200)
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'duyet' } })).statusCode, 200, 'an approval needs none')
  state.route = (path) => (path.startsWith('/workflow/form/form-data?taskId') ? { formProperties: [{ id: 'decision', name: 'Quyết định', type: 'enum', writable: true, required: true, enumValues: [{ id: 'duyet' }, { id: 'tu-choi' }] }] } : undefined)
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'tu-choi' } })).statusCode, 200)
})

test('staff requests supplement with a question; only owner edits original fields and sees changes', async (t) => {
  const { state, call } = await fixture(t)
  state.user = { username: 'officer', roles: ['ctsv'] }
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'bo-sung', comment: ' ' } })).statusCode, 400)
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'bo-sung', comment: 'Nêu rõ tuyến xe' } })).statusCode, 200)
  state.user = { username: 'sv2', roles: ['sinh-vien'] }
  assert.equal((await call('/api/tasks/t1', { values: { title: 'Hack', docType: 'xe-buyt' } })).statusCode, 403)
  state.user = { username: 'sv1', roles: ['sinh-vien'] }
  const values = { title: 'Đi xe buýt tuyến 19', docType: 'xe-buyt' }
  const injected = await call('/api/tasks/t1', { values: { ...values, initiator: 'sv2', aiVerdict: 'hop-le' } })
  assert.equal(injected.statusCode, 400)
  assert.equal(state.vars.title, 'Đi xe buýt')
  const res = await call('/api/tasks/t1', { values })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(state.vars.initiator, 'sv1')
  assert.equal(state.vars.aiVerdict, '')
  assert.equal(state.vars.note, '')
  assert.equal(JSON.parse(state.vars.revisionHistory as string)[0].changes[0].after, 'Đi xe buýt tuyến 19')
  state.user = { username: 'officer', roles: ['ctsv'] }
  const detail = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(detail.statusCode, 200, detail.body)
  assert.equal(detail.json().changes[0].before, 'Đi xe buýt')
})

test('student supplement tasks cannot be bulk-approved even with old hop-le verdict', async (t) => {
  const { call } = await fixture(t, { task: { id: 't1', taskDefinitionKey: 'supplement', processInstanceId: 'p1', assignee: 'sv1' } })
  const res = await call('/api/tasks/batch', { ids: ['t1'] })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().done, [])
  assert.equal(res.json().skipped.length, 1)
})

test('the requester never gets the AI label: not on their supplement step, not in their request list', async (t) => {
  const { state, call } = await fixture(t, { task: { id: 't1', taskDefinitionKey: 'supplement', processInstanceId: 'p1', assignee: 'sv1' } })
  state.user = { username: 'sv1', roles: ['sinh-vien'] }
  const detail = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(detail.statusCode, 200, detail.body)
  assert.equal(detail.json().ai, null)
  state.requests = [{ id: 1, process_instance_id: 'p1', title: 'T', process_key: 'xac-nhan-sinh-vien' }]
  const list = await call('/api/requests', undefined, 'GET')
  assert.equal(list.statusCode, 200, list.body)
  assert.ok(list.json().length > 0)
  for (const r of list.json()) assert.ok(!('aiVerdict' in r) && !('aiReview' in r))
})

test('preflight model outage stays unavailable and keeps deterministic rule results', async (t) => {
  const { call } = await fixture(t, { reviewContent: async () => { throw new Error('model down') } })
  const res = await call('/api/agent/preflight', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'Đi xe buýt' } })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().verdict, 'khong-kha-dung')
  assert.equal(res.json().rule.ok, true)
  assert.equal(res.json().ai, null)
})

test('the check that is part of sending runs the rules and waits for no model', async (t) => {
  const { state, call } = await fixture(t, { reviewContent: async () => assert.fail('no model for the sender') })
  const res = await call('/api/agent/preflight', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'Đi xe buýt' }, rulesOnly: true })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().rule.ok, true)
  assert.equal(state.dmnInput!.decisionKey, 'xacNhanSinhVien_dieuKien')
})

test('a sender asks for more of their own requests, within a limit', async (t) => {
  const { state, call } = await fixture(t)
  await call('/api/requests', undefined, 'GET')
  await call('/api/requests?limit=150', undefined, 'GET')
  assert.deepEqual(state.paths.filter((p) => p.path.startsWith('/data/requests?')).map((p) => p.path.match(/limit=(\d+)/)![1]), ['50', '150'])
  for (const limit of ['0', '501', '-1', '1&limit=2', '50;drop']) assert.equal((await call('/api/requests?limit=' + limit, undefined, 'GET')).statusCode, 400, limit)
})

test('the answer of a sender goes with their supplement only, and the reviewer reads it', async (t) => {
  const { state, call } = await fixture(t, { task: { id: 't1', taskDefinitionKey: 'supplement', processInstanceId: 'p1', assignee: 'sv1' } })
  const values = { docType: 'xe-buyt', title: 'Đi xe buýt' }
  for (const reply of [5, 'x'.repeat(2001)]) assert.equal((await call('/api/tasks/t1', { values, reply })).statusCode, 400)
  const res = await call('/api/tasks/t1', { values, reply: '  Em đã nộp bản giấy  ' })
  assert.equal(res.statusCode, 200, res.body)
  const written = (state.writes.at(-1)!.body!.variables as { name: string; value: string }[]).find((v) => v.name === 'revisionHistory')!.value
  assert.equal(JSON.parse(written).at(-1).reply, 'Em đã nộp bản giấy')
  const review = await fixture(t, { user: { username: 'officer', roles: ['ctsv'], token: 'user' } as WorkflowState['user'] })
  assert.equal((await review.call('/api/tasks/t1', { values: { decision: 'duyet' }, reply: 'x' })).statusCode, 400)
  assert.deepEqual(review.state.writes, [])
})

test('the page of a request says what goes wrong beside its state', async (t) => {
  const { state, call } = await fixture(t)
  assert.equal((await call('/api/requests/p1/timeline', undefined, 'GET')).json().guidance.problem, undefined)
  state.vars = { ...state.vars, issueError: 'Hết số' }
  assert.deepEqual([(await call('/api/requests/p1/timeline', undefined, 'GET')).json().guidance].map((g: { problem?: boolean; summary: string }) => [g.problem, /Chưa cấp được văn bản/.test(g.summary)]), [[true, true]])
})

test('clarification drafts require staff task access and never complete a task', async (t) => {
  const { state, call } = await fixture(t)
  assert.equal((await call('/api/tasks/t1/clarification', {})).statusCode, 403)
  state.user = { username: 'officer', roles: ['ctsv'] }
  const res = await call('/api/tasks/t1/clarification', {})
  assert.equal(res.statusCode, 200, res.body)
  assert.match(res.json().comment, /bổ sung/)
  assert.equal(state.writes.some((w) => w.path === '/workflow/runtime/tasks/t1'), false)
})

test('a clarification draft follows the reviewer direction; an over-long direction is refused', async (t) => {
  const seen: string[] = []
  const { state, call } = await fixture(t, { suggestClarification: async (details, review, opts) => (seen.push(opts.huong), { comment: 'Đề nghị bổ sung báo giá.' }) })
  state.user = { username: 'officer', roles: ['ctsv'] }
  assert.equal((await call('/api/tasks/t1/clarification', { huong: '  thiếu báo giá  ' })).statusCode, 200)
  assert.equal((await call('/api/tasks/t1/clarification', {})).statusCode, 200)
  assert.deepEqual(seen, ['thiếu báo giá', ''])
  for (const huong of ['x'.repeat(301), 42, ['a']]) assert.equal((await call('/api/tasks/t1/clarification', { huong })).statusCode, 400)
})

test('request list drops a forged process link and guides the original owner to supplement', async (t) => {
  const { call } = await fixture(t, {
    requests: [{ id: 1, process_instance_id: 'p1', title: 'Cũ' }, { id: 2, process_instance_id: 'p2', title: 'Giả mạo' }],
    variablesByProcess: { p1: { initiator: 'sv1', title: 'Mới', comment: 'Nêu rõ mục đích' }, p2: { initiator: 'sv2', title: 'Bí mật' } },
    currentTasks: [{ id: 't1', taskDefinitionKey: 'supplement', assignee: 'sv1', name: 'Bổ sung thông tin' }],
  })
  const res = await call('/api/requests', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().length, 1)
  assert.equal(res.json()[0].title, 'Mới')
  assert.equal(res.json()[0].taskId, 't1')
  assert.equal(res.json()[0].guidance.nextAction, 'supplement')
  assert.equal(res.body.includes('Bí mật'), false)
})

test('completed requests guide to issued documents and rejected requests to officer comments', async (t) => {
  const { call } = await fixture(t, {
    requests: [{ id: 1, process_instance_id: 'p1' }, { id: 2, process_instance_id: 'p2' }],
    histories: { p1: { endTime: '2026-10-26', endActivityId: 'end-approved' }, p2: { endTime: '2026-10-26', endActivityId: 'end-rejected' } },
    variablesByProcess: { p1: { initiator: 'sv1', title: 'Đã cấp', documentId: 'doc1' }, p2: { initiator: 'sv1', title: 'Từ chối', comment: 'Cần liên hệ CTSV' } },
  })
  const res = await call('/api/requests', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json()[0].guidance.nextAction, 'documents')
  assert.equal(res.json()[1].guidance.nextAction, 'contact')
  assert.equal(res.json()[1].comment, 'Cần liên hệ CTSV')
})

test('catalog hides disallowed processes and draft keeps its existing response contract', async (t) => {
  const { state, call } = await fixture(t)
  assert.equal((await call('/api/processes', undefined, 'GET')).json().length, 1)
  const draft = await call('/api/agent/draft', { processId: 'xac-nhan-sinh-vien:2:1', text: 'Em cần đi xe buýt' })
  assert.deepEqual(draft.json(), { docType: 'xe-buyt', title: 'Đi xe buýt' })
  assert.equal((await call('/api/agent/draft', { processId: 'xac-nhan-sinh-vien:2:1', text: '' })).statusCode, 400)
  state.user = { username: 'officer', roles: ['ctsv'] }
  assert.deepEqual((await call('/api/processes', undefined, 'GET')).json(), [])
})

test('request creation ignores injected initiator and rejects an incomplete form', async (t) => {
  const { state, call } = await fixture(t)
  const created = await call('/api/requests', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'Đi xe buýt', initiator: 'sv2' } })
  assert.equal(created.statusCode, 200, created.body)
  const variables = state.writes.find((w) => w.path === '/workflow/runtime/process-instances')!.body!.variables as { name: string; value: unknown }[]
  assert.equal(variables.find((v) => v.name === 'initiator')!.value, 'sv1')
  assert.equal((await call('/api/requests', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt' } })).statusCode, 400)
})

test('only the BFF writes the request row: through the service token, naming the signed-in user', async (t) => {
  const { state, call } = await fixture(t)
  const created = await call('/api/requests', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'Đi xe buýt', owner: 'sv2' } })
  assert.equal(created.statusCode, 200, created.body)
  const insert = state.paths.find((p) => p.path === '/data/requests')
  assert.equal(insert!.token, 'service')
  assert.deepEqual(insert!.body, { owner: 'sv1', process_instance_id: 'p1', process_key: 'xac-nhan-sinh-vien', title: 'Đi xe buýt' })
  assert.deepEqual(created.json(), { id: 1, ...insert!.body })
  assert.equal(state.touches, 1, 'the graph learns of the new request')
  assert.deepEqual(state.events, [{ loai: 'gui', quyTrinh: 'xac-nhan-sinh-vien' }], 'the live screen sees the start and nothing else')
})

test('a request whose row cannot be written is undone; reading the list keeps the user\'s own token', async (t) => {
  const { state, call } = await fixture(t, { failInsert: true })
  const failed = await call('/api/requests', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'Đi xe buýt' } })
  assert.equal(failed.statusCode, 500)
  assert.ok(state.writes.some((w) => w.path === '/workflow/runtime/process-instances/p1?deleteReason=loi' && w.method === 'DELETE'))
  await call('/api/requests', undefined, 'GET')
  assert.equal(state.paths.findLast((p) => p.path.startsWith('/data/requests?'))!.token, 'user')
})

const dataObject = (id: string) => new RegExp(`<dataObject id="${id}"[^]*?</dataObject>`)
const REVIEW_DRAFT = { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'Đi xe buýt' } }

test('criteria without a rule still get the AI before submitting, with no DMN call', async (t) => {
  let reviews = 0
  const { state, call } = await fixture(t, { bpmnXml: BPMN_XML.replace(dataObject('screeningRule'), ''),
    reviewContent: async () => { reviews++; return { flag: true, reason: 'Nhóm 1: khác loại giấy' } } })
  const res = await call('/api/agent/preflight', REVIEW_DRAFT)
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(reviews, 1)
  assert.equal(state.dmnInput, undefined)
  assert.equal(res.json().rule, null, 'no rule ran, so none is said to have passed')
  assert.deepEqual([res.json().verdict, res.json().by], ['can-luu-y', 'ai'])
  const partial = await call('/api/agent/preflight', { ...REVIEW_DRAFT, values: { docType: 'xe-buyt' } })
  assert.equal(partial.json().review, 'Điền đủ các mục bắt buộc để kiểm tra điều kiện.')
  assert.equal(reviews, 1, 'an incomplete draft is not reviewed')
})

test('preflight reads only the caller\'s own attachment for the AI: another person\'s reads as missing', async (t) => {
  const read: unknown[] = []
  const { call } = await fixture(t, { user: { username: 'sv2', name: 'B', roles: ['sinh-vien'], token: 'user' },
    bpmnXml: BPMN_XML.replace(dataObject('screeningRule'), ''),
    reviewContent: async (_c, deps) => { read.push(await deps.readAttachment('6f9619ff-8b86-4d01-b42d-00cf4fc964ff/bao-gia.pdf')); return { flag: false, reason: '' } } })
  assert.equal((await call('/api/agent/preflight', REVIEW_DRAFT)).statusCode, 200)
  assert.deepEqual(read, [{ unreadable: 'không tìm thấy tệp' }]) // the fixture's file belongs to sv1
})

test('a process with neither a rule nor criteria keeps its message', async (t) => {
  const bpmnXml = BPMN_XML.replace(dataObject('screeningRule'), '').replace(dataObject('screeningCriteria'), '')
  const { state, call } = await fixture(t, { bpmnXml, reviewContent: async () => assert.fail('no review') })
  const res = await call('/api/agent/preflight', REVIEW_DRAFT)
  assert.equal(res.json().review, 'Chưa có bước kiểm tra trước cho quy trình này.')
  assert.equal(res.json().verdict, 'khong-kha-dung')
  assert.equal(state.dmnInput, undefined)
})

test('only the sender reads in the list what they are asked at their supplement, and never why the rules failed', async (t) => {
  const vars = { title: 'Đi xe buýt', initiator: 'sv1', comment: ' Bạn ghi rõ phường ', ruleOk: false, ruleReasons: 'Hết lượt' }
  const row = async (task: object, user: WorkflowState['user']) => (await (await fixture(t, { user, queryTasks: [{ id: 't1', name: 'Bước', processDefinitionId: 'xac-nhan-sinh-vien:1:7', variables: Object.entries(vars).map(([name, value]) => ({ name, value })), ...task }] })).call('/api/tasks', undefined, 'GET')).json()[0]
  const mine = await row({ taskDefinitionKey: 'supplement', assignee: 'sv1' }, { username: 'sv1', roles: ['sinh-vien'] })
  assert.deepEqual([mine.question, mine.ruleWhy], ['Bạn ghi rõ phường', null])
  const review = await row({ taskDefinitionKey: 'ctsvReview' }, { username: 'officer', roles: ['ctsv'] })
  assert.deepEqual([review.question, review.ruleWhy], [null, 'Hết lượt'])
})

test('a definition still carrying the old flag answers unavailable before submitting, as the worker does', async (t) => {
  const old = '<dataObject id="aiNoteReview" name="aiNoteReview" itemSubjectRef="xsd:string"><extensionElements><flowable:value>true</flowable:value></extensionElements></dataObject>'
  const { call } = await fixture(t, { bpmnXml: BPMN_XML.replace(dataObject('screeningCriteria'), old), reviewContent: async () => assert.fail('no review') })
  const res = await call('/api/agent/preflight', REVIEW_DRAFT)
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().ai, null)
  assert.equal(res.json().verdict, 'khong-kha-dung')
  assert.deepEqual(res.json().rule, { ok: true, reasons: [] })
})

test('task lists return distinct tasks with supplement identity and current form values', async (t) => {
  const { call } = await fixture(t, {
    task: { id: 't1', taskDefinitionKey: 'supplement', processInstanceId: 'p1', assignee: 'sv1' },
    queryTasks: [{ id: 't1', taskDefinitionKey: 'supplement', name: 'Bổ sung', variables: [{ name: 'title', value: 'Đi xe buýt' }, { name: 'initiator', value: 'sv1' }] }],
  })
  const tasks = await call('/api/tasks', undefined, 'GET')
  assert.equal(tasks.statusCode, 200, tasks.body)
  assert.equal(tasks.json().length, 1)
  assert.equal(tasks.json()[0].taskDefinitionKey, 'supplement')
  const detail = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(detail.statusCode, 200, detail.body)
  assert.equal(detail.json().form.find((f: { id: string }) => f.id === 'title').value, 'Đi xe buýt')
})

test('batch approves only screened staff reviews and skips unreviewed tasks', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  const approved = await call('/api/tasks/batch', { ids: ['t1', 't1'] })
  assert.equal(approved.statusCode, 200, approved.body)
  assert.deepEqual(approved.json().done, ['t1'])
  assert.equal(state.writes.filter((w) => w.path === '/workflow/runtime/tasks/t1').length, 1)
  state.vars = { ...state.vars, aiVerdict: 'khong-kha-dung' }
  const skipped = await call('/api/tasks/batch', { ids: ['t1'] })
  assert.equal(skipped.json().done.length, 0)
  assert.equal(skipped.json().skipped.length, 1)
  assert.match(skipped.json().skipped[0].message, /chưa được đọc trước/)
  state.vars = { ...state.vars, aiVerdict: 'can-luu-y' }
  assert.match((await call('/api/tasks/batch', { ids: ['t1'] })).json().skipped[0].message, /chưa đạt kiểm tra tự động/)
})

test('a decision tells the live screen the process, step and outcome only; a plain step has no outcome', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  state.task.processDefinitionId = 'xac-nhan-sinh-vien:2:1'
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'bo-sung', comment: 'Nêu rõ tuyến xe' } })).statusCode, 200)
  assert.deepEqual(state.events, [{ loai: 'quyet-dinh', quyTrinh: 'xac-nhan-sinh-vien', buoc: 'ctsvReview', ketQua: 'bo-sung' }])
})

test('a system process publishes nothing to the live screen', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  state.task.processDefinitionId = 'xac-nhan-lien-thong:1:1'
  await call('/api/tasks/t1', { values: { decision: 'duyet', comment: 'Ok' } })
  assert.equal(state.events, undefined)
})

test('a review records who approved, for which group, in the trail and the approvers list', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'duyet', comment: 'Ok' } })).statusCode, 200)
  assert.equal(state.vars.lastApprover, 'officer')
  assert.equal(state.vars.lastApproverGroup, 'ctsv')
  assert.equal(state.vars.approvers, ',officer,')
  assert.deepEqual(JSON.parse(state.vars.approvalTrail as string).map((x: { step: string; by: string; group: string; decision: string }) => [x.step, x.by, x.group, x.decision]), [['Phòng CTSV duyệt', 'officer', 'ctsv', 'duyet']])
})

const handedTo = (state: WorkflowState) => {
  state.route = (path) => { if (path.endsWith('/identitylinks') && path.includes('/runtime/tasks/')) return [{ type: 'candidate', group: 'tp-kho' }, { type: 'candidate', user: 'nv.kho2' }] }
}

test('a person a task was handed to decides it with the authority of the first group; nobody else can', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'nv.kho2', roles: [] } })
  handedTo(state)
  assert.equal((await call('/api/tasks/t1', undefined, 'GET')).statusCode, 200)
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'duyet', comment: 'Ok' } })).statusCode, 200)
  assert.equal(state.vars.lastApproverGroup, 'tp-kho')
  state.user = { username: 'nv.khac', roles: [] }
  assert.equal((await call('/api/tasks/t1', undefined, 'GET')).statusCode, 403)
})

test('the inbox also asks for tasks handed to the user', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'nv.kho2', roles: [] } })
  await call('/api/tasks', undefined, 'GET')
  assert.ok(state.paths.some((p) => p.path === '/workflow/query/tasks' && p.body!.candidateUser === 'nv.kho2'))
})

test('handled list asks Flowable for the processes this user approved', async (t) => {
  const { state, call } = await fixture(t, {
    user: { username: 'tp.hcth', roles: ['tp-hcth'] },
    handled: [{ id: 'p1', processDefinitionName: 'Duyệt tờ trình', variables: [{ name: 'title', value: 'Máy chiếu' }, { name: 'lyDoChuyenCap', value: 'Vượt phần ngân sách còn lại của đơn vị' }, { name: 'approvers', value: ',tp.hcth,' }] }],
    currentTasks: [{ id: 't9', name: 'Ban Giám đốc duyệt' }],
  })
  const res = await call('/api/handled', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(state.handledQuery!.variables, [{ name: 'approvers', value: '%,tp.hcth,%', operation: 'like', type: 'string' }])
  assert.equal(state.handledQuery!.finished, undefined, 'the finished ones too')
  assert.deepEqual(res.json().rows[0], { processInstanceId: 'p1', process: 'Duyệt tờ trình', title: 'Máy chiếu', initiatorName: null, amount: null, decision: null, decidedAt: null, waitingFor: 'Ban Giám đốc duyệt', holder: null, withSender: false, ahead: [], ending: null, endedAt: null,
    escalation: 'Vượt phần ngân sách còn lại của đơn vị', issueError: null, paper: null, href: null })
})

test('the error of a failed issuing goes once the case was decided again: from the case, and from the list while the system works or has ended', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  state.vars = { ...state.vars, issueError: 'Đơn vị chưa có định mức', approvalTrail: JSON.stringify([{ step: 'Phòng CTSV duyệt', by: 'officer', at: '2026-12-24T09:10:00.000Z', decision: 'duyet' }]) }
  const back = (await call('/api/tasks/t1', undefined, 'GET')).json()
  assert.deepEqual([back.issueError, back.approvedAt], ['Đơn vị chưa có định mức', '2026-12-24T09:10:00.000Z'])
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'duyet', comment: 'Ok' } })).statusCode, 200)
  assert.equal(state.vars.issueError, '')
  const row = async (over: object, currentTasks: object[], activity?: string) => {
    const f = await fixture(t, { user: { username: 'tp.hcth', roles: ['tp-hcth'] }, currentTasks: currentTasks as WorkflowState['currentTasks'],
      handled: [{ id: 'p1', processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionName: 'Duyệt tờ trình', variables: [{ name: 'issueError', value: 'Hết số' }, { name: 'issued', value: !activity && !currentTasks.length }, { name: 'approvers', value: ',tp.hcth,' }], ...over }],
      route: (path) => (path.startsWith('/workflow/history/historic-activity-instances?processInstanceId=p1') ? { data: activity ? [{ activityId: activity }] : [] } : undefined) })
    const { issueError, paper } = (await f.call('/api/handled', undefined, 'GET')).json().rows[0]
    return [issueError, paper]
  }
  assert.deepEqual(await row({}, [{ id: 't9', name: 'Kiểm tra lại' }]), ['Hết số', null])
  assert.deepEqual(await row({}, [], 'issue'), [null, 'issuing'])
  assert.deepEqual(await row({}, [], 'gateway'), [null, null])
  assert.deepEqual(await row({ endTime: '2026-12-24T09:20:00.000Z', endActivityId: 'end-approved' }, []), [null, 'issued'])
})

test('revoking needs the issuing group; the list says who may revoke', async (t) => {
  const { state, call } = await fixture(t, {
    user: { username: 'pdt.lan', roles: ['phong-dao-tao'] },
    documents: [{ id: '1b4e28ba-2fa1-11d2-883f-0016d3cca427', process_key: 'xac-nhan-sinh-vien', doc_type: 'xe-buyt', status: 'hop-le', issuer_group: 'ctsv' }],
  })
  const list = await call('/api/documents', undefined, 'GET')
  assert.equal(list.statusCode, 200, list.body)
  assert.equal(list.json()[0].can_revoke, false)
  assert.equal((await call('/api/documents/1b4e28ba-2fa1-11d2-883f-0016d3cca427/revoke', { reason: 'x' })).statusCode, 403)
  state.user = { username: 'officer', roles: ['ctsv'], token: 'user' }
  assert.equal((await call('/api/documents', undefined, 'GET')).json()[0].can_revoke, true)
})

test('revoking takes a kind of reason and a note, stored as "<kind>: <note>"', async (t) => {
  const id = '1b4e28ba-2fa1-11d2-883f-0016d3cca427'
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'], token: 'user' },
    documents: [{ id, process_key: 'xac-nhan-sinh-vien', doc_type: 'xe-buyt', status: 'hop-le', issuer_group: 'ctsv' }],
    route: (path, opts) => (path === '/data/rpc/revoke_document' ? (state.revoked = opts.body!.p, null) : undefined) })
  assert.equal((await call(`/api/documents/${id}/revoke`, { loai: 'Khác lạ', ghiChu: 'x' })).statusCode, 400)
  assert.equal((await call(`/api/documents/${id}/revoke`, { loai: 'Cấp nhầm', ghiChu: '  ' })).statusCode, 400)
  const res = await call(`/api/documents/${id}/revoke`, { loai: 'Thông tin trên văn bản sai', ghiChu: 'Ghi sai mã số thuế' })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(state.revoked, { id, reason: 'Thông tin trên văn bản sai: Ghi sai mã số thuế', actor: 'officer' })
})

test('re-issuing: only the issuing group, only a revoked document not yet re-issued, with a note', async (t) => {
  const id = '1b4e28ba-2fa1-11d2-883f-0016d3cca427'
  const doc = { id, process_key: 'mua-sam', doc_type: 'mua-sam', status: 'da-thu-hoi', issuer_group: 'tp-mkt', replaced_by: null }
  const { state, call } = await fixture(t, { user: { username: 'tp.mkt', roles: ['tp-mkt'], token: 'user' }, documents: [doc] })
  assert.equal((await call('/api/documents', undefined, 'GET')).json()[0].can_reissue, true)
  assert.deepEqual((await call(`/api/documents/${id}/cap-lai`, undefined, 'GET')).json().fields.map((f: { id: string }) => f.id), ['title'])
  assert.equal((await call(`/api/documents/${id}/cap-lai`, { values: { title: 'Mới' } })).statusCode, 400, 'a note is needed')
  const res = await call(`/api/documents/${id}/cap-lai`, { values: { title: 'Mới' }, ghiChu: 'Sửa nội dung' })
  assert.equal(res.statusCode, 200, res.body)
  const { reader, ...who } = state.reissued!.who as { reader: unknown; actor: string; note: string }
  assert.deepEqual([res.json().id, state.reissued!.values, who, typeof reader], ['new-id', { title: 'Mới' }, { actor: 'tp.mkt', note: 'Sửa nội dung' }, 'function'])

  state.documents = [{ ...doc, replaced_by: 'x' }]
  assert.equal((await call(`/api/documents/${id}/cap-lai`, { ghiChu: 'n' })).statusCode, 409, 'once')
  assert.equal((await call('/api/documents', undefined, 'GET')).json()[0].can_reissue, false)
  state.documents = [{ ...doc, status: 'hop-le' }]
  assert.equal((await call(`/api/documents/${id}/cap-lai`, { ghiChu: 'n' })).statusCode, 409, 'not revoked')
  state.documents = [doc]
  state.user = { username: 'nv.mkt', roles: ['nhan-vien'], token: 'user' }
  assert.equal((await call(`/api/documents/${id}/cap-lai`, { ghiChu: 'n' })).statusCode, 403)
})

test('documents/quyen: only a group that issued papers gets the Văn bản page', async (t) => {
  const { state, call } = await fixture(t, {
    user: { username: 'hc.lan', roles: ['tp-hcth', 'nhan-vien'], token: 'user' },
    route: (path) => path.startsWith('/data/document_list?') ? (state.issued ?? []) : undefined,
    issued: [{ issuer_group: 'tp-hcth' }],
  })
  assert.deepEqual((await call('/api/documents/quyen', undefined, 'GET')).json(), { capPhat: true })
  const asked = state.paths.at(-1)
  assert.equal(asked!.token, 'user', 'the view decides what the user may see')
  assert.equal(asked!.path, '/data/document_list?select=issuer_group&issuer_group=in.(tp-hcth,nhan-vien)&limit=1')
  state.issued = []
  assert.deepEqual((await call('/api/documents/quyen', undefined, 'GET')).json(), { capPhat: false })
  state.user = { username: 'x', roles: ['offline_access', 'Bad Role'], token: 'user' }
  const before = state.paths.length
  assert.deepEqual((await call('/api/documents/quyen', undefined, 'GET')).json(), { capPhat: false })
  assert.equal(state.paths.length, before, 'no role that can issue, no query')
  state.user = { username: 'giamdoc', roles: ['ban-giam-doc', 'nhan-vien'], token: 'user' }
  const beforeBoard = state.paths.length
  assert.deepEqual((await call('/api/documents/quyen', undefined, 'GET')).json(), { capPhat: true })
  assert.equal(state.paths.length, beforeBoard, 'board always sees the Văn bản page without waiting to issue one')
})

test('the AI-grouped obstacles report is gone: Vướng mắc reads the lessons (GET /api/bai-hoc)', async (t) => {
  const { call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  assert.equal((await call('/api/insights?processKey=xac-nhan-sinh-vien', undefined, 'GET')).statusCode, 404)
})

test('insights list only processes whose review groups the user holds', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  assert.deepEqual((await call('/api/insights/processes', undefined, 'GET')).json(), [{ key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên' }])
  state.user = { username: 'tp.hcth', roles: ['tp-hcth'] }
  assert.deepEqual((await call('/api/insights/processes', undefined, 'GET')).json(), [])
})

test('only process administrators upload, and every upload goes through the validator', async (t) => {
  const { state, call } = await fixture(t)
  const files = { files: [{ name: 'x.bpmn20.xml', content: '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="x"><scriptTask id="s"/></process></definitions>' }] }
  const refused = await call('/api/admin/processes', files)
  assert.equal(refused.statusCode, 403)
  assert.equal(refused.json().message, NOT_ADMIN)
  assert.equal((await call('/api/admin/processes', undefined, 'GET')).json().message, NOT_ADMIN)
  state.user = { username: 'qt.quytrinh', roles: ['quan-tri-quy-trinh'] }
  const bad = await call('/api/admin/processes', files)
  assert.equal(bad.statusCode, 400)
  assert.match(bad.json().message, /scriptTask/)
  assert.equal(state.writes.some((w) => w.path.includes('deployments')), false)
  assert.equal((await call('/api/admin/processes', { files: [{ name: '../evil.sh', content: 'x' }] })).statusCode, 400)
})

test('roles are read from the role registry for anyone signed in', async (t) => {
  const { app, call } = await fixture(t)
  const res = await call('/api/roles', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), [{ ma: 'ctsv', ten: 'Phòng Công tác sinh viên', phong_ban: 'Phòng CTSV' }])
  assert.equal((await app.inject({ method: 'GET', url: '/api/roles' })).statusCode, 401)
})

test('catalog entries describe the process, who may send it, its steps and its document, without managers', async (t) => {
  const { call } = await fixture(t)
  const res = await call('/api/processes', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const [p] = res.json()
  assert.match(p.description, /^Sinh viên xin giấy xác nhận/)
  assert.equal(p.department, 'Phòng Công tác sinh viên')
  assert.equal('managers' in p, false)
  assert.deepEqual(p.starters, ['sinh-vien'])
  assert.deepEqual(p.steps, [{ id: 'ctsvReview', name: 'Phòng CTSV duyệt', state: 'next', who: 'Phòng Công tác sinh viên', review: true }, { id: 'issue', name: 'Cấp giấy', state: 'next' }])
  assert.equal(p.document, 'Giấy xác nhận sinh viên')
  assert.equal(p.fields.length, 3)
})

test('catalog fields and the supplement step carry the hint goiYMuc gives a field; a reviewer form gets none', async (t) => {
  const { state, call } = await fixture(t, { task: { id: 't1', taskDefinitionKey: 'supplement', processInstanceId: 'p1', assignee: 'sv1' } })
  state.bpmnXml = BPMN_XML.replace('<startEvent', '<dataObject id="goiYMuc" name="goiYMuc"><extensionElements><flowable:value>title = Ghi ngắn gọn</flowable:value></extensionElements></dataObject>\n    <startEvent')
  const [p] = (await call('/api/processes', undefined, 'GET')).json()
  assert.deepEqual(p.fields.filter((f: { id: string; hint?: string }) => 'hint' in f).map((f: { id: string; hint?: string }) => [f.id, f.hint]), [['title', 'Ghi ngắn gọn']])
  state.user = { username: 'sv1', roles: ['sinh-vien'] }
  const mine = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(mine.statusCode, 200, mine.body)
  assert.equal(mine.json().form.find((f: { id: string }) => f.id === 'title').hint, 'Ghi ngắn gọn')
  state.task = { ...state.task, taskDefinitionKey: 'ctsvReview', assignee: null }
  state.user = { username: 'officer', roles: ['ctsv'] }
  const review = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(review.statusCode, 200, review.body)
  assert.equal(review.json().form.some((f: Record<string, unknown>) => 'hint' in f), false)
})

test('inbox rows carry the process key and name of their deployed definition', async (t) => {
  const { call } = await fixture(t, {
    user: { username: 'officer', roles: ['ctsv'] },
    queryTasks: [{ id: 't1', taskDefinitionKey: 'ctsvReview', name: 'Phòng CTSV duyệt', processDefinitionId: 'xac-nhan-sinh-vien:1:7', variables: [] }],
  })
  const res = await call('/api/tasks', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json()[0].processKey, 'xac-nhan-sinh-vien')
  assert.equal(res.json()[0].process, 'Giấy xác nhận sinh viên')
})

test('the inbox reaches past the first 100 open tasks, down to the oldest', async (t) => {
  const task = (i: number) => ({ id: `t${i}`, taskDefinitionKey: 'ctsvReview', name: 'Duyệt', processDefinitionId: 'xac-nhan-sinh-vien:1:7',
    createTime: new Date(Date.UTC(2026, 10, 1) + (287 - i) * 60000).toISOString(), variables: [] })
  const { call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] }, queryTasks: Array.from({ length: 287 }, (_, i) => task(i)) })
  const ids = (await call('/api/tasks', undefined, 'GET')).json().map((r: { id: string }) => r.id)
  assert.equal(ids.length, 287)
  assert.equal(ids.at(-1), 't286')
})

test('the inbox lists the newest task first, so a new one is never pushed to a later page', async (t) => {
  const task = (id: string, createTime: string) => ({ id, taskDefinitionKey: 'ctsvReview', name: 'Duyệt', processDefinitionId: 'xac-nhan-sinh-vien:1:7', createTime, variables: [] })
  const { state, call } = await fixture(t, {
    user: { username: 'officer', roles: ['ctsv'] },
    queryTasks: [task('old', '2026-11-01T08:00:00.000+07:00'), task('new', '2026-11-06T09:00:00.000+07:00'), task('mid', '2026-11-03T10:00:00.000+07:00')],
  })
  const res = await call('/api/tasks', undefined, 'GET')
  assert.deepEqual(res.json().map((r: { id: string }) => r.id), ['new', 'mid', 'old'])
  for (const p of state.paths.filter((p) => p.path === '/workflow/query/tasks')) assert.deepEqual([p.body!.sort, p.body!.order], ['createTime', 'desc'])
})

test('a row and a task name their sender, by the staff list or by the record the case looked up, else by login', async (t) => {
  const looked = { sv_found: true, sv_full_name: 'Nguyễn Văn An' }
  const row = (initiator: string, variables: Record<string, unknown> = {}) => [{ id: 't1', taskDefinitionKey: 'ctsvReview', name: 'Duyệt', processDefinitionId: 'xac-nhan-sinh-vien:1:7',
    variables: Object.entries({ initiator, ...variables }).map(([name, value]) => ({ name, value })) }]
  const staff = [{ ma_cb: 'nv.hcth', ho_ten: 'Đỗ Minh Hải' }]
  for (const [initiator, vars, name] of [['nv.hcth', {}, 'Đỗ Minh Hải'], ['sv1', looked, 'Nguyễn Văn An'], ['sv1', {}, null]] as const) {
    const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] }, queryTasks: row(initiator, vars), vars: { initiator, ...vars },
      route: (path) => path.startsWith('/data/ns_can_bo?select=ma_cb,ho_ten&ma_cb=in.') ? staff.filter((s) => decodeURIComponent(path).includes(`"${s.ma_cb}"`)) : path === '/data/nguon_du_lieu' ? Object.values(SOURCES) : undefined })
    state.task = { ...state.task, processDefinitionId: 'xac-nhan-sinh-vien:1:7' }
    assert.equal((await call('/api/tasks', undefined, 'GET')).json()[0].initiatorName, name)
    assert.equal((await call('/api/tasks/t1', undefined, 'GET')).json().initiatorName, name)
  }
  // Without the staff list the inbox still opens.
  const { call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] }, queryTasks: row('nv.hcth'), route: (path) => { if (path.startsWith('/data/ns_can_bo')) throw new Error('down'); return undefined } })
  const res = await call('/api/tasks', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json()[0].initiatorName, null)
})

test('a row says what the case would spend and whether it waited too long', async (t) => {
  const task = (id: string, days: number, spent: Record<string, unknown>) => ({ id, taskDefinitionKey: 'ctsvReview', name: 'Duyệt', processDefinitionId: 'xac-nhan-sinh-vien:1:7',
    createTime: new Date(Date.now() - days * 864e5 - 1000).toISOString(), variables: Object.entries(spent).map(([name, value]) => ({ name, value })) })
  const { call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] },
    queryTasks: [task('a', 1, { ledgerAmount: 'soTien', ledgerUnit: 'donVi', soTien: 36000000 }), task('b', 4, { soTien: 5 })] })
  assert.deepEqual((await call('/api/tasks', undefined, 'GET')).json().map((r: Record<string, unknown>) => [r.id, r.amount, r.overdue]), [['a', 36000000, false], ['b', null, true]])
})

const LOOKED_UP = { sv_found: true, sv_student_id: 'sv1', sv_full_name: 'Nguyễn Văn An', sv_class_name: 'K22', sv_faculty: 'CNTT', sv_status: 'dang-hoc', sv_disciplined: false,
  hm_found: false, ruleOk: false, ruleReasons: 'Đã đủ số giấy vay vốn; Đang bị kỷ luật' }

test('a review task shows the linked department data and the rule result', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  state.vars = { ...state.vars, ...LOOKED_UP }
  const res = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const { linked, rule } = res.json()
  assert.deepEqual(linked.map((l: { name: string; source: string; department: string; found: boolean }) => [l.name, l.source, l.department, l.found]), [
    ['sv', 'Hồ sơ sinh viên', 'Phòng Đào tạo + Phòng CTSV', true], ['hm', 'Giấy xác nhận còn hiệu lực trong học kỳ', 'Sổ văn bản', false]])
  assert.deepEqual(linked[0].fields.slice(0, 2), [{ label: 'Mã số sinh viên', value: 'sv1' }, { label: 'Họ tên', value: 'Nguyễn Văn An' }])
  assert.deepEqual(linked[0].fields.at(-1), { label: 'Đang bị kỷ luật', value: 'Không' })
  assert.deepEqual(linked[1].fields, [])
  assert.deepEqual(rule, { ok: false, reasons: ['Đã đủ số giấy vay vốn', 'Đang bị kỷ luật'] })
})

test('a task that no longer exists says it was handled', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  state.route = (path) => { if (path === '/workflow/runtime/tasks/t1') throw new HttpError(404, 'Nền tảng từ chối yêu cầu') }
  for (const method of ['GET', 'POST']) {
    const res = await call('/api/tasks/t1', method === 'POST' ? { values: {} } : undefined, method)
    assert.equal(res.statusCode, 404, res.body)
    assert.equal(res.json().message ?? res.json().error, 'Việc này đã được xử lý hoặc không còn chờ duyệt')
  }
})

test('an attachment key the store never gave is refused when sending, not after every approval', async (t) => {
  const { state, call } = await fixture(t)
  state.route = (path) => {
    if (path.startsWith('/workflow/form/form-data?processDefinitionId')) return { formProperties: [...fields, { id: 'attachment', name: 'Tệp', writable: true, type: 'string' }] }
  }
  const body = (attachment: string) => ({ processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'Đi xe buýt', attachment } })
  const bad = await call('/api/requests', body('documents/abc.pdf'))
  assert.equal(bad.statusCode, 400, bad.body)
  assert.equal(bad.json().message, 'Tệp đính kèm không hợp lệ, hãy tải lại tệp')
  assert.equal(state.writes.length, 0)
  const good = await call('/api/requests', body('6f9619ff-8b86-4d01-b42d-00cf4fc964ff/bao-gia.pdf'))
  assert.equal(good.statusCode, 200, good.body)
})

test('a second click on an approval that already went through says it was handled, not a platform failure', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  let gone = false
  state.route = (path, opts) => {
    if (path === '/workflow/runtime/tasks/t1' && opts.method === 'POST') {
      gone = true
      throw Object.assign(new HttpError(502, 'Nền tảng từ chối yêu cầu'), { detail: 'POST /x -> 409 {}' })
    }
    if (path === '/workflow/runtime/tasks/t1' && gone) throw Object.assign(new HttpError(404, 'Nền tảng từ chối yêu cầu'), { detail: 'GET /x -> 404 {}' })
  }
  const res = await call('/api/tasks/t1', { values: { decision: 'duyet' } })
  assert.equal(res.statusCode, 409, res.body)
  assert.equal(res.json().message, 'Việc này đã được xử lý hoặc không còn chờ duyệt')
  gone = false
  state.route = (path, opts) => {
    if (path === '/workflow/runtime/tasks/t1' && opts.method === 'POST') {
      gone = true
      throw Object.assign(new HttpError(502, 'Nền tảng từ chối yêu cầu'), { detail: 'POST /x -> 500 {"exception":"X was updated by another transaction concurrently"}' })
    }
    if (path === '/workflow/runtime/tasks/t1' && gone) throw Object.assign(new HttpError(404, 'Nền tảng từ chối yêu cầu'), { detail: 'GET /x -> 404 {}' })
  }
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'duyet' } })).statusCode, 409)
  // As a real Flowable 7.1 on PostgreSQL words the same race when the other decision ended the case.
  gone = false
  state.route = (path, opts) => {
    if (path === '/workflow/runtime/tasks/t1' && opts.method === 'POST') {
      gone = true
      throw Object.assign(new HttpError(502, 'Nền tảng từ chối yêu cầu'), { detail: 'POST /x -> 500 {"message":"Internal server error","exception":"\\n### Error updating database.  Cause: org.postgresql.util.PSQLException: ERROR: insert or update on table \\"act_ru_task\\" violates foreign key constraint \\"act_fk_task_exe\\"' })
    }
    if (path === '/workflow/runtime/tasks/t1' && gone) throw Object.assign(new HttpError(404, 'Nền tảng từ chối yêu cầu'), { detail: 'GET /x -> 404 {}' })
  }
  const lost = await call('/api/tasks/t1', { values: { decision: 'duyet' } })
  assert.deepEqual([lost.statusCode, lost.json().code], [409, 'TASK_CLOSED'])
  // Any other wording: the history of the task says who completed it. Oneself, or nobody known, stays unconfirmed.
  for (const [by, status, code] of [['nguoi-khac', 409, 'TASK_CLOSED'], ['officer', 502, 'TASK_UNCONFIRMED'], [undefined, 502, 'TASK_UNCONFIRMED']] as const) {
    state.route = (path, opts) => {
      if (path === '/workflow/runtime/tasks/t1' && opts.method === 'POST') throw Object.assign(new HttpError(502, 'Nền tảng từ chối yêu cầu'), { detail: 'POST /x -> 500 {"exception":"UserTask should not be signalled before complete for Task[id=t2]"}' })
      if (path === '/workflow/history/historic-task-instances?taskId=t1&includeTaskLocalVariables=true')
        return { data: [{ id: 't1', endTime: '2026-12-23T01:00:00Z', variables: by ? [{ name: 'lastCompleter', value: by, scope: 'local' }] : [] }] }
    }
    const answer = await call('/api/tasks/t1', { values: { decision: 'duyet' } })
    assert.deepEqual([answer.statusCode, answer.json().code], [status, code], String(by))
  }
  state.route = (path, opts) => {
    if (path === '/workflow/runtime/tasks/t1' && opts.method === 'POST') throw Object.assign(new HttpError(502, 'Nền tảng từ chối yêu cầu'), { detail: 'POST /x -> 500 {"exception":"out of memory"}' })
  }
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'duyet' } })).statusCode, 502)
})

test('an upload naming an approver group nobody has is refused; the same package again adds no version', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'qt', roles: ['quan-tri-quy-trinh', 'ctsv'], token: 'user' } })
  const files = { files: [{ name: 'xac-nhan-sinh-vien.bpmn20.xml', content: PROCESS_XML['xac-nhan-sinh-vien'] },
    { name: 'xac-nhan-sinh-vien.dieu-kien.dmn', content: readFileSync(new URL('../../processes/xac-nhan-sinh-vien.dieu-kien.dmn', import.meta.url), 'utf8') }] }
  let bundle: string | null = null
  state.route = (path) => {
    if (path === '/workflow/repository/process-definitions?key=xac-nhan-sinh-vien&latest=true') return { total: 1, data: [{ id: 'd:1', key: 'xac-nhan-sinh-vien', deploymentId: 'dep1' }] }
    if (path === '/workflow/repository/deployments/dep1') return { id: 'dep1', name: bundle }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) return { total: 1, data: [] }
    if (path.startsWith('/workflow/repository/deployments?deploymentName=')) { bundle = decodeURIComponent(path.split('=')[1]); state.deployed = (state.deployed ?? 0) + 1; return { id: 'dep2' } }
  }
  state.roles = []
  const unknown = await call('/api/admin/processes', files)
  assert.equal(unknown.statusCode, 400, unknown.body)
  assert.match(unknown.json().message, /Nhóm duyệt chưa có trong hệ thống: ctsv/)
  assert.equal(state.deployed, undefined)
  const preview = await call('/api/admin/processes/preview', files)
  assert.equal(preview.json().ok, false)
  assert.match(preview.json().problems.join(' '), /Nhóm duyệt chưa có/)
  state.roles = ['ctsv']
  assert.equal((await call('/api/admin/processes', files)).statusCode, 200)
  assert.equal(state.deployed, 1)
  const again = await call('/api/admin/processes', files)
  assert.equal(again.statusCode, 200, again.body)
  assert.equal(again.json().unchanged, true)
  assert.equal(state.deployed, 1)
  assert.deepEqual(again.json().warnings, [])
  // Live since before a rule: sending it again changes nothing, and says what the next change will be refused for.
  const old = { files: [{ ...files.files[0]!, content: files.files[0]!.content.replace('<userTask id="ctsvReview"', '<userTask id="ctsvReview" default="x"').replace(/<placetflow:spec[^]*?<\/placetflow:spec>/, '') }, files.files[1]!] }
  assert.notEqual(old.files[0]!.content, files.files[0]!.content)
  bundle = bundleName('xac-nhan-sinh-vien', old.files.map((f) => ({ name: f.name, xml: f.content })))
  const live = await call('/api/admin/processes', old)
  assert.equal(live.json().unchanged, true, live.body)
  assert.match(live.json().warnings.join(), /Lần đưa vào sử dụng sau sẽ bị từ chối.*mặc định/)
  files.files[0].content = files.files[0].content.replaceAll('"end-rejected"', '"khong-cap"')
  const odd = await call('/api/admin/processes', files)
  assert.equal(odd.statusCode, 200, odd.body)
  assert.equal(state.deployed, 2, 'an end with another id is not refused')
  assert.match(odd.json().warnings.join(), /“Đã hủy”/)
})

test('a review task shows unit names and group labels from the org tables', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  state.vars = { ...state.vars, ...LOOKED_UP, sv_faculty: 'hanh-chinh' }
  state.route = (path) => {
    if (path === '/data/ns_don_vi?select=ma_dv,ten') return [{ ma_dv: 'hanh-chinh', ten: 'Phòng Hành chính' }]
    if (path === '/data/vai_tro?select=ma,ten') return []
  }
  state.bpmnXml = undefined
  const res = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.ok(state.paths.some((p) => p.path === '/data/ns_don_vi?select=ma_dv,ten'))
})

test('the requester never receives linked data on their supplement task', async (t) => {
  const { state, call } = await fixture(t, { task: { id: 't1', taskDefinitionKey: 'supplement', processInstanceId: 'p1', assignee: 'sv1', name: 'Bổ sung thông tin' } })
  state.vars = { ...state.vars, ...LOOKED_UP }
  const res = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().linked, [])
  assert.equal(res.json().rule, null)
  assert.equal(res.body.includes('Hồ sơ sinh viên'), false)
})

test('a malformed lookup declaration or a registry outage leaves the task readable with no linked data', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] }, bpmnXml: BPMN_XML.replace('students:student_id=initiator', 'not a lookup') })
  state.vars = { ...state.vars, ...LOOKED_UP }
  const bad = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(bad.statusCode, 200, bad.body)
  assert.deepEqual(bad.json().linked, [])
  assert.deepEqual(bad.json().rule, { ok: false, reasons: ['Đã đủ số giấy vay vốn', 'Đang bị kỷ luật'] })
  state.bpmnXml = undefined
  state.failSources = true
  const down = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(down.statusCode, 200, down.body)
  assert.deepEqual(down.json().linked, [])
  assert.equal(down.json().rule.ok, false)
})

test('the timeline shows the initiator where the request stands and what happened, in order', async (t) => {
  const { state, call } = await fixture(t, {
    histories: { p1: { id: 'p1', processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionName: 'Giấy xác nhận sinh viên', startTime: '2026-10-30T01:00:00.000Z' } },
  })
  state.vars = { ...state.vars,
    revisionHistory: JSON.stringify([{ at: '2026-10-30T03:00:00.000Z', actor: 'sv1', changes: [] }]),
    approvalTrail: JSON.stringify([]),
  }
  const res = await call('/api/requests/p1/timeline', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.equal(body.processInstanceId, 'p1')
  assert.equal(body.process, 'Giấy xác nhận sinh viên')
  assert.equal(body.title, 'Đi xe buýt')
  assert.equal(body.status, 'Phòng CTSV duyệt')
  assert.equal(body.done, false)
  assert.equal(body.taskId, null)
  assert.equal(body.documentId, null)
  assert.deepEqual(body.steps.map((s: { id: string; state: string }) => [s.id, s.state]), [['supplement', 'done'], ['ctsvReview', 'current'], ['issue', 'next']])
  assert.deepEqual(body.progress, { at: 1, of: 2 }, 'an answer of the sender is no step to count')
  assert.deepEqual(body.events, [{ at: '2026-10-30T01:00:00.000Z', text: 'Gửi đề nghị' }, { at: '2026-10-30T03:00:00.000Z', text: 'Bổ sung hồ sơ' }])
  assert.deepEqual(body.seals, [])
  state.route = (path) => {
    if (path.startsWith('/data/hop_den?')) return [{ seq: 7, at: 'a', quyet_dinh: 'duyet', noi_dung: { secret: 1 } }]
    if (path === '/data/rpc/kiem_hop_den') return { bam_khop: true, so_khop: true, chuoi_khop: false }
  }
  const sealed = await call('/api/requests/p1/timeline', undefined, 'GET')
  assert.deepEqual(sealed.json().seals, [{ seq: 7, at: 'a', decision: 'duyet', ok: false }])
  assert.ok(state.paths.some((p) => p.path === '/data/hop_den?select=seq,at,quyet_dinh&process_instance_id=eq.p1&order=seq'))
  state.route = (path) => { if (path.startsWith('/data/hop_den?')) throw new Error('down') }
  const down = await call('/api/requests/p1/timeline', undefined, 'GET')
  assert.equal(down.statusCode, 200, down.body)
  assert.deepEqual(down.json().seals, [])
  state.route = undefined
  state.user = { username: 'sv2', roles: ['sinh-vien'] }
  const other = await call('/api/requests/p1/timeline', undefined, 'GET')
  assert.equal(other.statusCode, 403)
  assert.equal(other.json().message, 'Bạn không có quyền xem hồ sơ này')
})

test('the timeline gives the open step\'s waiting time and flags it past the overview threshold', async (t) => {
  const hist = { p1: { id: 'p1', processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionName: 'Giấy xác nhận sinh viên', startTime: '2026-10-30T01:00:00.000Z' } }
  const open = (createTime: string | undefined) => ({ id: 't1', taskDefinitionKey: 'ctsvReview', name: 'Phòng CTSV duyệt', createTime, variables: [] })
  const fresh = new Date(Date.now() - 3600_000).toISOString()
  const old = new Date(Date.now() - 5 * 864e5).toISOString()
  for (const [createTime, overdue] of [[fresh, false], [old, true]] as const) {
    const { state, call } = await fixture(t, { histories: hist })
    state.currentTasks = [open(createTime)]
    const body = (await call('/api/requests/p1/timeline', undefined, 'GET')).json()
    assert.equal(body.waitingSince, createTime)
    assert.equal(body.overdue, overdue)
  }
  const { state, call } = await fixture(t, { histories: hist })
  state.currentTasks = [open(undefined)]
  const none = (await call('/api/requests/p1/timeline', undefined, 'GET')).json()
  assert.deepEqual([none.waitingSince, none.overdue], [null, false])
})

test('a finished timeline lists the decisions by name, then the issued document', async (t) => {
  const { state, call } = await fixture(t, {
    histories: { p1: { id: 'p1', processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionName: 'Giấy xác nhận sinh viên',
      startTime: '2026-10-30T01:00:00.000Z', endTime: '2026-10-31T02:00:00.000Z', endActivityId: 'end-approved' } },
  })
  state.vars = { ...state.vars, documentId: 'doc1', approvalTrail: JSON.stringify([
    { step: 'Phòng CTSV duyệt', by: 'canbo', at: '2026-10-30T02:00:00.000Z', decision: 'bo-sung' },
    { step: 'Phòng CTSV duyệt', by: 'canbo', byName: 'Trần Thị Bình', at: '2026-10-31T01:00:00.000Z', decision: 'duyet' },
  ]) }
  const res = await call('/api/requests/p1/timeline', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.equal(body.status, 'Đã duyệt')
  assert.equal(body.done, true)
  assert.equal(body.documentId, 'doc1')
  assert.deepEqual(body.steps.map((s: { id: string; state: string }) => [s.id, s.state]), [['ctsvReview', 'done'], ['ctsvReview', 'done'], ['issue', 'done']])
  assert.equal(body.progress, null)
  assert.deepEqual(body.events.map((e: { text: string }) => e.text), ['Gửi đề nghị', 'Phòng CTSV duyệt: canbo yêu cầu bổ sung', 'Phòng CTSV duyệt: Trần Thị Bình đã duyệt', 'Đã cấp văn bản'])
  assert.equal(body.events.at(-1).at, '2026-10-31T02:00:00.000Z')
})

test('a revoked paper: the sender reads it with the reason, in the list, on the page and in the history, then the way to the new one', async (t) => {
  const { state, call } = await fixture(t, { requests: [{ id: 1, process_instance_id: 'p1', title: 'T' }],
    histories: { p1: { id: 'p1', processDefinitionId: 'xac-nhan-sinh-vien:2:1', startTime: '2026-10-30T01:00:00.000Z', endTime: '2026-10-31T02:00:00.000Z', endActivityId: 'end-approved' } },
    ledger: [{ id: 'doc1', process_instance_id: 'p1', issued_at: '2026-10-31T02:00:00.000Z', replaces: null }],
    docEvents: [{ document_id: 'doc1', kind: 'cap', at: '2026-10-31T02:00:00.000Z' }] })
  state.vars = { ...state.vars, documentId: 'doc1', approvalTrail: JSON.stringify([{ step: 'Phòng CTSV duyệt', by: 'canbo', at: '2026-10-31T01:00:00.000Z', decision: 'duyet' }]) }
  const list = async () => (await call('/api/requests', undefined, 'GET')).json()[0]
  const page = async () => (await call('/api/requests/p1/timeline', undefined, 'GET')).json()
  assert.deepEqual([(await list()).status, (await page()).paper], ['Đã duyệt', null])

  state.docEvents!.push({ document_id: 'doc1', kind: 'thu-hoi', reason: 'Thông tin trên văn bản sai: Sai lớp', at: '2026-11-02T18:00:00.000Z' })
  const row = await list(), one = await page()
  assert.deepEqual([row.status, one.status, one.documentId, one.paper.revoked], ['Đã thu hồi', 'Đã thu hồi', 'doc1', true])
  for (const said of [row.guidance.summary, one.paper.note]) assert.match(said, /^Văn bản đã bị thu hồi ngày 03\/11\/2026 và không còn giá trị. Lý do thu hồi: Thông tin trên văn bản sai\. Sai lớp\./)
  assert.equal(one.events.at(-1).text, 'Đã thu hồi văn bản: Thông tin trên văn bản sai. Sai lớp')
  assert.ok(one.resend, 'what a new copy may not correct is sent again')

  state.ledger!.push({ id: 'doc2', process_instance_id: 'p1', issued_at: '2026-11-03T02:00:00.000Z', replaces: 'doc1' })
  state.docEvents!.push({ document_id: 'doc2', kind: 'cap', reason: 'Ghi đúng lớp', at: '2026-11-03T02:00:00.000Z' })
  const after = await page()
  assert.deepEqual([(await list()).status, after.documentId, after.paper.revoked], ['Đã duyệt', 'doc2', false])
  assert.match(after.paper.note, /^Văn bản đã được cấp lại ngày 03\/11\/2026, thay cho bản đã thu hồi/)
  assert.deepEqual(after.events.slice(-2).map((e: { text: string }) => e.text), ['Đã thu hồi văn bản: Thông tin trên văn bản sai. Sai lớp', 'Đã cấp lại văn bản: Ghi đúng lớp'])
})

test('a completed review records the reviewer\'s full name in the trail', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', name: 'Tên tự đặt', roles: ['ctsv'] } })
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'duyet', comment: 'Ok' } })).statusCode, 200)
  assert.equal(JSON.parse(state.vars.approvalTrail as string)[0].byName, 'Trần Thị Bình')
})

test('an approved request whose change reached the department\'s data says so on its timeline', async (t) => {
  const { state, call } = await fixture(t, {
    histories: { p1: { id: 'p1', processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionName: 'Giấy xác nhận sinh viên',
      startTime: '2026-10-30T01:00:00.000Z', endTime: '2026-10-31T02:00:00.000Z', endActivityId: 'end-approved' } },
    tickets: [{ id: 1, phong_ban: 'Phòng Mua hàng', trang_thai: 'da-khop', tao_luc: '2026-10-31T02:00:00.000Z', khop_luc: '2026-10-31T05:00:00.000Z', doi_luc: '2026-10-31T05:00:00.000Z' }],
  })
  state.vars = { ...state.vars, approvalTrail: JSON.stringify([]) }
  const res = await call('/api/requests/p1/timeline', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().events.at(-1), { at: '2026-10-31T05:00:00.000Z', text: 'Đã cập nhật vào dữ liệu Phòng Mua hàng' })
  assert.ok(state.paths.some((p) => p.path.startsWith('/data/phieu_du_lieu?ho_so=eq.p1&')))
})

test('public verification names the document template', async (t) => {
  const { app } = await fixture(t, { publicDocument: { status: 'hop-le', process_key: 'xac-nhan-sinh-vien', doc_type: 'xe-buyt', template: 'giay-xac-nhan' } })
  const res = await app.inject({ method: 'GET', url: '/public/verify/1b4e28ba-2fa1-11d2-883f-0016d3cca427' })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().template_label, 'Giấy xác nhận sinh viên')
  assert.equal(res.json().number_label, 'Mã số sinh viên', 'the line of the paper by its own name')
})

const VID = '1b4e28ba-2fa1-11d2-883f-0016d3cca427'
const ANCHOR_A = 'ab'.repeat(16)
const ANCHOR_C = 'cd'.repeat(16)
const verifyCalls = (state: WorkflowState) => state.paths.filter((p) => p.path === '/data/rpc/verify_document')

test('public verification passes the paper and browser anchors to the ledger', async (t) => {
  const { app, state } = await fixture(t, { publicDocument: { status: 'hop-le', process_key: 'xac-nhan-sinh-vien', doc_type: 'xe-buyt', template: 'giay-xac-nhan', moc_khop: true, nho_khop: true, dau_so: { seq: 9, hash: ANCHOR_C } } })
  const res = await app.inject({ method: 'GET', url: `/public/verify/${VID}?moc=7.${ANCHOR_A}&nho=9.${ANCHOR_C}` })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(verifyCalls(state)[0].body, { p: { id: VID, moc: { seq: 7, hash: ANCHOR_A }, nho: { seq: 9, hash: ANCHOR_C } } })
  const body = res.json()
  assert.equal(body.moc_khop, true)
  assert.equal(body.nho_khop, true)
  assert.deepEqual(body.dau_so, { seq: 9, hash: ANCHOR_C })
  assert.equal(body.template_label, 'Giấy xác nhận sinh viên')
})

test('a malformed paper anchor is reported without asking the ledger', async (t) => {
  const { app, state } = await fixture(t, { publicDocument: { status: 'hop-le', template: 'giay-xac-nhan' } })
  for (const query of [`moc=07.${ANCHOR_A}`, 'moc=', `moc=1.${ANCHOR_A}&moc=2.${ANCHOR_A}`]) {
    const res = await app.inject({ method: 'GET', url: `/public/verify/${VID}?${query}` })
    assert.deepEqual(res.json(), { status: 'khong-xac-minh', khong_khop: ['moc'] }, query)
  }
  assert.equal(verifyCalls(state).length, 0)
})

test('a malformed id is unknown even with a malformed paper anchor', async (t) => {
  const { app, state } = await fixture(t)
  const res = await app.inject({ method: 'GET', url: '/public/verify/not-a-uuid?moc=x' })
  assert.deepEqual(res.json(), { status: 'khong-ton-tai' })
  assert.equal(verifyCalls(state).length, 0)
})

test('a malformed browser anchor is ignored', async (t) => {
  const { app, state } = await fixture(t, { publicDocument: { status: 'hop-le', template: 'giay-xac-nhan' } })
  await app.inject({ method: 'GET', url: `/public/verify/${VID}?nho=x` })
  assert.deepEqual(verifyCalls(state)[0].body!.p, { id: VID })
})

test('a mismatch answers only the status and the failing anchors', async (t) => {
  const { app } = await fixture(t, { publicDocument: { status: 'khong-xac-minh', khong_khop: ['nho'], process_key: 'leak' } })
  const res = await app.inject({ method: 'GET', url: `/public/verify/${VID}?nho=9.${ANCHOR_C}` })
  assert.deepEqual(res.json(), { status: 'khong-xac-minh', khong_khop: ['nho'] })
})

test('an unknown document still hands the browser the ledger head', async (t) => {
  const { app } = await fixture(t, { publicDocument: { status: 'khong-ton-tai', dau_so: { seq: 9, hash: ANCHOR_C } } })
  const res = await app.inject({ method: 'GET', url: `/public/verify/${VID}` })
  assert.deepEqual(res.json(), { status: 'khong-ton-tai', dau_so: { seq: 9, hash: ANCHOR_C } })
})

const PROCESS_XML = Object.fromEntries(['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']
  .map((key) => [key, readFileSync(new URL(`../../processes/${key}.bpmn20.xml`, import.meta.url), 'utf8')]))
const NAMES: Record<string, string> = { 'xac-nhan-sinh-vien': 'Giấy xác nhận sinh viên', 'duyet-de-cuong': 'Duyệt đề cương học phần', 'duyet-to-trinh': 'Duyệt tờ trình' }
const DAY_MS = 24 * 3600 * 1000
const daysAgo = (n: number) => new Date(Date.now() - n * DAY_MS).toISOString()
const vars = (o: Record<string, unknown>) => Object.entries(o).map(([name, value]) => ({ name, value }))
const isQuery = (body: Record<string, unknown> | undefined, field: string) => Object.hasOwn(body ?? {}, field)

// The latest definitions are the given bundled processes, each answering with its own BPMN.
const definitions = (keys: string[], more: (path: string, opts: WorkflowOpts) => unknown = () => undefined) => async (path: string, opts: WorkflowOpts) => {
  if (path === '/workflow/repository/process-definitions?latest=true&size=1000&sort=name') {
    return { total: keys.length, data: keys.map((key) => ({ id: `${key}:1:1`, key, name: NAMES[key], version: 1, deploymentId: `dep-${key}` })) }
  }
  if (opts.raw) {
    const key = keys.find((k) => path.includes(`/process-definitions/${k}%3A`))
    if (key) return PROCESS_XML[key]
  }
  return more(path, opts)
}

test('a case that was undone because sending it failed is in no figure, list or activity of the overview', async (t) => {
  const { state, call } = await fixture(t)
  const ended = (id: string, title: string, deleteReason: string | null) => ({ id, processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionKey: 'xac-nhan-sinh-vien',
    startTime: daysAgo(2), endTime: daysAgo(1), endActivityId: deleteReason ? null : 'end-approved', deleteReason, variables: vars({ title, initiator: 'sv1' }) })
  state.route = (path, opts) => {
    if (path !== '/workflow/query/historic-process-instances') return undefined
    return opts.body!.finished === false ? { total: 0, data: [] } : { total: 3, data: [ended('p1', 'Gửi được', null), ended('p2', 'Gửi hỏng', 'loi'), ended('p3', 'Bị hủy sau khi gửi', 'huy')] }
  }
  const seen = await call('/api/overview?days=30', undefined, 'GET')
  assert.equal(seen.statusCode, 200, seen.body)
  assert.match(seen.body, /Gửi được/)
  assert.match(seen.body, /Bị hủy sau khi gửi/)
  assert.doesNotMatch(seen.body, /Gửi hỏng/)
  const behind = (await call('/api/overview/nguon-goc?days=30&so=finished', undefined, 'GET')).json()
  assert.deepEqual([behind.value, behind.items.map((i: { title: string }) => i.title)], [1, ['Gửi được']], 'the cancelled one is told among what happened, but came to no result')
})

test('the overview accepts only 7, 30 or 90 days and defaults to 30', async (t) => {
  const { call } = await fixture(t)
  assert.equal((await call('/api/overview?days=15', undefined, 'GET')).statusCode, 400)
  assert.equal((await call('/api/overview?days=abc', undefined, 'GET')).statusCode, 400)
  const res = await call('/api/overview', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().days, 30)
})

test('the lineage route refuses a bad period and a figure the viewer does not have', async (t) => {
  const { call } = await fixture(t)
  assert.equal((await call('/api/overview/nguon-goc?days=15&so=running', undefined, 'GET')).statusCode, 400)
  const unknown = await call('/api/overview/nguon-goc?days=30&so=khong-co', undefined, 'GET')
  assert.equal(unknown.statusCode, 404)
  assert.equal(unknown.json().message, 'Không có số liệu này trên trang tổng quan của bạn')
  assert.equal((await call('/api/overview/nguon-goc?days=30&so=stale', undefined, 'GET')).statusCode, 404)
})

test('the lineage route lists at most 50 records, newest first, and counts the rest', async (t) => {
  const { state, call } = await fixture(t)
  const ended = Array.from({ length: 60 }, (_, n) => ({ id: `p${n}`, processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionKey: 'xac-nhan-sinh-vien',
    startTime: daysAgo(20), endTime: daysAgo(1 + n * 0.1), endActivityId: 'end-approved', variables: vars({ title: `Việc ${n}`, initiator: 'sv1' }) }))
  state.route = (path, opts) => {
    if (path !== '/workflow/query/historic-process-instances') return undefined
    return opts.body!.finished === false || !opts.body!.variables ? { total: 0, data: [] } : { total: 60, data: ended }
  }
  const res = await call('/api/overview/nguon-goc?days=30&so=finished', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.equal(body.value, 60)
  assert.equal(body.items.length, 50)
  assert.equal(body.more, 10)
  assert.equal(body.check, null)
  assert.deepEqual(body.items.map((i: { at: string }) => i.at), body.items.map((i: { at: string }) => i.at).sort().reverse())
  assert.ok(body.items.every((i: { href: string }) => /^#\/de-nghi\/p\d+$/.test(i.href)))
  assert.equal(new Date(body.computedAt).toISOString(), body.computedAt)
  assert.equal('members' in body, false)
})

test('the quota lineage lists the slips and the old ledger rows and checks their sum', async (t) => {
  const quotas = [{ don_vi: 'hcth', nam: 2026, han_muc: 10, da_duyet: 300, con_lai: -290 }]
  const { state, call } = await fixture(t, { user: { username: 'bgd.hieutruong', roles: ['ban-giam-doc'], token: 'user' }, quotas })
  const rpc: { body: Record<string, unknown> | undefined; token: string | null }[] = []
  let total = 300, counts = 1
  state.route = (path, opts) => {
    if (path !== '/data/rpc/dinh_muc_nguon') return undefined
    rpc.push({ body: opts.body, token: state.paths.at(-1)!.token })
    return { year: 2026, phieu: [{ issued_at: '2026-10-02T03:00:00Z', so_tien: 100 }],
      so_chi_cu: [{ ma: 'SC-1', ngay: '2026-03-01', loai_chi: 'In ấn', so_tien: 200 }], phieu_so: 1, so_chi_cu_so: counts, total }
  }
  const res = await call('/api/overview/nguon-goc?days=30&so=quota.used&donVi=hcth', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(rpc, [{ body: { p: { don_vi: 'hcth' } }, token: 'service' }])
  const body = res.json()
  assert.equal(body.value, 300)
  assert.deepEqual(body.items, [
    { kind: 'phieu', id: null, title: 'Phiếu phê duyệt', at: '2026-10-02T03:00:00Z', note: '100 đ', href: null },
    { kind: 'soChiCu', id: 'SC-1', title: 'SC-1 · In ấn', at: '2026-03-01', note: '200 đ', href: null }])
  assert.deepEqual(body.check, { sum: 300, matches: true })
  assert.equal(body.more, 0)
  counts = 400 // the RPC caps its lists at 200 rows; "more" follows the real counts
  assert.equal((await call('/api/overview/nguon-goc?days=30&so=quota.used&donVi=hcth', undefined, 'GET')).json().more, 401 - 50)
  counts = 1
  total = 299
  assert.deepEqual((await call('/api/overview/nguon-goc?days=30&so=quota.used&donVi=hcth', undefined, 'GET')).json().check, { sum: 299, matches: false })
  assert.equal((await call('/api/overview/nguon-goc?days=30&so=quota.used&donVi=khac', undefined, 'GET')).statusCode, 404)
  assert.equal(rpc.length, 3)
})

test('the quota lineage is for leaders only and makes no call for anyone else', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'tp.hcth', roles: ['nhan-vien', 'tp-hcth'], token: 'user' },
    quotas: [{ don_vi: 'hcth', nam: 2026, han_muc: 10, da_duyet: 1, con_lai: 9 }] })
  const res = await call('/api/overview/nguon-goc?days=30&so=quota.used&donVi=hcth', undefined, 'GET')
  assert.equal(res.statusCode, 404)
  assert.equal(state.paths.some((p) => p.path.includes('dinh_muc_nguon')), false)
})

test('the lineage route makes the same reads as the overview, minus the requester progress reads', async (t) => {
  for (const user of [{ username: 'sv1', roles: ['sinh-vien'], token: 'user' }, { username: 'bgd.hieutruong', roles: ['ban-giam-doc'], token: 'user' }]) {
    const seen = []
    for (const url of ['/api/overview?days=30', '/api/overview/nguon-goc?days=30&so=running']) {
      const { state, call } = await fixture(t, { user })
      state.route = (path, opts) => {
        if (path !== '/workflow/query/historic-process-instances') return undefined
        return { total: 1, data: opts.body!.finished === false ? [{ id: 'p1', processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionKey: 'xac-nhan-sinh-vien',
          startTime: daysAgo(2), endTime: null, variables: vars({ title: 'Đi', initiator: 'sv1' }) }] : [] }
      }
      assert.equal((await call(url, undefined, 'GET')).statusCode, 200)
      seen.push(state.paths.map((p) => (p.path + JSON.stringify(p.body)).replace(/\d{4}-\d\d-\d\dT[^Z"]*Z/g, 'NOW')).filter((p) => !p.startsWith('/workflow/runtime/tasks?processInstanceId=')))
    }
    // Who holds the requests in progress is read for the page alone.
    seen[0] = seen[0]!.filter((p) => !p.startsWith('/data/vai_tro') && !p.startsWith('/data/giao_tam'))
    // What follows works out the addresses of the records shown (workspaces caseLinks).
    assert.deepEqual(seen[1].slice(0, seen[0].length), seen[0], user.username)
  }
})

test('administrators list only the processes their groups manage, with the managers', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'qt.daotao', roles: ['quan-tri-quy-trinh', 'phong-dao-tao'], token: 'user' } })
  state.route = definitions(['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh'], (path) => {
    if (path.startsWith('/workflow/runtime/process-instances?processDefinitionKey=')) return { total: 4, data: [] }
    if (path.startsWith('/workflow/repository/deployments/')) return { deploymentTime: '2026-10-01T00:00:00.000Z' }
    if (path.startsWith('/workflow/management/deadletter-jobs?')) return { total: 0, data: [] }
  })
  const res = await call('/api/admin/processes', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), [{ key: 'duyet-de-cuong', name: 'Duyệt đề cương học phần', version: 1, deployedAt: '2026-10-01T00:00:00.000Z', running: 4, managers: ['phong-dao-tao'], way: null, stopped: false, hasSpec: true, health: { deadLetters: 0, oldestReviewDays: null } }])
  const overview = await call('/api/overview?days=7', undefined, 'GET')
  assert.equal(overview.statusCode, 200, overview.body)
  assert.equal(overview.json().view, 'admin')
  assert.deepEqual(overview.json().table.map((r: { key: string }) => r.key), ['duyet-de-cuong'])
  const asked = state.paths.filter((p) => p.path === '/workflow/query/historic-process-instances' || p.path === '/workflow/query/tasks')
  assert.ok(asked.length > 0 && asked.every((p) => p.body!.processDefinitionKey === 'duyet-de-cuong'))
})

// Deployed before the rule about approvals: it runs on, and whoever manages it reads what the next publication would refuse.
test('the admin list says which release in use would be refused today, only to its managers', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'qt.daotao', roles: ['quan-tri-quy-trinh', 'phong-dao-tao'], token: 'user' } })
  const unattended = (xml: string) => xml.replace('</process>', '<serviceTask id="ghi" name="Ghi sổ" flowable:type="external-worker" flowable:topic="ghi-du-lieu"/><sequenceFlow id="lac" sourceRef="start" targetRef="ghi"/><sequenceFlow id="lac2" sourceRef="ghi" targetRef="end-approved"/></process>')
  const keys = ['duyet-de-cuong', 'xac-nhan-sinh-vien']
  const plain = definitions(keys, (path) => {
    if (path.startsWith('/workflow/runtime/process-instances?processDefinitionKey=')) return { total: 0, data: [] }
    if (path.startsWith('/workflow/repository/deployments/')) return { deploymentTime: '2026-10-01T00:00:00.000Z' }
    if (path.startsWith('/workflow/management/deadletter-jobs?')) return { total: 0, data: [] }
    // The canvas reads a process with its tables.
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?key=')) return { data: [{ deploymentId: 'dmn1', resourceName: 'duyet-de-cuong.dieu-kien.dmn' }] }
    if (path.startsWith('/workflow-dmn/dmn-repository/deployments/dmn1/')) return readFileSync(new URL('../../processes/duyet-de-cuong.dieu-kien.dmn', import.meta.url), 'utf8')
  })
  state.route = async (path, opts) => { const found = await plain(path, opts); return opts.raw && typeof found === 'string' ? unattended(found) : found }
  const rows = (await call('/api/admin/processes', undefined, 'GET')).json()
  assert.deepEqual(rows.map((r: { key: string }) => r.key), ['duyet-de-cuong'])
  // The way past the approval, and that it runs beside the approval.
  assert.equal(rows[0].refusals.length, 2)
  assert.match(rows[0].refusals.join(), /cùng lúc.*phải nằm sau bước duyệt/)
  assert.deepEqual(state.writes.filter((w) => !w.path.startsWith('/workflow/query/')), [], 'reading changes nothing')
  state.route = plain
  assert.equal('refusals' in (await call('/api/admin/processes', undefined, 'GET')).json()[0], false)
  // A definition never changes, so what was read of one is kept: the next one is asked of another server.
  const other = await fixture(t, { user: { username: 'qt.daotao', roles: ['quan-tri-quy-trinh', 'phong-dao-tao'], token: 'user' } })
  // Where it can be put right: on the canvas when that can change it, else in the file.
  assert.equal(rows[0].fixIn, 'file', 'a second way out of the start cannot be drawn')
  const refusalIssues = (xml: string) => xml.replace(/(<sequenceFlow [^>]*targetRef=")end-rejected("[^>]*>\s*<conditionExpression[^>]*>\$\{decision == 'tu-choi'\})/, '$1issue$2')
  other.state.route = async (path, opts) => { const found = await plain(path, opts); return opts.raw && typeof found === 'string' && found.includes('<process') ? refusalIssues(found) : found }
  const [drawn] = (await other.call('/api/admin/processes', undefined, 'GET')).json()
  assert.ok(drawn.refusals.length)
  assert.equal('fixIn' in drawn, false)
  // An application is corrected in its draft: an upload under its key is always refused.
  const APP = 'pfapp-1234567812344321'
  state.route = async (path, opts) => {
    if (path === '/data/rpc/studio_in_use') return []
    if (path.includes('/process-definitions/' + APP)) return unattended(PROCESS_XML['duyet-de-cuong']!)
    const found = await plain(path, opts)
    return path.startsWith('/workflow/repository/process-definitions?latest=true&') ? { total: 1, data: [{ id: APP + ':1:1', key: APP, name: 'Ứng dụng', version: 1, deploymentId: 'dep-app' }] } : found
  }
  const [app] = (await call('/api/admin/processes', undefined, 'GET')).json()
  assert.deepEqual([app.key, app.refusals.length, 'fixIn' in app], [APP, 2, false])
})

// Whoever has to correct a file may no longer have it: what is downloaded, once corrected, is what the upload takes.
test('the file of the release in use is downloaded, corrected and uploaded again; nobody but its managers learns it exists', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'qt.daotao', roles: ['quan-tri-quy-trinh', 'phong-dao-tao'], token: 'user' } })
  const source = (name: string) => readFileSync(new URL('../../processes/' + name, import.meta.url), 'utf8')
  // As the engine holds it: table keys pinned, and a second way out of the start from before the rule.
  const live = pinDecisions(source('duyet-de-cuong.bpmn20.xml'), [{ name: 'duyet-de-cuong.dieu-kien.dmn', xml: source('duyet-de-cuong.dieu-kien.dmn') }])
  const FORK = '<sequenceFlow id="lac" sourceRef="start" targetRef="issue"/>'
  const [pinned] = live.pinned.values()
  let tables = true
  state.roles = ['phong-dao-tao']
  const forms: FormData[] = []
  state.route = (path, opts) => {
    if (path === '/workflow/repository/process-definitions?key=duyet-de-cuong&latest=true') return { total: 1, data: [{ id: 'duyet-de-cuong:1:1', key: 'duyet-de-cuong', version: 1, deploymentId: 'dep1' }] }
    if (path.startsWith('/workflow/repository/process-definitions?key=')) return { total: 0, data: [] }
    if (path.startsWith('/workflow/repository/process-definitions/duyet-de-cuong%3A1%3A1')) return live.bpmn.replace('</process>', FORK + '</process>')
    if (path === '/workflow-dmn/dmn-repository/decisions?key=' + pinned) return tables ? { total: 1, data: [{ deploymentId: 'dmn1', resourceName: 'duyet-de-cuong.dieu-kien.dmn' }] } : { total: 0, data: [] }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?key=')) return { total: 0, data: [] }
    if (path.startsWith('/workflow-dmn/dmn-repository/deployments/dmn1/')) return live.dmns[0]!.xml
    if (path === '/workflow/repository/deployments/dep1') return { id: 'dep1', name: 'cu' }
    if (opts.form) { forms.push(opts.form as FormData); return { id: 'dep2' } }
  }
  const FILE = '/api/admin/processes/duyet-de-cuong/file'
  const res = await call(FILE, undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual([res.headers['cache-control'], res.headers['x-content-type-options'], res.headers['content-disposition']], ['no-store', 'nosniff', "attachment; filename*=UTF-8''duyet-de-cuong.zip"])
  assert.deepEqual(state.writes, [], 'reading changes nothing')
  const files = await readZip(new Uint8Array(res.rawPayload))
  assert.deepEqual(files.map((f) => f.name), ['duyet-de-cuong.bpmn20.xml', 'duyet-de-cuong.dieu-kien.dmn'])
  assert.ok(files.every((f) => !/__[0-9a-f]{32}/.test(f.content)), 'the keys of the engine are not in it')
  const asIs = (await call('/api/admin/processes/preview', { files })).json()
  assert.equal(asIs.ok, false)
  assert.ok(asIs.problems.every((p: string) => /cùng lúc|duyệt/.test(p)), asIs.problems.join('; '))
  const corrected = files.map((f) => ({ ...f, content: f.content.replace(/<sequenceFlow id="lac"[^>]*\/>/, '') }))
  const sent = await call('/api/admin/processes', { files: corrected })
  assert.equal(sent.statusCode, 200, sent.body)
  assert.equal(forms.length, 2, 'the table and the process')
  // Two tables once stored under one name: each keeps a name of its own, in the archive and when it comes back.
  const other = pinDecisions('<a/>', [{ name: 'duyet-de-cuong.dieu-kien.dmn', xml: source('duyet-de-cuong.dieu-kien.dmn').replace('id="duyetDeCuong_dieuKien"', 'id="duyetDeCuong_dieuKien2"') }]).dmns[0]!
  const one = state.route
  state.route = (path, opts) => {
    if (path.startsWith('/workflow/repository/process-definitions/duyet-de-cuong%3A1%3A1')) return live.bpmn.replace(new RegExp('(id="recheckRule"[^]*?)' + pinned), '$1' + other.keys[0])
    if (path === '/workflow-dmn/dmn-repository/decisions?key=' + other.keys[0]) return { total: 1, data: [{ deploymentId: 'dmn2', resourceName: 'duyet-de-cuong.dieu-kien.dmn' }] }
    if (path.startsWith('/workflow-dmn/dmn-repository/deployments/dmn2/')) return other.xml
    return one!(path, opts)
  }
  const twice = await readZip(new Uint8Array((await call(FILE, undefined, 'GET')).rawPayload))
  assert.deepEqual(twice.map((f) => f.name), ['duyet-de-cuong.bpmn20.xml', 'duyet-de-cuong.dieu-kien.dmn', 'duyet-de-cuong.dieu-kien-2.dmn'])
  assert.equal(new Set(twice.map((f) => f.content)).size, 3)
  const back = await call('/api/admin/processes', { files: twice })
  assert.equal(back.statusCode, 200, back.body)
  state.route = one
  // One answer for a person who administers nothing, a manager of another process, and a key nobody has.
  const answers = []
  for (const [roles, url] of [[['phong-dao-tao'], FILE], [['quan-tri-quy-trinh', 'ctsv'], FILE], [['quan-tri-quy-trinh', 'phong-dao-tao'], '/api/admin/processes/khong-co/file'], [['quan-tri-quy-trinh', 'phong-dao-tao'], '/api/admin/processes/xac-nhan-lien-thong/file']] as const) {
    state.user = { username: 'x', roles: [...roles], token: 'user' }
    const no = await call(url, undefined, 'GET')
    answers.push([no.statusCode, no.json().message])
  }
  assert.deepEqual(answers, Array(4).fill([404, 'Không tìm thấy quy trình']))
  // Never half a package: without a table it could not be uploaded again.
  tables = false
  assert.equal((await call(FILE, undefined, 'GET')).statusCode, 503)
})

test('the admin list adds stuck indicators: dead letters over every version, the oldest review task, and null on a failed read', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'qt.daotao', roles: ['quan-tri-quy-trinh', 'phong-dao-tao'], token: 'user' } })
  const asked: string[] = []
  let failing = false
  state.route = definitions(['duyet-de-cuong'], (path, opts) => {
    if (path.startsWith('/workflow/runtime/process-instances?processDefinitionKey=')) return { total: 0, data: [] }
    if (path.startsWith('/workflow/repository/deployments/')) return { deploymentTime: '2026-10-01T00:00:00.000Z' }
    if (path === '/workflow/repository/process-definitions?key=duyet-de-cuong&size=100') return { total: 2, data: [{ id: 'duyet-de-cuong:1:1' }, { id: 'duyet-de-cuong:2:1' }] }
    if (path.startsWith('/workflow/management/deadletter-jobs?')) {
      if (failing) throw new HttpError(502, 'Nền tảng từ chối yêu cầu')
      asked.push(path)
      return { total: path.includes('%3A1%3A') ? 2 : 1, data: [] }
    }
    if (path === '/workflow/query/tasks' && opts.body!.unassigned === true) {
      assert.deepEqual(opts.body, { processDefinitionKey: 'duyet-de-cuong', unassigned: true, sort: 'createTime', order: 'asc', size: 1 })
      return { total: 1, data: [{ createTime: new Date(Date.now() - 5.5 * 864e5).toISOString() }] }
    }
  })
  const [row] = (await call('/api/admin/processes', undefined, 'GET')).json()
  assert.deepEqual(asked, ['/workflow/management/deadletter-jobs?processDefinitionId=duyet-de-cuong%3A1%3A1&size=1', '/workflow/management/deadletter-jobs?processDefinitionId=duyet-de-cuong%3A2%3A1&size=1'])
  assert.deepEqual(row.health, { deadLetters: 3, oldestReviewDays: 5 })
  failing = true
  const down = await call('/api/admin/processes', undefined, 'GET')
  assert.equal(down.statusCode, 200, 'a failed read does not fail the list')
  assert.equal(down.json()[0].health, null)
})

test('an upload over a process another group manages is refused with that group\'s name, before deploying', async (t) => {
  const { state, call } = await fixture(t)
  const files = { files: [{ name: 'xac-nhan-sinh-vien.bpmn20.xml', content: PROCESS_XML['xac-nhan-sinh-vien'] },
    { name: 'xac-nhan-sinh-vien.dieu-kien.dmn', content: readFileSync(new URL('../../processes/xac-nhan-sinh-vien.dieu-kien.dmn', import.meta.url), 'utf8') }] }
  const student = await call('/api/admin/processes', files)
  assert.equal(student.statusCode, 403)
  assert.equal(student.json().message, 'Chỉ quản trị quy trình được dùng chức năng này')
  state.route = (path) => {
    if (path === '/workflow/repository/process-definitions?key=xac-nhan-sinh-vien&latest=true') return { total: 1, data: [{ id: 'xac-nhan-sinh-vien:2:1', key: 'xac-nhan-sinh-vien' }] }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) return { total: 1, data: [] }
    if (path.startsWith('/workflow/repository/deployments?deploymentName=')) return { id: 'dep9' }
  }
  state.user = { username: 'qt.daotao', roles: ['quan-tri-quy-trinh', 'phong-dao-tao'], token: 'user' }
  const refused = await call('/api/admin/processes', files)
  assert.equal(refused.statusCode, 403, refused.body)
  assert.equal(refused.json().message, 'Quy trình xac-nhan-sinh-vien do nhóm Phòng Công tác sinh viên quản lý')
  assert.equal(state.paths.some((p) => p.path.includes('dmn-repository') || p.path.includes('/deployments')), false)
  state.user = { username: 'qt.quytrinh', roles: ['quan-tri-quy-trinh', 'ctsv'], token: 'user' }
  const allowed = await call('/api/admin/processes', files)
  assert.equal(allowed.statusCode, 200, allowed.body)
  assert.equal(allowed.json().key, 'xac-nhan-sinh-vien')
})

test('a reviewer reached only through approvers sees the requests they approved or that wait on them', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'tp.hcth', roles: ['nhan-vien', 'tp-hcth'], token: 'user' } })
  const p1 = { id: 'p1', processDefinitionId: 'duyet-to-trinh:1:1', processDefinitionKey: 'duyet-to-trinh', startTime: daysAgo(2), endTime: null,
    variables: vars({ title: 'Máy chiếu', initiator: 'nv1', approvers: ',tp.hcth,' }) }
  const p2 = { id: 'p2', processDefinitionId: 'duyet-to-trinh:1:1', processDefinitionKey: 'duyet-to-trinh', startTime: daysAgo(1), endTime: null,
    variables: vars({ title: 'Bí mật', initiator: 'nv2', approvers: ',khac,', approvalTrail: JSON.stringify([{ step: 'Trưởng phòng duyệt', by: 'khac', at: daysAgo(1), decision: 'duyet' }]) }) }
  const queries: Record<string, unknown>[] = []
  state.route = definitions(['duyet-to-trinh'], (path, opts) => {
    if (path !== '/workflow/query/historic-process-instances') return undefined
    queries.push(opts.body!)
    if (opts.body!.variables) return { total: 1, data: [p1] }
    return { total: 2, data: [p1, p2] }
  })
  const res = await call('/api/overview?days=30', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.equal(body.view, 'reviewer')
  assert.deepEqual(body.table.map((r: { key: string; running: number }) => [r.key, r.running]), [['duyet-to-trinh', 1]])
  assert.equal(res.body.includes('Bí mật'), false)
  const perKey = queries.filter((q) => q.processDefinitionKey === 'duyet-to-trinh')
  assert.equal(perKey.length, 3)
  assert.ok(perKey.every((q) => q.size === 1000 && q.includeProcessVariables === true))
  assert.ok(isQuery(perKey.find((q) => isQuery(q, 'startedAfter')), 'startedAfter'))
  assert.ok(perKey.some((q) => isQuery(q, 'finishedAfter')))
  assert.ok(perKey.some((q) => q.finished === false && !isQuery(q, 'startedAfter')))
  assert.equal(body.limited, false)

  state.queryTasks = [{ id: 't2', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'p2', processDefinitionId: 'duyet-to-trinh:1:1',
    createTime: daysAgo(1), assignee: null, variables: vars({ initiator: 'nv2', aiVerdict: 'hop-le' }) }]
  const waiting = (await call('/api/overview?days=30', undefined, 'GET')).json()
  assert.equal(waiting.table[0].running, 2)
  assert.equal(waiting.cards.find((c: { id: string }) => c.id === 'waiting').value, 1)
})

test('a head reads how many open requests of their unit went past them, never which; nobody else reads that', async (t) => {
  const one = (id: string, more: Record<string, unknown> = {}) => ({ id, processDefinitionId: 'duyet-to-trinh:1:1', processDefinitionKey: 'duyet-to-trinh', startTime: daysAgo(2), endTime: null,
    variables: vars({ title: 'Bí mật ' + id, initiator: 'nv1', ledgerUnit: 'cb_don_vi', cb_don_vi: 'hcth', capDuyet: 'ban-giam-doc', lyDoChuyenCap: 'Vượt ngưỡng', ...more }) })
  const asked = async (roles: string[], units: unknown = [{ ma_dv: 'hcth', nhom_truong: 'tp-hcth' }, { ma_dv: 'qtvt', nhom_truong: 'tp-qtvt' }]) => {
    const { state, call } = await fixture(t, { user: { username: 'tp.hcth', roles, token: 'user' } })
    const seen = one('p1', { approvers: ',tp.hcth,', lyDoChuyenCap: '' })
    // Away: two went past the head, one of them is with its sender again. Not: another unit's, one the head decided, one that asked them.
    const back = JSON.stringify([{ step: 'Ban Giám đốc duyệt', by: 'bgd', at: daysAgo(1), decision: 'bo-sung' }])
    const open = [one('p2'), one('p3', { approvalTrail: back }), one('p4', { cb_don_vi: 'qtvt' }), one('p5', { approvers: ',tp.hcth,' }), one('p6')]
    const at: Record<string, string> = { p2: 'bgdReview', p3: 'supplement', p4: 'bgdReview', p5: 'bgdReview', p6: 'tpReview' }
    state.route = definitions(['duyet-to-trinh'], (path, opts) => {
      if (path === '/data/ns_don_vi?select=ma_dv,nhom_truong') { if (units instanceof Error) throw units; return units }
      if (path.startsWith('/workflow/runtime/tasks?processInstanceId=')) return { data: [{ id: 't', taskDefinitionKey: at[path.split('=')[1]!] }] }
      if (path !== '/workflow/query/historic-process-instances') return undefined
      const name = (opts.body!.variables as { name: string }[] | undefined)?.[0]?.name
      return { total: 1, data: name === 'approvers' ? [seen] : name === 'lyDoChuyenCap' ? open : [seen, ...open] }
    })
    const res = await call('/api/overview?days=30', undefined, 'GET')
    assert.equal(res.statusCode, 200, res.body)
    assert.doesNotMatch(res.body, /Bí mật p[2346]/)
    return res.json().passedOver
  }
  assert.equal(await asked(['nhan-vien', 'tp-hcth']), 2)
  assert.equal(await asked(['nhan-vien']), 0)
  assert.equal(await asked(['nhan-vien', 'tp-hcth'], new Error('down')), 0, 'an outage costs only the sentence')
})

test('the requester sees their own requests with progress and all their valid documents', async (t) => {
  const { state, call } = await fixture(t, {
    currentTasks: [{ id: 't1', taskDefinitionKey: 'ctsvReview', name: 'Phòng CTSV duyệt', assignee: null }],
    documents: [
      { id: 'd1', holder_id: 'sv1', process_key: 'xac-nhan-sinh-vien', doc_type: 'xe-buyt', issued_at: daysAgo(400), status: 'hop-le', issuer_group: 'ctsv' },
      { id: 'd2', holder_id: 'sv1', process_key: 'xac-nhan-sinh-vien', doc_type: 'xe-buyt', issued_at: daysAgo(3), status: 'da-thu-hoi', issuer_group: 'ctsv' },
    ],
  })
  const open = { id: 'p1', processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionKey: 'xac-nhan-sinh-vien', processDefinitionName: 'Giấy xác nhận sinh viên',
    startTime: daysAgo(400), endTime: null, variables: vars({ title: 'Đi xe buýt', initiator: 'sv1' }) }
  const ended = { id: 'p0', processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionKey: 'xac-nhan-sinh-vien', startTime: daysAgo(5), endTime: daysAgo(4),
    endActivityId: 'end-approved', variables: vars({ title: 'Vay vốn', initiator: 'sv1' }) }
  const queries: Record<string, unknown>[] = []
  state.route = (path, opts) => {
    if (path !== '/workflow/query/historic-process-instances') return undefined
    queries.push(opts.body!)
    const initiator = (opts.body!.variables as { name: string }[] | undefined)?.find((v) => v.name === 'initiator')
    if (!initiator) return { total: 0, data: [] }
    assert.deepEqual(initiator, { name: 'initiator', value: 'sv1', operation: 'equals', type: 'string' })
    return opts.body!.finished === false ? { total: 1, data: [open] } : { total: 1, data: [ended] }
  }
  const res = await call('/api/overview?days=30', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.equal(body.view, 'requester')
  assert.deepEqual(body.progress, [{ processInstanceId: 'p1', title: 'Đi xe buýt', process: 'Giấy xác nhận sinh viên', current: 'Phòng CTSV duyệt', holder: { name: 'Phòng Công tác sinh viên' }, at: 1, of: 2 }])
  const value = (id: string) => body.cards.find((c: { id: string }) => c.id === id).value
  assert.equal(value('running'), 1)
  assert.equal(value('finished'), 1)
  assert.equal(value('validDocs'), 1)
  assert.equal(body.table, null)
  const docs = state.paths.find((p) => p.path.startsWith('/data/document_list?'))
  assert.equal(docs!.token, 'user')
  assert.match(docs!.path, /holder_id=eq\.sv1/)
  assert.equal(docs!.path.includes('issued_at=gt'), false)
})

test('a leader reads every process, the budgets, and hides trends when a query hits the 1000 limit', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'bgd.hieutruong', roles: ['ban-giam-doc'], token: 'user' },
    quotas: [{ don_vi: 'hcth', nam: 2026, han_muc: 10, da_duyet: 1, con_lai: 9 }] })
  const queries: Record<string, unknown>[] = []
  state.route = (path, opts) => {
    if (path !== '/workflow/query/historic-process-instances') return undefined
    queries.push(opts.body!)
    return { total: isQuery(opts.body, 'startedAfter') ? 1001 : 0, data: [] }
  }
  const res = await call('/api/overview?days=90', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.equal(body.view, 'leader')
  assert.equal(body.limited, true)
  // The unit reads as the registry labels it (api.nguon_du_lieu, dinh_muc_con_lai.don_vi.gia_tri), as on the review card.
  assert.deepEqual(body.quotas, [{ code: 'hcth', unit: 'Phòng Hành chính - Tổng hợp', used: 1, limit: 10, left: 9 }])
  assert.deepEqual(body.table.map((r: { key: string }) => r.key), ['xac-nhan-sinh-vien'])
  const since = Date.parse(queries.find((q) => isQuery(q, 'startedAfter'))!.startedAfter as string)
  assert.ok(Math.abs(Date.now() - since - 180 * DAY_MS) < 60 * 1000)
})

test('whoever keeps the budgets reads each unit\'s budget, by the rule of the database; who may read none learns nothing of them', async (t) => {
  const quotas = [{ don_vi: 'hcth', nam: 2026, han_muc: 10, da_duyet: 1, con_lai: 9 }, { don_vi: 'qtvt', nam: 2026, han_muc: 20, da_duyet: 5, con_lai: 15 }]
  const overview = async (readable: unknown) => {
    const { state, call } = await fixture(t, { user: { username: 'ketoan', roles: ['ke-toan'], token: 'user' }, quotas })
    const asked: unknown[] = []
    state.route = (path, opts) => {
      if (path === '/workflow/query/historic-process-instances') return { total: 0, data: [] }
      if (path !== '/data/rpc/ekg_hoi_ngan_sach') return undefined
      asked.push([state.paths.at(-1)!.token, Object.keys((opts.body as { p: object }).p)])
      if (readable instanceof Error) throw readable
      return readable
    }
    const res = await call('/api/overview?days=30', undefined, 'GET')
    assert.equal(res.statusCode, 200, res.body)
    assert.deepEqual(asked, [['user', ['year']]], 'asked with the reader\'s own token')
    return { body: res.json(), text: res.body, read: state.paths.some((p) => p.path === '/data/dinh_muc_con_lai') }
  }
  const keeper = await overview([{ unit: 'hcth' }, { unit: 'qtvt' }])
  assert.deepEqual(keeper.body.quotas.map((q: { unit: string; left: number }) => [q.unit, q.left]), [['Phòng Hành chính - Tổng hợp', 9], ['Phòng Quản trị - Vật tư', 15]])
  assert.deepEqual((await overview([{ unit: 'qtvt' }])).body.quotas.map((q: { code: string }) => q.code), ['qtvt'], 'the head of a unit reads the one they could read before')
  for (const none of [[], null, new Error('graph down')]) {
    const other = await overview(none)
    assert.deepEqual([other.body.quotas, other.read, /quota\.used|hcth/.test(other.text)], [null, false, false])
  }
})

test('a leader overview still answers when the linked-data registry fails, naming the units by their codes', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'bgd.hieutruong', roles: ['ban-giam-doc'], token: 'user' },
    quotas: [{ don_vi: 'hcth', nam: 2026, han_muc: 10, da_duyet: 1, con_lai: 9 }], failSources: true })
  state.route = (path) => (path === '/workflow/query/historic-process-instances' ? { total: 0, data: [] } : undefined)
  const res = await call('/api/overview?days=30', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().quotas, [{ code: 'hcth', unit: 'hcth', used: 1, limit: 10, left: 9 }])
})

test('a request waiting at the requester\'s supplement task does not count that task as a step', async (t) => {
  const { state, call } = await fixture(t, {
    histories: { p1: { id: 'p1', processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionName: 'Giấy xác nhận sinh viên', startTime: '2026-10-30T01:00:00.000Z' } },
    currentTasks: [{ id: 't1', taskDefinitionKey: 'supplement', name: 'Bổ sung thông tin', assignee: 'sv1' }],
  })
  state.vars = { ...state.vars, approvalTrail: JSON.stringify([{ step: 'Phòng CTSV duyệt', by: 'canbo', at: '2026-10-30T02:00:00.000Z', decision: 'bo-sung' }]) }
  const res = await call('/api/requests/p1/timeline', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.ok(res.json().steps.some((s: { id: string; state: string }) => s.id === 'supplement' && s.state === 'current'))
  assert.deepEqual(res.json().progress, { at: 1, of: 2 })
})

test('a new process handed to a group the uploader is not in is refused with that group\'s name, before deploying', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'qt.daotao', roles: ['quan-tri-quy-trinh', 'phong-dao-tao'], token: 'user' } })
  const content = PROCESS_XML['xac-nhan-sinh-vien'].replace('<process id="xac-nhan-sinh-vien"', '<process id="xac-nhan-moi"')
  const res = await call('/api/admin/processes', { files: [{ name: 'xac-nhan-moi.bpmn20.xml', content }] })
  assert.equal(res.statusCode, 403, res.body)
  assert.match(res.json().message, /Phòng Công tác sinh viên/)
  assert.equal(/\bctsv\b/.test(res.json().message), false)
  assert.equal(state.paths.some((p) => p.path.includes('dmn-repository') || p.path.includes('/deployments')), false)
})

test('the requester overview keeps only requests they started, whatever Flowable returns', async (t) => {
  const { state, call } = await fixture(t, { currentTasks: [{ id: 't1', taskDefinitionKey: 'ctsvReview', name: 'Phòng CTSV duyệt', assignee: null }] })
  const row = (id: string, title: string, initiator: string) => ({ id, processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionKey: 'xac-nhan-sinh-vien',
    startTime: daysAgo(2), endTime: null, variables: vars({ title, initiator }) })
  state.route = (path, opts) => {
    if (path !== '/workflow/query/historic-process-instances') return undefined
    if (!(opts.body!.variables as { name: string }[] | undefined)?.some((v) => v.name === 'initiator')) return { total: 0, data: [] }
    return { total: 2, data: [row('p1', 'Của tôi', 'sv1'), row('p9', 'Hồ sơ người khác', 'sv2')] }
  }
  const res = await call('/api/overview?days=30', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().view, 'requester')
  assert.equal(res.json().cards.find((c: { id: string }) => c.id === 'running').value, 1)
  assert.deepEqual(res.json().progress.map((p: { processInstanceId: string }) => p.processInstanceId), ['p1'])
  assert.equal(res.body.includes('Hồ sơ người khác'), false)
  assert.equal(res.body.includes('p9'), false)
})

test('a revocation in the period of a document issued earlier shows in activity without counting as issued', async (t) => {
  const OLD = '1b4e28ba-2fa1-11d2-883f-0016d3cca427'
  const { state, call } = await fixture(t, { user: { username: 'bgd.hieutruong', roles: ['ban-giam-doc'], token: 'user' },
    docEvents: [{ document_id: OLD, kind: 'thu-hoi', at: daysAgo(2) }] })
  state.route = (path) => {
    if (!path.startsWith('/data/documents?')) return undefined
    return path.includes(`id=in.(${OLD})`)
      ? [{ id: OLD, process_key: 'xac-nhan-sinh-vien', issuer_group: 'ctsv', holder_id: 'sv1', issued_at: daysAgo(300), doc_type: 'xe-buyt', template: 'giay-xac-nhan' }]
      : []
  }
  const res = await call('/api/overview?days=30', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.equal(body.cards.find((c: { id: string }) => c.id === 'issued').value, 0)
  assert.deepEqual(body.cards.find((c: { id: string }) => c.id === 'issued').trend, { prev: 0, pct: null })
  assert.ok(body.activity.some((a: { text: string }) => a.text.startsWith('Đã thu hồi văn bản ')), JSON.stringify(body.activity))
})

test('the reviewer table lists its processes by name, like the leader and admin tables', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'tp.hcth', roles: ['nhan-vien', 'tp-hcth'], token: 'user' } })
  const row = (id: string, key: string) => ({ id, processDefinitionId: `${key}:1:1`, processDefinitionKey: key, startTime: daysAgo(2), endTime: null,
    variables: vars({ title: id, initiator: 'nv1', approvers: ',tp.hcth,' }) })
  // Flowable's order: Duyệt tờ trình before Duyệt đề cương học phần.
  state.route = definitions(['duyet-to-trinh', 'duyet-de-cuong'], (path, opts) => {
    if (path !== '/workflow/query/historic-process-instances') return undefined
    const rows = [row('p1', 'duyet-to-trinh'), row('p2', 'duyet-de-cuong')]
    const data = opts.body!.processDefinitionKey ? rows.filter((r) => r.processDefinitionKey === opts.body!.processDefinitionKey) : rows
    return { total: data.length, data }
  })
  const res = await call('/api/overview?days=30', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().view, 'reviewer')
  assert.deepEqual(res.json().table.map((r: { name: string }) => r.name), ['Duyệt đề cương học phần', 'Duyệt tờ trình'])
})

test('the platform\'s own process stands in no table of the overview and nothing is called by a key; what a person settled of it still counts as handled', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'tp.hcth', roles: ['nhan-vien', 'tp-hcth'], token: 'user' },
    queryTasks: [{ id: 'lt', name: 'Xác nhận hai cột', taskDefinitionKey: 'confirm', processInstanceId: 'p9', processDefinitionId: 'xac-nhan-lien-thong:1:5', createTime: daysAgo(1), assignee: null, variables: [] }] as never })
  const done = (id: string, key: string, title?: string) => ({ id, processDefinitionId: `${key}:1:1`, processDefinitionKey: key, processDefinitionName: key === 'cu-ky' ? 'Mượn phòng họp' : null, startTime: daysAgo(3), endTime: daysAgo(2), endActivityId: 'end-approved',
    variables: vars({ ...(title && { title }), approvers: ',tp.hcth,', approvalTrail: JSON.stringify([{ step: 'Duyệt', by: 'tp.hcth', at: daysAgo(2), decision: 'duyet' }]) }) })
  const all = [done('p1', 'duyet-to-trinh', 'Máy chiếu'), done('p2', 'xac-nhan-lien-thong'), done('p3', 'cu-ky')]
  state.route = definitions(['duyet-to-trinh'], (path, opts) => {
    if (path !== '/workflow/query/historic-process-instances') return undefined
    const data = opts.body!.processDefinitionKey ? all.filter((r) => r.processDefinitionKey === opts.body!.processDefinitionKey) : all
    return { total: data.length, data }
  })
  const res = await call('/api/overview?days=30', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(body.table.map((r: { name: string }) => r.name).sort(), ['Duyệt tờ trình', 'Mượn phòng họp'], 'one that is gone keeps the name its cases had')
  assert.equal(body.cards.find((c: { id: string }) => c.id === 'handled').value, 3)
  const behind = async (so: string) => (await call(`/api/overview/nguon-goc?days=30&so=${so}`, undefined, 'GET')).json().items.map((i: { title: string }) => i.title).sort()
  assert.deepEqual(await behind('handled'), ['Dữ liệu của phòng', 'Máy chiếu', 'Mượn phòng họp'])
  assert.deepEqual(await behind('waiting'), ['Xác nhận hai cột · Dữ liệu của phòng'])
})

test('the approver probe only finds the reviewer\'s processes: past 1000 matches it does not mark the figures limited', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'tp.hcth', roles: ['nhan-vien', 'tp-hcth'], token: 'user' } })
  const p1 = { id: 'p1', processDefinitionId: 'duyet-to-trinh:1:1', processDefinitionKey: 'duyet-to-trinh', startTime: daysAgo(2), endTime: null,
    variables: vars({ title: 'Máy chiếu', initiator: 'nv1', approvers: ',tp.hcth,' }) }
  state.route = definitions(['duyet-to-trinh'], (path, opts) => {
    if (path !== '/workflow/query/historic-process-instances') return undefined
    // The probe (approvers like, no date bound, no process key) matches more than one page; the period queries do not.
    return opts.body!.variables && !opts.body!.processDefinitionKey ? { total: 1001, data: [p1] } : { total: 1, data: [p1] }
  })
  const res = await call('/api/overview?days=30', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().view, 'reviewer')
  assert.equal(res.json().limited, false)
  assert.ok(res.json().cards.find((c: { id: string }) => c.id === 'handled').trend !== null)
})

test('the overview reads the documents of many events in bounded id lists, once each', async (t) => {
  const ids = Array.from({ length: 250 }, (_, i) => `1b4e28ba-2fa1-11d2-883f-${String(i).padStart(12, '0')}`)
  const { state, call } = await fixture(t, { user: { username: 'bgd.hieutruong', roles: ['ban-giam-doc'], token: 'user' },
    docEvents: ids.map((id) => ({ document_id: id, kind: 'thu-hoi', at: daysAgo(2) })) })
  const recent = { id: 'aaaaaaaa-0000-4000-8000-000000000000', process_key: 'xac-nhan-sinh-vien', issuer_group: 'ctsv', holder_id: 'sv1', issued_at: daysAgo(1), doc_type: 'xe-buyt', template: 'giay-xac-nhan' }
  state.route = (path) => {
    if (!path.startsWith('/data/documents?')) return undefined
    const m = path.match(/id=in\.\(([^)]*)\)/)
    const asked = m ? m[1].split(',') : []
    return [...(path.includes('issued_at=gt.') ? [recent] : []),
      ...asked.filter((id) => id.endsWith('7')).map((id) => ({ ...recent, id, issued_at: daysAgo(300) }))]
  }
  const res = await call('/api/overview?days=30', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const reads = state.paths.filter((p) => p.path.startsWith('/data/documents?')).map((p) => p.path)
  const lists = reads.map((p) => p.match(/id=in\.\(([^)]*)\)/)?.[1].split(',') ?? [])
  assert.ok(lists.every((l) => l.length <= 100), lists.map((l) => l.length).join())
  assert.deepEqual(lists.flat().sort(), [...ids].sort())
  assert.ok(reads.every((p) => p.length < 4200), String(Math.max(...reads.map((p) => p.length))))
  assert.equal(reads.filter((p) => p.includes('issued_at=gt.')).length, 1)
  const body = res.json()
  assert.equal(body.cards.find((c: { id: string }) => c.id === 'issued').value, 1)
  // The 25 revokings found (ids ending in 7) share a type and a day: one item with their count.
  const revoked = body.activity.filter((a: { kind: string }) => a.kind === 'thu-hoi')
  assert.deepEqual(revoked.map((a: { count: number; text: string }) => [a.count, a.text.startsWith('Đã thu hồi 25 văn bản')]), [[25, true]])
})

test('a timeline for a request Flowable does not know answers 404 in the user\'s words; another person\'s stays 403', async (t) => {
  const { state, call } = await fixture(t)
  state.route = (path) => {
    if (path === '/workflow/history/historic-process-instances/khong-co') throw new HttpError(404, 'Nền tảng từ chối yêu cầu')
    if (path.startsWith('/workflow/history/historic-variable-instances?processInstanceId=khong-co')) return { total: 0, data: [] }
  }
  const missing = await call('/api/requests/khong-co/timeline', undefined, 'GET')
  assert.equal(missing.statusCode, 404, missing.body)
  assert.equal(missing.json().message, 'Không tìm thấy hồ sơ')
  state.user = { username: 'sv2', roles: ['sinh-vien'], token: 'user' }
  const foreign = await call('/api/requests/p1/timeline', undefined, 'GET')
  assert.equal(foreign.statusCode, 403)
  assert.equal(foreign.json().message, 'Bạn không có quyền xem hồ sơ này')
})

// A process deployed without a name: Flowable's definition has name null; the BFF names it by its key everywhere.
const NAMELESS_XML = PROCESS_XML['xac-nhan-sinh-vien'].replace('<process id="xac-nhan-sinh-vien" name="Giấy xác nhận sinh viên"', '<process id="xac-nhan-sinh-vien"')

test('a nameless process is called by its key in the catalog, the inbox and the timeline', async (t) => {
  assert.notEqual(NAMELESS_XML, PROCESS_XML['xac-nhan-sinh-vien'])
  const { state, call } = await fixture(t, {
    bpmnXml: NAMELESS_XML,
    histories: { p1: { id: 'p1', processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionName: null, startTime: daysAgo(1) } },
    queryTasks: [{ id: 't1', taskDefinitionKey: 'ctsvReview', name: 'Phòng CTSV duyệt', processDefinitionId: 'xac-nhan-sinh-vien:2:1', variables: [] }],
  })
  state.route = (path) => {
    if (path.startsWith('/workflow/repository/process-definitions?latest=true')) return { total: 1, data: [{ id: 'xac-nhan-sinh-vien:2:1', key: 'xac-nhan-sinh-vien', name: null }] }
  }
  const catalog = await call('/api/processes', undefined, 'GET')
  assert.equal(catalog.statusCode, 200, catalog.body)
  assert.deepEqual(catalog.json().map((p: { name: string }) => p.name), ['xac-nhan-sinh-vien'])
  const timeline = await call('/api/requests/p1/timeline', undefined, 'GET')
  assert.equal(timeline.statusCode, 200, timeline.body)
  assert.equal(timeline.json().process, 'xac-nhan-sinh-vien')
  state.user = { username: 'officer', roles: ['ctsv'], token: 'user' }
  const inbox = await call('/api/tasks', undefined, 'GET')
  assert.equal(inbox.statusCode, 200, inbox.body)
  assert.equal(inbox.json()[0].process, 'xac-nhan-sinh-vien')
})

test('one unreadable BPMN is skipped with a warning; the catalog lists the others', async (t) => {
  const logs: Record<string, unknown>[] = []
  const { state, call } = await fixture(t, { logger: { level: 'warn', stream: { write: (line: string) => logs.push(JSON.parse(line)) } } })
  state.route = definitions(['xac-nhan-sinh-vien', 'duyet-de-cuong'], (path, opts) => {
    if (opts.raw && path.includes('/process-definitions/hong%3A')) return '<definitions><process id="hong"'
  })
  const list = state.route
  state.route = async (path, opts) => {
    if (path === '/workflow/repository/process-definitions?latest=true&size=1000&sort=name') {
      return { total: 3, data: ['hong', 'xac-nhan-sinh-vien', 'duyet-de-cuong'].map((key) => ({ id: `${key}:1:1`, key, name: NAMES[key] ?? 'Hỏng' })) }
    }
    return list(path, opts)
  }
  const res = await call('/api/processes', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().map((p: { key: string }) => p.key), ['xac-nhan-sinh-vien', 'duyet-de-cuong'])
  const warning = logs.find((l) => l.level === 40 && l.msg === 'process skipped in the catalog')
  assert.ok(warning, JSON.stringify(logs))
  assert.equal(warning.definition, 'hong:1:1')
})

// Flowable's form-data fills a property's value from the variable of the same name, so after a supplement round a
// review form arrives holding the previous round's decision, question and exception note.
const roundForm = (props: { id: string; [k: string]: unknown }[], v: Record<string, unknown>) => ({ formProperties: props.map((p) => ({ ...p, value: v[p.id] == null ? null : String(v[p.id]) })) })
const REVIEW_PROPS = [
  { id: 'decision', name: 'Quyết định', type: 'enum', writable: true, required: true, enumValues: [{ id: 'duyet' }, { id: 'bo-sung' }, { id: 'tu-choi' }] },
  { id: 'comment', name: 'Ý kiến', type: 'string', writable: true },
  { id: 'exceptionNote', name: 'Lý do duyệt ngoại lệ', type: 'string', writable: true },
  { id: 'aiReview', name: 'Nhận xét AI', type: 'string', writable: false },
]

test('a review after a supplement round starts with an empty decision; the earlier question stays in lastComment', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  state.vars = { ...state.vars, decision: 'bo-sung', comment: 'Nêu rõ tuyến xe', exceptionNote: 'Đã có quyết định', aiReview: 'Đủ điều kiện' }
  state.route = (path) => (path.startsWith('/workflow/form/form-data?taskId') ? roundForm(REVIEW_PROPS, state.vars) : undefined)
  const res = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const value = Object.fromEntries(res.json().form.map((p: { id: string; value: unknown }) => [p.id, p.value]))
  assert.deepEqual(value, { decision: '', comment: '', exceptionNote: '', aiReview: 'Đủ điều kiện' })
  assert.equal(res.json().lastComment, 'Nêu rõ tuyến xe')
})

test('the requester\'s supplement step keeps their earlier answers to edit', async (t) => {
  const { state, call } = await fixture(t, { task: { id: 't1', taskDefinitionKey: 'supplement', processInstanceId: 'p1', assignee: 'sv1', name: 'Bổ sung thông tin' } })
  state.route = (path) => (path.startsWith('/workflow/form/form-data?taskId') ? roundForm(fields, state.vars) : undefined)
  const res = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(Object.fromEntries(res.json().form.map((p: { id: string; value: unknown }) => [p.id, p.value])), { docType: 'xe-buyt', title: 'Đi xe buýt', note: 'Cũ' })
})

// A fourth process nobody wrote code for: what the catalog shows of it must all come from its BPMN.
const LIBRARY_XML = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="https://placetflow.local/processes">
  <process id="muon-phong-hoc" name="Mượn phòng học" isExecutable="true" flowable:candidateStarterGroups="sinh-vien,giang-vien">
    <dataObject id="moTa" name="moTa" itemSubjectRef="xsd:string"><extensionElements><flowable:value>Mượn phòng học cho sinh hoạt lớp hoặc hội thảo; quá 50 người thì Ban Giám đốc duyệt thêm.</flowable:value></extensionElements></dataObject>
    <dataObject id="phongBan" name="phongBan" itemSubjectRef="xsd:string"><extensionElements><flowable:value>Phòng Quản trị - Vật tư</flowable:value></extensionElements></dataObject>
    <dataObject id="quanLyNhom" name="quanLyNhom" itemSubjectRef="xsd:string"><extensionElements><flowable:value>tp-qtvt</flowable:value></extensionElements></dataObject>
    <dataObject id="documentTemplate" name="documentTemplate" itemSubjectRef="xsd:string"><extensionElements><flowable:value>phieu-xac-nhan-chung</flowable:value></extensionElements></dataObject>
    <startEvent id="start"><extensionElements>
      <flowable:formProperty id="title" name="Mục đích" type="string" required="true"/>
      <flowable:formProperty id="soNguoi" name="Số người" type="long" required="true"/>
    </extensionElements></startEvent>
    <sequenceFlow id="f1" sourceRef="start" targetRef="qtvtReview"/>
    <userTask id="qtvtReview" name="Phòng Quản trị - Vật tư duyệt" flowable:candidateGroups="tp-qtvt"><extensionElements>
      <flowable:formProperty id="decision" name="Quyết định" type="enum" required="true"><flowable:value id="duyet" name="Duyệt"/><flowable:value id="tu-choi" name="Từ chối"/></flowable:formProperty>
    </extensionElements></userTask>
    <sequenceFlow id="f2" sourceRef="qtvtReview" targetRef="gwDecision"/>
    <exclusiveGateway id="gwDecision" default="f4"/>
    <sequenceFlow id="f3" sourceRef="gwDecision" targetRef="gwSize"><conditionExpression xsi:type="tFormalExpression">\${decision == 'duyet'}</conditionExpression></sequenceFlow>
    <sequenceFlow id="f4" sourceRef="gwDecision" targetRef="end-rejected"/>
    <exclusiveGateway id="gwSize" default="f6"/>
    <sequenceFlow id="f5" sourceRef="gwSize" targetRef="bgdReview"><conditionExpression xsi:type="tFormalExpression">\${soNguoi > 50}</conditionExpression></sequenceFlow>
    <sequenceFlow id="f6" sourceRef="gwSize" targetRef="issue"/>
    <userTask id="bgdReview" name="Ban Giám đốc duyệt" flowable:candidateGroups="ban-giam-doc"><extensionElements>
      <flowable:formProperty id="decision" name="Quyết định" type="enum" required="true"><flowable:value id="duyet" name="Duyệt"/><flowable:value id="tu-choi" name="Từ chối"/></flowable:formProperty>
    </extensionElements></userTask>
    <sequenceFlow id="f7" sourceRef="bgdReview" targetRef="gwBgd"/>
    <exclusiveGateway id="gwBgd" default="f9"/>
    <sequenceFlow id="f8" sourceRef="gwBgd" targetRef="issue"><conditionExpression xsi:type="tFormalExpression">\${decision == 'duyet'}</conditionExpression></sequenceFlow>
    <sequenceFlow id="f9" sourceRef="gwBgd" targetRef="end-rejected"/>
    <serviceTask id="issue" name="Cấp phiếu mượn phòng" flowable:type="external-worker" flowable:topic="issue-document"/>
    <sequenceFlow id="f10" sourceRef="issue" targetRef="end-approved"/>
    <endEvent id="end-approved"/><endEvent id="end-rejected"/>
  </process>
</definitions>`
const LIBRARY_NAMELESS = LIBRARY_XML.replace('<process id="muon-phong-hoc" name="Mượn phòng học"', '<process id="muon-phong-khac"')

test('the catalog lists every process, also beyond the first read', async (t) => {
  const { state, call } = await fixture(t)
  const all = Array.from({ length: 1030 }, (_, i) => ({ id: `viec-${i}:1:9`, key: `viec-${i}`, name: `Việc ${i}` }))
  state.route = (path, opts) => {
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: all.length, data: all.slice(0, Number(new URLSearchParams(path.split('?')[1]).get('size'))) }
    if (opts.raw) return LIBRARY_XML
    if (path.endsWith('/identitylinks')) return [{ type: 'candidate', group: 'sinh-vien', user: null }]
    if (path.startsWith('/workflow/form/form-data?')) return { formProperties: [] }
  }
  const res = await call('/api/processes', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().map((p: { key: string }) => p.key), all.map((d) => d.key))
})

test('the catalog derives a new process from its BPMN alone: description, office, starters, steps, document, and a nameless one by key', async (t) => {
  assert.equal(validateBpmn(LIBRARY_XML, SOURCES).key, 'muon-phong-hoc')
  assert.equal(validateBpmn(LIBRARY_NAMELESS, SOURCES).key, 'muon-phong-khac')
  const { state, call } = await fixture(t)
  const xml: Record<string, string> = { 'muon-phong-hoc:1:9': LIBRARY_XML, 'muon-phong-khac:1:9': LIBRARY_NAMELESS }
  const form = [{ id: 'title', name: 'Mục đích', type: 'string', writable: true, required: true }, { id: 'soNguoi', name: 'Số người', type: 'long', writable: true, required: true }]
  state.route = (path, opts) => {
    if (path === '/workflow/repository/process-definitions?latest=true&size=1000&sort=name') {
      return { total: 2, data: [{ id: 'muon-phong-khac:1:9', key: 'muon-phong-khac', name: null }, { id: 'muon-phong-hoc:1:9', key: 'muon-phong-hoc', name: 'Mượn phòng học' }] }
    }
    const id = Object.keys(xml).find((k) => path.includes(`/process-definitions/${encodeURIComponent(k)}/`) || path.endsWith(`processDefinitionId=${encodeURIComponent(k)}`))
    if (!id) return undefined
    if (opts.raw) return xml[id]
    if (path.endsWith('/identitylinks')) return [{ type: 'candidate', group: 'sinh-vien', user: null }, { type: 'candidate', group: 'giang-vien', user: null }]
    if (path.startsWith('/workflow/form/form-data?')) return { formProperties: form }
  }
  const res = await call('/api/processes', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const [nameless, p] = res.json()
  assert.deepEqual(p, {
    id: 'muon-phong-hoc:1:9', key: 'muon-phong-hoc', name: 'Mượn phòng học', fields: form,
    description: 'Mượn phòng học cho sinh hoạt lớp hoặc hội thảo; quá 50 người thì Ban Giám đốc duyệt thêm.',
    department: 'Phòng Quản trị - Vật tư', starters: ['sinh-vien', 'giang-vien'],
    steps: [{ id: 'qtvtReview', name: 'Phòng Quản trị - Vật tư duyệt', state: 'next', review: true }, { id: 'bgdReview', name: 'Ban Giám đốc duyệt', state: 'maybe', review: true },
      { id: 'issue', name: 'Cấp phiếu mượn phòng', state: 'next' }],
    document: 'Phiếu xác nhận kết quả xử lý', congKhai: null,
  })
  assert.equal('managers' in p, false)
  assert.deepEqual([nameless.key, nameless.name], ['muon-phong-khac', 'muon-phong-khac'])
})

test('supplement changes read like the details: option labels and vi-VN numbers, storage stays raw', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  const changes = [{ id: 'docType', name: 'Loại giấy', before: 'khac', after: 'xe-buyt' }, { id: 'note', name: 'Ghi chú', before: '', after: 'Mới' }]
  state.vars = { ...state.vars, supplementChanges: JSON.stringify(changes), revisionHistory: JSON.stringify([{ at: daysAgo(1), actor: 'sv1', question: 'q', comment: 'q', changes }]) }
  const res = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const shown = [{ id: 'docType', name: 'Loại giấy', before: 'khac', after: 'Đi xe buýt' }, { id: 'note', name: 'Ghi chú', before: '', after: 'Mới' }]
  assert.deepEqual(res.json().changes, shown)
  assert.deepEqual(res.json().revisions[0].changes, shown)
  assert.equal(JSON.parse(state.vars.supplementChanges as string)[0].after, 'xe-buyt')
})

test('a gateway outage while building the catalog is an error, never an empty catalog', async (t) => {
  const { state, call } = await fixture(t)
  state.route = (path) => { if (path.endsWith('/identitylinks') && path.includes('process-definitions')) throw new HttpError(502, 'Nền tảng từ chối yêu cầu') }
  assert.equal((await call('/api/processes', undefined, 'GET')).statusCode, 502)
  state.route = (path, opts) => { if (opts.raw) throw new HttpError(502, 'Nền tảng từ chối yêu cầu') }
  assert.equal((await call('/api/processes', undefined, 'GET')).statusCode, 502)
})

test('the leader and admin tables list processes by Vietnamese name order, whatever order Flowable sorts them in', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'bgd.hieutruong', roles: ['ban-giam-doc'], token: 'user' } })
  // A database collation may put "Giấy…" before "Duyệt…" (Đ/D compared by byte); Vietnamese order is D, Đ, …, G.
  state.route = definitions(['xac-nhan-sinh-vien', 'duyet-to-trinh', 'duyet-de-cuong'])
  const res = await call('/api/overview?days=30', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().table.map((r: { name: string }) => r.name), ['Duyệt đề cương học phần', 'Duyệt tờ trình', 'Giấy xác nhận sinh viên'])
})

test('the chunked document reads run at most four at a time', async (t) => {
  const ids = Array.from({ length: 1000 }, (_, i) => `1b4e28ba-2fa1-11d2-883f-${String(i).padStart(12, '0')}`)
  const { state, call } = await fixture(t, { user: { username: 'bgd.hieutruong', roles: ['ban-giam-doc'], token: 'user' },
    docEvents: ids.map((id) => ({ document_id: id, kind: 'thu-hoi', at: daysAgo(2) })) })
  let open = 0, peak = 0, reads = 0
  state.route = async (path) => {
    if (!path.startsWith('/data/documents?')) return undefined
    open++; reads++; peak = Math.max(peak, open)
    await new Promise((r) => setTimeout(r, 5))
    open--
    return []
  }
  const res = await call('/api/overview?days=30', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(reads, 11)
  assert.ok(peak <= 4, `peak ${peak}`)
})

test('role labels reach the browser without the migration markers', async (t) => {
  const { call } = await fixture(t)
  const res = await call('/api/roles', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(Object.keys(res.json()[0]).sort(), ['ma', 'phong_ban', 'ten'])
})

test('GET /api/config: any signed-in user, defaults filled in, and it survives a read failure', async (t) => {
  const { state, app, call } = await fixture(t)
  assert.equal((await app.inject({ method: 'GET', url: '/api/config' })).statusCode, 401)
  const first = (await call('/api/config', undefined, 'GET')).json()
  assert.deepEqual(first, { orgName: ORG_NAME, phone: '', terms: DEFAULT_TERMS, printNationalHeader: NATIONAL_HEADER, ai: true })
  clearConfigCache()
  state.failConfig = true
  assert.deepEqual((await call('/api/config', undefined, 'GET')).json(), first)
})

test('a stored config is cached, and PUT clears the cache', async (t) => {
  const { state, call } = await fixture(t)
  const name = async () => (await call('/api/config', undefined, 'GET')).json().orgName
  state.user = { username: 'lead', roles: ['ban-giam-doc'] }
  state.configRow = { ten_to_chuc: 'Một' }
  assert.equal(await name(), 'Một')
  state.configRow = { ten_to_chuc: 'Hai' }
  assert.equal(await name(), 'Một', 'cached')
  const put = await call('/api/admin/config', { orgName: 'Ba', terms: { hoSo: 'phiếu' }, printNationalHeader: false }, 'PUT')
  assert.equal(put.statusCode, 200, put.body)
  assert.equal(put.json().orgName, 'Ba')
  assert.equal(put.json().terms.hoSo, 'phiếu')
  assert.equal(state.configWrite!.prefer, 'resolution=merge-duplicates,return=representation')
  assert.equal(state.configWrite!.body!.id, true)
  assert.equal(state.configWrite!.body!.cap_nhat_boi, 'lead')
  state.configRow = { ten_to_chuc: 'Ba' }
  assert.equal(await name(), 'Ba')
})

test('PUT /api/admin/config: ban-giam-doc and quan-tri-he-thong; a process administrator cannot', async (t) => {
  const { state, call } = await fixture(t)
  const good = { orgName: null, terms: {}, printNationalHeader: true }
  for (const roles of [['quan-tri-quy-trinh'], ['nhan-vien'], []]) {
    state.user = { username: 'x', roles }
    assert.equal((await call('/api/admin/config', good, 'PUT')).statusCode, 403, roles.join())
  }
  assert.equal(state.configWrite, undefined)
  state.user = { username: 'lead', roles: ['ban-giam-doc'] }
  assert.equal((await call('/api/admin/config', { ...good, terms: { khac: 'x' } }, 'PUT')).statusCode, 400)
  assert.equal((await call('/api/admin/config', good, 'PUT')).statusCode, 200)
  assert.equal(state.configWrite!.body!.ten_to_chuc, null, 'restore clears the stored name')
  state.user = { username: 'may.tinh', roles: ['quan-tri-he-thong'] }
  assert.equal((await call('/api/admin/config', { ...good, orgName: 'Công ty Mới' }, 'PUT')).statusCode, 200)
  assert.deepEqual([state.configWrite!.body!.ten_to_chuc, state.configWrite!.body!.cap_nhat_boi], ['Công ty Mới', 'may.tinh'])
})

test('GET /api/config survives a token failure: the last value, else the defaults; PUT may still fail', async (t) => {
  const { state, call } = await fixture(t)
  state.tokenDown = true
  const cold = await call('/api/config', undefined, 'GET')
  assert.equal(cold.statusCode, 200, cold.body)
  assert.deepEqual(cold.json(), { orgName: ORG_NAME, phone: '', terms: DEFAULT_TERMS, printNationalHeader: NATIONAL_HEADER, ai: true })
  assert.equal(state.paths.at(-1)!.token, null, 'the read is tried without a token, so it fails and warns')
  state.tokenDown = false
  state.user = { username: 'lead', roles: ['ban-giam-doc'] }
  const good = { orgName: 'Ba', terms: {}, printNationalHeader: true }
  assert.equal((await call('/api/admin/config', good, 'PUT')).statusCode, 200)
  state.tokenDown = true
  const held = await call('/api/config', undefined, 'GET')
  assert.equal(held.statusCode, 200, held.body)
  assert.equal(held.json().orgName, 'Ba')
  assert.equal((await call('/api/admin/config', good, 'PUT')).statusCode, 500)
})

test('the verification page answers the sealed name, and ORG_NAME for an older paper', async (t) => {
  const { state, app } = await fixture(t)
  const ask = async () => (await app.inject({ method: 'GET', url: '/public/verify/1b4e28ba-2fa1-11d2-883f-0016d3cca427' })).json().org_name
  state.publicDocument = { status: 'hop-le', process_key: 'x', doc_type: 'y', template: 'phieu-xac-nhan-chung', org_name: 'Đã Niêm Phong' }
  assert.equal(await ask(), 'Đã Niêm Phong')
  delete state.publicDocument.org_name
  assert.equal(await ask(), ORG_NAME)
})

test('a request with no open task reads running, in the organization\'s words', async (t) => {
  const { state, call } = await fixture(t)
  state.configRow = { thuat_ngu: { hoSo: 'phiếu yêu cầu', deNghi: 'yêu cầu' } }
  state.user = { username: 'sv1', roles: ['sinh-vien'] }
  state.requests = [{ id: 1, process_instance_id: 'p1', title: 'T', process_key: 'xac-nhan-sinh-vien' }]
  state.histories = { p1: { processDefinitionName: 'X' } }
  state.variablesByProcess = { p1: { initiator: 'sv1' } }
  state.currentTasks = []
  const [row] = (await call('/api/requests', undefined, 'GET')).json()
  assert.equal(row.running, true)
  assert.equal(row.status, 'Phiếu yêu cầu đang được xử lý')
  assert.match(row.guidance.summary, /^Yêu cầu đang được kiểm tra/)
  state.currentTasks = [{ id: 't9', name: 'Duyệt', assignee: null }]
  assert.equal((await call('/api/requests', undefined, 'GET')).json()[0].running, false)
})

test('the timeline gives the requester steps only, no flow graph; the issuing step says so', async (t) => {
  const { call } = await fixture(t)
  const res = await call('/api/requests/p1/timeline', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.equal(body.graph, undefined)
  assert.deepEqual(body.steps.filter((s: { id: string; issue?: boolean }) => s.issue).map((s: { id: string }) => s.id), ['issue'])
})

test('a request or preflight on a version that is no longer the latest answers 409, before anything starts', async (t) => {
  const { state, call } = await fixture(t)
  state.route = (path) => {
    if (path === '/workflow/repository/process-definitions?key=xac-nhan-sinh-vien&latest=true') return { total: 1, data: [{ id: 'xac-nhan-sinh-vien:3:1', key: 'xac-nhan-sinh-vien' }] }
  }
  const body = { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'x' } }
  for (const url of ['/api/requests', '/api/agent/preflight']) {
    const res = await call(url, body)
    assert.equal(res.statusCode, 409, res.body)
    assert.equal(res.json().message, 'Quy trình vừa được cập nhật, hãy tải lại biểu mẫu')
  }
  assert.equal(state.writes.length, 0)
  assert.equal((await call('/api/agent/draft', { processId: 'xac-nhan-sinh-vien:2:1', text: 'giấy' })).statusCode, 200, 'an old id on draft is harmless')
  state.route = (path) => {
    if (path === '/workflow/repository/process-definitions?key=xac-nhan-sinh-vien&latest=true') return { total: 1, data: [{ id: 'xac-nhan-sinh-vien:2:1', key: 'xac-nhan-sinh-vien' }] }
  }
  assert.equal((await call('/api/requests', body)).statusCode, 200)
})

test('request lists read every approved and rejected end id, and guide an approval with no issue step as approved', async (t) => {
  const { state, call } = await fixture(t, {
    requests: [{ id: 1, process_instance_id: 'p1' }, { id: 2, process_instance_id: 'p2' }, { id: 3, process_instance_id: 'p3' }],
    histories: { p1: { endTime: '2026-10-26', endActivityId: 'end-rejected-2' }, p2: { endTime: '2026-10-26', endActivityId: 'end-approved-2' }, p3: { endTime: '2026-10-26', endActivityId: 'end-approved' } },
    variablesByProcess: { p1: { initiator: 'sv1' }, p2: { initiator: 'sv1', documentId: 'doc1', approvalTrail: JSON.stringify([{ step: 'Duyệt', by: 'canbo', decision: 'duyet' }]) }, p3: { initiator: 'sv1' } },
  })
  let rows = (await call('/api/requests', undefined, 'GET')).json()
  assert.deepEqual(rows.map((r: { status: string }) => r.status), ['Từ chối', 'Đã duyệt', 'Hoàn thành'], 'nobody approved the last one')
  assert.match(rows[0].guidance.summary, /bị từ chối/)
  assert.equal(rows[1].guidance.nextAction, 'documents')
  assert.match(rows[2].guidance.summary, /chưa ghi nhận/, 'the bundled definition issues a document')
  state.bpmnXml = BPMN_XML.replace(/<serviceTask id="issue"[^>]*\/>/, '')
  rows = (await call('/api/requests', undefined, 'GET')).json()
  assert.equal(rows[2].guidance.nextAction, 'done')
  assert.equal(rows[1].guidance.nextAction, 'documents')
})

test('the timeline of a request ending at end-approved-2 reads approved once a review step decided, finished otherwise', async (t) => {
  const { state, call } = await fixture(t, { histories: { p1: { id: 'p1', processDefinitionId: 'xac-nhan-sinh-vien:2:1', endTime: '2026-10-31T02:00:00.000Z', endActivityId: 'end-approved-2' } } })
  assert.equal((await call('/api/requests/p1/timeline', undefined, 'GET')).json().status, 'Hoàn thành')
  state.vars = { ...state.vars, approvalTrail: JSON.stringify([{ step: 'Duyệt', by: 'canbo', at: '2026-10-31T01:00:00.000Z', decision: 'duyet' }]) }
  assert.equal((await call('/api/requests/p1/timeline', undefined, 'GET')).json().status, 'Đã duyệt')
})

test('a request removed or withdrawn before anyone decided reads cancelled in the list and in its timeline, with no refused step', async (t) => {
  const { call } = await fixture(t, { requests: [{ id: 1, process_instance_id: 'p1' }],
    histories: { p1: { id: 'p1', processDefinitionId: 'xac-nhan-sinh-vien:2:1', endTime: '2026-10-31T02:00:00.000Z', endActivityId: null } } })
  const [row] = (await call('/api/requests', undefined, 'GET')).json()
  assert.deepEqual([row.status, row.done], ['Đã hủy', true])
  assert.match(row.guidance.summary, /đã hủy/)
  const timeline = (await call('/api/requests/p1/timeline', undefined, 'GET')).json()
  assert.equal(timeline.status, 'Đã hủy')
  assert.deepEqual(timeline.steps, [])
})

test('history variable reads ask for up to 1000', async (t) => {
  const { state, call } = await fixture(t, { requests: [{ id: 1, process_instance_id: 'p1' }] })
  await call('/api/requests', undefined, 'GET')
  await call('/api/requests/p1/timeline', undefined, 'GET')
  const reads = state.paths.filter((p) => p.path.includes('historic-variable-instances'))
  assert.ok(reads.length >= 2 && reads.every((p) => p.path.endsWith('size=1000')))
})

const STAFF_FORM = { formProperties: [{ id: 'soLieu', name: 'Số liệu', type: 'long', writable: true, required: true }] }
const staffTask = { id: 't1', taskDefinitionKey: 'nhap', processInstanceId: 'p1', assignee: null, name: 'Phòng TC nhập số liệu' }
const staffFixture = (t: TestContext, extra: Partial<WorkflowState> = {}) => fixture(t, { task: staffTask, user: { username: 'tc1', name: 'Kế toán', roles: ['ctsv'], token: 'user' },
  route: (path) => (path.startsWith('/workflow/form/form-data?taskId') ? STAFF_FORM : undefined), ...extra })

test('a member of the candidate group completes a staff step: typed values and _by only, no trail', async (t) => {
  const { state, call } = await staffFixture(t)
  const res = await call('/api/tasks/t1', { values: { soLieu: '1200' } })
  assert.equal(res.statusCode, 200, res.body)
  const complete = state.writes.find((w) => w.path === '/workflow/runtime/tasks/t1')
  assert.deepEqual(complete!.body!.variables, [{ name: 'soLieu', type: 'long', value: 1200 }, { name: 'nhap_by', type: 'string', value: 'tc1' },
    { name: 'lastCompleter', type: 'string', value: 'tc1', scope: 'local' }])
})

test('a user outside the candidate groups cannot complete a staff step', async (t) => {
  const { state, call } = await staffFixture(t, { user: { username: 'x1', name: 'Khác', roles: ['khac'], token: 'user' } })
  assert.equal((await call('/api/tasks/t1', { values: { soLieu: '1200' } })).statusCode, 403)
  assert.equal(state.writes.some((w) => w.path === '/workflow/runtime/tasks/t1'), false)
})

test('GET a staff task answers mode staff with linked data and no rule', async (t) => {
  const { state, call } = await staffFixture(t)
  const body = (await call('/api/tasks/t1', undefined, 'GET')).json()
  assert.equal(body.mode, 'staff')
  assert.equal(body.rule, null)
  assert.deepEqual(body.staffData, [])
  assert.ok(state.paths.some((p) => p.path === '/data/nguon_du_lieu'))
})

test('a review task is mode review and lists what the staff steps that ran entered', async (t) => {
  const officer = { username: 'officer', name: 'CB', roles: ['ctsv'], token: 'user' }
  const plain = await fixture(t, { user: officer })
  const r = await plain.call('/api/tasks/t1', undefined, 'GET'); assert.equal(r.json().mode, 'review', r.body)
  const staffUserTask = '<userTask id="nhap" name="Phòng TC nhập số liệu" flowable:candidateGroups="tc"><extensionElements><flowable:formProperty id="soLieu" name="Số liệu" type="long"/></extensionElements></userTask>'
  const { call } = await fixture(t, { bpmnXml: BPMN_XML.replace('<userTask id="ctsvReview"', `${staffUserTask}<userTask id="ctsvReview"`), user: officer, vars: { initiator: 'sv1', nhap_by: 'tc1', soLieu: 1200 } })
  const body = (await call('/api/tasks/t1', undefined, 'GET')).json()
  assert.deepEqual(body.staffData, [{ step: 'Phòng TC nhập số liệu', fields: [{ id: 'soLieu', name: 'Số liệu', value: '1.200' }] }])
})

test('the supplement task is mode supplement with no staff data', async (t) => {
  const { call } = await fixture(t, { task: { id: 't1', taskDefinitionKey: 'supplement', processInstanceId: 'p1', assignee: 'sv1', name: 'Bổ sung' } })
  const body = (await call('/api/tasks/t1', undefined, 'GET')).json()
  assert.equal(body.mode, 'supplement')
  assert.deepEqual(body.staffData, [])
})

test('batch approval skips a staff task', async (t) => {
  const { state, call } = await staffFixture(t)
  const res = (await call('/api/tasks/batch', { ids: ['t1'] })).json()
  assert.deepEqual(res.done, [])
  assert.equal(res.skipped[0].id, 't1')
  assert.equal(res.skipped[0].message, 'Việc "Phòng TC nhập số liệu" không phải bước duyệt, hãy mở để xử lý')
  assert.equal(state.writes.some((w) => w.path === '/workflow/runtime/tasks/t1'), false)
})

test('the system process is in no catalog and cannot be started, although it names no starter group', async (t) => {
  // Without the filters every assertion below fails: the system definition is listed (no starter group reads as open to
  // everyone), started, read for the administrator's list, and answers 403 rather than 404 in the designer.
  const SYSTEM = { id: 'xac-nhan-lien-thong:1:9', key: 'xac-nhan-lien-thong', name: 'Xác nhận dữ liệu của phòng', version: 1, deploymentId: 'dep-system' }
  const OTHER = { id: 'xac-nhan-sinh-vien:2:1', key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên', version: 2, deploymentId: 'dep-x' }
  const { state, call } = await fixture(t, { route: (path) => {
    if (path === '/workflow/repository/process-definitions?key=xac-nhan-lien-thong&latest=true') return { total: 1, data: [SYSTEM] }
    if (path.startsWith('/workflow/repository/process-definitions?key=')) return undefined
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 2, data: [OTHER, SYSTEM] }
    if (path === `/workflow/repository/process-definitions/${encodeURIComponent(SYSTEM.id)}`) return SYSTEM
    if (path === `/workflow/repository/process-definitions/${encodeURIComponent(SYSTEM.id)}/identitylinks`) return []
    return undefined
  } })
  const touchedSystem = () => state.paths.some((p) => p.path.includes(encodeURIComponent(SYSTEM.id)) || p.path.includes('dep-system'))
  const catalog = await call('/api/processes', undefined, 'GET')
  assert.equal(catalog.statusCode, 200, catalog.body)
  assert.deepEqual(catalog.json().map((p: { key: string }) => p.key), ['xac-nhan-sinh-vien'])
  assert.equal(touchedSystem(), false, 'the catalog never reads it')
  assert.equal((await call('/api/requests', { processId: SYSTEM.id, values: { title: 'x' } })).statusCode, 403)
  assert.equal(state.writes.some((w) => w.path === '/workflow/runtime/process-instances'), false, 'nothing started')
  state.user = { username: 'qt', name: 'Quản trị', roles: ['quan-tri-quy-trinh'], token: 'user' }
  state.paths.length = 0
  const admin = await call('/api/admin/processes', undefined, 'GET')
  assert.equal(admin.statusCode, 200, admin.body)
  assert.equal(touchedSystem(), false, 'nor does the administrator\'s list')
  assert.equal((await call('/api/admin/canvas/process/xac-nhan-lien-thong', undefined, 'GET')).statusCode, 404)
})

test('a task names the key of its process, which the web reads to show a confirmation panel', async (t) => {
  const { state, call } = await fixture(t)
  state.user = { username: 'officer', roles: ['ctsv'] }
  const detail = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(detail.statusCode, 200, detail.body)
  assert.equal(detail.json().processKey, 'xac-nhan-sinh-vien')
  assert.deepEqual(detail.json().ghi, [])
})

test('a review task lists the process write blocks, skips system processes, and survives unreadable BPMN', async (t) => {
  const supplierXml = readFileSync(new URL('../../processes/doanh-nghiep/dang-ky-nha-cung-cap.bpmn20.xml', import.meta.url), 'utf8')
  const ncc = { view: 'ngoai_nha_cung_cap', nhan: 'Nhà cung cấp (phần mềm Mua hàng)', phong_ban: 'Phòng Mua hàng', ca_nhan: false, cot_nhom_duyet: [], cot: {} }
  const logs: Record<string, unknown>[] = []
  const { state, call } = await fixture(t, {
    logger: { level: 'warn', stream: { write: (line: string) => logs.push(JSON.parse(line)) } },
    bpmnXml: supplierXml,
    user: { username: 'tp.mh', roles: ['ctsv'], token: 'user' },
    route: (path) => (path === '/data/nguon_du_lieu' ? [...Object.values(SOURCES), ncc] : undefined),
  })
  const withWrite = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(withWrite.statusCode, 200, withWrite.body)
  assert.deepEqual(withWrite.json().ghi, [{ nguon: 'Nhà cung cấp (phần mềm Mua hàng)', phongBan: 'Phòng Mua hàng', thaoTac: 'them' }])

  state.route = (path) => {
    if (path === '/workflow/runtime/process-instances/p1') return { processDefinitionId: 'xac-nhan-lien-thong:1:5', processDefinitionName: 'Xác nhận dữ liệu của phòng' }
    if (path === '/data/nguon_du_lieu') return [...Object.values(SOURCES), ncc]
    return undefined
  }
  const sys = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(sys.statusCode, 200)
  assert.deepEqual(sys.json().ghi, [])

  state.route = undefined
  state.bpmnXml = '<broken'
  const broken = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(broken.statusCode, 200, broken.body)
  assert.deepEqual(broken.json().ghi, [])
  assert.ok(logs.some((l) => /write blocks unavailable/.test(String(l.msg))))
})

test('bulk approval never completes a confirmation of the knowledge graph', async (t) => {
  const { state, call } = await fixture(t, { task: { id: 't1', taskDefinitionKey: 'confirmSource', processInstanceId: 'p1',
    processDefinitionId: 'xac-nhan-lien-thong:1:5', assignee: null, name: 'Xác nhận nguồn dữ liệu' } })
  state.user = { username: 'officer', roles: ['ctsv'] }
  const res = await call('/api/tasks/batch', { ids: ['t1'], values: {} })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().done, [])
  assert.match(res.json().skipped[0].message, /là xác nhận dữ liệu của phòng, hãy mở để xử lý/)
  assert.equal(state.writes.some((w) => w.path === '/workflow/runtime/tasks/t1'), false)
})

test('a failing graph sync or live screen never turns a created request or a decision into an error', async (t) => {
  const { state, call } = await fixture(t)
  state.touchFails = true
  state.liveFails = true
  const created = await call('/api/requests', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'Đi xe buýt' } })
  assert.equal(created.statusCode, 200, created.body)
  state.user = { username: 'officer', roles: ['ctsv'] }
  state.task.processDefinitionId = 'xac-nhan-sinh-vien:2:1'
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'duyet', comment: 'Ok' } })).statusCode, 200)
})

test('a failing graph sync does not drop the live event; the process key comes from the definition id when Flowable sends no key', async (t) => {
  const { state, call } = await fixture(t)
  state.touchFails = true
  state.noKey = true
  const created = await call('/api/requests', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'Đi xe buýt' } })
  assert.equal(created.statusCode, 200, created.body)
  assert.deepEqual(state.events, [{ loai: 'gui', quyTrinh: 'xac-nhan-sinh-vien' }])
  assert.equal(state.paths.find((p) => p.path === '/data/requests')!.body!.process_key, 'xac-nhan-sinh-vien')
})

test('nobody decides on a case they sent: single 403, batch skipped, the supplement step and other people still work', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'sv1', roles: ['ctsv'] } })
  const own = await call('/api/tasks/t1', { values: { decision: 'duyet', comment: 'Ok' } })
  assert.equal(own.statusCode, 403)
  assert.match(own.json().message ?? own.body, /nên không tự duyệt được/)
  assert.equal(state.writes.length, 0)
  assert.equal((await call('/api/tasks/t1', undefined, 'GET')).json().ownRequest, true)
  state.queryTasks = [{ id: 't1', taskDefinitionKey: 'ctsvReview', name: 'Phòng CTSV duyệt', variables: [{ name: 'initiator', value: 'sv1' }] }]
  assert.equal((await call('/api/tasks', undefined, 'GET')).json()[0].ownRequest, true)
  const batch = await call('/api/tasks/batch', { ids: ['t1'] })
  assert.equal(batch.statusCode, 200, batch.body)
  assert.deepEqual(batch.json().done, [])
  assert.match(batch.json().skipped[0].message, /nên không tự duyệt được/)
  // The assistant's opinion is for whoever decides: the answer to the sender is the same whatever it is.
  for (const aiVerdict of ['can-luu-y', 'khong-kha-dung', '']) {
    state.vars = { ...state.vars, aiVerdict }
    assert.deepEqual((await call('/api/tasks/batch', { ids: ['t1'] })).json(), batch.json(), aiVerdict)
  }
  state.user = { username: 'officer', roles: ['ctsv'] }
  assert.equal((await call('/api/tasks/t1', undefined, 'GET')).json().ownRequest, false)
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'bo-sung', comment: 'Nêu rõ tuyến xe' } })).statusCode, 200)
  state.user = { username: 'sv1', roles: ['sinh-vien'] }
  assert.equal((await call('/api/tasks/t1', { values: { title: 'Đi xe buýt tuyến 19', docType: 'xe-buyt' } })).statusCode, 200)
})

test('a request that only its sender could approve is refused before anything starts, and the check before sending says so', async (t) => {
  const { state, call } = await fixture(t, { holders: { ctsv: ['sv1'], 'ban-giam-doc': ['sv1'] } })
  const body = { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'Đi xe buýt' } }
  const res = await call('/api/requests', body)
  assert.deepEqual([res.statusCode, res.json().code], [409, 'self-approval'])
  assert.match(res.json().message, /^Chưa gửi được: bước “Phòng CTSV duyệt” chỉ có bạn duyệt được.*thêm một người vào/)
  assert.deepEqual(state.writes.filter((w) => w.path.startsWith('/workflow/runtime') || w.path.startsWith('/data/requests')), [])
  const check = (await call('/api/agent/preflight', { ...body, rulesOnly: true })).json()
  assert.match(check.nextSteps[0], /^Chưa gửi được/)
  assert.equal(check.blocked, res.json().message)
  state.holders = undefined
  const other = await fixture(t, { holders: { ctsv: ['sv1', 'officer'], 'ban-giam-doc': ['sv1'] } })
  assert.equal('blocked' in (await other.call('/api/agent/preflight', body)).json(), false)
  assert.equal((await other.call('/api/requests', body)).statusCode, 200)
})

test('a review that went to the next level: the sender reads who decides, whoever decides reads why, the history has it', async (t) => {
  const up = JSON.stringify([{ task: 't1', step: 'Phòng CTSV duyệt', at: '2026-12-23T01:00:00.000Z', to: 'ban-giam-doc', name: 'Ban Giám đốc' }])
  const { state, call } = await fixture(t, { user: { username: 'sv1', roles: ['ctsv'], token: 'user' }, requests: [{ id: 1, process_instance_id: 'p1', title: 'T' }] })
  state.vars.lastLevelUp = up
  assert.equal((await call('/api/tasks/t1', undefined, 'GET')).json().ownRequestNote, 'Ban Giám đốc sẽ duyệt.')
  assert.match((await call('/api/tasks/t1', { values: { decision: 'duyet' } })).json().message, /nên không tự duyệt được. Ban Giám đốc sẽ duyệt.$/)
  assert.match((await call('/api/requests', undefined, 'GET')).json()[0].guidance.summary, /đang chờ Ban Giám đốc ở bước Phòng CTSV duyệt/)
  assert.deepEqual((await call('/api/requests/p1/timeline', undefined, 'GET')).json().events.map((e: { text: string }) => e.text), ['Chuyển Ban Giám đốc duyệt bước Phòng CTSV duyệt, vì bạn là người duyệt duy nhất của bước này'])
  state.user = { username: 'officer', roles: ['ctsv'] }
  assert.match((await call('/api/tasks/t1', undefined, 'GET')).json().escalation, /người duyệt duy nhất/)
})

test('staff receive only permitted context, changes and linked fields and cannot inject another field', async (t) => {
  const policy = '<dataObject id="taskFields" name="taskFields"><extensionElements><flowable:value>{"nhap":{"read":["title","sv_class_name"],"write":["soLieu"]}}</flowable:value></extensionElements></dataObject>'
  const { call, state } = await staffFixture(t, {
    task: { ...staffTask, processDefinitionId: 'xac-nhan-sinh-vien:2:1' },
    bpmnXml: BPMN_XML.replace('</process>', policy + '<userTask id="nhap"><extensionElements><flowable:formProperty id="soLieu" type="long"/></extensionElements></userTask></process>'),
    vars: { ...LOOKED_UP, initiator: 'sv1', title: 'Ghi danh lần hai', note: 'private-fee', sv_full_name: 'private-student',
      comment: 'private-comment', aiVerdict: 'hop-le', aiReview: 'private-review', issueError: 'private-details',
      revisionHistory: JSON.stringify([{ comment: 'private-revision', changes: [] }]),
      supplementChanges: JSON.stringify([{ id: 'note', before: 'private-fee', after: 'private-change' }]) },
  })
  const res = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.doesNotMatch(res.body, /private-/)
  assert.deepEqual(res.json().details.map((d: { id: string }) => d.id), ['title'])
  assert.equal(res.json().linked[0].fields[0].value, 'K22')
  assert.equal((await call('/api/tasks/t1', { values: { soLieu: 1, note: 'no' } })).statusCode, 400)
  assert.ok(!state.writes.some((w) => w.path === '/workflow/runtime/tasks/t1'))
  assert.equal((await call('/api/tasks/t1', { values: { soLieu: 1 } })).statusCode, 200)
})

test('inbox uses the running definition for each version of the same staff step', async (t) => {
  const ids = ['enroll:1:a', 'enroll:2:b']
  const { call } = await staffFixture(t, {
    queryTasks: ids.map((id) => ({ ...staffTask, id, processDefinitionId: id, variables: [] })),
    route: (path, opts) => opts.raw ? BPMN_XML.replace('Giấy xác nhận sinh viên', path.includes('1') ? 'Old enrollment' : 'New enrollment')
      .replace('userTask id="ctsvReview"', 'userTask id="nhap"').replace('id="decision"', 'id="amount"') : undefined,
  })
  const rows = (await call('/api/tasks', undefined, 'GET')).json()
  assert.deepEqual(rows.map((r: { processDefinitionId: string }) => r.processDefinitionId), ids)
  assert.deepEqual(rows.map((r: { process: string }) => r.process), ['Old enrollment', 'New enrollment'])
  assert.equal(rows[0].mode, 'staff')
})

test('a previously opened staff task rechecks membership on read and write after revocation', async (t) => {
  const { call, state } = await staffFixture(t, { vars: { title: 'Private enrollment' } })
  assert.match((await call('/api/tasks/t1', undefined, 'GET')).body, /Private enrollment/)
  state.user = { username: 'tc1', roles: [] }
  assert.deepEqual((await call('/api/tasks', undefined, 'GET')).json(), [])
  assert.ok(!state.paths.some((p) => p.path === '/workflow/query/tasks' && p.body?.candidateGroupIn))
  const read = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(read.statusCode, 403)
  assert.doesNotMatch(read.body, /Private enrollment/)
  assert.equal((await call('/api/tasks/t1', { values: { soLieu: 2 } })).statusCode, 403)
  assert.ok(!state.writes.some((w) => w.path === '/workflow/runtime/tasks/t1'))
})

test('the sender reads why a step was passed over, and what the request asks for', async (t) => {
  const vars = { initiator: 'sv1', title: 'Máy tính', soTien: 96_000_000, ledgerAmount: 'soTien', ledgerUnit: 'cb_don_vi', capDuyet: 'ban-giam-doc', lyDoChuyenCap: 'Vượt mức Trưởng phòng được duyệt' }
  const { state, call } = await fixture(t, { bpmnXml: readFileSync(new URL('../../processes/doanh-nghiep/mua-sam.bpmn20.xml', import.meta.url), 'utf8'), vars,
    task: { id: 't1', taskDefinitionKey: 'bgdReview', processInstanceId: 'p1', assignee: null, name: 'Ban Giám đốc duyệt' },
    requests: [{ id: 1, process_instance_id: 'p1', process_key: 'mua-sam', title: 'Máy tính' }],
    histories: { p1: { processDefinitionId: 'mua-sam:1:1', processDefinitionName: 'Đề nghị mua sắm' } },
    history: [{ id: 'p1', processDefinitionId: 'mua-sam:1:1', variables: Object.entries(vars).map(([name, value]) => ({ name, value })) }] })
  const read = async () => (await call('/api/requests/p1/timeline', undefined, 'GET')).json()
  assert.deepEqual((await read()).passedOver, { steps: ['Trưởng phòng duyệt'], reason: 'Vượt mức Trưởng phòng được duyệt' })
  assert.equal((await call('/api/requests', undefined, 'GET')).json()[0].amount, 96_000_000)
  state.vars = { ...vars, dm_nguong_truong_phong: 50_000_000, dm_con_lai: 90_000_000 }
  assert.equal((await read()).passedOver.reason, 'Vượt mức Trưởng phòng được duyệt (50.000.000 đ)')
  state.vars = { ...state.vars, lyDoChuyenCap: 'Vượt phần ngân sách còn lại của đơn vị' }
  assert.equal((await read()).passedOver.reason, 'Vượt phần ngân sách còn lại của đơn vị')
  assert.doesNotMatch(JSON.stringify(await read()), /90[. ]?000[. ]?000/, 'what is left of the budget is not told')
  state.vars = { ...vars, lyDoChuyenCap: '' }
  assert.equal((await read()).passedOver, null)
})

test('after the sender answered, their answer is a step and whoever asked reads it next, also before a step is open', async (t) => {
  const trail = [{ step: 'Phòng CTSV duyệt', by: 'cb', byName: 'Trần Thị Bình', at: '2026-10-30T02:00:00.000Z', decision: 'bo-sung', comment: 'Ghi rõ tuyến' }]
  const { state, call } = await fixture(t, { currentTasks: [], histories: { p1: { id: 'p1', processDefinitionId: 'xac-nhan-sinh-vien:2:1', startTime: '2026-10-30T01:00:00.000Z' } } })
  state.vars = { ...state.vars, approvalTrail: JSON.stringify(trail), revisionHistory: JSON.stringify([{ at: '2026-10-30T03:00:00.000Z', actor: 'sv1', changes: [] }]) }
  const read = async () => (await call('/api/requests/p1/timeline', undefined, 'GET')).json()
  const steps = (body: { steps: { id: string; state: string; byName?: string; who?: string }[] }) => body.steps.map((s) => [s.id, s.state, s.byName ?? s.who])
  const waiting = await read()
  assert.deepEqual(steps(waiting), [['ctsvReview', 'done', 'Trần Thị Bình'], ['supplement', 'done', 'Bạn'], ['ctsvReview', 'next', 'Phòng Công tác sinh viên'], ['issue', 'next', undefined]])
  assert.deepEqual([waiting.running, waiting.canWithdraw, waiting.asksMore], [true, false, false])
  state.currentTasks = undefined
  const open = await read()
  assert.deepEqual(steps(open).slice(1, 3), [['supplement', 'done', 'Bạn'], ['ctsvReview', 'current', undefined]])
  assert.equal(open.asksMore, true, 'that step can ask again')
})

test('a head who has just sent reads at once that the directors look at it, and never that they do themselves', async (t) => {
  const vars = { initiator: 'tp1', title: 'Máy tính', cb_nhom_truong_don_vi: 'tp-mkt' }
  const { state, call } = await fixture(t, { bpmnXml: readFileSync(new URL('../../processes/doanh-nghiep/mua-sam.bpmn20.xml', import.meta.url), 'utf8'), vars, holders: { 'tp-mkt': ['tp1'], 'ban-giam-doc': ['gd'] },
    user: { username: 'tp1', name: 'Trần Văn Minh', roles: ['nhan-vien', 'tp-mkt'], token: 'user' }, requests: [{ id: 1, process_instance_id: 'p1', process_key: 'mua-sam', title: 'Máy tính' }],
    histories: { p1: { processDefinitionId: 'mua-sam:1:1', processDefinitionName: 'Đề nghị mua sắm', variables: Object.entries(vars).map(([name, value]) => ({ name, value })) } },
    route: (path) => path === '/data/vai_tro?select=ma,ten' ? [{ ma: 'tp-mkt', ten: 'Trưởng phòng Marketing' }, { ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }] : path.startsWith('/data/vai_tro?ma=eq.ban-giam-doc') ? [{ ten: 'Ban Giám đốc' }] : undefined })
  const opened = (ago: number) => { state.currentTasks = [{ id: 't1', taskDefinitionKey: 'tpReview', processInstanceId: 'p1', assignee: null, name: 'Trưởng phòng duyệt', createTime: new Date(Date.now() - ago).toISOString() }] }
  const holders = async () => [(await call('/api/requests/p1/timeline', undefined, 'GET')).json().guidance.holder, (await call('/api/requests', undefined, 'GET')).json()[0].guidance.holder]
  opened(2_000)
  for (const holder of await holders()) assert.deepEqual(holder, { name: 'Ban Giám đốc', instead: 'Trưởng phòng Marketing' })
  assert.ok(!state.writes.some((w) => w.path.endsWith('/variables')), 'only said; the platform hands it over')
  opened(10 * 60_000)
  for (const holder of await holders()) assert.deepEqual(holder, { name: 'Trưởng phòng Marketing' }, 'a hand-over that did not happen is not claimed')
})

test('right after sending the supplier is named already, before the case has looked it up', async (t) => {
  const vars = { initiator: 'sv1', title: 'Máy tính', mstNcc: '0310999888' }
  const { state, call } = await fixture(t, { bpmnXml: readFileSync(new URL('../../processes/doanh-nghiep/mua-sam.bpmn20.xml', import.meta.url), 'utf8'), vars, currentTasks: [],
    histories: { p1: { processDefinitionId: 'mua-sam:1:1', processDefinitionName: 'Đề nghị mua sắm' } },
    route: (path) => path.startsWith('/data/ekg_nguon?') ? [{ view: 'mh_ncc', khai_niem: { mst: 'Vendor.taxCode', ten: 'Vendor.name' }, phong_ban: 'Phòng Mua hàng', ca_nhan: false }]
      : path === '/data/mh_ncc_mst?mst=eq.0310999888&select=ten&limit=1' ? [{ ten: 'Công ty An Phát' }] : undefined })
  const payee = async () => (await call('/api/requests/p1/timeline', undefined, 'GET')).json().sent.find((f: { id: string }) => f.id === 'mstNcc')
  assert.equal((await payee()).named, 'Công ty An Phát (0310999888)')
  state.vars = { ...vars, mstNcc: '0310999888', ncc_found: 'true', ncc_mst: '0310999888', ncc_ten: 'Công ty An Phát' }
  const before = state.paths.length
  assert.equal((await payee()).named, 'Công ty An Phát (0310999888)')
  assert.ok(!state.paths.slice(before).some((p) => p.path.startsWith('/data/mh_ncc_mst')), 'what the case found is not asked again')
})

test('the sender who corrects a returned request finds the supplier by name there too; whoever reviews gets no such field', async (t) => {
  const form = [{ id: 'mstNcc', name: 'Nhà cung cấp', writable: true, type: 'string' }, { id: 'tenNcc', name: 'Tên nhà cung cấp', writable: true, type: 'string' }]
  const { call } = await fixture(t, { bpmnXml: readFileSync(new URL('../../processes/doanh-nghiep/mua-sam.bpmn20.xml', import.meta.url), 'utf8'), vars: { initiator: 'sv1', title: 'Máy tính' },
    task: { id: 't1', taskDefinitionKey: 'supplement', processInstanceId: 'p1', assignee: 'sv1', name: 'Bổ sung đề nghị' },
    route: (path) => path.startsWith('/workflow/form/form-data?') ? { formProperties: form }
      : path.startsWith('/data/ekg_nguon?') ? [{ view: 'mh_ncc', khai_niem: { mst: 'Vendor.taxCode', ten: 'Vendor.name' }, phong_ban: 'Phòng Mua hàng', ca_nhan: false }] : undefined })
  const res = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().form.map((f: { id: string; supplier?: unknown }) => [f.id, f.supplier]), [['mstNcc', { department: 'Phòng Mua hàng', nameField: 'tenNcc' }], ['tenNcc', undefined]])
})

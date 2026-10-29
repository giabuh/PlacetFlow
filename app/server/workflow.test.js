// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from './index.js'
import { HttpError } from './forms.js'

const fields = [
  { id: 'docType', name: 'Loại giấy', writable: true, required: true, type: 'enum', enumValues: [{ id: 'xe-buyt', name: 'Đi xe buýt' }] },
  { id: 'title', name: 'Mục đích', writable: true, required: true, type: 'string' },
  { id: 'note', name: 'Ghi chú', writable: true, type: 'string' },
]

async function fixture(t, options = {}) {
  const state = {
    writes: [], user: { username: 'sv1', roles: ['sinh-vien'], token: 'user' },
    task: { id: 't1', taskDefinitionKey: 'ctsvReview', processInstanceId: 'p1', assignee: null, name: 'Phòng CTSV duyệt' },
    vars: { initiator: 'sv1', docType: 'xe-buyt', title: 'Đi xe buýt', note: 'Cũ', aiVerdict: 'hop-le', comment: 'Nêu rõ tuyến xe' },
    ...options,
  }
  const app = await buildApp({ logger: false,
    verifyUser: async (header) => { if (!header) throw new HttpError(401, 'Chưa đăng nhập'); return state.user },
    bffToken: async () => 'service',
    reviewNote: state.reviewNote ?? (async () => ({ flag: false, reason: '' })),
    suggestClarification: async () => ({ comment: 'Em bổ sung mục đích cụ thể giúp phòng.' }),
    summarizeObstacles: state.summarizeObstacles ?? (async () => ({ groups: [] })),
    draftForm: async () => ({ docType: 'xe-buyt', title: 'Đi xe buýt' }),
    putFile: async (key, body) => { state.file = { key, body } },
    getFile: async () => new Response('%PDF-test', { headers: { 'Content-Type': 'application/pdf' } }),
    gw: async (_token, path, opts = {}) => {
      if (opts.method && opts.method !== 'GET') state.writes.push({ path, ...opts })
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
        state.vars = { ...state.vars, ...Object.fromEntries(opts.body.variables.map((v) => [v.name, v.value])) }
        state.task = opts.body.variables.some((v) => v.name === 'decision' && v.value === 'bo-sung')
          ? { ...state.task, taskDefinitionKey: 'supplement', assignee: 'sv1', name: 'Bổ sung thông tin' }
          : { ...state.task, taskDefinitionKey: 'ctsvReview', assignee: null, name: 'Phòng CTSV duyệt' }
        return null
      }
      if (path === '/workflow/runtime/process-instances/p1') return { processDefinitionId: 'xac-nhan-sinh-vien:2:1', processDefinitionName: 'Giấy xác nhận sinh viên' }
      if (path === '/workflow/runtime/process-instances' && opts.method === 'POST') return { id: 'p1', processDefinitionKey: 'xac-nhan-sinh-vien' }
      if (path === '/data/requests') {
        if (state.failInsert) throw new Error('database down')
        return [{ id: 1, ...opts.body }]
      }
      if (path.startsWith('/data/requests?')) return state.requests ?? []
      if (path.startsWith('/workflow/history/historic-process-instances/')) return state.histories?.[path.split('/').at(-1)] ?? { processDefinitionName: 'Giấy xác nhận sinh viên' }
      if (path.startsWith('/workflow/runtime/tasks?')) return { data: state.currentTasks ?? [state.task] }
      if (path.startsWith('/data/document_list?')) return state.documents ?? []
      if (path === '/data/rpc/verify_document') return state.publicDocument ?? { status: 'khong-ton-tai' }
      if (path === '/data/rpc/check_eligibility') { state.ruleInput = opts.body.p; return { ok: true, reasons: [] } }
      if (path.startsWith('/data/students?')) return [{ student_id: 'sv1', status: 'dang-hoc' }]
      if (path.startsWith('/workflow/history/historic-process-instances?')) return { total: state.history?.length ?? 0, data: state.history ?? [] }
      if (path.startsWith('/workflow/history/historic-variable-instances?')) {
        const id = new URLSearchParams(path.split('?')[1]).get('processInstanceId')
        return { data: Object.entries(state.variablesByProcess?.[id] ?? state.vars).map(([name, value]) => ({ variable: { name, value } })) }
      }
      if (path === '/workflow/query/tasks') return { data: state.queryTasks ?? [] }
      throw new Error(`Unexpected gateway request: ${path}`)
    },
  })
  t.after(() => app.close())
  const call = (url, payload, method = 'POST') => app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...(payload === undefined ? {} : { payload }) })
  return { app, state, call }
}

test('preflight checks incomplete draft using own identity and never creates a workflow', async (t) => {
  const { state, call } = await fixture(t)
  const res = await call('/api/agent/preflight', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', initiator: 'sv2' } })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().missing, [{ id: 'title', name: 'Mục đích' }])
  assert.equal(state.ruleInput.initiator, 'sv1')
  assert.equal(state.writes.some((w) => w.path === '/workflow/runtime/process-instances'), false)
  assert.equal((await call('/api/agent/preflight', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'fake' } })).statusCode, 400)
})

test('preflight respects start permissions and new routes require authentication', async (t) => {
  const { state, app, call } = await fixture(t)
  state.user = { username: 'officer', roles: ['ctsv'] }
  assert.equal((await call('/api/agent/preflight', { processId: 'xac-nhan-sinh-vien:2:1', values: {} })).statusCode, 403)
  assert.equal((await app.inject({ method: 'GET', url: '/api/insights' })).statusCode, 401)
})

test('staff requests supplement with a question; only owner edits original fields and sees changes', async (t) => {
  const { state, call } = await fixture(t)
  state.user = { username: 'officer', roles: ['ctsv'] }
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'bo-sung', comment: ' ' } })).statusCode, 400)
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'bo-sung', comment: 'Nêu rõ tuyến xe' } })).statusCode, 200)
  state.user = { username: 'sv2', roles: ['sinh-vien'] }
  assert.equal((await call('/api/tasks/t1', { values: { title: 'Hack', docType: 'xe-buyt' } })).statusCode, 403)
  state.user = { username: 'sv1', roles: ['sinh-vien'] }
  const res = await call('/api/tasks/t1', { values: { title: 'Đi xe buýt tuyến 19', docType: 'xe-buyt', initiator: 'sv2', aiVerdict: 'hop-le' } })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(state.vars.initiator, 'sv1')
  assert.equal(state.vars.aiVerdict, '')
  assert.equal(state.vars.note, '')
  assert.equal(JSON.parse(state.vars.revisionHistory)[0].changes[0].after, 'Đi xe buýt tuyến 19')
  state.user = { username: 'officer', roles: ['ctsv'] }
  const detail = await call('/api/tasks/t1', undefined, 'GET')
  assert.equal(detail.statusCode, 200, detail.body)
  assert.equal(detail.json().changes[0].before, 'Đi xe buýt')
})

test('student supplement tasks cannot be bulk-approved even with old hop-le verdict', async (t) => {
  const { call } = await fixture(t, { task: { id: 't1', taskDefinitionKey: 'supplement', processInstanceId: 'p1', assignee: 'sv1' } })
  const res = await call('/api/tasks/batch', { ids: ['t1'] })
  assert.equal(res.statusCode, 403)
})

test('insights are staff-only and empty reports do not require an AI call', async (t) => {
  const { state, call } = await fixture(t)
  assert.equal((await call('/api/insights', undefined, 'GET')).statusCode, 403)
  state.user = { username: 'officer', roles: ['ctsv'] }
  const res = await call('/api/insights', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().total, 0)
  assert.deepEqual(res.json().groups, [])
})

test('preflight model outage stays unavailable and keeps deterministic rule results', async (t) => {
  const { call } = await fixture(t, { reviewNote: async () => { throw new Error('model down') } })
  const res = await call('/api/agent/preflight', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'Đi xe buýt' } })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().verdict, 'khong-kha-dung')
  assert.equal(res.json().rule.ok, true)
  assert.equal(res.json().ai, null)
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

test('insight model failure preserves counts and rejects unsupported evidence', async (t) => {
  const { call } = await fixture(t, {
    user: { username: 'officer', roles: ['ctsv'] }, history: [{ id: 'p1', endActivityId: 'end-rejected' }],
    summarizeObstacles: async () => ({ groups: [{ title: 'Bịa', requestIds: ['not-a-real-case'], suggestion: 'x' }] }),
  })
  const res = await call('/api/insights', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().total, 1)
  assert.equal(res.json().rejected, 1)
  assert.equal(res.json().aiAvailable, false)
  assert.deepEqual(res.json().groups, [])
})

test('insights constrain model input and calculate group counts from source case ids', async (t) => {
  let sample
  const { call } = await fixture(t, {
    user: { username: 'officer', roles: ['ctsv'] },
    history: Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, endActivityId: 'end-rejected' })),
    summarizeObstacles: async (cases) => {
      sample = cases
      return { groups: [{ title: 'Mục đích chưa rõ', requestIds: ['p0', 'p0', 'p1'], suggestion: 'Thêm ví dụ' }] }
    },
  })
  const res = await call('/api/insights', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(sample.length, 12)
  assert.equal(sample.some((c) => 'initiator' in c || 'student_id' in c), false)
  assert.equal(res.json().total, 20)
  assert.equal(res.json().groups[0].count, 2)
  assert.equal(res.json().groups[0].examples.length, 2)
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
  const variables = state.writes.find((w) => w.path === '/workflow/runtime/process-instances').body.variables
  assert.equal(variables.find((v) => v.name === 'initiator').value, 'sv1')
  assert.equal((await call('/api/requests', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt' } })).statusCode, 400)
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
  assert.equal(detail.json().form.find((f) => f.id === 'title').value, 'Đi xe buýt')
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
})

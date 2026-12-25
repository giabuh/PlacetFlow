// SPDX-License-Identifier: Apache-2.0
// The routes of spec 9 (D4) through the real app with a fake gateway and a fake question service.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import type { HoiDapUserLike } from '../types.ts'

const VARS: Record<string, unknown> = { initiator: 'nv.mkt', title: 'Mua bản quyền', soTien: 45_000_000, donVi: 'mkt', fieldMeanings: 'soTien=amount, donVi=unit' }
const list = (o: Record<string, unknown>) => Object.entries(o).map(([name, value]) => ({ name, value }))

async function harness(t: TestContext) {
  const state: {
    review: boolean
    vars: Record<string, unknown>
    seen: unknown[][]
    catalogDown?: boolean
    head?: string
    nodeDown?: boolean
    task: { id: string; name: string; taskDefinitionKey: string; processInstanceId: string; processDefinitionId: string; assignee: string | null }
  } = { review: true, vars: VARS, seen: [],
    task: { id: 't1', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', processInstanceId: 'p1', processDefinitionId: 'mua-sam:1:5', assignee: null } }
  const gw = async (_token: string, path: string, opts: GwOptions = {}) => {
    if (opts.raw) return '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="p"/></definitions>'
    if (path === '/workflow/runtime/tasks/t1') return state.task
    if (path === '/workflow/runtime/tasks/t1/identitylinks') return [{ type: 'candidate', group: 'tp-mkt' }]
    if (path.startsWith('/workflow/form/form-data?taskId=')) {
      return { formProperties: state.review ? [{ id: 'decision', name: 'Quyết định', type: 'enum', writable: true, required: true, enumValues: [{ id: 'duyet' }] }]
        : [{ id: 'title', name: 'Tiêu đề', type: 'string', writable: true }] }
    }
    if (path === '/workflow/runtime/process-instances/p1/variables') return list(state.vars)
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 1, data: [{ id: 'mua-sam:1:5', key: 'mua-sam', name: 'Mua sắm' }] }
    if (path.startsWith('/data/cau_hinh?')) return []
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const gwDown = () => Object.assign(new HttpError(502, 'Nền tảng từ chối yêu cầu'), { detail: 'POST /data/rpc/ekg_hoi_nut -> 500' })
  const hoiDap = {
    catalog: async (user: HoiDapUserLike) => { state.seen.push(['catalog', user.token]); if (state.catalogDown) throw gwDown(); return { expense: true, units: [{ code: 'mkt', head: state.head ?? 'tp-mkt' }] } },
    ask: async (user: HoiDapUserLike, q: string) => { state.seen.push(['ask', q]); return { answer: { text: 'ok', by: 'ai' }, citations: [], steps: [], search: null } },
    node: async (user: HoiDapUserLike, key: string) => { state.seen.push(['node', key]); if (state.nodeDown) throw gwDown(); return { key } },
    similar: async (user: HoiDapUserLike, key: string) => { state.seen.push(['similar', key, user.token]); return { items: [], search: 'off' } },
  }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', hoiDap,
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async (header: string | undefined) => { if (!header) throw new HttpError(401, 'Chưa đăng nhập'); return { username: 'tp.mkt', roles: ['tp-mkt'], token: 'user' } as AuthUser } } as unknown as AppDeps)
  t.after(() => app.close())
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) => app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...((payload && { payload }) as { payload?: string | object }) })
  return { state, call }
}

test('the page shows when the graph has an expense process; a failure hides it', async (t) => {
  const { state, call } = await harness(t)
  assert.deepEqual((await call('GET', '/api/hoi-dap/quyen')).json(), { xem: true, nganSach: true })
  assert.deepEqual(state.seen, [['catalog', 'user']])
  state.head = 'tp-kho'
  assert.deepEqual((await call('GET', '/api/hoi-dap/quyen')).json(), { xem: true, nganSach: false }, 'the head of no unit and no keeper of the books')
  state.catalogDown = true
  assert.deepEqual((await call('GET', '/api/hoi-dap/quyen')).json(), { xem: false, nganSach: false })
})

test('the node card gets the decoded key; a long key is 404, a gateway failure 502', async (t) => {
  const { state, call } = await harness(t)
  const res = await call('GET', `/api/hoi-dap/nut/${encodeURIComponent('Request:pi:p 1')}`)
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(state.seen, [['node', 'Request:pi:p 1']])
  assert.equal((await call('GET', `/api/hoi-dap/nut/${'a'.repeat(301)}`)).statusCode, 404)
  state.nodeDown = true
  const down = await call('GET', '/api/hoi-dap/nut/Unit:mkt')
  assert.equal(down.statusCode, 502)
  assert.equal(down.json().message, 'Chưa tra cứu được dữ liệu, hãy thử lại sau')
})

test('similar requests follow the impact panel\'s checks and ask for the task\'s request', async (t) => {
  const { state, call } = await harness(t)
  const res = await call('GET', '/api/tasks/t1/tuong-tu')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(state.seen, [['similar', 'Request:pi:p1', 'user']])
  state.vars = { initiator: 'sv1', title: 'Đi xe buýt' }
  const other = await call('GET', '/api/tasks/t1/tuong-tu')
  assert.equal(other.statusCode, 404)
  assert.match(other.json().message, /không có số tiền và đơn vị chịu chi/)
  state.vars = VARS
  state.review = false
  state.task = { ...state.task, taskDefinitionKey: 'supplement', assignee: 'nv.mkt' }
  assert.equal((await call('GET', '/api/tasks/t1/tuong-tu')).statusCode, 404)
})

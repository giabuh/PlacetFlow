// SPDX-License-Identifier: Apache-2.0
// Sending the same start twice, for a process that keeps no register row. The engine and the request rows here remember what
// they were given, so a second press meets what the first one left.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'

type Json = any // any: JSON bodies that the assertions read field by field
type Instance = { id: string; businessKey?: string; processDefinitionId: string; processDefinitionName: string; deleteReason?: string; variables: { name: string; value: unknown }[] }
type Held = { id: string; person: string; request: string; process: string; digest: string; run: string | null }
const REQUEST = '33333333-3333-4333-8333-333333333333'
const XML = '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="qt"/></definitions>'
const answered = (status: number) => Object.assign(new HttpError(502, 'Nền tảng từ chối yêu cầu'), { detail: 'POST x -> ' + status + ' {}' })

async function fixture(t: TestContext) {
  // lost: the engine starts the case but its answer never arrives. late: it starts only after the caller gave up.
  const state = { user: 'lan', engine: [] as Instance[], rows: [] as Json[], start: 'ok' as 'ok' | 'lost' | 'late' | Error, lookup: null as Error | null, row: [] as ('fail' | 'lost')[],
    held: new Map<string, Held>(), old: false, ignoreFilter: false, slow: 0, started: 0, removed: 0, late: () => {} }
  const app = await buildApp({ logger: false,
    verifyUser: async () => ({ id: 'u-' + state.user, username: state.user, name: state.user, roles: ['nv'], token: 'user' }) as AuthUser,
    bffToken: async () => 'service', live: { publish() {} } as unknown as AppDeps['live'],
    ekgSync: { run: async () => ({}), touch() {}, start() {} } as unknown as AppDeps['ekgSync'],
    gw: async <T = unknown>(_t: string, path: string, opts: GwOptions = {}): Promise<T> => {
      const body = opts.body as Json
      const answer = async (): Promise<unknown> => {
        if (opts.raw) return XML
        if (path.startsWith('/workflow/form/form-data?processDefinitionId')) return { formProperties: [{ id: 'title', name: 'Nội dung', type: 'string', writable: true, required: true }] }
        if (path.startsWith('/workflow/repository/process-definitions?key=')) return { data: [] }
        if (path.endsWith('/identitylinks')) return []
        if (path.startsWith('/workflow/repository/process-definitions/')) { const key = decodeURIComponent(path.split('/').at(-1)!).split(':')[0]; return { id: key + ':1:x', key, name: 'Quy trình' } }
        if (path === '/workflow/runtime/process-instances') {
          if (state.slow) await new Promise((r) => setTimeout(r, state.slow))
          if (state.start instanceof Error) throw state.start
          const begin = () => {
            const made = { id: 'p' + ++state.started, businessKey: body.businessKey, processDefinitionId: body.processDefinitionId, processDefinitionName: 'Quy trình', variables: body.variables }
            state.engine.push(made)
            return made
          }
          if (state.start === 'late') { state.late = begin; throw new TypeError('fetch failed') }
          const made = begin()
          if (state.start === 'lost') throw new TypeError('fetch failed')
          return { ...made, processDefinitionKey: body.processDefinitionId.split(':')[0] }
        }
        if (path.startsWith('/workflow/runtime/process-instances/') && opts.method === 'DELETE') {
          state.removed++
          state.engine.find((h) => path.includes('/' + h.id + '?'))!.deleteReason = 'loi'
          return null
        }
        if (path === '/workflow/query/historic-process-instances') {
          if (state.lookup) throw state.lookup
          const found = state.engine.filter((h) => state.ignoreFilter || (h.businessKey === body.processBusinessKey
))
          return { data: found.toReversed().slice(0, body.size) }
        }
        // As app/sql/049_request_start.sql answers; the SQL itself is proved in its own test and in proof/request-start.sh.
        if (path === '/data/rpc/request_reserve') {
          const key = body.p_person + body.p_request, s = state.held.get(key)
          if (s) return { state: s.process === body.p_process && s.digest === body.p_digest ? 'repeat' : 'conflict', id: s.id, run: s.run }
          const made: Held = { id: 'held-' + (state.held.size + 1), person: body.p_person, request: body.p_request, process: body.p_process, digest: body.p_digest, run: null }
          state.held.set(key, made)
          return { state: 'reserved', id: made.id }
        }
        if (path.startsWith('/data/rpc/request_')) {
          const [key, s] = [...state.held].find(([, h]) => h.id === body.p_id)!
          if (path.endsWith('_release')) return state.held.delete(key)
          if (path.endsWith('_retry')) return state.old
          const next = state.row.shift()
          if (next === 'fail') throw answered(503)
          if (s.run && s.run !== body.p_run) return null
          if (!s.run) { s.run = body.p_run; state.rows.push({ id: state.rows.length + 1, owner: s.person, process_instance_id: body.p_run, process_key: s.process, title: body.p_title }) }
          if (next === 'lost') throw new TypeError('fetch failed')
          return state.rows.find((r) => r.process_instance_id === body.p_run) ?? null
        }
        if (path === '/data/requests' && opts.method === 'POST') {
          const next = state.row.shift()
          if (next === 'fail') throw answered(503)
          if (state.rows.some((r) => r.process_instance_id === body.process_instance_id)) throw answered(409)
          state.rows.push({ id: state.rows.length + 1, ...body })
          if (next === 'lost') throw new TypeError('fetch failed')
          return [state.rows.at(-1)]
        }
        if (path.startsWith('/data/requests?')) return state.rows.filter((r) => 'eq.' + r.process_instance_id === new URL(path, 'http://x').searchParams.get('process_instance_id'))
        if (path.startsWith('/data/')) return []
        throw new Error('unexpected ' + path)
      }
      return await answer() as T
    } })
  t.after(() => app.close())
  const send = async (title = 'Mua máy', over: Record<string, unknown> = {}) => {
    const r = await app.inject({ method: 'POST', url: '/api/requests', headers: { authorization: 'Bearer x' }, payload: { processId: 'qt:1:x', values: { title }, requestId: REQUEST, ...over } })
    return { status: r.statusCode, body: r.json() as Json }
  }
  return { state, send }
}

test('a second press with the same id gets the first case and starts nothing', async (t) => {
  const { state, send } = await fixture(t)
  const first = await send(), again = await send()
  assert.deepEqual([first.status, again.status], [200, 200])
  assert.deepEqual(again.body, first.body)
  assert.equal(state.engine[0].businessKey, 'held-1', 'the engine carries the reservation')
  assert.deepEqual([state.started, state.rows.length], [1, 1])
  await send('Mua máy', { requestId: '44444444-4444-4444-8444-444444444444' })
  assert.equal(state.started, 2, 'another submission is another case')
})
test('a start whose answer was lost is found at once, with its row in the list of the sender', async (t) => {
  const { state, send } = await fixture(t)
  state.start = 'lost'
  const r = await send()
  assert.equal(r.status, 200)
  assert.deepEqual([r.body.process_instance_id, r.body.owner, r.body.process_key, r.body.title], ['p1', 'lan', 'qt', 'Mua máy'])
  assert.deepEqual([state.started, state.rows.length], [1, 1])
})
test('edited values are never answered with the case that holds the earlier ones', async (t) => {
  const { state, send } = await fixture(t)
  state.start = 'lost'
  state.lookup = answered(503)
  assert.equal((await send('10 triệu')).body.code, 'start-uncertain')
  assert.equal((await send('90 triệu')).body.code, 'start-uncertain', 'nobody can tell yet')
  state.lookup = null
  const r = await send('90 triệu')
  assert.deepEqual([r.status, r.body.code, r.body.process_instance_id, state.started], [409, 'record-conflict', 'p1', 1])
  assert.match(r.body.message, /“10 triệu”/, 'the first case by its name')
  assert.deepEqual(state.rows.map((x) => x.title), ['10 triệu'], 'which its sender finds in the list')
  assert.deepEqual((await send('90 triệu')).body, r.body, 'the same answer when it was recorded already')
  assert.equal((await send('10 triệu')).status, 200, 'the values it was sent with still get it')
  assert.equal((await send('90 triệu', { requestId: '44444444-4444-4444-8444-444444444444' })).body.title, '90 triệu', 'a new submission is a new case')
})
test('edited values while the first press may still arrive start nothing and name nothing', async (t) => {
  const { state, send } = await fixture(t)
  state.start = 'late'
  await send('10 triệu')
  state.start = 'ok'
  state.old = true
  const r = await send('90 triệu')
  assert.deepEqual([r.status, r.body.code, Object.hasOwn(r.body, 'process_instance_id'), state.started], [409, 'record-conflict', false, 0])
  assert.match(r.body.message, /Đợi ít phút/)
  state.late()
  assert.equal((await send('90 triệu')).body.process_instance_id, 'p1')
})
test('values corrected after the engine refused the first ones start the case', async (t) => {
  const { state, send } = await fixture(t)
  state.start = answered(400)
  await send('10 triệu')
  state.start = 'ok'
  assert.deepEqual([(await send('90 triệu')).body.title, state.started], ['90 triệu', 1])
})
test('two different forms sent with one id at the same moment make one case, and the other is told so', async (t) => {
  const { state, send } = await fixture(t)
  state.slow = 20
  const [a, b] = await Promise.all([send('10 triệu'), send('90 triệu')])
  assert.deepEqual([a.status, b.status, b.body.code, state.started], [200, 409, 'record-conflict', 1])
})
test('a start nobody can confirm is asked about again, not repeated', async (t) => {
  const { state, send } = await fixture(t)
  state.start = 'lost'
  state.lookup = answered(503)
  const lost = await send()
  assert.deepEqual([lost.status, lost.body.code], [502, 'start-uncertain'])
  state.start = 'ok'
  assert.equal((await send()).body.code, 'start-uncertain', 'while the engine cannot be asked, nothing starts')
  state.lookup = null
  assert.equal((await send()).body.process_instance_id, 'p1')
  assert.deepEqual([state.started, state.rows.length], [1, 1])
})
test('a start that may still arrive is waited for, then made again by one press', async (t) => {
  const { state, send } = await fixture(t)
  state.start = 'late'
  assert.equal((await send()).body.code, 'start-uncertain')
  state.start = 'ok'
  const early = await send()
  assert.deepEqual([early.status, early.body.code, state.started], [409, 'start-pending', 0])
  state.late()
  assert.deepEqual([(await send()).body.process_instance_id, state.started], ['p1', 1])

  const gone = await fixture(t)
  gone.state.start = 'late'
  await gone.send()
  gone.state.start = 'ok'
  gone.state.old = true
  assert.deepEqual([(await gone.send()).status, gone.state.started], [200, 1])
})
test('a start the engine refused may be sent again with the same id', async (t) => {
  const { state, send } = await fixture(t)
  for (const status of [400, 500]) {
    state.start = answered(status)
    const r = await send()
    assert.deepEqual([r.status, r.body.code], [502, undefined])
    assert.equal(state.held.size, 0)
  }
  state.start = 'ok'
  assert.equal((await send()).status, 200)
})
test('two presses at the same moment start one case, and both get it', async (t) => {
  const { state, send } = await fixture(t)
  state.slow = 20
  const both = await Promise.all([send(), send()])
  assert.deepEqual(both.map((r) => [r.status, r.body.process_instance_id]), [[200, 'p1'], [200, 'p1']])
  assert.equal(state.started, 1)
})
test('the line of the case is written once, whatever happened to its answer', async (t) => {
  const { state, send } = await fixture(t)
  state.row = ['lost']
  assert.equal((await send()).status, 200)
  state.row = ['fail']
  assert.equal((await send()).status, 200, 'one lost answer is tried again')
  assert.deepEqual([state.started, state.rows.length, state.removed], [1, 1, 0])
})
test('a case whose line could not be written is completed by the next press, never undone', async (t) => {
  const { state, send } = await fixture(t)
  state.row = ['fail', 'fail']
  assert.equal((await send()).body.code, 'start-uncertain')
  assert.equal((await send()).body.process_instance_id, 'p1')
  assert.deepEqual([state.started, state.rows.length, state.removed], [1, 1, 0])
})
test('without an id each press is a case, and one whose line cannot be written is undone', async (t) => {
  const { state, send } = await fixture(t)
  await send('Một', { requestId: undefined })
  await send('Một', { requestId: undefined })
  assert.deepEqual([state.started, state.held.size, state.engine[0].businessKey], [2, 0, undefined])
  state.row = ['fail']
  assert.equal((await send('Một', { requestId: undefined })).status, 502)
  assert.deepEqual([state.removed, state.engine[2].deleteReason], [1, 'loi'])
})
test('a case that is no longer in the list of its sender is not started again', async (t) => {
  const { state, send } = await fixture(t)
  await send()
  state.rows = []
  const r = await send()
  assert.deepEqual([r.status, r.body.code, state.started], [409, 'record-gone', 1])
  assert.equal((await send('Đã sửa')).body.code, 'record-gone', 'edited values are not sent to a case nobody can open')
})
test("the id of somebody else's submission opens nothing of theirs", async (t) => {
  const { state, send } = await fixture(t)
  await send('Riêng của Lan')
  state.user = 'minh'
  const r = await send('Của Minh')
  assert.deepEqual([r.status, r.body.owner, r.body.title, state.started], [200, 'minh', 'Của Minh', 2])
  assert.equal((await send('Của Minh')).body.process_instance_id, 'p2')
})
test('the same id for another process is refused, not answered with a case of the first one', async (t) => {
  const { state, send } = await fixture(t)
  await send()
  const r = await send('Mua máy', { processId: 'khac:1:x' })
  assert.deepEqual([r.status, r.body.code, state.started], [409, 'record-conflict', 1])
})
test('an engine that ignores the filter never counts as an answer', async (t) => {
  const { state, send } = await fixture(t)
  await send('Mua máy', { requestId: '44444444-4444-4444-8444-444444444444' })
  state.start = 'late'
  state.ignoreFilter = true
  await send()
  state.old = true
  state.start = 'ok'
  assert.equal((await send()).body.code, 'start-uncertain')
  assert.equal(state.started, 1)
})

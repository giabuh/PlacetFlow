// SPDX-License-Identifier: Apache-2.0
// A sender takes a request back (D56), on the in-memory engine of the applications with the writes a withdrawal needs. The same
// races on a real Flowable: docs/product-rediscovery/proof/applications.mts.
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { HttpError } from '../../errors.ts'
import type { GwOptions } from '../../infra/platform.ts'
import type { RecordDetail, RecordPage } from '../../workspaces/types.ts'
import { KEY, engine, type FakeCase, type Person } from '../../workspaces/__tests__/engine.ts'

type Variable = { name: string; value: unknown }
const refused = (status: number, body = '') => Object.assign(new HttpError(status === 404 ? 404 : 502, 'Nền tảng từ chối yêu cầu'), { detail: `x -> ${status} ${body}` })

async function fixture(t: TestContext) {
  const suspended = new Set<string>(), writes: string[] = [], rows = new Map([['c1', 'an'], ['c2', 'binh'], ['c3', 'an']])
  // during: runs once, just before the engine answers the call it names. lost: the next completion loses its transaction.
  const world = { during: null as null | { on: string; run: () => unknown }, fail: [] as string[], papers: [] as unknown[], lost: false }
  const of = (id: string) => app.state.cases.find((c) => c.id === id)
  const open = (id: string): FakeCase => { const c = of(id); if (!c || c.end) throw refused(404); return c }
  // What a person's completion leaves behind; the case stands at its next step.
  const finish = (id: string, by: string) => {
    if (suspended.has(id)) throw refused(500, 'Cannot complete a suspended Task[id=t-' + id + ']')
    const c = open(id)
    c.done = [...c.done ?? [], { step: c.task!.step, name: c.task!.name, at: '2026-12-20T00:00:00Z', by }]
    c.task = { step: 'approve', name: 'Duyệt cấp', groups: ['truong-phong'] }
  }
  const first = async (path: string, { method = 'GET', body }: GwOptions): Promise<unknown> => {
    const url = new URL(path, 'http://x'), [, area, part, kind, raw, sub] = url.pathname.split('/'), id = raw ?? '', call = method + ' ' + url.pathname
    const raced = world.during?.on === call
    if (raced) { const { run } = world.during!; world.during = null; await run() }
    if (world.fail.includes(call)) { world.fail.splice(world.fail.indexOf(call), 1); throw refused(503) }
    if (method !== 'GET' && !url.pathname.startsWith('/workflow/query/')) writes.push(call + url.search)
    if (area === 'data') {
      if (path === '/data/rpc/register_withdraw') return null
      if (part === 'requests') return rows.get(url.searchParams.get('process_instance_id')!.slice(3)) === url.searchParams.get('owner')?.slice(3) ? [{ id: 1 }] : []
      if (part === 'documents') return world.papers
      return undefined
    }
    if (part === 'runtime' && kind === 'process-instances' && id) {
      const c = open(id)
      if (sub === 'variables') {
        if (method === 'DELETE') { delete c.vars[url.pathname.split('/')[6]!]; return null }
        if (method === 'GET') return Object.entries(c.vars).map(([name, value]) => ({ name, value }))
        for (const v of body as Variable[]) c.vars[v.name] = v.value
        return null
      }
      if (method === 'GET') return { id, processDefinitionId: c.def, suspended: suspended.has(id) }
      if (method === 'DELETE') { Object.assign(c, { end: '2026-12-21T00:00:00Z', deleteReason: url.searchParams.get('deleteReason'), closed: c.task }); c.task = undefined; return null }
      const wanted = (body as { action: string }).action === 'suspend'
      if (wanted === suspended.has(id)) throw refused(409, 'is already')
      if (wanted) suspended.add(id); else suspended.delete(id)
      return null
    }
    if (kind === 'tasks' && id) {
      const c = of(id.slice(2))
      // The engine finds the task, and its links a moment later.
      if (raced && sub === 'identitylinks' && c?.end) return []
      if (!c?.task || c.end) throw refused(404)
      if (method === 'POST' && world.lost) { world.lost = false; throw refused(500, "Execution[ id '1' ] was updated by another transaction concurrently") }
      if (sub === 'identitylinks') return c.task.groups.map((group) => ({ type: 'candidate', group }))
      if (method === 'POST') { finish(c.id, (body as { variables: Variable[] }).variables.find((v) => v.name === 'lastCompleter')!.value as string); return null }
      return { id, name: c.task.name, taskDefinitionKey: c.task.step, processInstanceId: c.id, processDefinitionId: c.def, assignee: null }
    }
    if (kind === 'historic-task-instances') {
      if (sub === 'identitylinks') return [{ type: 'candidate', groupId: 'kho', userId: null }]
      const task = url.searchParams.get('taskId')
      if (task) return { data: [{ id: task, assignee: null, deleteReason: of(task.slice(2))?.deleteReason ?? null, endTime: 'x' }] }
    }
    return undefined
  }
  const app = await engine(t, { first })
  const post = async (as: Person, url: string, payload: object = {}) => {
    app.state.as = as
    const r = await app.app.inject({ method: 'POST', url, headers: { authorization: 'Bearer x' }, payload })
    return { status: r.statusCode, body: r.json() as { message: string; code?: string } }
  }
  const read = async <T>(as: Person, path: string): Promise<T> => { app.state.as = as; return (await app.app.inject({ url: '/api' + path, headers: { authorization: 'Bearer x' } })).json() as T }
  const withdraw = (as: Person, id = 'c1') => post(as, `/api/requests/${id}/withdraw`)
  return { ...app, read, world, writes, suspended, finish, withdraw, act: (as: Person, id = 'c1') => post(as, '/api/tasks/t-' + id, { values: {} }),
    timeline: (as: Person, id = 'c1') => read<{ status: string; done: boolean; canWithdraw: boolean; steps: unknown[]; events: { text: string }[]; resend: object | null }>(as, `/requests/${id}/timeline`) }
}

test('a sender takes back a request nobody worked on: it ends as withdrawn everywhere, and may be sent as a new one', async (t) => {
  const f = await fixture(t)
  assert.equal((await f.timeline('an')).canWithdraw, true)
  assert.deepEqual(await f.withdraw('an'), { status: 200, body: { ok: true } })
  assert.deepEqual(f.writes.slice(-2), ['POST /data/rpc/register_withdraw', 'DELETE /workflow/runtime/process-instances/c1?deleteReason=rut-lai'], 'the row first: nobody comes back for it once the case is over')
  const now = await f.timeline('an')
  assert.deepEqual([now.status, now.done, now.canWithdraw, now.steps], ['Đã rút lại', true, false, []])
  assert.equal(now.events.at(-1)!.text, 'Rút lại đề nghị')
  assert.ok(now.resend, 'what was sent fills the next form')
  const page = await f.read<RecordPage>('quan.ly', `/workspaces/${KEY}/records?stage=withdrawn`)
  assert.deepEqual([page.rows.map((r) => [r.id, r.outcome, r.ending]), page.counts.withdrawn, page.counts.cancelled], [[['c1', 'withdrawn', 'Đã rút lại']], 1, 0])
  assert.equal((await f.read<RecordDetail>('quan.ly', `/workspaces/${KEY}/records/c1`)).events.at(-1)!.text, 'Rút lại đề nghị')
  // The answer was lost and the button pressed again.
  const before = f.writes.length
  assert.equal((await f.withdraw('an')).status, 200)
  assert.equal(f.writes.length, before)
})

test('only the sender, and only while it runs and nobody has completed a step', async (t) => {
  const f = await fixture(t)
  for (const who of ['binh', 'kho.moi', 'quan.ly'] as const) assert.equal((await f.withdraw(who)).status, 403, who)
  assert.equal((await f.withdraw('an', 'khong-co')).status, 404)
  assert.equal((await f.withdraw('an', 'c9')).status, 403, 'a case that is not in their list')
  assert.deepEqual([(await f.withdraw('an', 'c3')).status, (await f.withdraw('an', 'c3')).body.code], [409, 'withdraw-late'])
  f.finish('c1', 'kho.moi')
  assert.equal((await f.timeline('an')).canWithdraw, false)
  const late = await f.withdraw('an')
  assert.deepEqual([late.status, late.body.code], [409, 'withdraw-late'])
  assert.match(late.body.message, /Đã có người xử lý/)
  assert.deepEqual(f.writes, [], 'a refusal touches nothing')
})

test('what a timer or the sender did is no step of a person: a stopped task and an answered supplement do not count', async (t) => {
  const f = await fixture(t), c = f.state.cases[0]
  c.done = [{ step: 'check', name: 'Kiểm kho', at: '2026-12-02T00:00:00Z', reason: 'boundary event (het-gio)' }, { step: 'more', name: 'Bổ sung', at: '2026-12-03T00:00:00Z', by: 'an' }]
  assert.equal((await f.timeline('an')).canWithdraw, true)
  assert.equal((await f.withdraw('an')).status, 200)
})

test('a case that already gave out a paper is not taken back', async (t) => {
  const f = await fixture(t)
  f.world.papers = [{ id: 'giay' }]
  assert.equal((await f.withdraw('an')).body.code, 'withdraw-late')
})

test('someone completes a step in the same second and is first: the case runs on and the sender is told', async (t) => {
  for (const on of ['PUT /workflow/runtime/process-instances/c1/variables', 'PUT /workflow/runtime/process-instances/c1']) {
    const f = await fixture(t)
    f.world.during = { on, run: () => f.finish('c1', 'kho.moi') }
    assert.equal((await f.withdraw('an')).body.code, 'withdraw-late', on)
    assert.deepEqual([f.state.cases[0].end, f.state.cases[0].task?.step, f.suspended.size], [undefined, 'approve', 0], 'it waits at the next step, not suspended')
    assert.ok(!f.writes.includes('POST /data/rpc/register_withdraw'))
  }
})

test('the sender is first: whoever completes the step is told why, and nothing of theirs is written', async (t) => {
  // While the case is being taken back, and after.
  for (const on of ['POST /data/rpc/register_withdraw', null]) {
    const f = await fixture(t)
    let told: Awaited<ReturnType<typeof f.act>> | undefined
    if (on) f.world.during = { on, run: async () => { told = await f.act('kho.moi'); f.state.as = 'an' } }
    assert.equal((await f.withdraw('an')).status, 200)
    told ??= await f.act('kho.moi')
    assert.deepEqual([told.status, told.body.code], [on ? 409 : 404, 'CASE_WITHDRAWN'])
    assert.match(told.body.message, /Người gửi đã rút lại hồ sơ này/)
    assert.equal(f.state.cases[0].done, undefined)
    assert.equal((await f.act('khach')).body.code, 'TASK_CLOSED', 'a stranger learns nothing')
  }
})

test('a withdrawal cut off halfway is finished by the next press, or by whoever acts on the step', async (t) => {
  for (const next of ['sender', 'handler'] as const) {
    const f = await fixture(t)
    f.world.fail = ['POST /data/rpc/register_withdraw']
    const cut = await f.withdraw('an')
    assert.deepEqual([cut.status, cut.body.code, f.suspended.has('c1')], [502, 'withdraw-uncertain', true])
    assert.deepEqual(next === 'sender' ? (await f.withdraw('an')).status : (await f.act('kho.moi')).body.code, next === 'sender' ? 200 : 'CASE_WITHDRAWN')
    assert.equal(f.state.cases[0].deleteReason, 'rut-lai')
  }
})

test('a completion that loses against the withdrawal itself, or finds no links left, is told the same', async (t) => {
  for (const on of ['PUT /workflow/runtime/process-instances/c1', 'POST /data/rpc/register_withdraw', null]) {
    const f = await fixture(t)
    let told: Awaited<ReturnType<typeof f.act>>
    if (on) {
      f.world.during = { on, run: async () => { f.world.lost = true; told = await f.act('kho.moi'); f.state.as = 'an' } }
      assert.equal((await f.withdraw('an')).status, 200)
    } else {
      f.world.during = { on: 'GET /workflow/runtime/tasks/t-c1/identitylinks', run: () => f.withdraw('an').then(() => { f.state.as = 'kho.moi' }) }
      told = await f.act('kho.moi')
    }
    assert.equal(told!.body.code, 'CASE_WITHDRAWN', String(on))
    assert.deepEqual([f.state.cases[0].deleteReason, f.state.cases[0].done], ['rut-lai', undefined])
  }
})

test('a completion that loses against something else is a conflict, and the case runs on', async (t) => {
  const f = await fixture(t)
  f.world.lost = true
  const told = await f.act('kho.moi')
  assert.deepEqual([told.status, told.body.code, f.state.cases[0].end, f.suspended.size], [409, undefined, undefined, 0])
})

test('a withdrawal that came too late leaves no mark: an operator may suspend the case afterwards', async (t) => {
  const f = await fixture(t)
  f.world.during = { on: 'PUT /workflow/runtime/process-instances/c1', run: () => f.finish('c1', 'kho.moi') }
  assert.equal((await f.withdraw('an')).body.code, 'withdraw-late')
  f.suspended.add('c1')
  assert.equal((await f.act('sep')).status, 409)
  assert.ok(f.suspended.has('c1'))
})

test('a case an operator suspended by hand is not taken for a withdrawal', async (t) => {
  const f = await fixture(t)
  f.suspended.add('c1')
  assert.equal((await f.act('kho.moi')).status, 409)
  assert.deepEqual([f.state.cases[0].end, f.suspended.has('c1')], [undefined, true])
})

test('the sender cannot take back, end or set going a case an operator suspended', async (t) => {
  for (const worked of [false, true]) {
    const f = await fixture(t)
    if (worked) f.finish('c1', 'kho')
    f.suspended.add('c1')
    const told = await f.withdraw('an')
    assert.deepEqual([told.status, told.body.code, f.state.cases[0].end, f.suspended.has('c1')], [409, 'withdraw-paused', undefined, true], `worked on: ${worked}`)
  }
})

test('someone is first after the withdrawal left its mark: the mark goes too', async (t) => {
  const f = await fixture(t)
  f.world.during = { on: 'PUT /workflow/runtime/process-instances/c1', run: () => { f.finish('c1', 'kho'); throw refused(409, 'was updated by another transaction concurrently') } }
  const told = await f.withdraw('an')
  assert.deepEqual([told.status, told.body.code, f.suspended.size, 'lastWithdrawer' in f.state.cases[0].vars], [409, 'withdraw-late', 0, false])
})

test('a withdrawal that never got to suspend the case leaves no mark, so a later suspension stands', async (t) => {
  const f = await fixture(t), on = 'PUT /workflow/runtime/process-instances/c1'
  f.world.fail = [on, on, on]
  assert.equal((await f.withdraw('an')).body.code, 'withdraw-uncertain')
  assert.equal('lastWithdrawer' in f.state.cases[0].vars, false)
  f.suspended.add('c1')
  assert.equal((await f.act('kho.moi')).status, 409)
  assert.deepEqual([f.state.cases[0].end, f.suspended.has('c1')], [undefined, true])
})

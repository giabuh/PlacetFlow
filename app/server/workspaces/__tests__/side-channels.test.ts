// SPDX-License-Identifier: Apache-2.0
// The read rules of a step on the ways around its task screen: lists, figures, reminders, batch answers.
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp, type AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { CASE, KEY, LABEL, OPEN_DEF, RULED_DEF, SECRET, definitionOfPath, xmlOf } from '../../../test/support/read-rules.ts'

type Work = { user?: string; roles?: string[]; definition?: string; step?: string; newest?: string; vars?: Record<string, unknown>; xml?: Parameters<typeof xmlOf>[1]; ended?: boolean }

async function fixture(t: TestContext, { user = 'an', roles = [], definition = RULED_DEF, step = 'kiem', newest = RULED_DEF, vars = {}, xml = {}, ended = false }: Work = {}) {
  const old = new Date(Date.now() - 5 * 86_400_000).toISOString()
  const variables = Object.entries({ title: SECRET, initiator: 'nguoi-gui', aiVerdict: 'can-luu-y', issueError: 'SECRET-issue', lyDoChuyenCap: 'SECRET-escalation', approvers: ',x,', ...vars })
    .map(([name, value]) => ({ name, value }))
  const task = { id: 't1', name: 'Bước', taskDefinitionKey: step, processInstanceId: CASE, processDefinitionId: definition, assignee: null, createTime: old, variables }
  const instance = { id: CASE, processDefinitionId: definition, processDefinitionKey: KEY, processDefinitionName: 'Quy trình mẫu', startTime: old, endTime: ended ? new Date(Date.now() - 1000).toISOString() : null, variables }
  const outbox: { target: string; message: string }[] = [], completed: unknown[] = []
  const app = await buildApp({ logger: false, bffToken: async () => 'svc',
    verifyUser: async () => ({ id: 'u', username: user, name: user, roles, token: 'user' }) as AuthUser,
    idp: async (path: string) => (path.startsWith('/roles/') ? { status: 200, body: [{ username: 'nguoi-duyet' }] } : { status: 404, body: null }),
    ekg: { levelOf: async () => ({ level: 'cao', failed: false }), levelsFor: async () => new Map() },
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    gw: async (_t: string, path: string, opts: GwOptions = {}) => {
      if (opts.raw) return xmlOf(definitionOfPath(path), xml)
      if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 1, data: [{ id: newest, key: KEY, name: 'Quy trình mẫu' }] }
      if (path === '/workflow/query/historic-process-instances') return { total: 1, data: [instance] }
      if (path === '/workflow/query/historic-task-instances') return { total: 0, data: [] }
      if (path === '/workflow/query/tasks') {
        const body = opts.body as { candidateGroupIn?: string[]; assignee?: string; candidateUser?: string }
        return { total: 1, data: body.assignee || body.candidateUser || (body.candidateGroupIn && !body.candidateGroupIn.includes('nhom-' + step)) ? [] : [task] }
      }
      if (path.startsWith('/workflow/runtime/tasks?')) return { data: ended ? [] : [task] }
      if (path === '/workflow/runtime/tasks/t1') { if (opts.method === 'POST') completed.push(opts.body); return task }
      if (path.endsWith('/identitylinks')) return [{ type: 'candidate', group: 'nhom-' + step }]
      if (path.startsWith('/workflow/form/form-data')) return { processDefinitionId: definition, formProperties: path.includes('taskId') ? [{ id: 'decision', type: 'enum', required: true, readable: true, writable: true }, { id: 'comment', type: 'string', readable: true, writable: true }] : [] }
      if (path.endsWith('/variables')) return variables
      if (path === '/data/rpc/ekg_ban_tin') return { contacts: [], conflicts: [], budgets: [], assets: [], state: null }
      if (path === '/data/chat_outbox') { outbox.push(...opts.body as typeof outbox); return opts.body }
      return []
    } } as unknown as AppDeps)
  app.chat = {} as typeof app.chat
  t.after(() => app.close())
  const call = async (url: string, payload?: object) => {
    const res = await app.inject({ method: payload ? 'POST' : 'GET', url, payload, headers: { authorization: 'Bearer x' } })
    assert.equal(res.statusCode, 200, res.body)
    return { text: res.body, body: res.json() }
  }
  return { call, outbox, completed }
}

test('requests a person handled show what the steps they completed may read', async (t) => {
  const handled = async (work: Work) => (await (await fixture(t, { ...work, vars: { approvers: ',an,', ...work.vars } })).call('/api/handled')).body.rows[0]
  const hidden = await handled({ vars: { kiem_by: 'an' }, newest: OPEN_DEF })
  assert.deepEqual([hidden.title, hidden.escalation, hidden.issueError, hidden.waitingFor], [LABEL, null, null, 'Bước'])
  for (const seen of [await handled({ vars: { ky_by: 'an' } }), await handled({ definition: OPEN_DEF, vars: { kiem_by: 'an' } })])
    assert.deepEqual([seen.title, seen.escalation, seen.issueError], [SECRET, 'SECRET-escalation', 'SECRET-issue'])
})

test('batch approval of a restricted step answers the same whatever the AI or the impact says', async (t) => {
  const messages = await Promise.all(['hop-le', 'can-luu-y'].map(async (aiVerdict) => {
    const f = await fixture(t, { roles: ['nhom-kiem'], vars: { aiVerdict } })
    const { body } = await f.call('/api/tasks/batch', { ids: ['t1'], values: { decision: 'duyet' } })
    assert.deepEqual([body.done, f.completed], [[], []])
    return body.skipped[0].message
  }))
  assert.equal(messages[0], messages[1])
  assert.doesNotMatch(messages[0], /AI|tác động/)
  const open = await fixture(t, { roles: ['nhom-kiem'], definition: OPEN_DEF, vars: { aiVerdict: 'hop-le' } })
  assert.match((await open.call('/api/tasks/batch', { ids: ['t1'], values: { decision: 'duyet' } })).body.skipped[0].message, /^Mức tác động Cao/)
})

test('a reminder names a case as the step it waits at may read it', async (t) => {
  const key = 'overdue:' + KEY + ':kiem'
  const remind = async (definition: string) => {
    const f = await fixture(t, { user: 'giam-doc', roles: ['ban-giam-doc'], definition })
    const list = (await f.call('/api/ban-tin/giao-tam?key=' + encodeURIComponent(key))).body
    await f.call('/api/ban-tin/nhac', { key })
    return [list.viec[0].tieuDe, f.outbox[0].message]
  }
  const [title, message] = await remind(RULED_DEF)
  assert.equal(title, LABEL)
  assert.match(message, new RegExp('\\n- ' + LABEL + ' \\(5 ngày\\)'))
  const [open, sent] = await remind(OPEN_DEF)
  assert.equal(open, SECRET)
  assert.match(sent, /SECRET-title/)
})

test('the progress list names a case as the viewer\'s own steps may read it', async (t) => {
  const title = async (work: Work) => (await (await fixture(t, work)).call('/api/progress')).body.rows[0].title
  for (const roles of [['nhom-kiem'], ['ban-giam-doc']]) assert.equal(await title({ roles }), LABEL, roles[0])
  for (const roles of [['nhom-ky'], ['quan-tri-quy-trinh', 'nhom-quan-ly']]) assert.equal(await title({ roles }), SECRET, roles[0])
})

test('the operations board shows a case as the viewer\'s own steps may read it; a manager sees all of it', async (t) => {
  const card = async (work: Work) => (await (await fixture(t, work)).call('/api/operations/' + KEY)).body.columns.flatMap((c: { cases: unknown[] }) => c.cases)[0]
  const hidden = await card({ roles: ['nhom-kiem'] })
  assert.deepEqual([hidden.title, hidden.aiVerdict], [LABEL, null])
  assert.equal((await card({ roles: ['ban-giam-doc'] })).title, LABEL, 'the leadership holds no step')
  for (const roles of [['nhom-ky'], ['quan-tri-quy-trinh', 'nhom-quan-ly']]) {
    const seen = await card({ roles })
    assert.deepEqual([seen.title, seen.aiVerdict], [SECRET, 'can-luu-y'], roles[0])
  }
  assert.equal((await card({ roles: ['nhom-kiem'], definition: OPEN_DEF })).title, SECRET, 'a case on the version without rules')
})

test('the overview and the records behind a figure hide a title and an AI verdict the viewer\'s steps may not read', async (t) => {
  const read = async (work: Work) => {
    const f = await fixture(t, { vars: { approvalTrail: JSON.stringify([{ step: 'Kiểm tra', by: 'x', decision: 'duyet', at: new Date(Date.now() - 80_000_000).toISOString() }, { step: 'Kiểm tra', by: 'an', decision: 'duyet', at: new Date(Date.now() - 86_400_000).toISOString() }]) }, ...work })
    const overview = await f.call('/api/overview')
    const behind = async (query: string) => (await f.call('/api/overview/nguon-goc?' + query)).body
    return { overview, table: overview.body.table[0], running: await behind('so=process.running&quyTrinh=' + KEY), warned: await behind('so=process.aiWarnRate&quyTrinh=' + KEY) }
  }
  for (const roles of [['nhom-kiem'], ['ban-giam-doc']]) {
    const { overview, table, running, warned } = await read({ roles })
    assert.doesNotMatch(overview.text + JSON.stringify([running, warned]), /SECRET/)
    assert.deepEqual([overview.body.activity.map((a: { who: string; title: string }) => [a.who, a.title]), running.items[0].title, warned.items], [[['an', LABEL]], LABEL, []], 'their own decision, not the one before it')
    assert.equal(table.aiWarnRate, null, 'a verdict nobody may see is not counted as a good one')
  }
  const quick = (o: { overview: { body: { cards: { id: string; value: number }[] } } }) => o.overview.body.cards.find((c) => c.id === 'quick')!.value
  assert.equal(quick(await read({ roles: ['nhom-kiem'], vars: { aiVerdict: 'hop-le' } })), 0)
  assert.equal(quick(await read({ roles: ['nhom-kiem'], definition: OPEN_DEF, vars: { aiVerdict: 'hop-le' } })), 1)
  for (const work of [{ roles: ['nhom-ky'] }, { roles: ['quan-tri-quy-trinh', 'nhom-quan-ly'] }, { roles: ['nhom-kiem'], definition: OPEN_DEF }]) {
    const { table, running } = await read(work)
    assert.deepEqual([running.items[0].title, table.aiWarnRate], [SECRET, 100])
  }
})

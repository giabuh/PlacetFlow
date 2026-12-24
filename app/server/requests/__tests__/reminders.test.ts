// SPDX-License-Identifier: Apache-2.0
// A reminder stands on the task itself, in the list and on the page, for the person it went to (D63).
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import type { TaskDetailResponse, TasksResponse } from '../types.ts'

const DEF = 'mua-sam:1:x'
const XML = `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="mua-sam" name="Mua sắm"><startEvent id="start"/>
  <userTask id="duyet"><extensionElements><flowable:formProperty id="decision" type="enum"><flowable:value id="duyet" name="Duyệt"/></flowable:formProperty></extensionElements></userTask></process></definitions>`
const vars = [{ name: 'initiator', value: 'nv.b' }, { name: 'title', value: 'Mua máy' }]
const task = (id: string) => ({ id, name: 'Duyệt', taskDefinitionKey: 'duyet', processInstanceId: 'p-' + id, processDefinitionId: DEF, assignee: null, createTime: '2026-12-01T00:00:00Z', variables: vars })

async function fixture(t: TestContext, rows: unknown) {
  const asked: string[] = []
  const app = await buildApp({ logger: false, bffToken: async () => 'service', ekgSync: { run: async () => ({}), touch() {}, start() {} },
    ekg: { levelsFor: async () => new Map() }, verifyUser: async () => ({ username: 'tp.kho', name: 'Lan', roles: ['tp-kho'], token: 'u' }) as AuthUser,
    gw: async (_t: string, path: string, opts: GwOptions = {}) => {
      if (opts.raw) return XML
      if (path.startsWith('/data/chat_outbox')) { asked.push(decodeURIComponent(path)); if (rows instanceof Error) throw rows; return rows }
      if (path === '/workflow/query/tasks') return { data: (opts.body as { candidateGroupIn?: unknown }).candidateGroupIn ? [task('t1'), task('t2')] : [] }
      if (path === '/workflow/runtime/tasks/t1') return task('t1')
      if (path.endsWith('/identitylinks')) return [{ type: 'candidate', group: 'tp-kho' }]
      if (path.startsWith('/workflow/form/form-data?taskId')) return { formProperties: [{ id: 'decision', name: 'Quyết định', type: 'enum', writable: true, readable: true, enumValues: [{ id: 'duyet', name: 'Duyệt' }] }] }
      if (path.startsWith('/workflow/form/form-data')) return { formProperties: [] }
      if (path.endsWith('/variables')) return vars
      if (path === '/workflow/runtime/process-instances/p-t1') return { id: 'p-t1', processDefinitionId: DEF, processDefinitionName: 'Mua sắm' }
      return []
    } } as unknown as AppDeps)
  t.after(() => app.close())
  const get = async (url: string) => { const r = await app.inject({ url, headers: { authorization: 'Bearer x' } }); assert.equal(r.statusCode, 200, r.body); return r.json() }
  return { asked, get }
}
const row = (viec: string[], at: string, nguoi_nhac = 'Ban Giám đốc') => ({ viec, nguoi_nhac, created_at: at })

test('the newest reminder of the reader stands on its task, in the list and on the page', async (t) => {
  const { asked, get } = await fixture(t, [row(['t1', 'gone'], '2026-12-24T06:58:00Z'), row(['t1'], '2026-12-23T06:58:00Z', 'Tú')])
  const want = { by: 'Ban Giám đốc', at: '2026-12-24T06:58:00Z' }
  assert.deepEqual((await get('/api/tasks') as TasksResponse).map((x) => [x.id, x.reminder]), [['t1', want], ['t2', null]])
  assert.deepEqual((await get('/api/tasks/t1') as TaskDetailResponse).reminder, want)
  for (const p of asked) assert.match(p, /target=eq\.dm:tp\.kho&/, 'only what went to the reader is read')
})

test('reminders that cannot be read cost the mark, not the work', async (t) => {
  const { get } = await fixture(t, new Error('column viec does not exist'))
  assert.deepEqual((await get('/api/tasks') as TasksResponse).map((x) => x.reminder), [null, null])
  assert.equal((await get('/api/tasks/t1') as TaskDetailResponse).reminder, null)
})

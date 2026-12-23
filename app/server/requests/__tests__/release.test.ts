// SPDX-License-Identifier: Apache-2.0
// The ordinary request routes on an application released from any workflow: the active release starts, older ones finish.
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { buildApp as server, type AppDeps } from '../../index.ts'
import { HttpError } from '../../errors.ts'
import { clearConfigCache } from '../../org/config.ts'
import { branching } from '../../studio/__tests__/generic-fixtures.ts'
import { buildApp, readApp } from '../../studio/generic.ts'
import { instantiate } from '../../studio/solution.ts'
import { templates } from '../../studio/templates.ts'

const key = 'pfapp-1234567812344321'
const [one, two] = [key + ':1:a', key + ':2:b']
const env = { id: '12345678-1234-4321-a000-000000000000', roles: ['quan-ly', 'kho', 'kiem-soat', 'nhan-vien'], actor: ['quan-tri-quy-trinh', 'quan-ly'] }
// A step may carry any ID, also one the enrollment template uses for its paired reviews.
const graph = branching()
for (const n of graph.nodes) if (n.id === 'staff1') n.id = 'reviewOne'
for (const e of graph.edges) { if (e.source === 'staff1') e.source = 'reviewOne'; if (e.target === 'staff1') e.target = 'reviewOne' }
const draft = readApp({ kind: 'app', slug: 'muon-thiet-bi', version: '1.0.0', graph })
const { files } = buildApp(draft, { id: '12345678-1234-4321-a000-000000000000', roles: ['quan-ly', 'kho', 'kiem-soat'], actor: ['quan-tri-quy-trinh', 'quan-ly'] })

async function fixture(t: TestContext) {
  const state = { active: two as string | null, kind: 'app' as string | undefined, gone: false, started: [] as string[], completed: 0, xml: files[0].xml, step: 'reviewOne', vars: [] as { name: string; value: unknown }[], user: { id: 'u', username: 'an', name: 'An', roles: ['nhan-vien'], token: 'user' } }
  const def = (id: string) => ({ id, key, name: 'Mượn thiết bị', suspended: false })
  const start = [{ id: 'title', name: 'Thiết bị', type: 'string', required: true, writable: true }, { id: 'quantity', name: 'Số lượng', type: 'long', required: true, writable: true }]
  const app = await server({ logger: false, verifyUser: async () => state.user, bffToken: async () => 'svc', live: { publish() {} },
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    gw: async (_: string, path: string, opts: { method?: string; body?: { p_keys: string[]; processDefinitionId: string }; raw?: boolean } = {}) => {
      if (path === '/data/rpc/studio_active') return state.active && state.kind && opts.body!.p_keys.includes(key) ? [{ app: 'a', revision: 2, key, definition: state.active }] : []
      if (path.startsWith('/data/studio_release?')) return [{ source: draft, definition: one }]
      if (opts.raw) return state.xml
      if (path.includes('/identitylinks')) return path.includes('/runtime/tasks/') ? [{ type: 'candidate', group: 'kho' }] : []
      if (path.startsWith('/workflow/repository/process-definitions?')) return { data: [def(two)] }
      if (path.startsWith('/workflow/repository/process-definitions/')) {
        if (state.gone) throw new HttpError(404, 'gone')
        return def(decodeURIComponent(path.split('/').at(-1)!))
      }
      if (path.startsWith('/workflow/form/form-data?processDefinitionId')) return { formProperties: start }
      if (path.startsWith('/workflow/form/form-data?taskId')) return { processDefinitionId: one, formProperties: [{ id: 'serial', name: 'Số máy', type: 'string', required: true, writable: true }] }
      if (path === '/workflow/runtime/process-instances') { state.started.push(opts.body!.processDefinitionId); return { id: 'p1', processDefinitionKey: key } }
      if (path === '/workflow/runtime/process-instances/p1') return { id: 'p1', processDefinitionId: one, processDefinitionName: 'Mượn thiết bị' }
      if (path.endsWith('/variables')) return [{ name: 'initiator', value: 'an' }, { name: 'title', value: 'Máy chiếu' }, ...state.vars]
      if (path === '/workflow/runtime/tasks/t1') {
        if (opts.method) { state.completed++; return null }
        return { id: 't1', name: 'Giao thiết bị', taskDefinitionKey: state.step, processInstanceId: 'p1', processDefinitionId: one, assignee: null }
      }
      if (path === '/data/requests') return [{ id: 1, ...opts.body }]
      return []
    } } as unknown as AppDeps)
  t.after(async () => { await app.close(); clearConfigCache() })
  const call = async (url: string, payload?: object) => {
    const res = await app.inject({ method: payload ? 'POST' : 'GET', url, headers: { authorization: 'Bearer x' }, ...(payload && { payload }) })
    return { status: res.statusCode, body: res.json() }
  }
  return { state, call }
}
const request = (processId: string) => ({ processId, values: { title: 'Máy chiếu', quantity: 2 } })

test('the catalog offers the active release, not the newest definition', async (t) => {
  const { state, call } = await fixture(t)
  const ids = async () => (await call('/api/processes')).body.map((p: { id: string }) => p.id)
  assert.deepEqual(await ids(), [two])
  state.active = one
  const [item] = (await call('/api/processes')).body
  assert.deepEqual([item.id, item.key, item.workspace.version], [one, key, 2])
  state.gone = true
  assert.deepEqual(await ids(), [], 'a definition the engine lost does not empty the rest of the catalog')
  state.active = null
  assert.deepEqual(await ids(), [])
})

test('a case starts on exactly the active definition', async (t) => {
  const { state, call } = await fixture(t)
  state.active = one
  assert.equal((await call('/api/requests', request(two))).status, 409)
  assert.equal((await call('/api/requests', request(one))).status, 200)
  state.active = null
  assert.equal((await call('/api/requests', request(one))).status, 403)
  assert.deepEqual(state.started, [one])
})

test('a task of an earlier release opens and completes with its own form', async (t) => {
  const { state, call } = await fixture(t)
  // The sender may hand the device out: only decisions need a second person.
  state.user.roles = ['kho']
  const task = await call('/api/tasks/t1')
  assert.equal(task.status, 200, JSON.stringify(task.body))
  assert.deepEqual([task.body.mode, task.body.page, task.body.processDefinitionId, task.body.ownRequest], ['staff', undefined, one, false])
  assert.equal((await call('/api/tasks/t1', { values: { serial: 'M-01' } })).status, 200)
  assert.equal(state.completed, 1)
})

test('a step of an application shows what earlier steps entered, and says when there is no expense to assess', async (t) => {
  const { state, call } = await fixture(t)
  state.user.roles = ['kho']
  assert.deepEqual((await call('/api/tasks/t1')).body.staffData, [])
  state.vars = [{ name: 'reviewOne_by', value: 'binh' }, { name: 'serial', value: 'M-01' }]
  const { body } = await call('/api/tasks/t1')
  assert.deepEqual(body.staffData, [{ step: 'Giao thiết bị', fields: [{ id: 'serial', name: 'Số máy', value: 'M-01' }] }])
  assert.equal(body.expense, false)
  state.vars = [{ name: 'ledgerAmount', value: 'cost' }, { name: 'ledgerUnit', value: 'unit' }]
  assert.equal((await call('/api/tasks/t1')).body.expense, true)
})

test('a step limited to some fields gets only those from earlier steps', async (t) => {
  const shownTo = async (reads?: string[]) => {
    // A fixture each: what a definition declares is read once.
    const { state, call } = await fixture(t)
    const graph = instantiate(templates.find((m) => m.id === 'nhap-kho')!, 'quan-ly', 'nhan-vien', ['kho', 'kho'])
    for (const n of graph.nodes) if (n.id === 'stage2' && n.kind === 'staff' && reads) n.props.reads = reads
    Object.assign(state, { step: 'stage2', xml: buildApp(readApp({ kind: 'app', slug: 'nhap-kho', version: '1.0.0', graph }), env).files[0].xml,
      vars: [{ name: 'stage1_by', value: 'binh' }, { name: 'counted', value: 98765 }] })
    state.user.roles = ['kho']
    const { status, body } = await call('/api/tasks/t1')
    assert.equal(status, 200)
    return { body, fields: body.staffData.flatMap((s: { fields: { id: string }[] }) => s.fields.map((f) => f.id)) }
  }
  assert.deepEqual((await shownTo()).fields, ['counted'])
  assert.deepEqual((await shownTo(['title', 'counted'])).fields, ['counted'])
  const limited = await shownTo(['title'])
  assert.deepEqual(limited.fields, [])
  assert.doesNotMatch(JSON.stringify(limited.body), /98\.?765/)
})

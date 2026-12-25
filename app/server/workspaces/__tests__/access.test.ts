// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import Fastify from 'fastify'
import type { Ctx } from '../../index.ts'
import type { AuthUser } from '../../infra/platform.ts'
import { DEFAULT_TERMS } from '../../org/terms.ts'
import { parseXml } from '../../workflow/bpmn.ts'
import { readable, rolesOn } from '../access.ts'
import { readDefinition } from '../definition.ts'
import { workspaceRoutes } from '../routes.ts'
import type { WorkspaceSummary, WorkspaceView } from '../types.ts'
import { V2, xmlOf } from './engine.ts'

const nobody = { manager: false, starter: false, current: [], past: [] }

test('two approval steps of one name: the trail cannot tell them apart, so only what both show is given', () => {
  const second = '<userTask id="approve2" name="Duyệt cấp" flowable:candidateGroups="ban-giam-doc"><extensionElements><flowable:formProperty id="decision" type="enum"/></extensionElements></userTask><sequenceFlow id="x" sourceRef="approve" targetRef="approve2"/>'
  const def = readDefinition(parseXml(xmlOf({ ...V2, rules: { approve: { read: ['title', 'item'], write: ['decision', 'comment'] }, approve2: { read: ['item', 'urgent'], write: ['decision'] } }, extra: second })))
  const trail = JSON.stringify([{ step: 'Duyệt cấp', by: 'sep.cu', decision: 'duyet' }])
  const roles = rolesOn(def, { initiator: 'an', approvers: ',sep.cu,', approvalTrail: trail }, 'sep.cu')
  assert.deepEqual([...readable(def, { ...nobody, ...roles })], ['item'])
  // Once <step>_by names the step, its own rule applies.
  const named = rolesOn(def, { initiator: 'an', approve_by: 'sep.cu' }, 'sep.cu')
  assert.deepEqual([...readable(def, { ...nobody, ...named })], ['title', 'item'])
})

test('a form field called like a completion mark names nobody: the sender typed it', () => {
  const field = '<flowable:formProperty id="check_by" name="Người kiểm"/>'
  const def = readDefinition(parseXml(xmlOf({ ...V2, start: [...V2.start, field] })))
  assert.deepEqual(rolesOn(def, { initiator: 'an', check_by: 'khach' }, 'khach'), { starter: false, past: [] })
})

test('an account without a name has no part in a case that names nobody', () => {
  const def = readDefinition(parseXml(xmlOf(V2)))
  for (const username of ['', undefined as unknown as string]) assert.deepEqual(rolesOn(def, { initiator: username }, username), { starter: false, past: [] })
})

test('a release store decides which definition an application is on', async (t) => {
  const app = Fastify()
  t.after(() => app.close())
  app.decorateRequest('user')
  app.addHook('preHandler', async (req) => { req.user = { username: 'an', roles: ['nhan-vien'] } as AuthUser })
  const key = 'pfapp-0123456789abcdef'
  const gw = async (_: string, path: string) => path.endsWith('/identitylinks') ? [{ type: 'candidate', group: 'nhan-vien' }] : { data: [], total: 0 }
  workspaceRoutes(app, { gw, bffToken: async () => 'service', rawXml: async () => xmlOf(V2), words: async () => DEFAULT_TERMS } as unknown as Ctx,
    async (_svc, only) => only === undefined || only === key ? [{ id: key + ':7:r', key, version: 7, deploymentId: 'd' }] : [])
  assert.deepEqual((await app.inject('/api/workspaces')).json<WorkspaceSummary[]>().map((a) => a.key), [key])
  assert.equal((await app.inject('/api/workspaces/' + key)).json().definition, key + ':7:r')
})

test('a closed release keeps the application of people with cases, and nobody starts there', async (t) => {
  const key = 'pfapp-0123456789abcdef', definition = key + ':7:r'
  const c1 = { id: 'c1', processDefinitionId: definition, startTime: '2026-12-01T01:00:00Z', endTime: null, variables: [{ name: 'initiator', value: 'an' }, { name: 'title', value: 'Máy in' }] }
  const gw = async (_: string, path: string) => path.endsWith('/identitylinks') ? [{ type: 'candidate', group: 'nhan-vien' }]
    : path === '/workflow/query/historic-process-instances' ? { data: [c1], total: 1 } : { data: [], total: 0 }
  for (const [username, closed, status, canStart] of [['an', true, 200, false], ['an', false, 200, true], ['dung', true, 404], ['dung', false, 200, true]] as const) {
    const app = Fastify()
    t.after(() => app.close())
    app.decorateRequest('user')
    app.addHook('preHandler', async (req) => { req.user = { username, roles: ['nhan-vien'] } as AuthUser })
    workspaceRoutes(app, { gw, bffToken: async () => 'service', rawXml: async () => xmlOf(V2), words: async () => DEFAULT_TERMS } as unknown as Ctx,
      async () => [{ id: definition, key, version: 7, deploymentId: 'd', ...(closed && { closed }) }])
    const res = await app.inject('/api/workspaces/' + key), why = username + closed
    assert.equal(res.statusCode, status, why)
    const listed = (await app.inject('/api/workspaces')).json<WorkspaceSummary[]>()
    assert.deepEqual(listed.map((a) => a.canStart), status === 200 ? [canStart] : [], why)
    if (status !== 200) continue
    const view = res.json<WorkspaceView>()
    assert.deepEqual([view.canStart, view.pages.some((p) => p.kind === 'create'), view.stopped], [canStart, canStart, closed || undefined], why)
  }
})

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
import type { WorkspaceSummary } from '../types.ts'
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

// SPDX-License-Identifier: Apache-2.0
// Who has the requests that wait beside the one a head judges, and which of them open for this person (D69).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HttpError } from '../../errors.ts'
import type { AuthUser } from '../../infra/platform.ts'
import { EVERYTHING } from '../../workspaces/shown.ts'
import { parseXml } from '../../workflow/bpmn.ts'
import { heldBy } from '../waiting.ts'

const DOC = parseXml(`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="mua-sam"><userTask id="bgd" name="Ban Giám đốc duyệt" flowable:candidateGroups="ban-giam-doc"><extensionElements><flowable:formProperty id="decision" type="enum" writable="true"/></extensionElements></userTask></process></definitions>`)
const CASES: Record<string, Record<string, unknown>> = { a: { initiator: 'nv.kho' }, sent: { initiator: 'tp.mkt' }, decided: { initiator: 'nv.kho', approvers: ',tp.mkt,' }, did: { initiator: 'nv.kho', nhan_by: 'tp.mkt' }, mine: { initiator: 'nv.kho' }, auto: { initiator: 'nv.kho' } }

const ask = (user: Partial<AuthUser>, managers: string[] = []) => heldBy({
  gw: (async (_svc: string, path: string, opts?: { body?: { processInstanceIds: string[] } }) => {
    if (path === '/workflow/query/historic-process-instances') return { data: opts!.body!.processInstanceIds.map((id) => ({ id, processDefinitionId: 'mua-sam:1:1', variables: Object.entries(CASES[id]!).map(([name, value]) => ({ name, value })) })) }
    if (path.startsWith('/workflow/runtime/tasks?')) { const id = path.split('=')[1]!; return { data: id === 'auto' ? [] : [{ id: 't-' + id, name: 'Ban Giám đốc duyệt', taskDefinitionKey: 'bgd' }] } }
    if (path.startsWith('/data/vai_tro')) return [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }]
    if (path.startsWith('/data/giao_tam')) return []
    throw new Error('Unexpected ' + path)
  }) as never,
  definitionXml: (async () => DOC) as never, shown: { atEveryStep: async () => EVERYTHING } as never, log: { warn() {} } as never,
  watchable: (async () => [{ key: 'mua-sam', managers }]) as never,
  allowedTask: (async (_svc: string, _user: AuthUser, id: string) => { if (id !== 't-mine') throw new HttpError(403, 'x'); return { id } }) as never,
}, 'svc', { username: 'tp.mkt', roles: ['tp-mkt'], ...user } as AuthUser, Object.keys(CASES))

test('the group that has it is named, and it opens for its sender, whoever decided or did a step, and whoever may do the open one', async () => {
  const who = 'Ban Giám đốc đang xem'
  assert.deepEqual(Object.fromEntries(await ask({})), { 'Request:pi:a': { who, opens: false }, 'Request:pi:sent': { who, opens: true }, 'Request:pi:decided': { who, opens: true },
    'Request:pi:did': { who, opens: true }, 'Request:pi:mine': { who, opens: true }, 'Request:pi:auto': { who: null, opens: false } })
})

test('it opens for a manager of the process, not for whoever only follows it', async () => {
  assert.equal((await ask({ roles: ['quan-tri-quy-trinh'] }, ['quan-tri-quy-trinh'])).get('Request:pi:a')!.opens, true)
  assert.equal((await ask({ roles: ['ban-giam-doc'] }, ['quan-tri-quy-trinh'])).get('Request:pi:a')!.opens, false)
})

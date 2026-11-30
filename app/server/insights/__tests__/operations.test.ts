// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AUTO, boardColumns, operationsBoard } from '../operations.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import type { BoardColumn, BoardNode } from '../types.ts'

const node = (id: string, kind: string, extra: { name?: string; review?: boolean; supplement?: boolean } = {}): [string, BoardNode & { id: string; review?: boolean }] => [id, { id, kind, name: extra.name ?? id, ...extra }]
const graph = {
  start: 's',
  nodes: new Map([node('s', 'startEvent'), node('screen', 'serviceTask'), node('ctsv', 'userTask', { name: 'CTSV duyệt', review: true }),
    node('fix', 'userTask', { name: 'Bổ sung', supplement: true }), node('lead', 'userTask', { name: 'Lãnh đạo duyệt', review: true }),
    node('end', 'endEvent')]),
  next: new Map([['s', ['screen']], ['screen', ['ctsv']], ['ctsv', ['fix', 'lead']], ['fix', ['ctsv']], ['lead', ['end']], ['end', []]]),
}
const now = Date.parse('2026-11-05T12:00:00Z')
const vars = (o: Record<string, unknown>) => Object.entries(o).map(([name, value]) => ({ name, value }))

test('boardColumns lists the user tasks in flow order and marks the supplement step', () => {
  assert.deepEqual(boardColumns(graph), [
    { id: 'ctsv', name: 'CTSV duyệt', kind: 'review' }, { id: 'fix', name: 'Bổ sung', kind: 'supplement' }, { id: 'lead', name: 'Lãnh đạo duyệt', kind: 'review' }])
  assert.deepEqual(boardColumns({ start: null, nodes: new Map(), next: new Map() }), [])
})

test('operationsBoard puts each open request on its step and flags waits of 3 days or more', () => {
  const board = operationsBoard({ graph, now,
    instances: [
      { id: 'p1', startTime: '2026-11-03T08:00:00Z', variables: vars({ title: 'A', initiator: 'sv1' }) },
      { id: 'p2', startTime: '2026-11-05T09:00:00Z', variables: vars({ title: 'B', initiator: 'sv2', aiVerdict: 'hop-le' }) },
      { id: 'p3', startTime: '2026-11-05T11:00:00Z', variables: vars({ title: 'C' }) },
      { id: 'p4', startTime: '2026-11-01T00:00:00Z', variables: vars({ title: 'D' }) },
    ],
    tasks: [
      { id: 't1', processInstanceId: 'p1', taskDefinitionKey: 'ctsv', name: 'CTSV duyệt', createTime: "2026-11-02T11:00:00Z" },
      { id: 't2', processInstanceId: 'p2', taskDefinitionKey: 'ctsv', name: 'CTSV duyệt', createTime: '2026-11-05T10:30:00Z' },
      { id: 't4', processInstanceId: 'p4', taskDefinitionKey: 'old-step', name: 'Bước cũ', createTime: '2026-11-01T01:00:00Z' },
    ] })
  const col = (id: string) => board.columns.find((c) => c.id === id)!
  assert.deepEqual(board.columns.map((c) => c.id), ['ctsv', 'fix', 'lead', 'old-step', AUTO])
  assert.deepEqual(col('ctsv').cases.map((c) => [c.id, c.hours, c.overdue]), [['p1', 73, true], ['p2', 1, false]])
  assert.equal(col('ctsv').cases[1].aiVerdict, 'hop-le')
  assert.deepEqual(col(AUTO).cases.map((c) => [c.id, c.hours, c.overdue]), [['p3', null, false]])
  assert.equal(col('old-step').name, 'Bước cũ')
  assert.equal(board.open, 4)
  assert.equal(board.overdue, 2)
})

test('operationsBoard: a request with two open tasks sits on the one waiting longest', () => {
  const board = operationsBoard({ graph, now, instances: [{ id: 'p1', variables: [] }], tasks: [
    { id: 'b', processInstanceId: 'p1', taskDefinitionKey: 'lead', name: 'L', createTime: '2026-11-05T11:00:00Z' },
    { id: 'a', processInstanceId: 'p1', taskDefinitionKey: 'ctsv', name: 'C', createTime: '2026-11-05T10:00:00Z' },
  ] })
  assert.deepEqual(board.columns.filter((c) => c.cases.length).map((c) => c.id), ['ctsv'])
})

const bpmn = (group: string) => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="x">
<process id="p"><startEvent id="s"/><sequenceFlow id="f1" sourceRef="s" targetRef="review"/>
<userTask id="review" name="Duyệt" flowable:candidateGroups="${group}"><extensionElements><flowable:formProperty id="decision" type="enum"/></extensionElements></userTask>
<sequenceFlow id="f2" sourceRef="review" targetRef="end"/><endEvent id="end"/></process></definitions>`

test('GET /api/operations lists only the processes the viewer watches; another process answers 403', async () => {
  const { buildApp } = await import('../../index.ts')
  const gw = async <T = unknown>(_t: string, path: string, opts: GwOptions = {}): Promise<T> => {
    if (path.startsWith('/data/cau_hinh')) return [] as T
    if (path.startsWith('/workflow/repository/process-definitions?latest')) return { data: [{ id: 'a:1', key: 'a', name: 'Quy trình A' }, { id: 'b:1', key: 'b', name: 'Quy trình B' }] } as T
    if (path.includes('/resourcedata')) return bpmn(path.includes('a%3A1') || path.includes('a:1') ? 'ctsv' : 'khac') as T
    if (path === '/workflow/query/historic-process-instances') return { total: 1, data: [{ id: 'p1', startTime: '2026-11-05T00:00:00Z', variables: [{ name: 'title', value: 'Đơn' }] }] } as T
    if (path === '/workflow/query/tasks') { assert.equal((opts.body as { processDefinitionKey?: string }).processDefinitionKey, 'a'); return { total: 1, data: [{ id: 't1', processInstanceId: 'p1', taskDefinitionKey: 'review', name: 'Duyệt', createTime: new Date(Date.now() - 80 * 3_600_000).toISOString() }] } as T }
    return { data: [] } as T
  }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'svc', verifyUser: async () => ({ username: 'c', roles: ['ctsv'] }) as AuthUser })
  const h = { authorization: 'Bearer x' }
  assert.deepEqual((await app.inject({ url: '/api/operations', headers: h })).json(), [{ key: 'a', name: 'Quy trình A' }])
  const board = (await app.inject({ url: '/api/operations/a', headers: h })).json()
  assert.deepEqual(board.columns.map((c: BoardColumn) => [c.id, c.cases.length]), [['review', 1], ['auto', 0]])
  assert.equal(board.overdue, 1)
  assert.equal((await app.inject({ url: '/api/operations/b', headers: h })).statusCode, 403)
  await app.close()
})

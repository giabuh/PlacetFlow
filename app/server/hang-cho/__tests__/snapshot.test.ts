// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSnapshot } from '../snapshot.ts'
import { createDem } from '../pick.ts'
import { CASE, LABEL, OPEN_DEF, RULED_DEF, SECRET, shownOf } from '../../../test/support/read-rules.ts'
import { noRules } from '../../../test/support/shown.ts'

const v = (name: string, value: unknown, scope = 'global') => ({ name, value, scope })
const task = (id: string, o: Record<string, unknown> = {}, variables: unknown[] = []) => ({ id, processInstanceId: `pi-${id}`, processDefinitionId: 'ho-tich:1:a', taskDefinitionKey: 'quay1', name: 'Phục vụ tại quầy',
  createTime: `2026-12-07T01:00:0${id.slice(-1)}.000Z`, priority: 50, assignee: null, category: 'hang-cho', variables: [v('soPhieu', `A-00${id.slice(-1)}`), ...variables], ...o })
const CONFIGS: Record<string, Record<string, string>> = {
  'ho-tich:1:a': { hangCho: JSON.stringify({ quay1: { groups: ['quay-ho-tich'] }, kham: { from: 'phong' } }), congKhai: JSON.stringify({ ma: 'ho-tich', tienTo: 'A', gioMo: '07:30', gioDong: '17:00', tranTuXa: 100, xenKe: 2 }) },
  'ho-tro:2:b': { hangCho: JSON.stringify({ tiepNhan: { groups: ['it'] } }) },
}

function make(tasks: unknown[]) {
  let t = 0; const bodies: unknown[] = []
  const gw = async (_tok: string | null, path: string, opts: { body?: unknown } = {}) => { assert.equal(path, '/workflow/query/tasks'); bodies.push(opts.body); return { data: tasks, total: tasks.length } }
  const snap = createSnapshot({ gw: gw as never, bffToken: async () => 'svc', registry: { configOf: async (id) => CONFIGS[id] ?? {} }, dem: createDem(), shown: noRules, now: () => t, ttlMs: 2000 })
  return { snap, bodies, tick: (ms: number) => { t += ms } }
}

test('one query for every line, kept for two seconds', async () => {
  const m = make([task('t1'), task('t2')])
  const a = await m.snap.lay(); await m.snap.lay()
  assert.equal(m.bodies.length, 1)
  assert.deepEqual(m.bodies[0], { category: 'hang-cho', includeProcessVariables: true, includeTaskLocalVariables: true, sort: 'createTime', order: 'asc', size: 2000 })
  assert.equal(a.viec.length, 2)
  m.tick(2001); await m.snap.lay()
  assert.equal(m.bodies.length, 2)
  m.snap.bo(); await m.snap.lay()
  assert.equal(m.bodies.length, 3, 'an action drops the picture so the next read is fresh')
})

test('a task is filed under its step\'s group, a group variable, or the group it was transferred to', async () => {
  const m = make([
    task('t1'),
    task('t2', { taskDefinitionKey: 'kham' }, [v('phong', 'phong-noi-2')]),
    task('t3', {}, [v('nhom', 'quay-khac', 'local')]),
    task('t4', { processDefinitionId: 'ho-tro:2:b', taskDefinitionKey: 'tiepNhan', variables: [v('title', 'Máy in hỏng')] }),
    task('t5', { taskDefinitionKey: 'khong-khai-bao' }),
  ])
  const a = await m.snap.lay()
  assert.deepEqual(a.cho('quay-ho-tich').map((x) => x.taskId), ['t1'])
  assert.deepEqual(a.cho('phong-noi-2').map((x) => x.taskId), ['t2'])
  assert.deepEqual(a.cho('quay-khac').map((x) => x.taskId), ['t3'])
  const it = a.cho('it')[0]
  assert.deepEqual([it.so, it.tieuDe, it.xenKe], [null, 'Máy in hỏng', 2], 'an internal process has no number: the title stands in')
  assert.deepEqual(a.viec.find((x) => x.taskId === 't5')!.nhom, [], 'an undeclared step is in nobody\'s line')
})

test('the line shows a title only when the step may read it', async () => {
  const line = async (definition: string) => {
    const waiting = task('t1', { processInstanceId: CASE, processDefinitionId: definition, taskDefinitionKey: 'kiem', variables: [v('title', SECRET)] })
    const snap = createSnapshot({ gw: (async () => ({ data: [waiting] })) as never, bffToken: async () => 'svc', registry: { configOf: async () => ({}) }, dem: createDem(), shown: shownOf() })
    return (await snap.lay()).viec[0].tieuDe
  }
  assert.deepEqual([await line(RULED_DEF), await line(OPEN_DEF)], [LABEL, SECRET])
})

test('waiting and called are told apart by the assignee, with the counter and call time from task-local variables', async () => {
  const m = make([
    task('t1', { assignee: 'can-bo-1' }, [v('quay', 'Quầy 3', 'local'), v('goiLuc', '2026-12-07T01:10:00.000Z', 'local'), v('goiLai', 1, 'local'), v('doiChieu', 'khop', 'local')]),
    task('t2'), task('t3', { priority: 80 }), task('t4'),
  ])
  const a = await m.snap.lay()
  assert.deepEqual(a.dangGoi('quay-ho-tich').map((x) => [x.taskId, x.nguoi, x.quay, x.goiLuc, x.goiLai, x.doiChieu]), [['t1', 'can-bo-1', 'Quầy 3', '2026-12-07T01:10:00.000Z', 1, 'khop']])
  assert.deepEqual(a.cho('quay-ho-tich').map((x) => x.taskId), ['t2', 't3', 't4'])
  assert.equal(a.theoPid.get('pi-t3')?.so, 'A-003')
  assert.deepEqual(['t3', 't2', 't4'].map((id) => a.truoc(a.viec.find((x) => x.taskId === id)!)), [0, 1, 2], 'people ahead follows the call order, not the create order')
  assert.equal(a.truoc(a.viec.find((x) => x.taskId === 't1')!), 0, 'a called task has nobody ahead')
})

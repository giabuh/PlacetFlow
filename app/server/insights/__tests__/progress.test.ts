// SPDX-License-Identifier: Apache-2.0
// GET /api/progress: every open request of the processes a person watches, who holds it and where they may read it.
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { engine, KEY, NAMES, V2, checking, xmlOf, type Person } from '../../workspaces/__tests__/engine.ts'
import type { ProgressResponse } from '../types.ts'

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString()
async function setup(t: TestContext, options?: Parameters<typeof engine>[1]) {
  const { state, get, app } = await engine(t, { first: NAMES, ...options })
  state.deployed = state.deployed.filter((d) => d.id in state.xml)
  // The cases of the engine share one task object; each gets its own time here.
  state.cases = state.cases.filter((c) => !c.end && c.def.startsWith(KEY)).map((c) => ({ ...c, task: { ...c.task!, since: ago({ c1: 100, c4: 6 }[c.id] ?? 5) } }))
  state.cases.push({ id: 'c5', def: KEY + ':2:b', at: ago(1), vars: { initiator: 'binh', title: 'Loa' } },
    { id: 'c6', def: KEY + ':2:b', at: ago(30), vars: { initiator: 'an', title: 'Bàn' }, task: { step: 'more', name: 'Bổ sung', groups: [], assignee: 'an', since: ago(20) } })
  const progress = async (person: Person, query = '', roles?: string[]) => {
    state.roles = roles
    return get<ProgressResponse>(person, '/../progress' + query)
  }
  return { state, progress, app }
}
const ids = (r: { body: ProgressResponse }) => r.body.rows.map((x) => x.id)

test('a manager gets every open request, the longest wait first, with who holds it and an address that opens', async (t) => {
  const { progress } = await setup(t)
  const { body } = await progress('quan.ly')
  assert.deepEqual(body.rows.map((r) => [r.id, r.step, r.waitsFor, r.holder?.name ?? null, r.overdue]), [
    ['c1', 'Kiểm kho', 'group', 'Tổ Kho', true], ['c6', 'Bổ sung', 'sender', null, false], ['c4', 'Kiểm kho', 'group', 'Tổ Kho', false],
    ['c2', 'Duyệt cấp', 'group', 'Trưởng phòng Hành chính', false], ['c5', null, 'system', null, false]])
  assert.ok(body.rows.every((r) => r.href === `#/ung-dung/${KEY}/ho-so/${r.id}`))
  assert.equal(body.rows[0]!.title, 'Máy in tầng 2')
})

test('the figures count the chosen process; each filter gives what its figure says; a step narrows both', async (t) => {
  const { progress } = await setup(t)
  const all = (await progress('quan.ly', '?quyTrinh=' + KEY)).body
  assert.deepEqual(all.counts, { open: 5, overdue: 1, sender: 1 })
  const late = await progress('quan.ly', `?quyTrinh=${KEY}&loc=qua-han`), sender = await progress('quan.ly', `?quyTrinh=${KEY}&loc=nguoi-gui`)
  assert.deepEqual([ids(late), late.body.total, late.body.counts.open, ids(sender)], [['c1'], 1, 5, ['c6']])
  const step = await progress('quan.ly', `?quyTrinh=${KEY}&buoc=check`)
  assert.deepEqual([ids(step), step.body.step, step.body.counts.open], [['c1', 'c4'], 'Kiểm kho', 2])
})

test('pages follow each other without a gap; a page past the end is the last one', async (t) => {
  const { state, progress } = await setup(t)
  state.cases = Array.from({ length: 60 }, (_, i) => ({ id: 'n' + i, def: KEY + ':2:b', at: ago(200), vars: { initiator: 'an', title: 'N' + i }, task: { ...checking, since: ago(200 - i) } }))
  const [one, two, far] = [await progress('quan.ly'), await progress('quan.ly', '?trang=2'), await progress('quan.ly', '?trang=9')]
  assert.deepEqual([one.body.rows.length, two.body.rows.length, two.body.total], [50, 10, 60])
  assert.equal(new Set([...ids(one), ...ids(two)]).size, 60)
  assert.deepEqual([far.body.page, ids(far)], [2, ids(two)])
})

test('rights: nobody gets a process they do not watch; the leadership sees a row, not an address of a case that is not theirs', async (t) => {
  const { progress } = await setup(t)
  assert.deepEqual((await progress('khach')).body.rows, [])
  assert.equal((await progress('khach', '?quyTrinh=' + KEY)).status, 403)
  const lead = await progress('khach', '', ['ban-giam-doc'])
  assert.ok(lead.body.rows.length >= 5)
  assert.ok(lead.body.rows.every((r) => r.href === null && r.taskId === null))
  for (const bad of ['?loc=x', '?trang=0', '?trang=a', '?quyTrinh=a&quyTrinh=b']) assert.equal((await progress('quan.ly', bad)).status, 400, bad)
})

test('a reminder is offered to the leadership only, for a late step of others, with the key the bulletin uses', async (t) => {
  const { progress } = await setup(t)
  const keys = async (roles: string[]) => (await progress('khach', '?quyTrinh=' + KEY, roles)).body.rows.filter((r) => r.remind).map((r) => [r.id, r.remind])
  assert.deepEqual(await keys(['ban-giam-doc']), [['c1', `overdue:${KEY}:check`]])
  assert.deepEqual(await keys(['quan-tri-quy-trinh', 'quan-ly']), [])
  assert.deepEqual(await keys(['ban-giam-doc', 'kho']), [], 'a step the reader holds is done, not reminded')
  const mine = (await progress('khach', '?quyTrinh=' + KEY, ['ban-giam-doc', 'kho'])).body.rows.find((r) => r.id === 'c1')!
  assert.equal(mine.taskId, 't-c1')
})

test('a card of the board leads to the same page as the row of the list', async (t) => {
  const { progress, app } = await setup(t)
  const { rows } = (await progress('quan.ly')).body
  const board = (await app.inject({ url: '/api/operations/' + KEY, headers: { authorization: 'Bearer x' } })).json()
  const cards = board.columns.flatMap((c: { cases: { id: string; href: string }[] }) => c.cases)
  assert.deepEqual(new Map(cards.map((c: { id: string; href: string }) => [c.id, c.href])), new Map(rows.map((r) => [r.id, r.href])))
})

test('the list still reads when the addresses do not', async (t) => {
  const { state, progress } = await setup(t)
  state.down = (path) => path === '/workflow/query/historic-task-instances'
  const { status, body } = await progress('quan.ly')
  assert.deepEqual([status, body.rows.length >= 5, body.rows.every((r) => r.href === null)], [200, true, true])
})

test('a step that left its group names who has it: the leadership and the managers read the person, others the group', async (t) => {
  const { state, progress } = await setup(t, { first: async (path) => (path.startsWith('/data/giao_tam?') ? [{ task_id: 't-c1', nguoi_nhan: 'nv.dat', at: ago(1) }]
    : path === '/workflow/runtime/tasks/t-c1/identitylinks' ? [{ type: 'candidate', group: 'kho' }, { type: 'candidate', user: 'nv.dat' }]
    : path.startsWith('/data/ns_can_bo?') ? [{ ma_cb: 'nv.dat', ho_ten: 'Võ Thành Đạt' }] : NAMES(path)) })
  state.cases.find((c) => c.id === 'c2')!.vars.lastLevelUp = JSON.stringify([{ task: 't-c2', step: 'Duyệt cấp', at: ago(1), to: 'ban-giam-doc', name: 'Ban Giám đốc' }])
  const held = async (person: Person, roles?: string[]) => Object.fromEntries((await progress(person, '', roles)).body.rows.map((r) => [r.id, r.holder]))
  const all = { c1: { name: 'Võ Thành Đạt', instead: 'Tổ Kho', work: true }, c2: { name: 'Ban Giám đốc', instead: 'Trưởng phòng Hành chính' } }
  for (const seen of [await held('quan.ly'), await held('khach', ['ban-giam-doc'])]) assert.deepEqual({ c1: seen.c1, c2: seen.c2 }, all)
  const head = await held('khach', ['truong-phong'])
  assert.deepEqual([head.c1, head.c2], [{ name: 'Tổ Kho', work: true }, null])
})

test('each process says where it is slow now: the step with the longest wait at a group, whatever is filtered', async (t) => {
  const { state, progress } = await setup(t)
  const slow = { key: KEY, process: 'cap-thiet-bi', step: 'check', name: 'Kiểm kho', waiting: 2, since: state.cases.find((c) => c.id === 'c1')!.task!.since }
  assert.deepEqual((await progress('quan.ly')).body.slowest, [slow])
  assert.deepEqual((await progress('quan.ly', '?loc=nguoi-gui&buoc=approve')).body.slowest, [slow])
  for (const c of state.cases) if (c.task) c.task.since = ago(0)
  assert.deepEqual((await progress('quan.ly')).body.slowest, [], 'a wait within the limit is not slow')
  // The sender, or the system, is not a step of the office that is slow.
  state.cases = state.cases.filter((c) => ['c5', 'c6'].includes(c.id))
  assert.deepEqual((await progress('quan.ly')).body.slowest, [])
})

test('the list still reads when the names of the groups do not', async (t) => {
  const { state, progress } = await setup(t)
  state.down = (path) => path.startsWith('/data/vai_tro') || path.startsWith('/data/giao_tam')
  const { status, body } = await progress('quan.ly')
  assert.deepEqual([status, body.rows.length, body.rows.every((r) => r.holder === null)], [200, 5, true])
})

test('a page reads the variables of its own rows only, and of steps held by one person', async (t) => {
  const { state, progress } = await setup(t)
  state.cases = Array.from({ length: 60 }, (_, i) => ({ id: 'n' + i, def: KEY + ':2:b', at: ago(200), vars: { initiator: 'an', title: 'N' + i }, task: { ...checking, since: ago(200 - i) } }))
  // Steps of an earlier drawing: one waits for the sender, one is held by somebody of the group.
  state.cases.push({ id: 'old', def: KEY + ':1:a', at: ago(200), vars: { initiator: 'an', title: 'Cũ' }, task: { step: 'sua-lai', name: 'Sửa lại', groups: [], assignee: 'an', since: ago(5) } },
    { id: 'own', def: KEY + ':1:a', at: ago(200), vars: { initiator: 'an', title: 'Đang giữ' }, task: { step: 'cho', name: 'Chờ', groups: ['kho'], assignee: 'kho.moi', since: ago(4) } })
  state.calls.length = 0
  const { body } = await progress('quan.ly')
  assert.deepEqual([body.rows.length, body.counts.open, body.counts.sender, body.rows[0]!.title, body.rows[0]!.initiator], [50, 62, 1, 'N0', 'an'])
  const reads = state.calls.filter((c) => c.path === '/workflow/query/historic-process-instances' && c.body!.includeProcessVariables).map((c) => (c.body!.processInstanceIds as string[] | undefined)?.length ?? Infinity)
  assert.ok(reads.length && reads.every((n) => n <= 50), String(reads))
  assert.deepEqual((await progress('quan.ly', '?loc=nguoi-gui')).body.rows.map((r) => [r.id, r.title]), [['old', 'Cũ']])
})

test('a sender without a staff record is named by the record of the case, in the list and on the board, for whoever may read it', async (t) => {
  const { state, progress, app } = await setup(t, { first: async (path) => (path === '/data/nguon_du_lieu' ? [{ view: 'students', nhan: 'Sinh viên', cot: { full_name: { nhan: 'Họ tên', kieu: 'text', thu_tu: 1 } } }] : undefined) })
  state.xml[KEY + ':2:b'] = xmlOf({ ...V2, extra: '<dataObject id="lookup_1_sv"><extensionElements><flowable:value>students:student_id=initiator</flowable:value></extensionElements></dataObject>' })
  state.cases = [{ id: 'sv', def: KEY + ':2:b', at: ago(9), vars: { initiator: '2280600001', title: 'Loa', sv_full_name: 'Nguyễn Văn An' }, task: { ...checking, since: ago(8) } }]
  const board = async () => (await app.inject({ url: '/api/operations/' + KEY, headers: { authorization: 'Bearer x' } })).json().columns.flatMap((c: { cases: { initiatorName: string | null }[] }) => c.cases.map((x) => x.initiatorName))
  assert.equal((await progress('quan.ly')).body.rows[0]!.initiatorName, 'Nguyễn Văn An')
  assert.deepEqual(await board(), ['Nguyễn Văn An'])
  // The step of this reader may read the title and three fields, not the record.
  const reader = await progress('khach', '', ['ban-giam-doc', 'kho'])
  assert.equal(reader.body.rows[0]!.initiatorName, null)
  assert.deepEqual(await board(), [null])
})

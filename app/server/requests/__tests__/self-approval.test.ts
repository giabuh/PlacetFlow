// SPDX-License-Identifier: Apache-2.0
// Nobody waits for themself (D55): over a small engine that keeps the tasks, their candidate links and the variables, with the
// bundled purchase process as it is deployed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SOURCES } from '../../../test/support/test-sources.ts'
import { HttpError } from '../../errors.ts'
import type { GwOptions } from '../../infra/platform.ts'
import { parseXml } from '../../workflow/bpmn.ts'
import { requestGuidance } from '../assistance.ts'
import { escalationOf } from '../instances.ts'
import { levelUps, whoDecides } from '../level-up.ts'
import { createSelfApproval } from '../self-approval.ts'

const XML = readFileSync(new URL('../../../processes/doanh-nghiep/mua-sam.bpmn20.xml', import.meta.url), 'utf8')
type Open = { id: string; step: string; name: string; groups: string[]; users?: string[]; assignee?: string; vars: Record<string, unknown> }
const review = (id: string, initiator: string, group = 'tp-mkt', extra: Partial<Open> = {}): Open => ({ id, step: 'tpReview', name: 'Trưởng phòng duyệt', groups: [group], vars: { initiator, cb_nhom_truong_don_vi: group }, ...extra })

function engine(people: Record<string, (string | [string, false])[]>, tasks: Open[] = [], xml = XML, unit = 'tp-mkt') {
  const state = { people: { ...people }, tasks, clock: Date.parse('2026-12-23T01:00:00Z'), idpDown: false, posts: [] as string[], queries: [] as Record<string, unknown>[], asked: 0, level: 'truong-phong', ran: [] as string[], warned: 0 }
  const gw = async (_: string, path: string, { method = 'GET', body }: GwOptions = {}): Promise<unknown> => {
    const b = body as Record<string, unknown>
    if (path === '/workflow/query/tasks') {
      state.queries.push(b)
      return { data: b.start ? [] : state.tasks.map((t) => ({ id: t.id, name: t.name, taskDefinitionKey: t.step, processInstanceId: 'p-' + t.id, processDefinitionId: 'mua-sam:1:a', assignee: t.assignee ?? null,
        variables: Object.entries(t.vars).map(([name, value]) => ({ name, value })) })) }
    }
    const id = path.split('/')[4]!, task = state.tasks.find((t) => t.id === id || 'p-' + t.id === id)
    if (path.endsWith('/identitylinks')) {
      if (!task) throw new HttpError(404, 'gone')
      if (method === 'POST') { state.posts.push(id + ':' + b.group); task.groups.push(b.group as string); return null }
      return [...task.groups.map((group) => ({ type: 'candidate', group })), ...(task.users ?? []).map((user) => ({ type: 'candidate', user }))]
    }
    if (path.endsWith('/variables') && method === 'PUT') { for (const v of body as { name: string; value: unknown }[]) task!.vars[v.name] = v.value; return null }
    if (path.startsWith('/data/vai_tro?ma=eq.ban-giam-doc')) return [{ ten: 'Ban Giám đốc' }]
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/data/can_bo?')) return [{ ma_cb: 'x', don_vi: 'bgd', nhom_truong_don_vi: unit }]
    if (path.startsWith('/data/dinh_muc_con_lai?') || path.startsWith('/data/mh_ncc_mst?')) return []
    if (path === '/data/rpc/mh_ncc_mst_loi') return null
    if (path === '/workflow-dmn/dmn-rule/execute') {
      state.ran.push(b.decisionKey as string)
      return { resultVariables: b.decisionKey === 'muaSam_capDuyet' ? [[{ name: 'capDuyet', value: state.level }]] : [] }
    }
    throw new Error('unexpected ' + method + ' ' + path)
  }
  const idp = async (path: string) => {
    state.asked++
    if (state.idpDown) return { status: 503, body: null }
    const role = decodeURIComponent(path.split('/')[2]!)
    return state.people[role] ? { status: 200, body: state.people[role]!.map((p) => (typeof p === 'string' ? { username: p, enabled: true } : { username: p[0], enabled: false })) } : { status: 404, body: null }
  }
  const rule = createSelfApproval({ gw, idp, bffToken: async () => 'svc', definitionXml: async () => parseXml(xml), log: { info() {}, warn() { state.warned++ } }, now: () => state.clock } as unknown as Parameters<typeof createSelfApproval>[0])
  const later = (ms: number) => { state.clock += ms }
  const send = (sender: string) => rule.deadEnd('svc', 'mua-sam:1:a', sender, [{ name: 'initiator', type: 'string', value: sender }, { name: 'soTien', type: 'long', value: 5 }],
    { lookup_1_cb: 'can_bo:ma_cb=initiator' })
  return { state, rule, later, send }
}
const HEAD = { 'tp-mkt': ['tp.mkt'], 'ban-giam-doc': ['giamdoc'] }

test('a head who sends for themself: the review goes to Ban Giám đốc, once, and everybody is told why', async () => {
  const { state, rule } = engine(HEAD, [review('t1', 'tp.mkt')])
  await rule.sweep()
  await rule.sweep()
  assert.deepEqual(state.posts, ['t1:ban-giam-doc'])
  const { vars } = state.tasks[0]!, task = { id: 't1', name: 'Trưởng phòng duyệt', assignee: null }
  assert.equal(escalationOf(vars, task), 'Người gửi là người duyệt duy nhất của bước này nên Ban Giám đốc duyệt thay')
  assert.match(requestGuidance({}, vars, task).summary, /đang chờ Ban Giám đốc ở bước Trưởng phòng duyệt/)
  assert.equal(whoDecides(levelUps(vars)[0]), 'Ban Giám đốc sẽ duyệt.')
  // The next open task of the same case is somebody else's story.
  assert.equal(escalationOf(vars, { id: 't2' }), null)
})

test('until the hand-over is written, the sender is told what is about to happen; a second holder, a stand-in or an outage changes nothing', async () => {
  const doc = parseXml(XML), me = { username: 'tp.mkt', roles: ['tp-mkt'] }
  const soon = (e: ReturnType<typeof engine>, who = me) => e.rule.soon('svc', doc, { id: 't1', name: 'Trưởng phòng duyệt', taskDefinitionKey: 'tpReview', createTime: '2026-12-23T00:59:58Z' } as Parameters<typeof e.rule.soon>[2], { initiator: who.username, cb_nhom_truong_don_vi: 'tp-mkt' }, who)
  const alone = engine(HEAD, [review('t1', 'tp.mkt')])
  assert.match(requestGuidance({}, await soon(alone), { id: 't1', name: 'Trưởng phòng duyệt' }).summary, /đang chờ Ban Giám đốc ở bước Trưởng phòng duyệt/)
  assert.deepEqual([alone.state.posts, Object.keys(alone.state.tasks[0]!.vars).length], [[], 2], 'nothing is written')
  alone.later(120_000)
  assert.deepEqual(levelUps(await soon(alone)), [], 'later only what was written counts')
  assert.deepEqual(levelUps(await soon(engine({ ...HEAD, 'tp-mkt': ['tp.mkt', 'pp.mkt'] }))), [])
  assert.deepEqual(levelUps(await soon(engine(HEAD), { username: 'nv.mkt', roles: ['nhan-vien'] })), [])
  const down = engine(HEAD)
  down.state.idpDown = true
  assert.deepEqual(levelUps(await soon(down)), [])
})

test('nothing changes where somebody else can decide: another holder, a stand-in, another sender, a task with an owner', async () => {
  const two = engine({ ...HEAD, 'tp-mkt': ['tp.mkt', 'pp.mkt'] }, [review('t1', 'tp.mkt')])
  await two.rule.sweep()
  const one = engine(HEAD, [review('t1', 'nv.mkt'), review('t2', 'tp.mkt', 'tp-mkt', { users: ['nv.kho'] }), review('t3', 'tp.mkt', 'tp-mkt', { step: 'supplement', groups: [], assignee: 'tp.mkt' })])
  await one.rule.sweep()
  assert.deepEqual([two.state.posts, one.state.posts], [[], []])
})

test('a locked colleague is nobody, and a role Keycloak does not list the sender under proves nothing', async () => {
  const { state, rule } = engine({ ...HEAD, 'tp-mkt': ['tp.mkt', ['pp.mkt', false]], 'tp-kho': [] }, [review('t1', 'tp.mkt'), review('t2', 'tp.kho', 'tp-kho'), review('t3', 'tp.la', 'khong-co')])
  await rule.sweep()
  assert.deepEqual(state.posts, ['t1:ban-giam-doc'])
})

test('the director alone at the top: the request says so, and a second director is enough to free it', async () => {
  const { state, rule, later } = engine(HEAD, [review('t1', 'giamdoc', 'ban-giam-doc')])
  await rule.sweep()
  const { vars } = state.tasks[0]!, task = { id: 't1', name: 'Trưởng phòng duyệt', assignee: null }
  assert.deepEqual(state.posts, [])
  assert.match(requestGuidance({}, vars, task).summary, /Chưa có ai khác duyệt được bước này. Hãy nhờ người quản trị hệ thống thêm một người vào Ban Giám đốc/)
  assert.equal(escalationOf(vars, task), null)
  state.people['ban-giam-doc'] = ['giamdoc', 'pgd']
  later(6 * 60_000)
  await rule.sweep()
  assert.deepEqual(levelUps(vars), [])
})

test('a head whose only colleague leaves later: the waiting request moves then, without a new version', async () => {
  const { state, rule, later } = engine({ ...HEAD, 'tp-mkt': ['tp.mkt', 'pp.mkt'] }, [review('t1', 'tp.mkt')])
  await rule.sweep()
  assert.equal(state.queries[0]!.createdAfter, undefined, 'the first look is at every open task')
  later(60_000)
  await rule.sweep()
  assert.ok(state.queries.at(-1)!.createdAfter, 'then only at new ones')
  state.people['tp-mkt'] = ['tp.mkt']
  later(6 * 60_000)
  await rule.sweep()
  assert.deepEqual(state.posts, ['t1:ban-giam-doc'])
})

test('Keycloak down: nothing is changed, and the next looks try again', async () => {
  const { state, rule, later } = engine(HEAD, [review('t1', 'tp.mkt')])
  state.idpDown = true
  await rule.sweep()
  assert.deepEqual([state.posts, state.warned], [[], 1])
  state.idpDown = false
  later(5_000)
  await rule.sweep()
  assert.deepEqual(state.posts, ['t1:ban-giam-doc'])
})

test('sending is refused only when no way to an approval avoids the sender', async () => {
  const director = engine(HEAD, [], XML, 'ban-giam-doc')
  assert.deepEqual(await director.send('giamdoc'), { step: 'Trưởng phòng duyệt', level: 'Ban Giám đốc' })
  assert.deepEqual(director.state.ran, ['muaSam_dieuKien', 'muaSam_capDuyet'], 'the tables before the first person were asked')
  director.state.level = 'ban-giam-doc'
  assert.equal((await director.send('giamdoc'))!.step, 'Ban Giám đốc duyệt')
  // Anybody below the director can be helped by the director, and costs no table.
  const head = engine(HEAD)
  assert.deepEqual([await head.send('tp.mkt'), head.state.ran], [null, []])
  // Two directors, or Keycloak not answering, stop nobody.
  const two = engine({ ...HEAD, 'ban-giam-doc': ['giamdoc', 'pgd'] }, [], XML, 'ban-giam-doc')
  assert.equal(await two.send('giamdoc'), null)
  director.state.idpDown = true
  director.later(60_000)
  assert.equal(await director.send('giamdoc'), null)
})

test('whoever adds a second director, as the refusal says, may send at once', async () => {
  const { state, send, later } = engine({ 'tp-mkt': ['tp.mkt'], 'ban-giam-doc': ['giamdoc'] }, [], XML, 'ban-giam-doc')
  assert.ok(await send('giamdoc'))
  state.people['ban-giam-doc'] = ['giamdoc', 'pgd']
  later(1000)
  assert.equal(await send('giamdoc'), null)
})

test('a director whose request another group decides may send it, also when the rules choose that way', async () => {
  // The unit has a head of its own: small purchases end there, large ones come back to the director.
  const { state, send } = engine(HEAD)
  assert.equal(await send('giamdoc'), null)
  state.level = 'ban-giam-doc'
  assert.deepEqual(await send('giamdoc'), { step: 'Ban Giám đốc duyệt', level: 'Ban Giám đốc' })
})

test('the dry run is told what happens when the only approver of a step is the sender', async () => {
  const { rule, state } = engine({ ...HEAD, ctsv: ['a', 'b'], trong: [] })
  assert.match(await rule.whenAlone('svc', ['tp-mkt']), /khi chính người đó gửi, Ban Giám đốc duyệt thay$/)
  assert.match(await rule.whenAlone('svc', ['ban-giam-doc']), /thì không gửi được, trừ khi thêm một người vào Ban Giám đốc$/)
  assert.deepEqual([await rule.whenAlone('svc', ['ctsv']), await rule.whenAlone('svc', ['trong'])], ['', ''])
  state.idpDown = true
  assert.equal(await rule.whenAlone('svc', ['tp-kho']), '')
})

test('a step with a time limit does not hold the director back', async () => {
  const timed = XML.replace('<userTask id="tpReview"', '<boundaryEvent id="late" attachedToRef="tpReview"><timerEventDefinition><timeDuration>P1D</timeDuration></timerEventDefinition></boundaryEvent><sequenceFlow id="lateFlow" sourceRef="late" targetRef="end-approved"/><userTask id="tpReview"')
  assert.equal(await engine(HEAD, [], timed, 'ban-giam-doc').send('giamdoc'), null)
})

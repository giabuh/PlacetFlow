// SPDX-License-Identifier: Apache-2.0
// Who sees what of a generated application. The matrix is the contract: every number and value is written out by hand.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ResolvedBlock } from '../../studio/app.ts'
import type { RecordDetail, RecordPage, WorkspaceSummary, WorkspaceView } from '../types.ts'
import { checking, engine, NAMES, KEY, SECRETS, V1, V2, workspace, xmlOf, type Person } from './engine.ts'

const at = '/' + KEY
type Row = { view: string[] | 404; waiting: number; canStart: boolean; manage: boolean; cases: Record<string, string[]>; counts: Record<string, number> }
const zero = { check: 0, approve: 0, more: 0, handover: 0, approved: 0, rejected: 0, cancelled: 0, withdrawn: 0 }
const START1 = ['title', 'item', 'price', 'idCard', 'attachment', 'kind'], START2 = ['title', 'item', 'urgent', 'idCard']
const STAFF = ['counted', 'bin', 'photo']
const without = (list: string[], ...drop: string[]) => list.filter((x) => !drop.includes(x))
const home = ['home', 'create', 'record']
const MATRIX: Record<Person, Row> = {
  // Someone outside the application is told what a wrong address is told.
  'khach': { view: 404, waiting: 0, canStart: false, manage: false, cases: {}, counts: zero },
  'quan.tri.khac': { view: 404, waiting: 0, canStart: false, manage: false, cases: {}, counts: zero },
  // May send, and never did: the application without anyone's case.
  'dung': { view: [...home, 'step-more'], waiting: 0, canStart: true, manage: false, cases: {}, counts: zero },
  // A sender reads what they sent, never what staff entered.
  'an': { view: [...home, 'step-more'], waiting: 0, canStart: true, manage: false, cases: { c3: START1, c1: START1 }, counts: { ...zero, check: 1, approved: 1 } },
  // The open step, by the read rule of the version each case runs on.
  'kho.moi': { view: ['home', 'record', 'step-check', 'kho'], waiting: 2, canStart: false, manage: false, cases: { c4: ['title', 'item', 'urgent', 'counted'], c1: ['title', 'item', 'idCard', 'counted'] }, counts: { ...zero, check: 2 } },
  'sep': { view: ['home', 'record', 'step-approve'], waiting: 1, canStart: false, manage: false, cases: { c2: [...START1, ...STAFF] }, counts: { ...zero, approve: 1 } },
  // Past handlers keep what their step showed them, and nothing entered after it.
  'kho.cu': { view: ['home', 'record'], waiting: 0, canStart: false, manage: false, cases: { c2: ['title', 'item', 'idCard', 'counted'] }, counts: { ...zero, approve: 1 } },
  'sep.cu': { view: ['home', 'record'], waiting: 0, canStart: false, manage: false, cases: { c3: [...START1, 'counted'] }, counts: { ...zero, approved: 1 } },
  // A manager reads everything but what is declared personal.
  'quan.ly': { view: [...home, 'step-check', 'step-approve', 'step-handover', 'step-more', 'kho'], waiting: 0, canStart: false, manage: true,
    cases: { c4: [...without(START2, 'idCard'), ...STAFF], c2: [...without(START1, 'idCard'), ...STAFF], c3: [...without(START1, 'idCard'), ...STAFF], c1: [...without(START1, 'idCard'), ...STAFF] },
    counts: { ...zero, check: 2, approve: 1, approved: 1 } },
  'binh': { view: [...home, 'step-more'], waiting: 0, canStart: true, manage: false, cases: { c4: START2, c2: START1 }, counts: { ...zero, check: 1, approve: 1 } },
}

for (const [person, want] of Object.entries(MATRIX) as [Person, Row][]) test(person + ': applications, pages, cases, values and counts', async (t) => {
  const { get } = await engine(t)
  const list = await get<WorkspaceSummary[]>(person)
  assert.equal(list.status, 200)
  const summary = { key: KEY, name: 'Cấp thiết bị', subject: 'Phiếu thiết bị', create: 'Xin thiết bị', palette: 'teal', waiting: want.waiting, canStart: want.canStart, manage: want.manage }
  assert.deepEqual(list.body.filter((a) => a.key === KEY), want.view === 404 ? [] : [summary])

  const view = await get<WorkspaceView>(person, at)
  const records = await get<RecordPage>(person, at + '/records')
  if (want.view === 404) {
    const unknown = await get(person, '/khong-co')
    assert.deepEqual([view.status, view.text], [404, unknown.text])
    assert.deepEqual([records.status, records.text], [404, unknown.text])
  } else {
    assert.equal(view.status, 200, view.text)
    const { definition, open, steps, pages, ...head } = view.body
    assert.deepEqual(head, summary)
    assert.deepEqual([definition, open, steps.map((s) => s.kind)], [KEY + ':2:b', 'panel', ['staff', 'review', 'staff', 'revise']])
    assert.deepEqual(pages.map((p) => p.id), want.view)
    assert.equal(records.status, 200, records.text)
    assert.deepEqual(Object.fromEntries(records.body.rows.map((r) => [r.id, Object.keys(r.values)])), want.cases)
    assert.deepEqual(records.body.rows.map((r) => r.id), Object.keys(want.cases), 'newest first')
    assert.deepEqual([records.body.total, records.body.counts, records.body.truncated], [Object.keys(want.cases).length, want.counts, false])
  }
  const missing = await get(person, at + '/records/khong-co')
  assert.equal(missing.status, 404)
  for (const id of ['c1', 'c2', 'c3', 'c4']) {
    const one = await get<RecordDetail>(person, at + '/records/' + id)
    if (!(id in want.cases)) assert.deepEqual([one.status, one.text], [404, missing.text], id)
    else assert.deepEqual(one.body.row, records.body.rows.find((r) => r.id === id), id)
    // Whoever wrote the comment reads it again (D70).
    for (const secret of [...Object.values(SECRETS), ...(person === 'sep.cu' ? [] : ['ý kiến riêng']), '0b6f3c1e']) assert.ok(!one.text.includes(secret), id + ' ' + secret)
  }
  for (const secret of [...Object.values(SECRETS), 'ý kiến riêng', '0b6f3c1e', 'approvalTrail', '_by']) assert.ok(!records.text.includes(secret), secret)
  // A search answers only from what this person reads: the price is there for some and not for others.
  const byPrice = await get<RecordPage>(person, at + '/records?q=777')
  assert.deepEqual(byPrice.status === 404 ? [] : byPrice.body.rows.map((r) => r.id), want.cases.c2?.includes('price') ? ['c2'] : [])
  if (want.view !== 404) assert.deepEqual(byPrice.body.counts, want.counts, 'counts come before the search')
})

test('values are what a person reads: a choice by name, a file by name, photos by number, nothing entered as null', async (t) => {
  const { get } = await engine(t)
  const { rows } = (await get<RecordPage>('quan.ly', at + '/records')).body
  const values = Object.fromEntries(rows.map((r) => [r.id, r.values]))
  assert.deepEqual(values.c1, { title: 'Máy in tầng 2', item: 'Máy in', price: 900, attachment: 'bao-gia.pdf', kind: 'Máy móc', counted: null, bin: null, photo: null })
  assert.equal(values.c3.photo, 2)
  const c3 = rows.find((r) => r.id === 'c3')!
  assert.deepEqual([c3.step, c3.outcome, c3.endedAt, c3.taskId, c3.mine], [null, 'approved', '2026-12-02T05:00:00.000Z', null, false])
  const own = (await get<RecordPage>('kho.moi', at + '/records?scope=waiting')).body.rows[1]
  assert.deepEqual([own.id, own.taskId, own.step, own.since], ['c1', 't-c1', { id: 'check', name: 'Kiểm kho' }, '2026-12-10T00:00:00.000Z'])
})

test('scope, stage and paging narrow what is already allowed', async (t) => {
  const { get } = await engine(t)
  const ids = async (person: Person, query: string) => { const { body } = await get<RecordPage>(person, at + '/records?' + query); return [body.rows.map((r) => r.id).join(), body.total] }
  assert.deepEqual(await ids('quan.ly', 'scope=done'), ['c3', 1])
  assert.deepEqual(await ids('quan.ly', 'scope=mine'), ['', 0])
  assert.deepEqual(await ids('quan.ly', 'stage=check,approved'), ['c4,c3,c1', 3])
  assert.deepEqual(await ids('quan.ly', 'stage=check&stage=approved'), ['c4,c3,c1', 3], 'as the page asks for several stages')
  assert.deepEqual(await ids('quan.ly', 'limit=1&offset=1'), ['c2', 4])
  assert.deepEqual(await ids('an', 'stage=approve'), ['', 0])
  assert.deepEqual(await ids('quan.ly', 'q=' + encodeURIComponent('MÁY CHIẾU')), ['c2', 1])
  for (const q of ['scope=tat-ca', 'scope=all&scope=mine', 'stage=a%20b', 'limit=0', 'limit=x', 'limit=99999', 'offset=-1', 'offset=1.5', 'q=' + 'x'.repeat(201)])
    assert.equal((await get('quan.ly', at + '/records?' + q)).status, 400, q)
})

const blocks = (list: ResolvedBlock[]): Record<string, string[] | null> => Object.assign({}, ...list.map((b) => ({ [b.id]: b.fields?.map((f) => f.id) ?? null, ...blocks(b.children ?? []) })))
test('a page never names a field its reader cannot see, at any depth', async (t) => {
  const { get, state } = await engine(t)
  // The version with a price is the current one here, with a page whose blocks depend on that price.
  state.deployed[0] = { ...state.deployed[0], id: KEY + ':1:a', version: 1 }
  state.starters[KEY + ':1:a'] = ['nhan-vien']
  const page = async (person: Person, id: string) => (await get<WorkspaceView>(person, at)).body.pages.find((p) => p.id === id)!
  const reader = await page('kho.moi', 'all')
  assert.deepEqual(blocks(reader.blocks), { box: null, inner: ['title', 'item', 'idCard', 'counted'], go: null, buy: null })
  assert.deepEqual(reader.blocks[0].children![2].action, { kind: 'start', workflow: 'mua-moi', map: { name: 'item' } })
  assert.ok(!JSON.stringify((await get('kho.moi', at)).body).includes('price'))
  const sender = blocks((await page('an', 'all')).blocks)
  assert.deepEqual(sender, { costly: null, sum: null, box: null, inner: ['title', 'item', 'price', 'idCard', 'attachment', 'kind'], buy: null, only: null, total: null, new: null }, 'no button to a page they cannot open')
  assert.deepEqual(blocks((await page('quan.ly', 'all')).blocks).inner, ['title', 'item', 'price', 'attachment', 'kind', 'counted', 'bin', 'photo'])
  assert.deepEqual(blocks((await page('sep', 'step-approve')).blocks), { summary: [...START1, 'counted'], form: [] })
  // The supplement step is the sender's: it shows no field of a staff step.
  assert.deepEqual(blocks((await page('an', 'step-more')).blocks), { summary: START1, form: ['title'] })
})

test('the sender asked to supplement still sees nothing staff entered', async (t) => {
  const { get, state } = await engine(t)
  Object.assign(state.cases[1], { task: { step: 'more', name: 'Bổ sung', groups: [], assignee: 'binh' } })
  state.cases[1].vars.more_by = 'binh'
  const { row } = (await get<RecordDetail>('binh', at + '/records/c2')).body
  assert.deepEqual([Object.keys(row.values), row.taskId], [START1, 't-c2'])
  assert.equal((await get<WorkspaceSummary[]>('binh')).body[0].waiting, 1)
})

test('a sender in the reviewing group reads the case but is not offered the decision', async (t) => {
  const { get, state } = await engine(t)
  state.cases[1].vars.initiator = 'sep'
  const { row } = (await get<RecordDetail>('sep', at + '/records/c2')).body
  assert.deepEqual([row.mine, row.taskId], [true, null])
  assert.equal((await get<WorkspaceSummary[]>('sep')).body[0].waiting, 0)
})

test('events: names only for those who read them elsewhere, comments not at all', async (t) => {
  const { get, state } = await engine(t)
  const text = async (person: Person) => (await get<RecordDetail>(person, at + '/records/c3')).body.events.map((e) => e.text)
  const whole = ['Xin thiết bị', 'Duyệt cấp: Sếp Cũ đã duyệt', 'Đã cập nhật vào dữ liệu Kho']
  assert.deepEqual(await text('an'), whole)
  assert.deepEqual(await text('quan.ly'), whole)
  assert.deepEqual(await text('sep.cu'), whole.slice(0, 2), 'their own decision')
  state.cases[2].vars.check_by = 'kho.cu'
  assert.deepEqual(await text('kho.cu'), ['Xin thiết bị', 'Duyệt cấp: đã xử lý'], 'their step has read rules')
})

test('the history of a case tells every finished step once, in order', async (t) => {
  const { get, state } = await engine(t)
  const texts = async (person: Person, id = 'c3') => (await get<RecordDetail>(person, at + '/records/' + id)).body.events.map((e) => e.text)
  const c3 = state.cases[2]
  c3.vars.check_by = 'kho.cu'
  c3.vars.revisionHistory = JSON.stringify([{ at: '2026-12-02T01:30:00Z', actor: 'an', question: 'ý kiến riêng', comment: '', changes: [] }])
  const check = { step: 'check', name: 'Kiểm kho' }, approve = { step: 'approve', name: 'Duyệt cấp' }
  c3.done = [
    { ...check, at: '2026-12-02T01:10:00Z' },
    { ...approve, at: '2026-12-02T01:20:00Z' }, // older than the one row the trail still has
    { step: 'more', name: 'Bổ sung', at: '2026-12-02T01:30:01Z' },
    { ...check, at: '2026-12-02T01:40:00Z' }, // the same step again, after the supplement
    { ...check, at: '2026-12-02T01:45:00Z', reason: 'boundary event' }, // stopped by a timer: nobody finished it
    { ...approve, at: '2026-12-02T02:00:01Z' },
    { step: 'handover', name: 'Bàn giao', at: '2026-12-02T03:00:00Z' },
  ]
  const start = ['Xin thiết bị', 'Kiểm kho: đã hoàn thành', 'Duyệt cấp: đã xử lý', 'Bổ sung hồ sơ', 'Kiểm kho: đã hoàn thành']
  for (const person of ['an', 'quan.ly'] as Person[]) assert.deepEqual(await texts(person), [...start, 'Duyệt cấp: Sếp Cũ đã duyệt', 'Bàn giao: đã hoàn thành', 'Đã cập nhật vào dữ liệu Kho'], person)
  // A handler with read rules learns neither who decided nor what.
  assert.deepEqual(await texts('kho.cu'), [...start, 'Duyệt cấp: đã xử lý', 'Bàn giao: đã hoàn thành'])
  assert.ok(!(await get('kho.cu', at + '/records/c3')).text.includes('ý kiến riêng'))
  // Only the case asked for, even from an engine that ignores the filter.
  state.cases[0].done = [{ ...check, name: 'Của hồ sơ khác', at: '2026-12-02T01:10:00Z' }]
  state.ignoreFilters = true
  assert.ok(!(await texts('an')).some((x) => x.includes('Của hồ sơ khác')))
  state.down = (path) => path.includes('historic-task-instances')
  assert.equal((await get('an', at + '/records/c3')).status, 502, 'an outage is not an empty history')
})

test('steps: done, where it stands and what is ahead; who did them and what was decided under the rules of the history', async (t) => {
  const { get, state } = await engine(t)
  const steps = async (person: Person, id: string) => (await get<RecordDetail>(person, at + '/records/' + id)).body.steps.map((s) => [s.name, s.state, s.byName ?? '', s.decision ?? ''].filter(Boolean).join(' · '))
  const c3 = state.cases[2]
  c3.vars.check_by = 'kho.cu'
  c3.done = [{ step: 'check', name: 'Kiểm kho', at: '2026-12-02T01:10:00Z', by: 'kho.cu' }, { step: 'approve', name: 'Duyệt cấp', at: '2026-12-02T02:00:01Z' }, { step: 'handover', name: 'Bàn giao', at: '2026-12-02T03:00:00Z' }]
  const whole = ['Kiểm kho · done', 'Duyệt cấp · done · Sếp Cũ · duyet', 'Bàn giao · done']
  for (const person of ['an', 'quan.ly'] as Person[]) assert.deepEqual(await steps(person, 'c3'), whole, person)
  assert.deepEqual(await steps('sep.cu', 'c3'), ['Kiểm kho · done', 'Duyệt cấp · done · Bạn · duyet', 'Bàn giao · done'])
  assert.deepEqual(await steps('kho.cu', 'c3'), ['Kiểm kho · done · Bạn', 'Duyệt cấp · done', 'Bàn giao · done'], 'their step has read rules')
  // A step filled in by staff leaves no line in the trail and is still behind the open one.
  state.cases[1].done = [{ step: 'check', name: 'Kiểm kho', at: '2026-12-03T02:00:00Z', by: 'kho.cu' }]
  assert.deepEqual(await steps('sep', 'c2'), ['Kiểm kho · done', 'Duyệt cấp · current', 'Bàn giao · next'])
  assert.deepEqual(await steps('an', 'c1'), ['Kiểm kho · current', 'Duyệt cấp · next', 'Bàn giao · next'])
  // While the system works no step is open; one already done does not come again.
  state.cases[1].task = undefined
  assert.deepEqual(await steps('binh', 'c2'), ['Kiểm kho · done', 'Duyệt cấp · next', 'Bàn giao · next'])
  assert.ok(!(await get('an', at + '/records/c3')).text.includes('ý kiến riêng'))
})

test('whoever decided reads their own comment and exception reason again; nobody else gets either', async (t) => {
  const { app, get, state } = await engine(t)
  const c3 = state.cases[2]
  const row = (by: string, step: string, comment: string, exception?: string) => ({ step, by, byName: by, at: '2026-12-02T02:00:00Z', decision: 'duyet', comment, exception })
  c3.vars.check_by = 'kho.cu'
  c3.vars.approvers = ',sep.cu,sep,'
  c3.vars.approvalTrail = JSON.stringify([row('sep.cu', 'Duyệt cấp', 'ý kiến riêng', 'máy cũ hỏng'), row('sep', 'Duyệt cấp', 'lời của sếp')])
  const words = async (person: Person) => (await get<RecordDetail>(person, at + '/records/c3')).body.steps.map((s) => [s.comment, s.exception]).filter(([a, b]) => a || b)
  assert.deepEqual(await words('sep.cu'), [['ý kiến riêng', 'máy cũ hỏng']])
  assert.deepEqual(await words('sep'), [['lời của sếp', undefined]])
  for (const person of ['an', 'quan.ly', 'kho.cu'] as Person[]) assert.doesNotMatch((await get(person, at + '/records/c3')).text, /ý kiến riêng|máy cũ hỏng|lời của sếp/, person)
  // The sender's own page keeps the comments it always had, and learns nothing of the exception.
  state.as = 'an'
  const sent = (await app.inject({ method: 'GET', url: '/api/requests/c3/timeline', headers: { authorization: 'Bearer x' } })).body
  assert.match(sent, /ý kiến riêng/)
  assert.doesNotMatch(sent, /máy cũ hỏng/)
})

test('the paper of a case is named to whoever the page of the papers shows it to, and to nobody else', async (t) => {
  const PAPER = '1b4e28ba-2fa1-11d2-883f-0016d3cca427'
  let may = true
  const asked: string[] = []
  const { get, state } = await engine(t, { first: async (path, _, token) => {
    if (path.startsWith('/data/documents?')) return [{ id: PAPER, process_instance_id: 'c3', issued_at: '2026-12-02T05:00:00Z', replaces: null }]
    if (path.startsWith('/data/document_list?')) { asked.push(token); return may ? [{ id: PAPER }] : [] }
  } })
  const paper = async (id = 'c3') => (await get<RecordDetail>('sep.cu', at + '/records/' + id)).body.paper
  assert.equal(await paper(), undefined, 'none was issued')
  state.cases[2].vars.documentId = PAPER
  assert.deepEqual(await paper(), { id: PAPER, issuedAt: '2026-12-02T05:00:00Z', revoked: false })
  assert.deepEqual(asked, ['user'], 'the ledger decides, asked in the name of the reader')
  may = false
  assert.equal(await paper(), undefined)
  state.down = (path) => path.startsWith('/data/document_list')
  assert.equal((await get('sep.cu', at + '/records/c3')).status, 200, 'the case still reads')
})

test('a supplier is named with the number behind it, for whoever reads the number and may read the look-up', async (t) => {
  const registered = [{ view: 'mh_ncc', khai_niem: { mst: 'Vendor.taxCode', ten: 'Vendor.name' }, phong_ban: 'Mua hàng', ca_nhan: false }]
  const { app, get, state } = await engine(t, { first: async (path) => (path.startsWith('/data/ekg_nguon?') ? registered : undefined) })
  state.xml[KEY + ':1:a'] = state.xml[KEY + ':1:a']!.replace('<startEvent', '<dataObject id="lookup_1_ncc"><extensionElements><flowable:value>mh_ncc_mst:mst=item</flowable:value></extensionElements></dataObject><startEvent')
  const c3 = state.cases[2]
  Object.assign(c3.vars, { item: '9900100003', ncc_found: true, ncc_mst: '9900100003', ncc_ten: 'Công ty An Phát', ncc_stk: 'SECRET', check_by: 'kho.cu' })
  const names = async (person: Person) => (await get<RecordDetail>(person, at + '/records/c3')).body.names
  const named = 'Công ty An Phát (9900100003)'
  for (const person of ['an', 'sep.cu', 'quan.ly'] as Person[]) assert.deepEqual(await names(person), { item: named }, person)
  assert.equal(await names('kho.cu'), undefined, 'their step reads the number, not the look-up')
  const sent = async () => { state.as = 'an'; return (await app.inject({ method: 'GET', url: '/api/requests/c3/timeline', headers: { authorization: 'Bearer x' } })).json().sent.find((f: { id: string }) => f.id === 'item') }
  assert.deepEqual(await sent(), { id: 'item', name: 'Thiết bị', value: '9900100003', named })
  // Nobody in the list, or a number changed since it was looked up: the number stands alone.
  for (const change of [{ ncc_found: false }, { ncc_found: true, item: '9900100004' }]) {
    Object.assign(c3.vars, change)
    assert.deepEqual([await names('an'), (await sent()).named], [undefined, undefined])
  }
})

test('who has a case is said the same on its page and in the list, by the name of the group, and never for a closed case', async (t) => {
  const { get } = await engine(t, { first: NAMES })
  const page = async (person: Person, id: string) => (await get<RecordDetail>(person, at + '/records/' + id)).body.row.holder
  const list = async (person: Person) => Object.fromEntries((await get<RecordPage>(person, at + '/records')).body.rows.map((r) => [r.id, r.holder]))
  assert.deepEqual([await page('an', 'c1'), await page('an', 'c3'), await page('binh', 'c2')], [{ name: 'Tổ Kho', work: true }, null, { name: 'Trưởng phòng Hành chính' }])
  assert.deepEqual(await list('an'), { c1: { name: 'Tổ Kho', work: true }, c3: null })
})

test('a review that went up says so to its sender and the managers; anybody else reads no wrong group', async (t) => {
  const { get, state } = await engine(t, { first: NAMES })
  state.cases[1]!.vars.lastLevelUp = JSON.stringify([{ task: 't-c2', step: 'Duyệt cấp', at: '2026-12-03T02:00:00Z', to: 'ban-giam-doc', name: 'Ban Giám đốc' }])
  const page = async (person: Person) => (await get<RecordDetail>(person, at + '/records/c2')).body.row.holder
  const up = { name: 'Ban Giám đốc', instead: 'Trưởng phòng Hành chính' }
  assert.deepEqual([await page('binh'), await page('quan.ly')], [up, up])
  assert.equal(await page('kho.cu'), null, 'who did an earlier step')
})

test('a group that a value of the case names is told to who may read that value, and to the sender', async (t) => {
  const { get, state } = await engine(t, { first: NAMES })
  state.xml[KEY + ':1:a'] = state.xml[KEY + ':1:a']!.replace('flowable:candidateGroups="truong-phong"', 'flowable:candidateGroups="${cb_nhom}"').replace('"check":{"read":["title"', '"check":{"read":["title"')
  state.cases[1]!.vars.cb_nhom = 'truong-phong'
  const page = async (person: Person) => (await get<RecordDetail>(person, at + '/records/c2')).body.row.holder
  assert.deepEqual(await page('binh'), { name: 'Trưởng phòng Hành chính' })
  assert.equal(await page('kho.cu'), null, 'the read rule of their step hides the value')
})

test('one answer carries the list and the figures over every case the viewer may see', async (t) => {
  const { get, state } = await engine(t)
  const page = async (person: Person, query = '') => (await get<RecordPage>(person, at + '/records' + query)).body
  const none = { rejected: 0, cancelled: 0, withdrawn: 0 }
  assert.deepEqual((await page('quan.ly', '?scope=done&q=khong-co')).tally, { all: 4, waiting: 0, open: 3, approved: 1, ...none })
  assert.deepEqual((await page('an')).tally, { all: 2, waiting: 0, open: 1, approved: 1, ...none }, 'only their own')
  assert.deepEqual((await page('quan.ly', '?scope=open')).rows.map((r) => r.id), ['c4', 'c2', 'c1'])
  const own = await page('kho.moi', '?scope=waiting')
  assert.deepEqual([own.total, own.tally.waiting], [2, 2])
  // What waits is listed by how long it has waited, not by when it was sent.
  const order = async () => (await page('kho.moi', '?scope=waiting')).rows.map((r) => r.id)
  state.cases[3].task = { ...state.cases[3].task!, since: '2026-12-09T00:00:00Z' }
  assert.deepEqual(await order(), ['c4', 'c1'])
  state.cases[3].task = { ...state.cases[3].task!, since: '2026-12-11T00:00:00Z' }
  assert.deepEqual(await order(), ['c1', 'c4'])
})

test('whoever completed a step keeps the case when someone else does the step again', async (t) => {
  const { get, state } = await engine(t)
  const c2 = state.cases[1]
  const check = { step: 'check', name: 'Kiểm kho' }
  c2.vars.check_by = 'ai.khac'
  c2.done = [{ ...check, at: '2026-12-03T02:00:00Z', by: 'kho.cu' }, { ...check, at: '2026-12-03T04:00:00Z', by: 'ai.khac' }]
  const detail = await get<RecordDetail>('kho.cu', at + '/records/c2')
  assert.deepEqual(Object.keys(detail.body.row.values), MATRIX['kho.cu'].cases.c2, 'what their step showed, no more')
  assert.deepEqual((await get<RecordPage>('kho.cu', at + '/records')).body.rows, [detail.body.row])
  assert.deepEqual(detail.body.done, ['c2-0'], 'the very task they completed, not the round someone else did')
  assert.deepEqual((await get<RecordDetail>('quan.ly', at + '/records/c2')).body.done, [], 'nothing about others')
  assert.ok((await get<WorkspaceSummary[]>('kho.cu')).body.some((a) => a.key === KEY))
  assert.equal((await get<WorkspaceView>('kho.cu', at)).status, 200)
  // The name serves the right alone. Nobody reads it, not even a manager.
  for (const person of ['kho.cu', 'binh', 'sep', 'quan.ly'] as Person[]) for (const path of ['/records/c2', '/records', '/records?q=lastCompleter', '/measure?by=stage', '']) {
    const { text } = await get(person, at + path)
    assert.ok(!text.includes('lastCompleter') && !text.includes('ai.khac') && !text.includes('kho.cu'), person + path)
  }
  assert.equal((await get('quan.ly', at + '/measure?by=field&field=lastCompleter')).status, 400)
  // A task that a timer ended was completed by nobody, a stranger's search finds nothing, and a loose engine changes neither.
  c2.done = [{ ...check, at: '2026-12-03T02:00:00Z', by: 'kho.cu', reason: 'boundary event' }]
  assert.equal((await get('kho.cu', at + '/records/c2')).status, 404)
  c2.done = [{ ...check, at: '2026-12-03T02:00:00Z', by: 'kho.cu' }]
  assert.equal((await get('khach', at + '/records/c2')).status, 404)
  state.ignoreFilters = true
  for (const path of ['', '/records', '/records/c2']) assert.equal((await get('khach', at + path)).status, 404, path)
  state.ignoreFilters = false
  state.down = (path) => path.includes('historic-task-instances')
  assert.equal((await get('kho.cu', at + '/records')).status, 502)
})

test('a case of one application is not reached through another', async (t) => {
  const { get } = await engine(t)
  assert.equal((await get('an', '/khac/records/c9')).status, 200)
  for (const person of ['an', 'quan.ly', 'kho.moi'] as Person[]) assert.equal((await get(person, at + '/records/c9')).status, 404, person)
})

test('system processes and keys of the release store are not applications', async (t) => {
  const { get } = await engine(t)
  const { body } = await get<WorkspaceSummary[]>('quan.ly')
  assert.deepEqual(body.map((a) => a.key), [KEY, 'khac'])
  for (const key of ['xac-nhan-lien-thong', 'pfapp-0123456789abcdef', '..%2Fx', 'a%20b']) assert.equal((await get('quan.ly', '/' + key)).status, 404, key)
})

test('a suspended newest version leaves the application on the one before it, in the list and on its own page', async (t) => {
  const { get, send, state } = await engine(t)
  state.deployed[0].suspended = true
  state.deployed.unshift({ ...state.deployed[0], id: KEY + ':1:a', version: 1, suspended: false })
  state.starters[KEY + ':1:a'] = ['nhan-vien']
  // Their cases stay open to them, but nothing new starts: sending refuses a version that is not the newest.
  const listed = (await get<WorkspaceSummary[]>('an')).body.find((a) => a.key === KEY)!
  const view = (await get<WorkspaceView>('an', at)).body
  assert.deepEqual([listed.canStart, view.canStart, view.definition, view.pages.some((p) => p.kind === 'create')], [false, false, KEY + ':1:a', false])
  assert.equal(await send('an', KEY + ':1:a'), 409)
  // Someone who could only start has nothing left here.
  assert.deepEqual((await get<WorkspaceSummary[]>('dung')).body, [])
  assert.equal((await get('dung', at)).status, 404)
  state.deployed[0].suspended = true
  // Every version suspended: the same, on the newest one.
  const last = (await get<WorkspaceView>('an', at)).body
  assert.deepEqual([last.definition, last.canStart, last.pages.some((p) => p.kind === 'create'), (await get<RecordPage>('an', at + '/records')).body.total], [KEY + ':2:b', false, false, 2])
  assert.equal((await get('dung', at)).status, 404)
})

const RELEASED = 'pfapp-0123456789abcdef'
// An application of the release store with three deployed versions. The engine only knows that :3 is the newest.
async function released(t: Parameters<typeof engine>[0]) {
  const all = await engine(t)
  const { state } = all
  const xml = (shape: typeof V1) => xmlOf(shape).replace('id="' + KEY + '"', 'id="' + RELEASED + '"')
  state.deployed = [1, 2, 3].map((version) => ({ id: RELEASED + ':' + version + ':r', key: RELEASED, version, name: 'Cấp thiết bị', deploymentId: 'r' + version }))
  for (const [i, shape] of [V1, V2, V2].entries()) state.xml[state.deployed[i].id] = xml(shape)
  for (const d of state.deployed) state.starters[d.id] = ['nhan-vien']
  state.cases = state.cases.slice(0, 4).map((c) => ({ ...c, def: RELEASED + (c.def.endsWith(':1:a') ? ':1:r' : ':2:r') }))
  const use = (version: number) => { state.active = [{ key: RELEASED, definition: RELEASED + ':' + version + ':r' }] }
  return { ...all, use }
}

test('a released application is on its active release, whatever was deployed last, before and after a rollback', async (t) => {
  const { get, send, use } = await released(t)
  for (const version of [2, 1]) {
    use(version)
    const definition = RELEASED + ':' + version + ':r'
    const view = (await get<WorkspaceView>('an', '/' + RELEASED)).body
    assert.deepEqual([view.definition, view.canStart, (await get<WorkspaceSummary[]>('an')).body.map((a) => [a.key, a.canStart])], [definition, true, [[RELEASED, true]]])
    // The price belongs to the first release only.
    const asked = view.pages.find((p) => p.kind === 'create')!.blocks.find((b) => b.type === 'form')!.fields!.map((f) => f.id)
    assert.deepEqual(asked, version === 1 ? START1 : START2)
    // What is offered is what sending accepts, and nothing else is.
    assert.equal(await send('an', definition), 200)
    for (const other of [1, 2, 3].filter((v) => v !== version)) assert.equal(await send('an', RELEASED + ':' + other + ':r'), 409)
  }
})

test('cases of another release keep the fields and the read rules they started with', async (t) => {
  const { get, use } = await released(t)
  use(2)
  const values = async (person: Person) => Object.fromEntries((await get<RecordPage>(person, '/' + RELEASED + '/records')).body.rows.map((r) => [r.id, Object.keys(r.values)]))
  for (const person of ['an', 'binh', 'kho.moi', 'sep', 'kho.cu', 'sep.cu', 'quan.ly'] as Person[]) assert.deepEqual(await values(person), MATRIX[person].cases, person)
  assert.equal((await get<RecordDetail>('an', '/' + RELEASED + '/records/c1')).body.row.values.price, 900)
  // After a rollback the case of the withdrawn release is still there, as it was.
  use(1)
  for (const person of ['binh', 'kho.moi', 'quan.ly'] as Person[]) assert.deepEqual(await values(person), MATRIX[person].cases, person)
})

test('an application that was never published is nobody\'s; one whose release is suspended or gone stays for people with cases', async (t) => {
  const { get, send, state, use } = await released(t)
  const base = '/' + RELEASED
  for (const person of ['an', 'quan.ly'] as Person[]) {
    assert.deepEqual((await get<WorkspaceSummary[]>(person)).body, [])
    for (const path of ['', '/records', '/records/c1']) assert.equal((await get(person, base + path)).status, 404, 'never published' + path)
  }
  assert.equal(await send('an', RELEASED + ':3:r'), 403)
  const stays = async (why: string, manage: boolean) => {
    assert.deepEqual((await get<WorkspaceSummary[]>('an')).body.map((a) => [a.key, a.canStart]), [[RELEASED, false]], why)
    const view = (await get<WorkspaceView>('an', base)).body
    assert.deepEqual([view.canStart, view.pages.some((p) => p.kind === 'create')], [false, false], why)
    assert.deepEqual((await get<RecordPage>('an', base + '/records')).body.rows.map((r) => r.id).sort(), ['c1', 'c3'], why)
    assert.equal((await get('an', base + '/records/c1')).status, 200, why)
    for (const path of ['', '/records', '/measure', '/records/c1']) {
      assert.equal((await get('dung', base + path)).status, 404, why + path)
      assert.equal((await get('quan.ly', base + path)).status, manage ? 200 : 404, why + path)
    }
    assert.equal((await get<WorkspaceSummary[]>('quan.ly')).body.length, manage ? 1 : 0, why)
  }
  use(1)
  state.deployed[0].suspended = true
  await stays('suspended', true)
  // The newest version only draws the pages then. It may never have gone live, so whoever it names as a manager is none.
  use(9)
  await stays('gone from the engine', false)
  state.down = (path) => path === '/data/rpc/studio_active'
  assert.equal((await get('an')).status, 502, 'an outage is not an unpublished application')
})

test('a newer suspended deployment does not close the active release', async (t) => {
  const { get, send, state, use } = await released(t)
  use(2)
  state.deployed[2].suspended = true
  const view = (await get<WorkspaceView>('an', '/' + RELEASED)).body
  assert.deepEqual([view.definition, view.canStart, await send('an', view.definition)], [RELEASED + ':2:r', true, 200])
})

test('an engine that ignores the history filters still gives nobody another case', async (t) => {
  const { get, state } = await engine(t)
  state.ignoreFilters = true
  for (const person of ['an', 'kho.cu', 'sep.cu', 'dung'] as Person[])
    assert.deepEqual((await get<RecordPage>(person, at + '/records')).body.rows.map((r) => r.id), Object.keys(MATRIX[person].cases), person)
  assert.equal((await get('khach', at + '/records')).status, 404)
  assert.deepEqual((await get<WorkspaceSummary[]>('khach')).body, [])
})

test('a name typed into a form field gives that person nothing', async (t) => {
  const { get, state } = await engine(t)
  Object.assign(state.cases[0].vars, { item: 'khach', title: 'khach' })
  assert.deepEqual((await get<WorkspaceSummary[]>('khach')).body, [])
  assert.equal((await get('khach', at + '/records/c1')).status, 404)
})

test('a role taken away between two calls takes its cases with it, and no roles never means no filter', async (t) => {
  const { get, state } = await engine(t)
  assert.equal((await get<RecordPage>('kho.moi', at + '/records')).body.total, 2)
  state.roles = []
  state.calls.length = 0
  assert.equal((await get('kho.moi', at + '/records')).status, 404)
  assert.equal((await get('kho.moi', at + '/records/c1')).status, 404)
  assert.deepEqual((await get<WorkspaceSummary[]>('kho.moi')).body, [])
  assert.ok(state.calls.every((c) => !c.body || !('candidateGroupIn' in c.body)))
})

test('a case that ends while it is being listed is shown as ended, to those who still have a part in it', async (t) => {
  const { get, state } = await engine(t)
  // History already has the end while the task lists still carry the task.
  Object.assign(state.cases[0], { end: '2026-12-11T00:00:00Z', endId: 'end-rejected' })
  const { rows, counts } = (await get<RecordPage>('an', at + '/records')).body
  assert.deepEqual([rows[1].step, rows[1].outcome, rows[1].taskId, counts.check, counts.rejected], [null, 'rejected', null, 0, 1])
  assert.deepEqual((await get<RecordPage>('kho.moi', at + '/records')).body.rows.map((r) => r.id), ['c4'])
})

test('a task called in line is only its caller\'s', async (t) => {
  const { get, state } = await engine(t)
  state.cases[0].task = { ...checking, category: 'hang-cho', assignee: 'sep' }
  assert.deepEqual((await get<RecordPage>('kho.moi', at + '/records')).body.rows.map((r) => r.id), ['c4'])
  assert.equal((await get<RecordDetail>('sep', at + '/records/c1')).body.row.taskId, 't-c1')
})

test('an outage fails the answer; it never looks like an empty list', async (t) => {
  const { get, state } = await engine(t)
  for (const part of ['process-definitions?', '/identitylinks', '/resourcedata', '/query/tasks', '/query/historic']) {
    state.down = (path) => path.includes(part)
    // A definition already read stays known, so each part meets a server that has read nothing yet.
    for (const path of ['', at, at + '/records']) if (!(part === '/identitylinks' && path.endsWith('/records'))) assert.equal((await get('kho.cu', path)).status, 502, part + ' ' + path)
  }
})

test('a definition that cannot be read is left out of the list and is a 503 for those with a part in it', async (t) => {
  const { get, state } = await engine(t)
  state.xml[KEY + ':2:b'] = xmlOf({ ...V2, rules: { nowhere: { read: [], write: [] } } })
  assert.deepEqual((await get<WorkspaceSummary[]>('an')).body.map((a) => a.key), ['khac'])
  for (const path of [at, at + '/records']) {
    assert.equal((await get('an', path)).status, 503, path)
    assert.equal((await get('quan.ly', path)).status, 503, path)
    assert.equal((await get('khach', path)).status, 404, path)
  }
  // A case on a readable version still opens for its sender; one on the unreadable version says so to its own sender only.
  assert.equal((await get('an', at + '/records/c1')).status, 200)
  assert.equal((await get('binh', at + '/records/c4')).status, 503)
  assert.equal((await get('an', at + '/records/c4')).status, 404)
})

test('cases are read in batches: the number of calls does not follow the number of cases', async (t) => {
  const { get, state } = await engine(t)
  const [first] = state.cases
  const fill = (n: number) => { state.cases = Array.from({ length: n }, (_, i) => ({ ...first, id: 'n' + i })) }
  const callsFor = async (person: Person, n: number) => { fill(n); state.calls.length = 0; const r = await get<RecordPage>(person, at + '/records'); return [r.body.total, r.body.truncated, state.calls.length] as const }
  await callsFor('quan.ly', 1)
  for (const person of ['quan.ly', 'an', 'kho.moi'] as Person[]) {
    const few = await callsFor(person, 3), many = await callsFor(person, 100)
    assert.deepEqual([few[0], many[0], many[2]], [3, 100, few[2]], person)
  }
  const [total, truncated, calls] = await callsFor('quan.ly', 2300)
  assert.deepEqual([total, truncated], [2000, true])
  assert.ok(calls < 30, String(calls))
})

test('an engine that leaves the variables out of a batch is asked case by case, not trusted', async (t) => {
  const { get, state } = await engine(t)
  state.bareBatches = true
  assert.deepEqual(Object.keys((await get<RecordPage>('kho.moi', at + '/records')).body.rows[1].values), MATRIX['kho.moi'].cases.c1)
})

test('a public service has no create form here: its cases start with a ticket number', async (t) => {
  const { get, state } = await engine(t)
  state.xml[KEY + ':2:b'] = xmlOf({ ...V2, workspace, extra: '<dataObject id="congKhai"><extensionElements><flowable:value>{}</flowable:value></extensionElements></dataObject>' })
  const { body } = await get<WorkspaceView>('an', at)
  assert.equal(body.canStart, false)
  assert.ok(!body.pages.some((p) => p.kind === 'create'))
})

test('a case that ended without a decision is cancelled, not refused', async (t) => {
  const { get, state } = await engine(t)
  // c1 was removed while it ran, c2 ended where nobody decides, c4 was refused.
  for (const [i, endId] of [[0, undefined], [1, 'end-expired'], [3, 'end-rejected']] as const) Object.assign(state.cases[i], { task: undefined, end: '2026-12-06T01:00:00Z', endId })
  const { rows, counts } = (await get<RecordPage>('quan.ly', at + '/records')).body
  assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id, r.outcome])), { c1: 'cancelled', c2: 'cancelled', c3: 'approved', c4: 'rejected' })
  assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id, r.ending])), { c1: 'Đã hủy', c2: 'Đã hủy', c3: 'Đã duyệt', c4: 'Từ chối' })
  assert.deepEqual([counts.approved, counts.rejected, counts.cancelled], [1, 1, 2])
  assert.deepEqual((await get<RecordPage>('quan.ly', at + '/records?stage=cancelled')).body.rows.map((r) => r.id).sort(), ['c1', 'c2'])
})

test('a case undone while it was being sent never existed for anyone', async (t) => {
  const { get, state } = await engine(t)
  Object.assign(state.cases[0], { task: undefined, end: '2026-12-01T01:00:01Z', deleteReason: 'loi' })
  for (const [bare, person] of [[false, 'an'], [false, 'quan.ly'], [true, 'an']] as [boolean, Person][]) {
    state.bareBatches = bare
    assert.ok(!(await get<RecordPage>(person, at + '/records')).body.rows.some((r) => r.id === 'c1'), person)
    assert.equal((await get(person, at + '/records/c1')).status, 404, person)
  }
})

test('a task handed to someone opens its case to them, until it is taken back or claimed by another', async (t) => {
  const { get, state } = await engine(t)
  const task = { ...checking, users: ['khach'] }
  state.cases[0].task = task
  const { row } = (await get<RecordDetail>('khach', at + '/records/c1')).body
  assert.deepEqual([row.taskId, row.step?.id, Object.keys(row.values)], ['t-c1', 'check', MATRIX['kho.moi'].cases.c1])
  assert.deepEqual((await get<RecordPage>('khach', at + '/records')).body.rows, [row])
  assert.deepEqual((await get<WorkspaceSummary[]>('khach')).body.map((a) => [a.key, a.waiting, a.canStart]), [[KEY, 1, false]])
  for (const gone of [{ ...task, users: [] }, { ...task, assignee: 'ai.khac' }]) {
    state.cases[0].task = gone
    for (const path of ['', '/records', '/records/c1']) assert.equal((await get('khach', at + path)).status, 404, path)
  }
})

test('a step a shorter way also leads to is not earlier than the steps of the longer way', async (t) => {
  const { get, state } = await engine(t)
  // start -> handover directly, or start -> check -> approve -> handover.
  const direct = (from: string, to: string) => `<sequenceFlow id="${from}-${to}" sourceRef="${from}" targetRef="${to}"></sequenceFlow>`
  const xml = xmlOf({ ...V1, rules: {} })
  state.xml[KEY + ':1:a'] = xml.replace(direct('start', 'check'), '<exclusiveGateway id="size"/>' + direct('start', 'size') + direct('size', 'handover') + direct('size', 'check'))
  assert.notEqual(state.xml[KEY + ':1:a'], xml)
  // kho.cu did the check, before the handover wrote its shelf.
  Object.assign(state.cases[1], { task: { step: 'handover', name: 'Bàn giao', groups: ['ban-giao'] } })
  state.cases[1].vars.bin = 'KE-SAU-CUNG'
  const { row } = (await get<RecordDetail>('kho.cu', at + '/records/c2')).body
  assert.equal(row.values.title, 'Máy chiếu')
  assert.ok(!Object.hasOwn(row.values, 'bin'))
  assert.equal((await get<RecordPage>('kho.cu', at + '/records?q=ke-sau')).body.total, 0)
  assert.equal((await get<RecordPage>('quan.ly', at + '/records?q=ke-sau')).body.total, 1)
  // The other way round: whoever holds the handover reads what the check counted.
  state.roles = ['ban-giao']
  assert.equal((await get<RecordDetail>('khach', at + '/records/c2')).body.row.values.counted, 4)
})

test('an unreadable application answers the same for a case that exists and one that does not', async (t) => {
  const { get, state } = await engine(t)
  delete state.xml[KEY + ':2:b']
  const ask = async (person: Person, id: string) => { const r = await get(person, at + '/records/' + id); return [r.status, r.text] }
  for (const own of [true, false]) {
    if (!own) delete state.xml[KEY + ':1:a']
    for (const [person, status] of [['quan.tri.khac', 503], ['khach', 404]] as const) {
      const unknown = await ask(person, 'khong-co')
      assert.equal(unknown[0], status)
      for (const id of ['c1', 'c4', 'c9']) assert.deepEqual(await ask(person, id), unknown, person + id)
    }
  }
})

test('the step of an old case is right even when the application has more open tasks than one answer reads', async (t) => {
  const { get, state } = await engine(t)
  const [old] = state.cases
  // The engine answers newest first, so the oldest task comes last.
  const others = Array.from({ length: 2100 }, (_, i) => ({ ...old, id: 'm' + i, vars: { initiator: 'ai.khac', title: 'Khác' } }))
  state.cases = [...others, old]
  const { rows, counts, truncated } = (await get<RecordPage>('an', at + '/records')).body
  assert.deepEqual([rows.map((r) => [r.id, r.step?.id]), counts.check, counts.auto, truncated], [[['c1', 'check']], 1, undefined, false])
})

test('cases and applications that share the value they are sorted by are all there, once', async (t) => {
  const { get, state } = await engine(t)
  const [first] = state.cases
  // Imported together: one start time for all of them.
  state.cases = Array.from({ length: 1300 }, (_, i) => ({ ...first, id: 'n' + i }))
  for (const person of ['quan.ly', 'an', 'kho.moi'] as Person[]) {
    const { rows, total, counts } = (await get<RecordPage>(person, at + '/records?limit=2000')).body
    assert.deepEqual([new Set(rows.map((r) => r.id)).size, total, counts.check], [1300, 1300, 1300], person)
  }
  const app = state.deployed.find((d) => d.key === KEY)!
  for (let i = 0; i < 250; i++) {
    const key = 'ban-sao-' + i, id = key + ':1:x'
    state.deployed.push({ ...app, id, key, version: 1 }); state.xml[id] = xmlOf(V2).replace('id="' + KEY + '"', 'id="' + key + '"'); state.starters[id] = ['nhan-vien']
  }
  assert.equal(new Set((await get<WorkspaceSummary[]>('dung')).body.map((a) => a.key)).size, 251)
})

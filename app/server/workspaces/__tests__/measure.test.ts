// SPDX-License-Identifier: Apache-2.0
// Figures over cases, the register link of a create page, and the proof that a layout never widens what a person may read.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ResolvedBlock } from '../../studio/app.ts'
import type { MeasurePage, RecordDetail, RecordPage, WorkspaceSummary, WorkspaceView } from '../types.ts'
import { engine, KEY, PEOPLE, V1, V2, workspace, xmlOf, type Person } from './engine.ts'

const at = '/' + KEY
type Fixture = Awaited<ReturnType<typeof engine>>
const measure = async (get: Fixture['get'], person: Person, query: string) => {
  const res = await get<MeasurePage>(person, at + '/measure?' + query)
  return res.status === 200 ? res.body : res.status
}
// The version with a price is the current one.
function onFirst({ state }: Fixture, layout: object | null = workspace) {
  state.deployed[0] = { ...state.deployed[0], id: KEY + ':1:a', version: 1 }
  state.starters[KEY + ':1:a'] = ['nhan-vien']
  state.xml[KEY + ':1:a'] = xmlOf({ ...V1, workspace: layout ?? undefined })
}

// Sum of the price and the cases it covers. c4 has no such field, so it is in nobody's figure.
const PRICE: Record<Person, [count: number, sum: number] | 400 | 404> = {
  'khach': 404, 'quan.tri.khac': 404, 'dung': [0, 0], 'an': [2, 950], 'binh': [1, 777], 'kho.moi': 400, 'kho.cu': 400, 'sep': [1, 777], 'sep.cu': [1, 50], 'quan.ly': [3, 1727],
}
for (const [person, want] of Object.entries(PRICE) as [Person, typeof PRICE[Person]][]) test(person + ': a sum covers the cases where the field is theirs to read', async (t) => {
  const all = await engine(t)
  onFirst(all)
  const got = await measure(all.get, person, 'sum=price')
  assert.deepEqual(got, Array.isArray(want) ? { groups: [], count: want[0], sum: want[1], truncated: false } : want)
})

test('a field nobody lets them read is refused like one that does not exist, never answered with zero', async (t) => {
  const { get } = await engine(t)
  const message = async (person: Person, query: string) => { const r = await get(person, at + '/measure?' + query); return [r.status, r.text] }
  const unknown = await message('kho.moi', 'sum=khongco')
  assert.equal(unknown[0], 400)
  assert.deepEqual(await message('kho.moi', 'sum=price'), unknown)
  // Personal data stays out of a manager's figures, and platform variables out of everyone's.
  for (const field of ['idCard', 'aiReview', 'approvalTrail', 'check_by', 'initiator', 'decision', 'giaoDien']) assert.equal(await measure(get, 'quan.ly', 'by=field&field=' + field), 400, field)
  // Text, choices and files have no sum.
  for (const field of ['title', 'photo']) assert.equal(await measure(get, 'quan.ly', 'sum=' + field), 400, field)
  for (const q of ['by=week', 'by=field', 'field=title', 'by=stage&field=title', 'by=stage&by=month', 'sum=price&sum=counted', 'sum=a%20b', 'by=field&field=', 'scope=khac', 'stage=a%20b'])
    assert.equal(await measure(get, 'quan.ly', q), 400, q)
})

test('by stage: the steps in their order with the ends after them, narrowed by scope and stage', async (t) => {
  const { get, state } = await engine(t)
  const g = (key: string, name: string, count: number, sum: number | null = null) => ({ key, name, count, sum })
  assert.deepEqual(await measure(get, 'quan.ly', 'by=stage'), { count: 4, sum: null, truncated: false, groups: [
    g('check', 'Kiểm kho', 2), g('approve', 'Duyệt cấp', 1), g('handover', 'Bàn giao', 0), g('more', 'Bổ sung', 0), g('approved', 'Hoàn thành', 1), g('rejected', 'Từ chối', 0), g('cancelled', 'Đã hủy', 0), g('withdrawn', 'Đã rút lại', 0)] })
  assert.deepEqual(await measure(get, 'quan.ly', 'by=stage&stage=approve&stage=approved&sum=counted'), { count: 2, sum: 13, truncated: false, groups: [g('approve', 'Duyệt cấp', 1, 4), g('approved', 'Hoàn thành', 1, 9)] })
  assert.deepEqual(await measure(get, 'an', 'scope=done&by=stage&stage=approved'), { count: 1, sum: null, truncated: false, groups: [g('approved', 'Hoàn thành', 1)] })
  // A step only an older version has, and a case running by itself, stand between the steps and the ends.
  state.cases[3].task = undefined
  state.cases[0].task = { step: 'old', name: 'Bước cũ', groups: [] }
  assert.deepEqual((await measure(get, 'quan.ly', 'by=stage') as MeasurePage).groups.map((x) => x.key), ['check', 'approve', 'handover', 'more', 'auto', 'old', 'approved', 'rejected', 'cancelled', 'withdrawn'])
  // The same cases as the list, for everyone.
  for (const person of Object.keys(PEOPLE) as Person[]) for (const scope of ['all', 'mine', 'waiting', 'done']) {
    const list = await get<RecordPage>(person, at + '/records?scope=' + scope), figures = await measure(get, person, 'by=stage&scope=' + scope)
    if (list.status !== 200) assert.equal(figures, list.status, person)
    else assert.deepEqual(Object.fromEntries((figures as MeasurePage).groups.map((x) => [x.key, x.count])), list.body.counts, person + scope)
  }
})

test('by month: months are those of Vietnam', async (t) => {
  const { get, state } = await engine(t)
  state.cases[0].at = '2026-11-30T16:59:59Z'
  state.cases[1].at = '2026-11-30T17:00:00Z'
  assert.deepEqual((await measure(get, 'quan.ly', 'by=month') as MeasurePage).groups, [{ key: '2026-11', name: '11/2026', count: 1, sum: null }, { key: '2026-12', name: '12/2026', count: 3, sum: null }])
})

test('by field: the largest groups, the rest together, and nothing entered on its own', async (t) => {
  const { get, state } = await engine(t)
  const [first] = state.cases
  const make = (i: number, item: string | null, price: number) => ({ ...first, id: 'n' + i, vars: { ...first.vars, item, price } })
  state.cases = [...Array.from({ length: 25 }, (_, i) => make(i, 'Loại ' + i, 100 - i)), make(98, 'Loại 0', 1), make(99, null, 7)]
  const page = await measure(get, 'quan.ly', 'by=field&field=item&sum=price') as MeasurePage
  assert.equal(page.groups.length, 22)
  assert.deepEqual(page.groups[0], { key: 'Loại 0', name: 'Loại 0', count: 2, sum: 101 })
  assert.deepEqual(page.groups.slice(-2), [{ key: ' rest', name: 'Các giá trị khác', count: 5, sum: 80 + 79 + 78 + 77 + 76 }, { key: '', name: 'Chưa điền', count: 1, sum: 7 }])
  assert.equal(page.groups.reduce((n, g) => n + g.count, 0), page.count)
  assert.equal(page.groups.reduce((n, g) => n + g.sum!, 0), page.sum)
})

test('a case where the field is hidden or of another kind is in no group and no total', async (t) => {
  const all = await engine(t)
  // binh holds the check step of another person's case, whose rule hides the kind, and sent c2, where the kind is theirs.
  all.state.cases[0].task = { step: 'check', name: 'Kiểm kho', groups: [], assignee: 'binh' }
  all.state.cases[1].vars.kind = 'm'
  assert.deepEqual(await measure(all.get, 'binh', 'by=field&field=kind'), { count: 1, sum: null, truncated: false, groups: [{ key: 'Máy móc', name: 'Máy móc', count: 1, sum: null }] })
  // The second version keeps the urgency as a number: only its cases can be added up.
  const urgent = (type: string) => V2.start.map((f) => f.replace('name="Mức gấp" type="string"', `name="Mức gấp" type="${type}"`))
  all.state.xml[KEY + ':3:c'] = xmlOf({ ...V2, start: urgent('long') })
  all.state.cases.push({ ...all.state.cases[3], id: 'c5', def: KEY + ':3:c', vars: { ...all.state.cases[3].vars, urgent: 3 } })
  assert.deepEqual(await measure(all.get, 'quan.ly', 'sum=urgent'), { groups: [], count: 1, sum: 3, truncated: false })
})

const BOOK = '3f0c2a52-7a0b-4f0e-9a44-1c1d1f0b7a11'
const book = { id: BOOK, owner: 'id-chu.so', name: 'Sổ thiết bị', revision: 1, parent: null, readers: ['kho'], editor: null, fields: [{ name: 'Tên', type: 'text' as const, required: true }, { name: 'Trạng thái', type: 'status' as const, required: true }] }
const linked = { ...workspace, registers: [BOOK], record: { register: BOOK, code: 'item', columns: { 0: 'title' } } }

test('the register link of a create page: only for who can start, and only while the owner allows it', async (t) => {
  const all = await engine(t), { state, get } = all
  onFirst(all, linked)
  state.books = [book]
  const allowed = { book: BOOK, process_key: KEY, owner: 'id-chu.so', columns: [0] }
  const seen = async (person: Person) => { const { body } = await get<WorkspaceView>(person, at); return [body.canStart, body.pages.some((p) => p.kind === 'create'), body.record] }
  const listed = async () => (await get<WorkspaceSummary[]>('dung')).body.find((a) => a.key === KEY)!.canStart
  state.grants = [allowed]
  assert.deepEqual(await seen('dung'), [true, true, { register: BOOK, code: 'item', fields: ['title'] }])
  assert.equal(await listed(), true)
  for (const person of ['sep', 'kho.moi', 'quan.ly'] as Person[]) assert.equal((await seen(person))[2], undefined, person)
  // Sending would be refused in each of these, so starting is not offered either.
  const refused = async (why: string) => { assert.deepEqual(await seen('dung'), [false, false, undefined], why); assert.equal(await listed(), false, why) }
  const cases: [string, typeof state.grants][] = [['withdrawn', []], ['another process', [{ ...allowed, process_key: 'khac' }]], ['given by a former owner', [{ ...allowed, owner: 'id-cu' }]], ['fewer columns', [{ ...allowed, columns: [] }]]]
  for (const [why, grants] of cases) {
    state.grants = grants
    await refused(why)
  }
  state.grants = [allowed]
  state.books = []
  await refused('register gone')
  state.books = [{ ...book, fields: [book.fields[1]] }]
  await refused('column kept by hand')
  state.books = [book]
  state.xml[KEY + ':1:b'] = xmlOf({ ...V1, workspace: { ...linked, record: { ...linked.record, code: 'idCard' } } })
  state.starters[KEY + ':1:b'] = ['nhan-vien']
  state.deployed[0].id = KEY + ':1:b'
  await refused('masked code')
  // A public service starts with a ticket, whatever register it keeps.
  state.xml[KEY + ':1:c'] = xmlOf({ ...V1, workspace: linked, extra: '<dataObject id="congKhai"><extensionElements><flowable:value>{}</flowable:value></extensionElements></dataObject>' })
  state.starters[KEY + ':1:c'] = ['nhan-vien']
  state.deployed[0].id = KEY + ':1:c'
  await refused('public service')
  state.down = (path) => path.startsWith('/data/register_')
  assert.equal((await get('dung', at)).status, 502, 'an outage is not a refusal')
})

// 10.03 · One page asks for everything a layout can ask for, and names every audience.
const greedy = { ...linked, record: undefined, pages: [
  { id: 'mixed', kind: 'custom', title: 'Tất cả', audience: [], nav: true, blocks: [
    { id: 'records', type: 'records', fields: { order: ['price', 'idCard', 'bin', 'title'] } },
    { id: 'stats', type: 'stats', measure: { sum: 'price' } },
    { id: 'chart', type: 'chart', measure: { by: 'field', field: 'bin' } },
    { id: 'register', type: 'register', register: BOOK },
    { id: 'summary', type: 'summary', fields: { order: ['price', 'counted'] } },
    { id: 'hidden', type: 'text', text: 'Giá trên 500', when: [{ field: 'price', op: 'gt', value: 500 }] },
    { id: 'shown', type: 'text', text: 'Có thiết bị', when: [{ field: 'item', op: 'filled' }] }] },
  { id: 'warehouse', kind: 'custom', title: 'Của kho', audience: ['kho'], nav: true, blocks: [{ id: 'text', type: 'text', text: 'Kho' }] },
  { id: 'outsiders', kind: 'custom', title: 'Của khách', audience: ['khach', 'phong-khac'], nav: true, blocks: [{ id: 'records', type: 'records' }] },
  { id: 'step-check', kind: 'step', step: 'check', title: 'Kiểm kho', audience: ['nhan-vien', 'khach'], nav: true, blocks: [{ id: 'form', type: 'form' }] }] }
const START = ['price', 'idCard', 'title', 'item', 'attachment', 'kind'] // the order the page asks for, then the rest
type Sees = { pages: string[]; records: string[]; blocks: string[]; summary: string[] }
const BLOCKS = ['records', 'stats', 'chart', 'register', 'summary', 'hidden', 'shown']
const start = { records: START, summary: ['price', 'title', 'item', 'idCard', 'attachment', 'kind'], blocks: ['records', 'stats', 'summary', 'hidden', 'shown'] }
const narrow = { records: ['idCard', 'title', 'item', 'counted'], summary: ['counted', 'title', 'item', 'idCard'], blocks: ['records', 'summary', 'shown'] }
const MATRIX: Record<Person, Sees | null> = {
  // Named by an audience, and still nobody here.
  'khach': null, 'quan.tri.khac': null,
  'dung': { ...start, pages: ['mixed'] }, 'an': { ...start, pages: ['mixed'] }, 'binh': { ...start, pages: ['mixed'] },
  // The page of their own step is arranged for an audience they are not in: they get the plain one, never none.
  'kho.moi': { ...narrow, pages: ['step-check', 'mixed', 'warehouse'], blocks: ['records', 'register', 'summary', 'shown'] },
  'kho.cu': { ...narrow, pages: ['mixed'] },
  'sep': { pages: ['mixed'], records: ['price', 'idCard', 'bin', 'title', 'item', 'attachment', 'kind', 'counted', 'photo'], summary: ['price', 'counted', 'title', 'item', 'idCard', 'attachment', 'kind', 'bin', 'photo'], blocks: ['records', 'stats', 'chart', 'summary', 'hidden', 'shown'] },
  'sep.cu': { pages: ['mixed'], records: [...START, 'counted'], summary: ['price', 'counted', 'title', 'item', 'idCard', 'attachment', 'kind'], blocks: ['records', 'stats', 'summary', 'hidden', 'shown'] },
  // Every page, yet neither personal data nor a register that is not theirs.
  'quan.ly': { pages: ['step-check', 'mixed', 'warehouse', 'outsiders'], records: ['price', 'bin', 'title', 'item', 'attachment', 'kind', 'counted', 'photo'], summary: ['price', 'counted', 'title', 'item', 'attachment', 'kind', 'bin', 'photo'], blocks: ['records', 'stats', 'chart', 'summary', 'hidden', 'shown'] },
}
for (const [person, want] of Object.entries(MATRIX) as [Person, Sees | null][]) test(person + ': what a page asks for never widens what they may read', async (t) => {
  const all = await engine(t), { get, state } = all
  onFirst(all, greedy)
  state.books = [book]
  const view = await get<WorkspaceView>(person, at)
  if (!want) assert.equal(view.status, 404)
  else {
    const byId = (list: ResolvedBlock[], id: string) => list.find((b) => b.id === id)
    const { pages } = view.body
    assert.deepEqual(pages.map((p) => p.id).filter((id) => ['mixed', 'warehouse', 'outsiders', 'step-check'].includes(id)), want.pages)
    const { blocks } = pages.find((p) => p.id === 'mixed')!
    assert.deepEqual(blocks.map((b) => b.id), BLOCKS.filter((id) => want.blocks.includes(id)))
    for (const id of ['records', 'summary'] as const) assert.deepEqual(byId(blocks, id)!.fields!.map((f) => f.id), want[id], id)
    // A field they may not read is not even mentioned.
    if (!want.records.includes('price')) assert.ok(!view.text.includes('price') && !view.text.includes('500'))
    // Each block that stayed is answered, each that went is refused by its own route.
    assert.equal(typeof await measure(get, person, 'sum=price') === 'number', !want.blocks.includes('stats'))
    assert.equal(typeof await measure(get, person, 'by=field&field=bin') === 'number', !want.blocks.includes('chart'))
  }
  assert.equal(await all.register(person, BOOK), want?.blocks.includes('register') ? 200 : 404)

  // Without any layout the data routes answer the same.
  const answers = async ({ get }: Fixture) => {
    const paths = ['/records', '/records?q=777', '/measure?by=stage', '/measure?sum=price', '/measure?by=field&field=bin', '/measure?by=field&field=idCard', ...['c1', 'c2', 'c3', 'c4'].map((id) => '/records/' + id)]
    return Promise.all(paths.map(async (path) => { const r = await get<RecordPage | RecordDetail>(person, at + path); return [path, r.status, r.text] }))
  }
  const plain = await engine(t)
  onFirst(plain, null)
  assert.ok(!plain.state.xml[KEY + ':1:a'].includes('giaoDien'))
  plain.state.xml[KEY + ':2:b'] = xmlOf({ ...V2, workspace: undefined })
  // Only the name of the first event is the application's own word; everything else is equal byte for byte.
  const named = (await answers(plain)).map(([path, status, text]) => [path, status, String(text).replace('"text":"Gửi đề nghị"', '"text":"' + workspace.create + '"')])
  assert.deepEqual(await answers(all), named)
})

// D43 · An audience chooses who gets the arranged page. Whoever may do the work and is outside it gets the plain one.
const arranged = { ...linked, record: undefined, pages: [
  ...(['home', 'create', 'record'] as const).map((kind) => ({ id: 'rieng-' + kind, kind, title: 'Riêng ' + kind, audience: ['khach'], nav: true, blocks: [{ id: 'form', type: kind === 'create' ? 'form' : 'text', text: 'Chỉ cho khách' }] })),
  { id: 'step-check', kind: 'step', step: 'check', title: 'Riêng bước', audience: ['khach'], nav: true, blocks: [{ id: 'form', type: 'form' }, { id: 'loi', type: 'text', text: 'Chỉ cho khách' }] },
  { id: 'chung', kind: 'custom', title: 'Chung', audience: [], nav: true, blocks: [{ id: 'tao', type: 'button', title: 'Tạo', action: { kind: 'page', page: 'rieng-create' } }, { id: 'toi', type: 'button', title: 'Tới', action: { kind: 'page', page: 'kin' } }] },
  { id: 'kin', kind: 'custom', title: 'Kín', audience: ['khach'], nav: true, blocks: [] }] }
test('an audience never takes a page of the work away, only its arrangement', async (t) => {
  const all = await engine(t), { get } = all
  onFirst(all, arranged)
  const pages = async (who: Person) => (await get<WorkspaceView>(who, at)).body.pages
  const starter = (await pages('dung')).filter((p) => p.kind !== 'step')
  assert.deepEqual(starter.map((p) => [p.id, p.generated]), [['rieng-home', true], ['rieng-create', true], ['rieng-record', true], ['chung', false]])
  assert.ok(!JSON.stringify(starter).includes('Riêng') && !JSON.stringify(starter).includes('khach'))
  assert.ok(starter[1].blocks.find((b) => b.type === 'form')!.fields!.length)
  assert.deepEqual(starter[3].blocks.map((b) => b.id), ['tao'], 'a link to a page of the work stays, one to a page of others goes')
  const handler = (await pages('kho.moi')).find((p) => p.kind === 'step')!
  assert.deepEqual([handler.id, handler.generated, handler.blocks.map((b) => b.type)], ['step-check', true, ['summary', 'form']])
  assert.ok((await pages('kho.moi')).every((p) => p.kind !== 'create'), 'nor does it give one to someone without the right')
  assert.equal((await pages('quan.ly')).find((p) => p.kind === 'home')!.title, 'Riêng home', 'a manager sees every arrangement')
})

// SPDX-License-Identifier: Apache-2.0
// A register for everybody in a unit (D67): what the server refuses, and what it tells. SQL 054 has its own test.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'

type Json = any // any: JSON bodies that the assertions read field by field
const BOOK = '11111111-1111-4111-8111-111111111111', ROW = '22222222-2222-4222-8222-222222222222'
const ROLES: Record<string, string[]> = { chu: ['nhan-vien', 'tp-kho'], an: ['nhan-vien'], binh: ['nhan-vien', 'tp-kho'], mai: ['nhan-vien', 'tp-mua'], gd: ['ban-giam-doc'], qt: ['quan-tri-quy-trinh'] }
const UNITS = [{ ma_dv: 'kho', ten: 'Phòng Kho vận', nhom_truong: 'tp-kho' }, { ma_dv: 'mua', ten: 'Phòng Mua hàng', nhom_truong: 'tp-mua' }, { ma_dv: 'ky', ten: 'Phòng Ký', nhom_truong: null }]
const GROUPS = [{ ma: 'tp-kho', ten: 'Trưởng Kho vận' }, { ma: 'tp-mua', ten: 'Trưởng Mua hàng' }, { ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }]

async function fixture(t: TestContext, more: Json = {}) {
  const book: Json = { id: BOOK, name: 'Tồn kho', owner: 'chu', readers: [], editor: null, unit: null, unit_edit: false, parent: null, revision: 1, retired_at: null,
    fields: [{ name: 'Số lượng', type: 'number', required: false }, { name: 'Đội', type: 'team', required: false }, { name: 'Giá mua', type: 'number', required: false, hidden: true }], ...more }
  const state = { books: [book], staff: { chu: 'kho', an: 'kho', binh: 'kho', mai: 'mua' } as Record<string, string>, rows: [{ id: ROW, code: 'K1', fields: [12, '', 900], linked: null }] as Json[], sent: [] as Json[], down: false,
    holders: { 'tp-kho': ['chu'], 'tp-mua': ['mai'], 'ban-giam-doc': ['gd'] } as Record<string, string[]>, sender: 'an' as string | null, group: 'tp-mua' }
  const app = await buildApp({ logger: false,
    verifyUser: async (h: unknown) => { const id = String(h).slice(7); return { id, username: id, name: id, roles: ROLES[id], token: 'user' } as AuthUser },
    bffToken: async () => 'service', ekgSync: { run: async () => ({}), touch() {}, start() {} } as unknown as AppDeps['ekgSync'],
    idp: (async (path: string) => {
      const role = /^\/roles\/([^/]+)\/users/.exec(path)?.[1]
      if (state.down) return { status: 500, body: null }
      return role && state.holders[role] ? { status: 200, body: state.holders[role].map((id) => ({ id, username: id, enabled: true })) } : { status: 404, body: null }
    }) as unknown as AppDeps['idp'],
    gw: async <T = unknown>(_t: string, path: string, opts: GwOptions = {}): Promise<T> => {
      const answer = (): unknown => {
        const body = opts.body as Json
        if (path.startsWith('/data/register_book')) return structuredClone(state.books.filter((b) => !path.includes('id=eq.') || path.includes(b.id)))
        if (path.startsWith('/data/register_row')) return structuredClone(state.rows)
        if (path.startsWith('/data/register_rule')) return [{ book: BOOK, version: 1, config: { due: 0, team: 1, api: null, webhook: null, plugin: null, data: false, workflow: false, schedule: null } }]
        if (path.startsWith('/data/ns_don_vi')) return UNITS
        if (path.startsWith('/data/ns_can_bo')) {
          const login = /ma_cb=eq\.([^&]+)/.exec(path)?.[1], unit = /don_vi=eq\.([^&]+)/.exec(path)?.[1]
          return Object.entries(state.staff).filter(([who, of]) => (!login || login === who) && (!unit || unit === of)).map(([ma_cb, don_vi]) => ({ ma_cb, don_vi, ho_ten: ma_cb }))
        }
        if (path.startsWith('/data/vai_tro')) return GROUPS
        if (path.startsWith('/data/rpc/register_')) { state.sent.push([path.slice(10), body]); return path.endsWith('register_sizes') ? [] : path.endsWith('checked') ? 'ok' : path.endsWith('notices') ? [] : path.endsWith('execute') ? { created: 0, due: 0, unmatched: 0 } : true }
        if (path === '/workflow/runtime/tasks/t1') return { id: 't1', processInstanceId: 'p1', processDefinitionId: 'qt:1:x', taskDefinitionKey: 'duyet', name: 'Duyệt', assignee: null }
        if (path === '/workflow/runtime/tasks/t1/identitylinks') return [{ type: 'candidate', group: state.group }]
        if (path === '/workflow/runtime/process-instances/p1/variables') return state.sender ? [{ name: 'initiator', value: state.sender }] : []
        return []
      }
      return answer() as T
    } } as unknown as AppDeps)
  t.after(() => app.close())
  const call = async (user: string, url = '/registers/' + BOOK, payload?: unknown) => {
    const r = await app.inject({ method: payload ? 'POST' : 'GET', url: '/api' + url, headers: { authorization: 'Bearer ' + user }, ...(payload ? { payload: payload as object } : {}) })
    return { status: r.statusCode, body: r.json() as Json }
  }
  const share = (user: string, to: Json) => call(user, undefined, { revision: 1, action: 'share', readers: [], editor: null, unit: null, unit_edit: false, ...to })
  return { state, book, call, share }
}

test('the head opens a register to their own unit and lets any other group read; editing stays in the unit', async (t) => {
  const { state, share } = await fixture(t)
  for (const [to, words] of [[{ unit: 'mua' }, /đơn vị bạn phụ trách/], [{ unit: 'khong-co' }, /đơn vị bạn phụ trách/], [{ unit: 5 }, /đơn vị bạn phụ trách/], [{ editor: 'tp-mua' }, /Quyền sửa/], [{ readers: ['khong-co'] }, /Chọn nhóm/], [{ readers: ['don-vi:mua'] }, /Chọn nhóm/], [{ readers: ['tp-mua', 'khong-co'] }, /Chọn nhóm/], [{ readers: [null] }, /Chọn nhóm/], [{ readers: undefined, reader: 'tp-mua' }, /Chọn nhóm/], [{ editor: 'don-vi:mua' }, /Chọn nhóm/]] as const) {
    const r = await share('chu', to)
    assert.equal(r.status, 400, JSON.stringify(to))
    assert.match(r.body.message, words)
  }
  assert.deepEqual(state.sent, [], 'nothing refused was written')
  assert.equal((await share('chu', { unit: 'kho', unit_edit: true, readers: ['tp-mua'] })).status, 200)
  assert.deepEqual(state.sent, [['register_apply', { p_book: BOOK, p_revision: 1, p_actor: 'chu', p_action: 'share', p_data: { readers: ['tp-mua'], editor: null, unit: 'kho', unit_edit: true }, p_login: 'chu', p_roles: ROLES.chu }]])
})
test('sharing says who sees the register now, and is not undone when nobody can be counted', async (t) => {
  const { state, share } = await fixture(t)
  assert.deepEqual((await share('chu', { unit: 'kho', readers: ['tp-mua'] })).body, { revision: 2, sees: [{ group: 'don-vi:kho', others: 2, me: true }, { group: 'tp-mua', others: 1, me: false }] })
  assert.deepEqual((await share('chu', { editor: 'tp-kho' })).body.sees, [{ group: 'tp-kho', others: 0, me: true }])
  state.holders['tp-mua'] = []
  assert.deepEqual((await share('chu', { readers: ['tp-mua'] })).body.sees, [{ group: 'tp-mua', others: 0, me: false }])
  state.down = true
  assert.deepEqual((await share('chu', { readers: ['tp-mua'] })).body, { revision: 2, sees: [{ group: 'tp-mua', others: null, me: false }] })
})
test('everybody in the unit reads it, edits it only when it says so, and nobody else in the organization finds it', async (t) => {
  const { state, book, call } = await fixture(t, { unit: 'kho' })
  const edit = { revision: 1, action: 'edit', id: ROW, column: 0, value: '10' }
  const seen = await call('an')
  assert.deepEqual([seen.status, seen.body.edit, seen.body.manage, seen.body.rows[0].fields, seen.body.units], [200, false, false, [12, '', ''], undefined], 'what a hidden column holds stays hidden')
  assert.equal((await call('an', '/registers')).body.length, 1)
  assert.equal((await call('an', undefined, edit)).status, 403)
  for (const who of ['mai', 'gd']) { assert.equal((await call(who)).status, 404, who); assert.deepEqual((await call(who, '/registers')).body, [], who) }
  book.unit_edit = true
  assert.equal((await call('an', undefined, edit)).status, 200)
  assert.equal((await call('mai', undefined, edit)).status, 404)
  for (const action of ['share', 'rename', 'retire']) assert.equal((await call('an', undefined, { revision: 1, action, readers: [], editor: null, name: 'X', confirm: true })).status, 403, action)
  assert.equal((await call('an', '/registers/' + BOOK + '/history')).status, 403, 'the old values are for the owner')
  assert.equal((await call('an', '/registers/' + BOOK + '/inspection')).status, 403)
  // Leaving the unit ends it at the next request.
  state.staff.an = 'mua'
  assert.equal((await call('an')).status, 404)
  assert.equal((await call('an', undefined, edit)).status, 404)
  assert.deepEqual((await call('an', '/registers')).body, [])
  delete state.staff.an
  assert.equal((await call('an')).status, 404)
})
test('several groups read a register; the one that is taken away loses it at its next request', async (t) => {
  const { state, book, call, share } = await fixture(t)
  assert.equal((await share('chu', { readers: ['tp-mua', 'ban-giam-doc', 'tp-mua'] })).status, 200)
  assert.deepEqual(state.sent[0][1].p_data.readers, ['ban-giam-doc', 'tp-mua'], 'each once')
  book.readers = ['ban-giam-doc', 'tp-mua']
  for (const who of ['mai', 'gd']) {
    const seen = await call(who)
    assert.deepEqual([seen.status, seen.body.edit, seen.body.manage, seen.body.readers], [200, false, false, undefined], who + ' only reads, and is not told who else does')
  }
  book.readers = ['ban-giam-doc']
  assert.equal((await call('mai')).status, 404)
  assert.deepEqual((await call('mai', '/registers')).body, [])
  assert.equal((await call('gd')).status, 200, 'the other group keeps it')
})
test('a group of another unit only reads', async (t) => {
  const { call } = await fixture(t, { readers: ['tp-mua'], unit: 'kho', unit_edit: true })
  assert.deepEqual([(await call('mai')).body.edit, (await call('mai', undefined, { revision: 1, action: 'edit', id: ROW, column: 0, value: '10' })).status], [false, 403])
  assert.equal((await call('chu')).body.manage, true, 'and its owner still keeps it')
})
test('whoever heads the unit no more keeps it no more; still in the unit they read it, elsewhere not', async (t) => {
  const { state, call } = await fixture(t, { unit: 'kho' })
  const was = ROLES.chu
  t.after(() => { ROLES.chu = was })
  ROLES.chu = ['nhan-vien', 'tp-mua']
  assert.deepEqual([(await call('chu')).body.manage, (await call('chu')).body.edit], [false, false], 'the head of another unit now')
  state.staff.chu = 'mua'
  assert.equal((await call('chu')).status, 404)
})
test('reminders: the unit is a group of its own register only, and the server passes who asks to SQL', async (t) => {
  const { state, book, call } = await fixture(t)
  const give = (user: string) => call(user, undefined, { revision: 1, action: 'edit', id: ROW, column: 1, value: 'don-vi:kho' })
  assert.equal((await give('chu')).status, 400, 'not while the unit cannot read it')
  book.unit = 'kho'
  assert.equal((await give('chu')).status, 200)
  assert.equal((await call('chu', undefined, { revision: 1, action: 'edit', id: ROW, column: 1, value: 'don-vi:mua' })).status, 400)
  assert.deepEqual((await call('an')).body.teams.at(-1), { id: 'don-vi:kho', name: 'Mọi người trong Phòng Kho vận' })
  state.sent = []
  await call('an', '/registers/notices')
  await call('an', '/registers/' + BOOK + '/rows/' + ROW + '/checked', { due: '2026-12-01', next: '2027-12-01' })
  assert.deepEqual(state.sent, [['register_notices', { p_roles: ['nhan-vien'], p_user: 'an', p_login: 'an' }],
    ['register_checked', { p_book: BOOK, p_item: ROW, p_due: '2026-12-01', p_next: '2027-12-01', p_user: 'an', p_roles: ['nhan-vien'], p_login: 'an' }]])
  const run = (user: string) => call(user, '/registers/' + BOOK + '/inspection/manual', { day: '2026-12-01', occurrence: 'x' })
  assert.equal((await run('an')).status, 403)
  book.unit_edit = true
  assert.equal((await run('an')).status, 200)
  state.staff.an = 'mua'
  assert.equal((await run('an')).status, 403)
})
test('a row that still names a unit the register is no longer open to shows its name', async (t) => {
  const { state, call } = await fixture(t)
  state.rows[0].fields[1] = 'don-vi:kho'
  assert.deepEqual((await call('chu')).body.teams.at(-1), { id: 'don-vi:kho', name: 'Mọi người trong Phòng Kho vận' })
})

test('whoever judges a request finds the registers of the sender\'s unit that they may open, and no others', async (t) => {
  const { state, book, call } = await fixture(t)
  const beside = async (user: string) => { const r = await call(user, '/tasks/t1/registers'); return r.status === 200 ? r.body : r.status }
  assert.deepEqual(await beside('mai'), { unit: null, registers: [] }, 'not shared: not even that it exists')
  book.readers = ['tp-mua']
  assert.deepEqual(await beside('mai'), { unit: 'Phòng Kho vận', registers: [{ id: BOOK, name: 'Tồn kho' }] })
  assert.equal(await beside('gd'), 403, 'not their task')
  // A register of another unit that Mai reads too.
  state.books.push({ ...book, id: '33333333-3333-4333-8333-333333333333', name: 'Sổ của người khác', owner: 'gd' })
  assert.equal((await beside('mai')).registers.length, 1)
  // Its head has changed since: it is still the register of the unit it is open to.
  state.holders['tp-kho'] = ['binh']
  assert.deepEqual(await beside('mai'), { unit: null, registers: [] })
  book.unit = 'kho'
  assert.equal((await beside('mai')).registers.length, 1)
  book.retired_at = '2026-12-01'
  assert.deepEqual(await beside('mai'), { unit: null, registers: [] })
  book.retired_at = null
  for (const sender of ['mai', 'gd', null]) { state.sender = sender; assert.deepEqual(await beside('mai'), { unit: null, registers: [] }, String(sender)) }
})

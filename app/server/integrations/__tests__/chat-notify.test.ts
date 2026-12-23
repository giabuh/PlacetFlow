// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bulletinMessage, channelName, createNotifier as notifierWith, messagesFor as messagesOf, plain, retryDelay, startChatNotifier } from '../chat-notify.ts'
import { noRules, unruled } from '../../../test/support/shown.ts'
import type { GwOptions } from '../../infra/platform.ts'
import type { ChatOutboxRow, ChatTask, ChatThreadRow } from '../types.ts'

const messagesFor = ({ tasks, late, ...rest }: Omit<Parameters<typeof messagesOf>[0], 'tasks' | 'late'> & { tasks?: ChatTask[]; late?: ChatTask[] }) =>
  messagesOf({ ...rest, tasks: unruled(tasks), late: unruled(late) })
const createNotifier = (opts: Omit<Parameters<typeof notifierWith>[0], 'shown'>) => notifierWith({ ...opts, shown: noRules })

const url = 'http://dx'
const DECIDED = JSON.stringify([{ step: 'Duyệt', by: 'tp', decision: 'duyet' }])
const vars = (o: Record<string, unknown>) => Object.entries(o).map(([name, value]) => ({ name, value }))

test('plain keeps typed text from formatting a post or mentioning everyone', () => {
  assert.equal(plain('Giấy **xác nhận** @channel [x](y)'), 'Giấy \\*\\*xác nhận\\*\\* @​channel \\[x\\]\\(y\\)')
  assert.equal(plain('a\n\n b'), 'a b')
  assert.equal(plain('x'.repeat(300)).length, 200)
})

test('channelName and retryDelay', () => {
  assert.equal(channelName('tp-hcth'), 'tp-hcth')
  assert.equal(channelName('Phòng A'), 'ph-ng-a')
  assert.deepEqual([1, 2, 5, 9].map(retryDelay), [10, 30, 1800, 1800])
})

test('messagesFor: a review task goes to each candidate group channel, threaded by request', () => {
  const rows = messagesFor({ url, tasks: [{ id: 't1', name: 'CTSV duyệt', processInstanceId: 'p1', groups: ['ctsv', 'ban-giam-doc'],
    variables: vars({ title: 'Giấy xác nhận', initiator: '2280600001' }) }] })
  assert.deepEqual(rows.map((r) => [r.key, r.target, r.case_id]), [['task:t1:ch:ctsv', 'ch:ctsv', 'p1'], ['task:t1:ch:ban-giam-doc', 'ch:ban-giam-doc', 'p1']])
  assert.match(rows[0].message, /^Việc mới: \*\*Giấy xác nhận\*\* đang chờ ở bước \*CTSV duyệt\* · Người gửi: 2280600001\. \[Mở việc\]\(http:\/\/dx\/#\/viec\/t1\)$/)
})

test('messagesFor: a supplement and a one-person task are direct messages; the org words are used', () => {
  const rows = messagesFor({ url, terms: { hoSo: 'phiếu' }, tasks: [
    { id: 't2', name: 'Bổ sung', processInstanceId: 'p2', assignee: 'sv1', groups: [], variables: vars({ title: 'A', initiator: 'sv1' }) },
    { id: 't3', name: 'Ký', processInstanceId: 'p3', assignee: 'tp', groups: [], variables: vars({ title: 'B', initiator: 'sv2' }) },
    { id: 't4', name: 'Không ai', processInstanceId: 'p4', groups: [], variables: [] },
  ] })
  assert.deepEqual(rows.map((r) => r.target), ['dm:sv1', 'dm:tp'])
  assert.equal(rows[0].message, 'Phiếu **A** cần bổ sung ở bước *Bổ sung*. [Mở phiếu](http://dx/#/de-nghi/p2)')
  assert.match(rows[1].message, /^Việc mới: \*\*B\*\*/)
})

test('messagesFor: a finished request tells its requester and replies in its threads', () => {
  const rows = messagesFor({ url, threads: new Map([['p5', ['ctsv']]]), ended: [
    { id: 'p5', endActivityId: 'end-approved', variables: vars({ title: 'Đơn', initiator: 'sv1', approvalTrail: DECIDED }) },
    { id: 'p6', endActivityId: 'end-rejected', variables: vars({ title: 'Đơn 2', initiator: 'sv2', comment: 'Thiếu @all giấy' }) },
  ] })
  assert.deepEqual(rows.map((r) => r.key), ['end:p5:dm:sv1', 'end:p5:ch:ctsv', 'end:p6:dm:sv2'])
  assert.equal(rows[0].message, 'Hồ sơ **Đơn** đã được duyệt. [Xem hồ sơ](http://dx/#/de-nghi/p5)')
  assert.equal(rows[1].message, 'Kết quả: Đã duyệt.')
  assert.equal(rows[2].message, 'Hồ sơ **Đơn 2** bị từ chối. Lý do: Thiếu @​all giấy [Xem hồ sơ](http://dx/#/de-nghi/p6)')
})

test('messagesFor: any approved end counts as approved, any rejected end as rejected', () => {
  const rows = messagesFor({ url, threads: new Map(), ended: [
    { id: 'p7', endActivityId: 'end-approved-2', variables: vars({ title: 'Đơn 3', initiator: 'sv3', approvalTrail: DECIDED }) },
    { id: 'p8', endActivityId: 'end-rejected-2', variables: vars({ title: 'Đơn 4', initiator: 'sv4' }) },
  ] })
  assert.match(rows[0].message, /đã được duyệt/)
  assert.match(rows[1].message, /bị từ chối/)
})

test('messagesFor: a case nobody had to approve is finished, not approved', () => {
  const rows = messagesFor({ url, threads: new Map([['p9', ['ctsv']]]), ended: [{ id: 'p9', endActivityId: 'end-approved', variables: vars({ title: 'Đơn 5', initiator: 'sv5' }) }] })
  assert.deepEqual(rows.map((r) => r.message), ['Hồ sơ **Đơn 5** đã hoàn thành. [Xem hồ sơ](http://dx/#/de-nghi/p9)', 'Kết quả: Hoàn thành.'])
})

// A fake Mattermost and gateway that record what the notifier does.
function fakes({ users = { u2280600001: 'U1' } as Record<string, string>, failPosts = false } = {}) {
  const calls: [string, string, unknown][] = []
  const db: { chat_outbox: ChatOutboxRow[]; chat_threads: ChatThreadRow[]; [key: string]: unknown[] } = { chat_outbox: [], chat_threads: [] }
  let n = 0
  const mm = async <T = unknown>(method: string, path: string, body?: unknown): Promise<T | null> => {
    calls.push([method, path, body])
    if (path === '/users/me') return { id: 'BOT' } as T
    if (path.startsWith('/users/username/')) { const id = users[decodeURIComponent(path.split('/').pop()!)]; return id ? { id } as T : null }
    if (path === '/teams/name/placetflow') return { id: 'TEAM' } as T
    if (path.includes('/channels/name/')) return null
    if (method === 'POST' && path === '/channels') return { id: `CH-${(body as { name: string }).name}`, display_name: (body as { display_name: string }).display_name } as T
    if (path === '/channels/direct') return { id: `DM-${(body as string[])[1]}` } as T
    if (path === '/posts') { if (failPosts) throw new Error('Mattermost POST /posts -> 503'); return { id: `post${++n}` } as T }
    return null
  }
  const gw = async <T = unknown>(_svc: string, path: string, opts: GwOptions = {}): Promise<T> => {
    const [, table, query = ''] = path.match(/^\/data\/(\w+)\??(.*)$/) ?? []
    if (path.startsWith('/data/cau_hinh')) return [] as T
    if (table && opts.method === 'POST') { db[table].push(...[opts.body].flat()); return null as T }
    if (table && opts.method === 'PATCH') {
      const key = decodeURIComponent(query.replace('key=eq.', ''))
      Object.assign(db.chat_outbox.find((r) => r.key === key)!, opts.body)
      return null as T
    }
    if (table === 'chat_outbox' && query.startsWith('status=eq.pending')) return db.chat_outbox.filter((r) => (r.status ?? 'pending') === 'pending').map((r) => ({ attempts: 0, ...r })) as T
    if (table === 'chat_threads') {
      const p = new URLSearchParams(query)
      return db.chat_threads.filter((r) => `eq.${r.case_id}` === p.get('case_id') && `eq.${r.channel}` === p.get('channel')) as T
    }
    return [] as T
  }
  return { calls, db, mm, gw }
}

test('deliver: a channel post opens a thread the next post replies in; a person without a chat account is skipped', async () => {
  const f = fakes()
  const n = createNotifier({ mm: f.mm, gw: f.gw, bffToken: async () => 'svc', idp: async <T = unknown>() => ({ status: 200, body: [] as T }), url, log: { warn() {} } })
  assert.equal(await n.deliver({ target: 'ch:ctsv', case_id: 'p1', message: 'một' }), 'sent')
  assert.deepEqual(f.db.chat_threads, [{ case_id: 'p1', channel: 'ctsv', post_id: 'post1' }])
  await n.deliver({ target: 'ch:ctsv', case_id: 'p1', message: 'hai' })
  const posts = f.calls.filter(([, p]) => p === '/posts').map(([, , b]) => b as { channel_id: string; root_id?: string })
  assert.deepEqual(posts.map((b) => [b.channel_id, b.root_id]), [['CH-ctsv', undefined], ['CH-ctsv', 'post1']])
  const channel = f.calls.find(([m, p]) => m === 'POST' && p === '/channels')![2] as { type: string }
  assert.equal(channel.type, 'P')

  assert.equal(await n.deliver({ target: 'dm:2280600001', message: 'kết quả' }), 'sent')
  assert.deepEqual(f.calls.find(([, p]) => p === '/channels/direct')![2], ['BOT', 'U1'])
  assert.equal(await n.deliver({ target: 'dm:chua.vao.chat', message: 'x' }), 'skipped')
})

test('collect looks for reviews that go to one more group before it announces them, and announces them without that too', async () => {
  const f = fakes(), order: string[] = []
  const gw = async <T = unknown>(svc: string, path: string, opts: GwOptions = {}): Promise<T> => { if (path === '/workflow/query/tasks') order.push('read'); return f.gw<T>(svc, path, opts) }
  const n = createNotifier({ mm: f.mm, gw, bffToken: async () => 'svc', idp: async <T = unknown>() => ({ status: 200, body: [] as T }), url, log: { warn() {} }, ready: async () => { order.push('offered'); throw new Error('down') } } as unknown as Parameters<typeof createNotifier>[0])
  await n.collect()
  assert.deepEqual(order.slice(0, 2), ['offered', 'read'])
})

test('flush retries a failed send later and gives up after eight attempts', async () => {
  const f = fakes({ failPosts: true })
  let clock = Date.parse('2026-11-05T08:00:00Z')
  const n = createNotifier({ mm: f.mm, gw: f.gw, bffToken: async () => 'svc', idp: async <T = unknown>() => ({ status: 200, body: [] as T }), url, now: () => clock, log: { warn() {} } })
  f.db.chat_outbox.push({ key: 'k1', target: 'ch:ctsv', case_id: 'p1', message: 'm', attempts: 0 })
  await n.flush()
  assert.equal(f.db.chat_outbox[0].attempts, 1)
  assert.equal(f.db.chat_outbox[0].next_try, '2026-11-05T08:00:10.000Z')
  assert.match(f.db.chat_outbox[0].last_error!, /503/)
  f.db.chat_outbox[0].attempts = 7
  await n.flush()
  assert.equal(f.db.chat_outbox[0].status, 'failed')
})

test('the notifier stays off without a bot token', () => {
  assert.equal(startChatNotifier({ env: {} }), null)
})

test('sync puts role holders and the full administrator in the role channel, and takes others out', async () => {
  const f = fakes()
  const ids: Record<string, string> = { 'canbo.ctsv': 'C1', uadmin: 'A1' }
  const mm = async <T = unknown>(method: string, path: string, body?: unknown): Promise<T | null> => {
    if (path === '/users/usernames') return (body as string[]).filter((u) => ids[u]).map((u) => ({ id: ids[u] })) as T
    if (path.startsWith('/channels/CH-ctsv/members?')) return [{ user_id: 'BOT' }, { user_id: 'OLD' }] as T
    return f.mm<T>(method, path, body)
  }
  const gw = async <T = unknown>(svc: string, path: string, opts?: GwOptions): Promise<T> => (path.startsWith('/data/vai_tro') ? [{ ma: 'ctsv', ten: 'Cán bộ CTSV', phong_ban: 'Phòng CTSV' }] as T : f.gw<T>(svc, path, opts))
  const holders: Record<string, string[]> = { ctsv: ['canbo.ctsv'], admin: ['admin'] }
  const idp = async <T = unknown>(path: string) => {
    const role = path.split('/')[2]
    return role in holders ? { status: 200, body: holders[role].map((username) => ({ username })) as T } : { status: 404, body: null as T }
  }
  await createNotifier({ mm, gw, bffToken: async () => 'svc', idp, url, log: { warn() {} } }).sync()
  const added = f.calls.filter(([m, p]) => m === 'POST' && p === '/channels/CH-ctsv/members').map(([, , b]) => (b as { user_id: string }).user_id)
  assert.deepEqual(added.sort(), ['A1', 'C1'])
  assert.ok(f.calls.some(([m, p]) => m === 'DELETE' && p === '/channels/CH-ctsv/members/OLD'))
  assert.ok(!f.calls.some(([m, p]) => m === 'DELETE' && p.endsWith('/BOT')))
})

test('messagesFor: a task open for 3 days gets one reminder where the task was announced', () => {
  const rows = messagesFor({ url, late: [
    { id: 't7', name: 'CTSV duyệt', processInstanceId: 'p7', groups: ['ctsv'], variables: vars({ title: 'Đơn cũ', initiator: 'sv1' }) },
    { id: 't8', name: 'Bổ sung', processInstanceId: 'p8', assignee: 'sv2', groups: [], variables: vars({ title: 'Đơn thiếu', initiator: 'sv2' }) },
  ] })
  assert.deepEqual(rows.map((r) => [r.key, r.target, r.case_id]), [['late:t7:ch:ctsv', 'ch:ctsv', 'p7'], ['late:t8:dm:sv2', 'dm:sv2', 'p8']])
  assert.equal(rows[0].message, 'Chờ quá 3 ngày: **Đơn cũ** vẫn chờ ở bước *CTSV duyệt*. [Mở việc](http://dx/#/viec/t7)')
  assert.match(rows[1].message, /^Nhắc: hồ sơ \*\*Đơn thiếu\*\* vẫn chờ bạn bổ sung ở bước \*Bổ sung\* sau hơn 3 ngày\./)
})

test('messagesFor: a review task of a spending process carries its impact level, never an approve button', () => {
  const task = (id: string) => ({ id, name: 'TP duyệt', processInstanceId: `p-${id}`, groups: ['tp-kho'], variables: vars({ title: 'Mua máy', initiator: 'nv.kho' }) })
  const rows = messagesFor({ url, tasks: [task('t1'), task('t2')], levels: new Map([['t1', { level: 'cao', failed: false }], ['t2', { level: null, failed: true }]]) })
  assert.match(rows[0].message, / · Mức tác động: \*\*Cao\*\*\. \[Mở việc\]\(http:\/\/dx\/#\/viec\/t1\)$/)
  assert.doesNotMatch(rows[1].message, /Mức tác động/)
  assert.doesNotMatch(rows.map((r) => r.message).join(' '), /Duyệt\]/)
})

test('bulletinMessage: the new items with their level, escaped, ten lines at most and a link to the overview', () => {
  const items = Array.from({ length: 12 }, (_, k) => ({ level: k ? 'trung-binh' : 'cao', text: `Mục ${k} @channel **x**` }))
  const lines = bulletinMessage(items, { today: '2026-11-09', url }).split('\n')
  assert.equal(lines[0], '**Bản tin rủi ro ngày 09/11/2026**: 12 mục mới cần chú ý.')
  assert.equal(lines[1], '- **Cao** · Mục 0 @​channel \\*\\*x\\*\\*')
  assert.equal(lines[11], '- và 2 mục khác')
  assert.equal(lines.at(-1), '[Xem trên Tổng quan](http://dx/#/tong-quan)')
})

// The bulletin's reads: two units with a head, a contact match only the leaders get, a warranty of the fleet, no overdue reviews.
const UNITS = [{ ma_dv: 'doi-xe', ten: 'Đội xe', nhom_truong: 'truong-doi-xe' }, { ma_dv: 'ke-toan', ten: 'Kế toán', nhom_truong: 'truong-ke-toan' },
  { ma_dv: 'bgd', ten: 'Ban Giám đốc', nhom_truong: null }]
const READ: { contacts: unknown[]; conflicts: Record<string, unknown>[]; budgets: unknown[]; assets: unknown[]; state: Record<string, unknown> } = {
  contacts: [{ vendor: { key: 'Vendor:mst:1', label: 'Garage' }, via: 'phone', tail: '103', record: 'Record:ns:a', person: null }],
  conflicts: [], budgets: [],
  assets: [{ key: 'Record:tb:1', label: 'TB-1', name: 'Máy nén', expiresAt: '2026-12-01', unit: 'doi-xe', department: 'Đội xe' }],
  state: { version: 3, syncedAt: '2026-11-08T13:00:00Z', error: null },
}
const ASSET = 'warrantySoon:Record:tb:1:2026-12-01'
function bulletinFakes(told: { item: string; target: string; sent_at: string }[] = []) {
  const db: { chat_outbox: ChatOutboxRow[]; ban_tin_da_gui: { item: string; target: string; sent_at: string }[] } = { chat_outbox: [], ban_tin_da_gui: [...told] }
  const reads: { from?: string }[] = []
  const gw = async <T = unknown>(_svc: string, path: string, opts: GwOptions = {}): Promise<T> => {
    if (path.startsWith('/data/ns_don_vi?')) return UNITS as T
    if (path === '/data/rpc/ekg_ban_tin') { reads.push((opts.body as { p: { from?: string } }).p); return READ as T }
    if (path === '/workflow/query/tasks') return { data: [] } as T
    if (path.startsWith('/workflow/repository/process-definitions?')) return { data: [] } as T
    if (path.startsWith('/data/ban_tin_da_gui?')) return db.ban_tin_da_gui.filter((r) => r.sent_at >= decodeURIComponent(path.split('sent_at=gte.')[1])) as T
    if (path === '/data/ban_tin_da_gui') {
      for (const r of opts.body as { item: string; target: string; sent_at: string }[]) {
        const old = db.ban_tin_da_gui.find((x) => x.item === r.item && x.target === r.target)
        if (old) Object.assign(old, r)
        else db.ban_tin_da_gui.push(r)
      }
      return null as T
    }
    if (path === '/data/chat_outbox') {
      if (db.chat_outbox.some((r) => r.key === (opts.body as ChatOutboxRow).key)) return [] as T
      db.chat_outbox.push(opts.body as ChatOutboxRow)
      return [opts.body] as T
    }
    return [] as T
  }
  return { db, reads, gw }
}
const at = (iso: string) => () => Date.parse(iso)
const notifierOf = (f: ReturnType<typeof bulletinFakes>, now: () => number) => createNotifier({ mm: fakes().mm, gw: f.gw, bffToken: async () => 'svc', idp: async <T = unknown>() => ({ status: 200, body: [] as T }), url, now, log: { warn() {} } })

test('bulletin: the leaders get every item, a head the items of their unit, a unit with nothing new no post; once a morning', async () => {
  const f = bulletinFakes()
  const n = notifierOf(f, at('2026-11-09T00:31:00Z'))
  assert.equal(await n.bulletin(), 2)
  assert.deepEqual(f.db.chat_outbox.map((r) => [r.key, r.target]),
    [['ban-tin:2026-11-09:ch:ban-giam-doc', 'ch:ban-giam-doc'], ['ban-tin:2026-11-09:ch:don-vi-doi-xe', 'ch:don-vi-doi-xe']])
  assert.match(f.db.chat_outbox[0].message, /2 mục mới/)
  assert.match(f.db.chat_outbox[1].message, /^\*\*Bản tin rủi ro ngày 09\/11\/2026\*\*: 1 mục mới[^]*Máy nén/)
  assert.doesNotMatch(f.db.chat_outbox[1].message, /Garage/, 'a contact match goes to the leaders only')
  assert.equal(f.reads[0].from, '2026-11-09')
  assert.equal(await n.bulletin(), 0, 'a second run the same day posts nothing')
  assert.equal(f.db.chat_outbox.length, 2)
  assert.equal(f.db.ban_tin_da_gui.length, 3)
})

test('bulletin: an item told in the last 7 days is left out, one told earlier comes back', async () => {
  const f = bulletinFakes([{ item: ASSET, target: 'ch:don-vi-doi-xe', sent_at: '2026-11-06T00:30:00.000Z' },
    { item: ASSET, target: 'ch:ban-giam-doc', sent_at: '2026-11-01T00:30:00.000Z' }])
  const n = notifierOf(f, at('2026-11-09T00:31:00Z'))
  assert.equal(await n.bulletin(), 1)
  assert.equal(f.db.chat_outbox[0].target, 'ch:ban-giam-doc')
  assert.match(f.db.chat_outbox[0].message, /2 mục mới[^]*Máy nén/)
  assert.equal(f.db.ban_tin_da_gui.find((r) => r.target === 'ch:ban-giam-doc')!.sent_at, '2026-11-09T00:31:00.000Z')
})

test('bulletin: one asked for by an administrator is its own post, with only what the morning did not carry', async () => {
  const f = bulletinFakes()
  const n = notifierOf(f, at('2026-11-09T03:00:00Z'))
  await n.bulletin()
  const run = '2026-11-09T03:00:00.000Z'
  assert.equal(await n.bulletin({ run }), 0)
  READ.conflicts.push({ id: 7, concept: 'bank', vendor: { key: 'Vendor:mst:1', label: 'Garage' }, master: 'ke_toan', deviating: 'mua_hang',
    unit: 'ke-toan', openedAt: '2026-11-09T02:00:00Z' })
  try {
    assert.equal(await n.bulletin({ run }), 2)
    assert.deepEqual(f.db.chat_outbox.slice(2).map((r) => r.key), [`ban-tin:${run}:ch:ban-giam-doc`, `ban-tin:${run}:ch:don-vi-ke-toan`])
    assert.match(f.db.chat_outbox[2].message, /^[^\n]*1 mục mới/)
  } finally {
    READ.conflicts.length = 0
  }
})

test('tick posts the bulletin once a day, from 7:30 Vietnam time', async () => {
  const f = bulletinFakes()
  let clock = Date.parse('2026-11-09T00:29:00Z')
  const n = notifierOf(f, () => clock)
  await n.tick()
  assert.equal(f.reads.length, 0, 'not before 7:30')
  clock = Date.parse('2026-11-09T00:30:00Z')
  await n.tick()
  const morning = f.reads.length
  assert.ok(morning > 0)
  clock = Date.parse('2026-11-09T05:00:00Z')
  await n.tick()
  assert.equal(f.reads.length, morning, 'once a day')
  clock = Date.parse('2026-11-10T00:31:00Z')
  await n.tick()
  assert.ok(f.reads.length > morning, 'again the next morning')
})

test('sync names a role channel "<department> · <role>" and renames one made under an older name, once', async () => {
  const f = fakes()
  const mm = async <T = unknown>(method: string, path: string, body?: unknown): Promise<T | null> => {
    if (path === '/teams/TEAM/channels/name/kt-truong') return { id: 'CH-old', display_name: 'Phòng Kế toán' } as T
    return f.mm<T>(method, path, body)
  }
  const gw = async <T = unknown>(svc: string, path: string, opts?: GwOptions): Promise<T> => (path.startsWith('/data/vai_tro')
    ? [{ ma: 'kt-truong', ten: 'Kế toán trưởng', phong_ban: 'Phòng Kế toán' }, { ma: 'kt-vien', ten: 'Kế toán viên', phong_ban: 'Phòng Kế toán' },
      { ma: 'bgd', ten: 'Ban Giám đốc', phong_ban: 'Ban Giám đốc' }, { ma: 'nhan-vien', ten: 'Nhân viên', phong_ban: null }] as T
    : f.gw<T>(svc, path, opts))
  const n = createNotifier({ mm, gw, bffToken: async () => 'svc', idp: async <T = unknown>() => ({ status: 200, body: [] as T }), url, log: { warn() {} } })
  await n.sync()
  const made = f.calls.filter(([m, p]) => m === 'POST' && p === '/channels').map(([, , b]) => (b as { display_name: string }).display_name)
  assert.deepEqual(made, ['Phòng Kế toán · Kế toán viên', 'Ban Giám đốc'])
  const renamed = () => f.calls.filter(([m, p]) => m === 'PUT' && p.endsWith('/patch'))
  assert.deepEqual(renamed().map(([, p, b]) => [p, (b as { display_name: string }).display_name]), [['/channels/CH-old/patch', 'Phòng Kế toán · Kế toán trưởng']])
  await n.sync()
  assert.equal(renamed().length, 1, 'a second sync renames nothing')
})

test('sync makes the chat account of every enabled company account that has none, as its first sign-in would', async () => {
  const f = fakes()
  const made: Record<string, unknown>[] = []
  const mm = async <T = unknown>(method: string, path: string, body?: unknown): Promise<T | null> => {
    if (method === 'POST' && path === '/users/usernames') return [{ id: 'm1', username: 'giamdoc' }] as T
    if (method === 'POST' && path === '/users') { made.push(body as Record<string, unknown>); if ((body as { username: string }).username === 'trung') throw new Error('email taken') ; return { id: 'new' } as T }
    return f.mm<T>(method, path, body)
  }
  const kc = [{ id: 'beec5d8f-14e6-4fb4-a94d-155d3ea1938b', username: 'giamdoc' },
    { id: '07156ad2-27bf-44b8-be4c-9740eff6e6ec', username: 'nv.mkt', firstName: 'Giám', lastName: 'Đốc', email: 'an@x.vn' },
    { id: '11111111-2222-3333-4444-555555555555', username: 'trung' },
    { id: '22222222-2222-3333-4444-555555555555', username: 'nghi.viec', enabled: false }]
  const idp = async <T = unknown>(path: string) => ({ status: 200, body: path.startsWith('/users?') ? kc as T : [] as T })
  const gw = async <T = unknown>(svc: string, path: string, opts?: GwOptions): Promise<T> => (path === '/data/ns_can_bo?select=ma_cb,ho_ten' ? [{ ma_cb: 'nv.mkt', ho_ten: 'Nguyễn Văn An' }] as T : f.gw<T>(svc, path, opts))
  await createNotifier({ mm, gw, bffToken: async () => 'svc', idp, url, log: { warn() {} } }).sync()
  assert.deepEqual(made.map((u) => u.username), ['nv.mkt', 'trung'], 'only the missing, enabled ones; a refusal does not stop the rest')
  assert.deepEqual(made[0], { username: 'nv.mkt', email: 'an@x.vn', first_name: 'Nguyễn', last_name: 'Văn An', auth_service: 'gitlab', auth_data: String(parseInt('07156ad227bf4', 16)) })
})

test('sync gives each unit with people a channel holding its staff, its head and the full administrator', async () => {
  const f = fakes()
  const ids: Record<string, string> = { 'nv.mkt': 'S1', 'tp.mkt': 'H1', uadmin: 'A1' }
  const mm = async <T = unknown>(method: string, path: string, body?: unknown): Promise<T | null> => {
    if (path === '/users/usernames') return (body as string[]).filter((u) => ids[u]).map((u) => ({ id: ids[u] })) as T
    if (path.startsWith('/channels/CH-don-vi-mkt/members?')) return [{ user_id: 'BOT' }, { user_id: 'LEFT' }, { user_id: 'S1' }] as T
    return f.mm<T>(method, path, body)
  }
  const gw = async <T = unknown>(svc: string, path: string, opts?: GwOptions): Promise<T> => {
    if (path.startsWith('/data/vai_tro')) return [{ ma: 'tp-mkt', ten: 'Trưởng phòng Marketing', phong_ban: 'Phòng Marketing' }] as T
    if (path.startsWith('/data/ns_don_vi')) return [{ ma_dv: 'mkt', ten: 'Phòng Marketing', nhom_truong: 'tp-mkt' }, { ma_dv: 'kd', ten: 'Phòng Kinh doanh', nhom_truong: 'tp-kd' }] as T
    if (path.startsWith('/data/ns_can_bo')) return [{ ma_cb: 'nv.mkt', don_vi: 'mkt' }] as T
    return f.gw<T>(svc, path, opts)
  }
  const holders: Record<string, string[]> = { 'tp-mkt': ['tp.mkt'], admin: ['admin'] }
  const idp = async <T = unknown>(path: string) => {
    const role = path.split('/')[2]
    return role in holders ? { status: 200, body: holders[role].map((username) => ({ username })) as T } : { status: 404, body: null as T }
  }
  await createNotifier({ mm, gw, bffToken: async () => 'svc', idp, url, log: { warn() {} } }).sync()
  const made = f.calls.filter(([m, p]) => m === 'POST' && p === '/channels').map(([, , b]) => [(b as { name: string }).name, (b as { display_name: string }).display_name, (b as { purpose: string }).purpose])
  assert.deepEqual(made.find(([n]) => n === 'don-vi-mkt'), ['don-vi-mkt', 'Phòng Marketing', 'Kênh chung của Phòng Marketing: việc chờ duyệt, bản tin rủi ro, hỏi trợ lý bằng @placetflow'])
  assert.ok(!made.some(([n]) => n === 'don-vi-kd'), 'a unit with no one gets no channel')
  const added = f.calls.filter(([m, p]) => m === 'POST' && p === '/channels/CH-don-vi-mkt/members').map(([, , b]) => (b as { user_id: string }).user_id)
  assert.deepEqual(added.sort(), ['A1', 'H1'])
  const removed = f.calls.filter(([m, p]) => m === 'DELETE' && p.startsWith('/channels/CH-don-vi-mkt/')).map(([, p]) => p.split('/').pop())
  assert.deepEqual(removed, ['LEFT'])
})

test('sync keeps the role channels when the units cannot be read', async () => {
  const f = fakes()
  const warned: string[] = []
  const gw = async <T = unknown>(svc: string, path: string, opts?: GwOptions): Promise<T> => {
    if (path.startsWith('/data/vai_tro')) return [{ ma: 'ctsv', ten: 'Cán bộ CTSV', phong_ban: 'Phòng CTSV' }] as T
    if (path.startsWith('/data/ns_')) throw new Error('403')
    return f.gw<T>(svc, path, opts)
  }
  await createNotifier({ mm: f.mm, gw, bffToken: async () => 'svc', idp: async <T = unknown>() => ({ status: 200, body: [] as T }), url, log: { warn: (_o, m) => warned.push(m) } }).sync()
  assert.ok(f.calls.some(([m, p, b]) => m === 'POST' && p === '/channels' && (b as { name: string }).name === 'ctsv'))
  assert.deepEqual(warned, ['unit channels not synced'])
})

test('messagesFor: the roles of one unit share its room, one post per room, the people who may take it mentioned', () => {
  const rooms = new Map([['ke-toan', 'don-vi-ktoan'], ['tp-ktoan', 'don-vi-ktoan'], ['ban-giam-doc', 'don-vi-bgd']])
  const mentions = new Map([['ke-toan', ['ketoan']], ['tp-ktoan', ['ketoan', 'ktt']], ['ban-giam-doc', ['giamdoc']]])
  const task = { id: 't1', name: 'Kế toán duyệt', processInstanceId: 'p1', groups: ['ke-toan', 'tp-ktoan', 'ban-giam-doc', 'khac'], variables: vars({ title: 'Mua máy' }) }
  const rows = messagesFor({ url, rooms, mentions, tasks: [task], late: [{ ...task, id: 't2' }] })
  assert.deepEqual(rows.map((r) => r.key), ['task:t1:ch:don-vi-ktoan', 'task:t1:ch:don-vi-bgd', 'task:t1:ch:khac', 'late:t2:ch:don-vi-ktoan', 'late:t2:ch:don-vi-bgd', 'late:t2:ch:khac'])
  assert.match(rows[0].message, /^@ketoan @ktt Việc mới: \*\*Mua máy\*\*/)
  assert.match(rows[1].message, /^@giamdoc Việc mới/)
  assert.match(rows[2].message, /^Việc mới/, 'a role nobody holds mentions no one')
  assert.match(rows[3].message, /^@ketoan @ktt Chờ quá 3 ngày/)
  // A thread opened in a role's own room before it moved into its unit's room gets no "Kết quả" out of context.
  const ended = messagesFor({ url, rooms, threads: new Map([['p1', ['tp-ktoan', 'don-vi-ktoan']]]), ended: [{ id: 'p1', endActivityId: 'end-approved', variables: vars({ title: 'x' }) }] })
  assert.deepEqual(ended.map((r) => r.target), ['ch:don-vi-ktoan'])
  const cancelled = messagesFor({ url, rooms, threads: new Map([['p1', ['don-vi-ktoan']]]), ended: [{ id: 'p1', endActivityId: null, variables: [] }] })
  assert.deepEqual(cancelled.map((r) => r.message), ['Kết quả: Đã hủy.'])
})

test('sync: a role whose department is a unit has no room of its own; its old room is archived once and its holders join the unit room', async () => {
  const f = fakes()
  const ids: Record<string, string> = { 'tp.mkt': 'H1', 'ke.mkt': 'K1', uadmin: 'A1' }
  const mm = async <T = unknown>(method: string, path: string, body?: unknown): Promise<T | null> => {
    if (path === '/users/usernames') return (body as string[]).filter((u) => ids[u]).map((u) => ({ id: ids[u] })) as T
    if (path === '/teams/TEAM/channels/name/tp-mkt') return { id: 'CH-tp-mkt', display_name: 'Phòng Marketing · Trưởng phòng Marketing', delete_at: 0 } as T
    if (path.startsWith('/channels/CH-don-vi-mkt/members?')) return [{ user_id: 'BOT' }] as T
    return f.mm<T>(method, path, body)
  }
  const gw = async <T = unknown>(svc: string, path: string, opts?: GwOptions): Promise<T> => {
    if (path.startsWith('/data/vai_tro')) return [{ ma: 'tp-mkt', ten: 'Trưởng phòng Marketing', phong_ban: 'Phòng Marketing' }, { ma: 'ke-mkt', ten: 'Kế toán MKT', phong_ban: 'Phòng Marketing' }] as T
    if (path.startsWith('/data/ns_don_vi')) return [{ ma_dv: 'mkt', ten: 'Phòng Marketing', nhom_truong: 'tp-mkt' }] as T
    if (path.startsWith('/data/ns_can_bo')) return [] as T
    return f.gw<T>(svc, path, opts)
  }
  const holders: Record<string, string[]> = { 'tp-mkt': ['tp.mkt'], 'ke-mkt': ['ke.mkt'], admin: ['admin'] }
  const idp = async <T = unknown>(path: string) => {
    const role = path.split('/')[2]
    return role in holders ? { status: 200, body: holders[role].map((username) => ({ username })) as T } : { status: 404, body: null as T }
  }
  const n = createNotifier({ mm, gw, bffToken: async () => 'svc', idp, url, log: { warn() {} } })
  await n.sync()
  await n.sync()
  assert.deepEqual(f.calls.filter(([m]) => m === 'DELETE').map(([, p]) => p), ['/channels/CH-tp-mkt'], 'archived once')
  assert.deepEqual(f.calls.filter(([m, p]) => m === 'POST' && p === '/channels').map(([, , b]) => (b as { name: string }).name), ['don-vi-mkt'])
  const added = f.calls.filter(([m, p]) => m === 'POST' && p === '/channels/CH-don-vi-mkt/members').map(([, , b]) => (b as { user_id: string }).user_id)
  assert.deepEqual([...new Set(added)].sort(), ['A1', 'H1', 'K1'])
  // A row written for the role before the change is posted in the unit room.
  assert.equal(await n.deliver({ target: 'ch:tp-mkt', message: 'x', case_id: null }), 'sent')
  assert.ok(f.calls.some(([m, p, b]) => m === 'POST' && p === '/posts' && (b as { channel_id: string }).channel_id === 'CH-don-vi-mkt'))
})

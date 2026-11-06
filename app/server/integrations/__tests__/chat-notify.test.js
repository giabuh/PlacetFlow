// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { channelName, createNotifier, messagesFor, plain, retryDelay, startChatNotifier } from '../chat-notify.js'

const url = 'http://dx'
const vars = (o) => Object.entries(o).map(([name, value]) => ({ name, value }))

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
    { id: 'p5', endActivityId: 'end-approved', variables: vars({ title: 'Đơn', initiator: 'sv1' }) },
    { id: 'p6', endActivityId: 'end-rejected', variables: vars({ title: 'Đơn 2', initiator: 'sv2', comment: 'Thiếu @all giấy' }) },
  ] })
  assert.deepEqual(rows.map((r) => r.key), ['end:p5:dm:sv1', 'end:p5:ch:ctsv', 'end:p6:dm:sv2'])
  assert.equal(rows[0].message, 'Hồ sơ **Đơn** đã được duyệt. [Xem hồ sơ](http://dx/#/de-nghi/p5)')
  assert.equal(rows[1].message, 'Kết quả: Đã duyệt.')
  assert.equal(rows[2].message, 'Hồ sơ **Đơn 2** bị từ chối. Lý do: Thiếu @​all giấy [Xem hồ sơ](http://dx/#/de-nghi/p6)')
})

test('messagesFor: any approved end counts as approved, any rejected end as rejected', () => {
  const rows = messagesFor({ url, threads: new Map(), ended: [
    { id: 'p7', endActivityId: 'end-approved-2', variables: vars({ title: 'Đơn 3', initiator: 'sv3' }) },
    { id: 'p8', endActivityId: 'end-rejected-2', variables: vars({ title: 'Đơn 4', initiator: 'sv4' }) },
  ] })
  assert.match(rows[0].message, /đã được duyệt/)
  assert.match(rows[1].message, /bị từ chối/)
})

// A fake Mattermost and gateway that record what the notifier does.
function fakes({ users = { u2280600001: 'U1' }, failPosts = false } = {}) {
  const calls = []
  const db = { chat_outbox: [], chat_threads: [] }
  let n = 0
  const mm = async (method, path, body) => {
    calls.push([method, path, body])
    if (path === '/users/me') return { id: 'BOT' }
    if (path.startsWith('/users/username/')) { const id = users[decodeURIComponent(path.split('/').pop())]; return id ? { id } : null }
    if (path === '/teams/name/dxos') return { id: 'TEAM' }
    if (path.includes('/channels/name/')) return null
    if (method === 'POST' && path === '/channels') return { id: `CH-${body.name}` }
    if (path === '/channels/direct') return { id: `DM-${body[1]}` }
    if (path === '/posts') { if (failPosts) throw new Error('Mattermost POST /posts -> 503'); return { id: `post${++n}` } }
    return null
  }
  const gw = async (_svc, path, opts = {}) => {
    const [, table, query = ''] = path.match(/^\/data\/(\w+)\??(.*)$/) ?? []
    if (path.startsWith('/data/cau_hinh')) return []
    if (table && opts.method === 'POST') { db[table].push(...[opts.body].flat()); return null }
    if (table && opts.method === 'PATCH') {
      const key = decodeURIComponent(query.replace('key=eq.', ''))
      Object.assign(db.chat_outbox.find((r) => r.key === key), opts.body)
      return null
    }
    if (table === 'chat_outbox' && query.startsWith('status=eq.pending')) return db.chat_outbox.filter((r) => (r.status ?? 'pending') === 'pending').map((r) => ({ attempts: 0, ...r }))
    if (table === 'chat_threads') {
      const p = new URLSearchParams(query)
      return db.chat_threads.filter((r) => `eq.${r.case_id}` === p.get('case_id') && `eq.${r.channel}` === p.get('channel'))
    }
    return []
  }
  return { calls, db, mm, gw }
}

test('deliver: a channel post opens a thread the next post replies in; a person without a chat account is skipped', async () => {
  const f = fakes()
  const n = createNotifier({ mm: f.mm, gw: f.gw, bffToken: async () => 'svc', idp: async () => ({ status: 200, body: [] }), url, log: { warn() {} } })
  assert.equal(await n.deliver({ target: 'ch:ctsv', case_id: 'p1', message: 'một' }), 'sent')
  assert.deepEqual(f.db.chat_threads, [{ case_id: 'p1', channel: 'ctsv', post_id: 'post1' }])
  await n.deliver({ target: 'ch:ctsv', case_id: 'p1', message: 'hai' })
  const posts = f.calls.filter(([, p]) => p === '/posts').map(([, , b]) => b)
  assert.deepEqual(posts.map((b) => [b.channel_id, b.root_id]), [['CH-ctsv', undefined], ['CH-ctsv', 'post1']])
  const channel = f.calls.find(([m, p]) => m === 'POST' && p === '/channels')[2]
  assert.equal(channel.type, 'P')

  assert.equal(await n.deliver({ target: 'dm:2280600001', message: 'kết quả' }), 'sent')
  assert.deepEqual(f.calls.find(([, p]) => p === '/channels/direct')[2], ['BOT', 'U1'])
  assert.equal(await n.deliver({ target: 'dm:chua.vao.chat', message: 'x' }), 'skipped')
})

test('flush retries a failed send later and gives up after eight attempts', async () => {
  const f = fakes({ failPosts: true })
  let clock = Date.parse('2026-11-05T08:00:00Z')
  const n = createNotifier({ mm: f.mm, gw: f.gw, bffToken: async () => 'svc', idp: async () => ({ status: 200, body: [] }), url, now: () => clock, log: { warn() {} } })
  f.db.chat_outbox.push({ key: 'k1', target: 'ch:ctsv', case_id: 'p1', message: 'm', attempts: 0 })
  await n.flush()
  assert.equal(f.db.chat_outbox[0].attempts, 1)
  assert.equal(f.db.chat_outbox[0].next_try, '2026-11-05T08:00:10.000Z')
  assert.match(f.db.chat_outbox[0].last_error, /503/)
  f.db.chat_outbox[0].attempts = 7
  await n.flush()
  assert.equal(f.db.chat_outbox[0].status, 'failed')
})

test('the notifier stays off without a bot token', () => {
  assert.equal(startChatNotifier({ env: {} }), null)
})

test('sync puts role holders and the full administrator in the role channel, and takes others out', async () => {
  const f = fakes()
  const ids = { 'canbo.ctsv': 'C1', uadmin: 'A1' }
  const mm = async (method, path, body) => {
    if (path === '/users/usernames') return body.filter((u) => ids[u]).map((u) => ({ id: ids[u] }))
    if (path.startsWith('/channels/CH-ctsv/members?')) return [{ user_id: 'BOT' }, { user_id: 'OLD' }]
    return f.mm(method, path, body)
  }
  const gw = async (svc, path, opts) => (path.startsWith('/data/vai_tro') ? [{ ma: 'ctsv', ten: 'Cán bộ CTSV', phong_ban: 'Phòng CTSV' }] : f.gw(svc, path, opts))
  const holders = { ctsv: ['canbo.ctsv'], admin: ['admin'] }
  const idp = async (path) => {
    const role = path.split('/')[2]
    return role in holders ? { status: 200, body: holders[role].map((username) => ({ username })) } : { status: 404, body: null }
  }
  await createNotifier({ mm, gw, bffToken: async () => 'svc', idp, url, log: { warn() {} } }).sync()
  const added = f.calls.filter(([m, p]) => m === 'POST' && p === '/channels/CH-ctsv/members').map(([, , b]) => b.user_id)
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

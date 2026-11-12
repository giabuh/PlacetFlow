// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTroLyChat, COMMAND_URL } from '../chat.js'
import { HttpError } from '../../errors.js'
import { DA_NHAN_RIENG, CHUA_LIEN_KET, DANG_TRA_CUU, LOI } from '../tra-loi-chat.js'

const USER = { username: 'nv.mkt', roles: ['nhan-vien'], token: 't' }
const posted = (post, extra = {}) => ({ channel_type: 'O', channel_name: 'tp-mkt', post: JSON.stringify({ id: 'p1', user_id: 'u1', channel_id: 'c1', message: '@dxos chi bao nhiêu?', ...post }), ...extra })
const tick = () => new Promise((r) => setImmediate(r))

function harness({ out, err, linked = true, commands = [] } = {}) {
  const calls = []
  const logged = []
  const asked = []
  const mm = async (method, path, body) => {
    calls.push([method, path, body])
    if (path === '/users/me') return { id: 'bot' }
    if (path === '/channels/direct') return { id: 'dm1' }
    if (path === '/teams/name/dxos') return { id: 'team1' }
    if (path.startsWith('/commands?')) return commands
    if (method === 'POST' && path === '/commands') return { ...body, id: `cmd-${body.trigger}`, token: `tok-${body.trigger}` }
    if (method === 'PUT' && path.startsWith('/commands/')) return { ...body, token: body.token }
    return {}
  }
  const troLy = { hoi: async (a) => { asked.push(a); if (err) throw err; return out ?? { answer: { text: 'Đã chi 5 đ.' }, citations: [], rieng: true } } }
  const danhTinh = { nguoi: async (id) => (linked && id === 'u1' ? USER : null), ten: () => 'khach' }
  const bot = createTroLyChat({ mm, troLy, danhTinh, nhatKy: { ghi: (r) => logged.push(r) }, log: { warn() {} } })
  const postsTo = (ch) => calls.filter((c) => c[0] === 'POST' && c[1] === '/posts' && c[2].channel_id === ch).map((c) => c[2])
  const reactions = () => calls.filter((c) => c[1].includes('reaction')).map((c) => [c[0], c[2]?.emoji_name ?? c[1].split('/').pop()])
  return { bot, calls, logged, asked, postsTo, reactions }
}

test('a direct message is answered in the direct message, with ⏳ then ✅', async () => {
  const h = harness()
  await h.bot.onPosted(posted({ channel_id: 'dm9', message: 'chi bao nhiêu?' }, { channel_type: 'D', channel_name: 'bot__u1' }))
  assert.deepEqual(h.asked.map((a) => [a.user, a.text, a.kenh]), [[USER, 'chi bao nhiêu?', 'rieng']])
  assert.deepEqual(h.postsTo('dm9').map((p) => p.message), ['Đã chi 5 đ.'])
  assert.deepEqual(h.reactions(), [['POST', 'hourglass_flowing_sand'], ['DELETE', 'hourglass_flowing_sand'], ['POST', 'white_check_mark']])
})

test('in a channel, a private answer goes by direct message and the thread gets a note', async () => {
  const h = harness()
  await h.bot.onPosted(posted({}))
  assert.equal(h.asked[0].kenh, 'kenh')
  assert.equal(h.asked[0].kenhTen, 'tp-mkt')
  assert.deepEqual(h.postsTo('dm1').map((p) => p.message), ['Đã chi 5 đ.'])
  assert.deepEqual(h.postsTo('c1').map((p) => [p.root_id, p.message]), [['p1', DA_NHAN_RIENG]])
})

test('in a channel, an answer with nothing private goes in the thread of the question', async () => {
  const h = harness({ out: { answer: { text: 'Danh sách lệnh' }, citations: [], rieng: false } })
  await h.bot.onPosted(posted({ id: 'p2', root_id: 'r0', message: '@dxos /tro-giup' }))
  assert.deepEqual(h.postsTo('c1').map((p) => [p.root_id, p.message]), [['r0', 'Danh sách lệnh']])
  assert.deepEqual(h.postsTo('dm1'), [])
})

test('the bot answers to its new name and to its old one', async () => {
  for (const message of ['@placetflow /tro-giup', '@dxos /tro-giup']) {
    const h = harness({ out: { answer: { text: 'Danh sách lệnh' }, citations: [], rieng: false } })
    await h.bot.onPosted(posted({ id: 'p2', root_id: 'r0', message }))
    assert.deepEqual(h.postsTo('c1').map((p) => p.message), ['Danh sách lệnh'], message)
  }
})

test('posts that are not for the bot are left alone', async () => {
  const h = harness()
  await h.bot.onPosted(posted({ message: 'chào cả phòng' }))
  await h.bot.onPosted(posted({ message: 'gửi @dxosx' }))
  await h.bot.onPosted(posted({ message: 'gửi @placetflowx' }))
  await h.bot.onPosted(posted({ user_id: 'bot' }, { channel_type: 'D' }))
  await h.bot.onPosted(posted({ type: 'system_join_channel' }))
  await h.bot.onPosted({ channel_type: 'O', post: 'not json' })
  assert.equal(h.asked.length, 0)
})

test('the same post is answered once', async () => {
  const h = harness()
  await Promise.all([h.bot.onPosted(posted({})), h.bot.onPosted(posted({}))])
  assert.equal(h.asked.length, 1)
})

test('a chat account that is not a company account gets told, logged, ⚠️', async () => {
  const h = harness({ linked: false })
  await h.bot.onPosted(posted({}))
  assert.equal(h.asked.length, 0)
  assert.deepEqual(h.postsTo('c1').map((p) => p.message), [CHUA_LIEN_KET])
  assert.deepEqual(h.logged.map((r) => [r.username, r.kenh, r.ket_qua]), [['khach', 'kenh', 'chua-lien-ket']])
  assert.deepEqual(h.reactions().at(-1), ['POST', 'warning'])
})

test('a refusal is told privately when asked in a channel; an unexpected error says only that it failed', async () => {
  const fast = harness({ err: new HttpError(429, 'Bạn hỏi hơi nhanh, thử lại sau 20 giây.') })
  await fast.bot.onPosted(posted({}))
  assert.deepEqual(fast.postsTo('dm1').map((p) => p.message), ['Bạn hỏi hơi nhanh, thử lại sau 20 giây.'])
  assert.deepEqual(fast.postsTo('c1'), [])
  const boom = harness({ err: new Error('secret detail') })
  await boom.bot.onPosted(posted({ channel_id: 'dm9' }, { channel_type: 'D' }))
  assert.deepEqual(boom.postsTo('dm9').map((p) => p.message), [LOI])
  assert.deepEqual(boom.reactions().at(-1), ['POST', 'warning'])
})

test('commands are registered from the command list, kept up to date, and their tokens remembered', async () => {
  const h = harness({ commands: [{ id: 'old', trigger: 'tro-giup', url: 'http://elsewhere', token: 'tok-old', auto_complete_desc: 'cũ' }] })
  await h.bot.dangKyLenh()
  const created = h.calls.filter((c) => c[0] === 'POST' && c[1] === '/commands').map((c) => c[2])
  assert.deepEqual(created.map((c) => [c.trigger, c.url, c.method, c.auto_complete, c.team_id]), [['hoi', COMMAND_URL, 'P', true, 'team1']])
  assert.equal(created[0].auto_complete_hint, '[câu hỏi]')
  const updated = h.calls.filter((c) => c[0] === 'PUT').map((c) => [c[1], c[2].url])
  assert.deepEqual(updated, [['/commands/old', COMMAND_URL]])
  assert.equal((await h.bot.lenh({ token: 'nope', user_id: 'u1', command: '/tro-giup' })).status, 401)
  assert.notEqual((await h.bot.lenh({ token: 'tok-hoi', user_id: 'u1', channel_id: 'c1', command: '/tro-giup', text: '' })).status, 401)
  assert.notEqual((await h.bot.lenh({ token: 'tok-old', user_id: 'u1', channel_id: 'c1', command: '/tro-giup', text: '' })).status, 401)
})

test('a rule command answers at once and only to the person who typed it', async () => {
  const h = harness({ out: { answer: { text: 'Danh sách lệnh' }, citations: [], rieng: false } })
  await h.bot.dangKyLenh()
  const res = await h.bot.lenh({ token: 'tok-hoi', user_id: 'u1', channel_id: 'c1', channel_name: 'tp-mkt', command: '/tro-giup', text: '' })
  assert.deepEqual(res, { body: { response_type: 'ephemeral', text: 'Danh sách lệnh' } })
  assert.deepEqual(h.asked.map((a) => [a.text, a.kenh, a.kenhTen]), [['/tro-giup', 'lenh', 'tp-mkt']])
})

test('an AI command answers "looking it up" at once, then privately when done', async () => {
  const h = harness()
  await h.bot.dangKyLenh()
  const res = await h.bot.lenh({ token: 'tok-hoi', user_id: 'u1', channel_id: 'c1', command: '/hoi', text: 'chi bao nhiêu?' })
  assert.deepEqual(res, { body: { response_type: 'ephemeral', text: DANG_TRA_CUU } })
  await tick(); await tick()
  assert.deepEqual(h.asked.map((a) => a.text), ['/hoi chi bao nhiêu?'])
  const eph = h.calls.filter((c) => c[1] === '/posts/ephemeral').map((c) => c[2])
  assert.deepEqual(eph, [{ user_id: 'u1', post: { channel_id: 'c1', message: 'Đã chi 5 đ.' } }])
})

test('a command from a chat account that is not a company account', async () => {
  const h = harness({ linked: false })
  await h.bot.dangKyLenh()
  const res = await h.bot.lenh({ token: 'tok-hoi', user_id: 'u7', channel_id: 'c1', command: '/hoi', text: 'x y z' })
  assert.deepEqual(res, { body: { response_type: 'ephemeral', text: CHUA_LIEN_KET } })
  assert.equal(h.logged[0].ket_qua, 'chua-lien-ket')
})

test('the socket signs in with the bot token and hands posted events over', async () => {
  const sockets = []
  class FakeSocket { constructor(url) { this.url = url; this.sent = []; sockets.push(this) } send(m) { this.sent.push(JSON.parse(m)) } }
  const h = harness()
  h.bot.connect({ wsUrl: 'ws://mm/api/v4/websocket', token: 'bot-token', WebSocketImpl: FakeSocket, setTimer: () => {} })
  const s = sockets[0]
  s.onopen()
  assert.deepEqual(s.sent, [{ seq: 1, action: 'authentication_challenge', data: { token: 'bot-token' } }])
  s.onmessage({ data: JSON.stringify({ event: 'posted', data: posted({ channel_id: 'dm9' }, { channel_type: 'D' }) }) })
  await tick(); await tick(); await tick()
  assert.equal(h.asked.length, 1)
})

test('commands the app no longer serves are removed; commands of other integrations are kept', async () => {
  const h = harness({ commands: [{ id: 'x1', trigger: 'ngan-sach', url: 'http://app:8000/chat-bot/webhook' },
    { id: 'x2', trigger: 'jira', url: 'https://jira.example/hook' }] })
  await h.bot.dangKyLenh()
  assert.deepEqual(h.calls.filter((c) => c[0] === 'DELETE').map((c) => c[1]), ['/commands/x1'])
})

test('a command whose writer cannot be looked up says only that it failed', async () => {
  const h = harness()
  h.bot = createTroLyChat({ mm: async (m, p, b) => (p.startsWith('/commands?') ? [] : p === '/teams/name/dxos' ? { id: 't' } : { ...b, token: 'tk' }),
    troLy: { hoi: async () => ({}) }, danhTinh: { nguoi: async () => { throw new Error('keycloak down') }, ten: () => '' }, nhatKy: { ghi() {} }, log: { warn() {} } })
  await h.bot.dangKyLenh()
  assert.deepEqual(await h.bot.lenh({ token: 'tk', user_id: 'u1', command: '/hoi', text: 'x y z' }), { body: { response_type: 'ephemeral', text: LOI } })
})

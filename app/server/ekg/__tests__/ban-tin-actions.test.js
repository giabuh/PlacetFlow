// SPDX-License-Identifier: Apache-2.0
// The bulletin's buttons through the real app with a fake gateway and identity provider: the cards in the answer, a checked
// item gone, "Nhắc" to the reviewers once a day, "Giao tạm" for the leaders only and only to a suggested person, "Đã kiểm tra"
// for a leaders-only item with a reason.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.js'
import { HttpError } from '../../errors.js'

const UNITS = [{ ma_dv: 'kho', ten: 'Phòng Kho vận', nhom_truong: 'tp-kho' }, { ma_dv: 'kt', ten: 'Phòng Kế toán', nhom_truong: 'tp-kt' }]
const READ = {
  contacts: [{ vendor: { key: 'Vendor:mst:1', label: 'Garage' }, via: 'phone', tail: '103', record: 'Record:ns:a', person: null }],
  conflicts: [], budgets: [], assets: [],
  state: { version: 3, syncedAt: '2026-11-06T13:00:00Z', error: null },
}
const OLD = new Date(Date.now() - 4 * 24 * 3_600_000).toISOString()
const TASK = { id: 't1', name: 'Trưởng kho duyệt', taskDefinitionKey: 'b1', processDefinitionId: 'mua-sam:2:x', processInstanceId: 'p1', createTime: OLD,
  assignee: null, variables: [{ name: 'title', value: 'Mua pallet' }] }
const STAFF = [{ ma_cb: 'tp.kho', ho_ten: 'Lan', don_vi: 'kho' }, { ma_cb: 'nv.kho2', ho_ten: 'Minh', don_vi: 'kho' },
  { ma_cb: 'giamdoc', ho_ten: 'Khang', don_vi: 'bgd' }, { ma_cb: 'pgd', ho_ten: 'Hà', don_vi: 'bgd' }, { ma_cb: 'nv.kt', ho_ten: 'Tú', don_vi: 'kt' }]
const HOLDERS = { 'tp-kho': ['tp.kho'], 'ban-giam-doc': ['giamdoc', 'pgd'] }
const OVERDUE = 'overdue:mua-sam:b1'
const CONTACT = 'sharedContact:Vendor:mst:1:Record:ns:a'

async function harness(t, user, { checked = [], chat = true, task = TASK } = {}) {
  const asked = []
  const gw = async (_token, path, opts = {}) => {
    asked.push({ path, method: opts.method ?? 'GET', body: opts.body, prefer: opts.prefer })
    if (path === '/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv') return UNITS
    if (path === '/data/rpc/ekg_ban_tin') return READ
    if (path === '/data/ban_tin_da_xem?select=key') return checked.map((key) => ({ key }))
    if (path.startsWith('/data/nguon_ngoai?kieu=eq.tep') || path.startsWith('/data/ekg_nguon?view=like.ngoai_')) return []
    if (path.startsWith('/data/phieu_du_lieu?')) return []
    if (path === '/workflow/query/tasks') return { data: [task] }
    if (path.startsWith('/workflow/repository/process-definitions?')) return { data: [{ id: 'mua-sam:2:x', key: 'mua-sam', name: 'Mua sắm' }] }
    if (path === '/workflow/runtime/tasks/t1/identitylinks') return opts.method === 'POST' ? {} : [{ type: 'candidate', group: 'tp-kho' }]
    if (path === '/data/ns_can_bo?select=ma_cb,ho_ten,don_vi') return STAFF
    if (path === '/data/chat_outbox') return opts.body
    if (path === '/data/giao_tam' || path === '/data/ban_tin_da_xem') return null
    if (path.startsWith('/data/cau_hinh?')) return []
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const idp = async (path) => {
    const role = decodeURIComponent(path.match(/^\/roles\/([^/]+)\/users/)?.[1] ?? '')
    return HOLDERS[role] ? { status: 200, body: HOLDERS[role].map((username) => ({ username })) } : { status: 404, body: null }
  }
  const app = await buildApp({ logger: false, gw, idp, bffToken: async () => 'service',
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async (header) => { if (!header) throw new HttpError(401, 'Chưa đăng nhập'); return user },
    narrateBulletin: async () => ({ text: 'tóm tắt', by: 'template' }) })
  if (chat) app.chat = {}
  t.after(() => app.close())
  const send = (method, url, payload) => app.inject({ method, url, payload, headers: { authorization: 'Bearer test' } })
  return { asked, send }
}
const LEADER = { username: 'giamdoc', name: 'Khang', roles: ['ban-giam-doc'], token: 'u' }
const HEAD = { username: 'tp.kt', name: 'Tú', roles: ['tp-kt', 'tp-kho'], token: 'u' }

test('the bulletin answers with cards, and an item marked as checked is gone', async (t) => {
  const { send } = await harness(t, LEADER, { checked: [CONTACT] })
  const body = (await send('GET', '/api/ban-tin')).json()
  assert.deepEqual(body.items.map((i) => i.key), [OVERDUE])
  assert.deepEqual(body.the.map((c) => [c.key, c.so, c.nut.map((n) => n.ma)]), [[OVERDUE, 1, ['nhac', 'giao-tam', 'xem']]])
})

test('Nhắc: one direct message per reviewer of the step, never the presser, once a day', async (t) => {
  const { asked, send } = await harness(t, HEAD)
  const res = await send('POST', '/api/ban-tin/nhac', { key: OVERDUE })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), { daGui: 1 })
  const write = asked.find((a) => a.path === '/data/chat_outbox')
  assert.match(write.prefer, /resolution=ignore-duplicates/)
  assert.deepEqual(write.body.map((r) => r.target), ['dm:tp.kho'])
  assert.match(write.body[0].key, /^nhac:overdue:mua-sam:b1:tp\.kho:\d{4}-\d{2}-\d{2}$/)
  assert.match(write.body[0].message, /Tú nhắc: 1 hồ sơ "Mua sắm" chờ anh\/chị ở bước "Trưởng kho duyệt"/)
  assert.equal((await send('POST', '/api/ban-tin/nhac', { key: 'overdue:khac:x' })).statusCode, 404)
})

test('Nhắc: a definition id Flowable left without its key is queried by id, never by a null key', async (t) => {
  const uuid = '90981fba-e6df-11f1-8d32-46f659fe38c2'
  const { asked, send } = await harness(t, HEAD, { task: { ...TASK, processDefinitionId: uuid } })
  const res = await send('POST', '/api/ban-tin/nhac', { key: `overdue:${uuid}:b1` })
  assert.equal(res.statusCode, 200, res.body)
  const body = asked.filter((a) => a.path === '/workflow/query/tasks').at(-1).body
  assert.equal(body.processDefinitionId, uuid)
  assert.equal('processDefinitionKey' in body, false)
})

test('Nhắc needs the chat', async (t) => {
  const { send } = await harness(t, HEAD, { chat: false })
  assert.equal((await send('POST', '/api/ban-tin/nhac', { key: OVERDUE })).statusCode, 409)
})

test('Giao tạm: leaders only; suggests the unit and the leaders, never the group holders or the presser', async (t) => {
  const head = await harness(t, HEAD)
  assert.equal((await head.send('GET', `/api/ban-tin/giao-tam?key=${encodeURIComponent(OVERDUE)}`)).statusCode, 403)
  const { send } = await harness(t, LEADER)
  const res = await send('GET', `/api/ban-tin/giao-tam?key=${encodeURIComponent(OVERDUE)}`)
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(body.viec.map((v) => [v.id, v.tieuDe, v.soNgay]), [['t1', 'Mua pallet', 4]])
  assert.deepEqual(body.goiY, [{ username: 'nv.kho2', ten: 'Minh', ly: 'Cùng Phòng Kho vận' }, { username: 'pgd', ten: 'Hà', ly: 'Ban Giám đốc' }])
})

test('Giao tạm: a reason and a suggested person, then the link, the log and a message', async (t) => {
  const { asked, send } = await harness(t, LEADER)
  const post = (body) => send('POST', '/api/ban-tin/giao-tam', { key: OVERDUE, viec: ['t1'], username: 'nv.kho2', lyDo: 'Chị Lan nghỉ phép', ...body })
  assert.equal((await post({ lyDo: 'x' })).statusCode, 422)
  assert.equal((await post({ username: 'nv.kt' })).statusCode, 422)
  assert.equal((await post({ viec: ['t9'] })).statusCode, 422)
  assert.equal(asked.some((a) => a.method === 'POST' && a.path.endsWith('/identitylinks')), false)
  const res = await post({})
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), { daGiao: 1 })
  assert.deepEqual(asked.find((a) => a.method === 'POST' && a.path === '/workflow/runtime/tasks/t1/identitylinks').body, { user: 'nv.kho2', type: 'candidate' })
  assert.deepEqual(asked.find((a) => a.path === '/data/giao_tam').body,
    [{ task_id: 't1', process_instance_id: 'p1', nguoi_giao: 'giamdoc', nguoi_nhan: 'nv.kho2', ly_do: 'Chị Lan nghỉ phép' }])
  const dm = asked.find((a) => a.path === '/data/chat_outbox').body
  assert.equal(dm[0].target, 'dm:nv.kho2')
  assert.match(dm[0].message, /Khang giao tạm cho anh\/chị 1 hồ sơ "Mua sắm".*Lý do: Chị Lan nghỉ phép/)
})

test('Đã kiểm tra: leaders only, a leaders-only item, a reason', async (t) => {
  const head = await harness(t, HEAD)
  assert.equal((await head.send('POST', '/api/ban-tin/da-kiem-tra', { key: CONTACT, lyDo: 'Đã gọi xác minh' })).statusCode, 403)
  const { asked, send } = await harness(t, LEADER)
  assert.equal((await send('POST', '/api/ban-tin/da-kiem-tra', { key: OVERDUE, lyDo: 'Đã gọi xác minh' })).statusCode, 422)
  assert.equal((await send('POST', '/api/ban-tin/da-kiem-tra', { key: CONTACT, lyDo: '' })).statusCode, 422)
  const res = await send('POST', '/api/ban-tin/da-kiem-tra', { key: CONTACT, lyDo: 'Đã gọi xác minh' })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(asked.find((a) => a.path === '/data/ban_tin_da_xem' && a.method === 'POST').body, { key: CONTACT, nguoi: 'giamdoc', ly_do: 'Đã gọi xác minh' })
})

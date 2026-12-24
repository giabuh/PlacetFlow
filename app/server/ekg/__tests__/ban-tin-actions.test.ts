// SPDX-License-Identifier: Apache-2.0
// The bulletin's buttons through the real app with a fake gateway and identity provider: the cards in the answer, a checked
// item gone, "Nhắc" to the reviewers once a day, "Giao tạm" for the leaders only and only to a suggested person, "Đã kiểm tra"
// for a leaders-only item with a reason.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import { nhacMessage } from '../ban-tin-routes.ts'
import type { BanTinGiaoTamListResponse, BanTinNhacResponse, BanTinResponse } from '../types.ts'

type MockUser = { username: string; name?: string; roles: string[]; token: string }
type OutboxRow = { key: string; target: string; message: string; viec?: string[]; nguoi_nhac?: string; status?: string }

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
const HOLDERS: Record<string, string[]> = { 'tp-kho': ['tp.kho'], 'ban-giam-doc': ['giamdoc', 'pgd'] }
const OVERDUE = 'overdue:mua-sam:b1'
const CONTACT = 'sharedContact:Vendor:mst:1:Record:ns:a'

type Checked = { key: string; at: string; nguoi: string; ly_do: string }
type HarnessOpts = {
  checked?: Array<string | Checked>
  brokenLinks?: boolean
  chat?: boolean
  task?: typeof TASK
  tasks?: Array<typeof TASK> | null
  linksByTask?: Record<string, Array<{ type: string; group?: string; user?: string }>> | null
  holders?: Record<string, string[]>
  staff?: Array<(typeof STAFF)[number] & { chuc_vu?: string }>
  outboxKeys?: Set<string>
  handed?: Array<{ task_id: string; nguoi_nhan: string; at: string }>
  locked?: string[]
}

async function harness(t: TestContext, user: MockUser, { checked = [], brokenLinks = false, chat = true, task = TASK, tasks = null, linksByTask = null, holders = HOLDERS, staff = STAFF, outboxKeys = new Set<string>(), handed = [], locked = [] }: HarnessOpts = {}) {
  const asked: Array<{ path: string; method: string; body: unknown; prefer?: string }> = []
  const taskList = tasks ?? [task]
  const gw = async (_token: string, path: string, opts: GwOptions = {}) => {
    asked.push({ path, method: opts.method ?? 'GET', body: opts.body, prefer: opts.prefer })
    if (path === '/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv') return UNITS
    if (path === '/data/rpc/ekg_ban_tin') return READ
    if (path === '/data/ban_tin_da_xem?select=key,at,nguoi,ly_do') return checked.map((c) => (typeof c === 'string' ? { key: c, at: '2026-01-01T00:00:00Z', nguoi: 'pgd', ly_do: 'xong' } : c))
    if (path.startsWith('/data/ban_tin_da_xem?key=eq.') && opts.method === 'DELETE') {
      const [key, nguoi] = ['key', 'nguoi'].map((k) => new URLSearchParams(path.split('?')[1]).get(k)!.slice('eq.'.length))
      return checked.filter((c) => typeof c !== 'string' && c.key === key && c.nguoi === nguoi)
    }
    if (path.startsWith('/data/chat_outbox?select=key&key=in.')) return [...outboxKeys].filter((k) => decodeURIComponent(path).includes(`"${k}"`)).map((key) => ({ key }))
    if (path.startsWith('/data/nguon_ngoai?kieu=eq.tep') || path.startsWith('/data/ekg_nguon?view=like.ngoai_')) return []
    if (path.startsWith('/data/phieu_du_lieu?')) return []
    if (path === '/workflow/query/tasks') {
      const body = opts.body as { candidateUser?: string; candidateGroupIn?: string[] }
      const linksOf = (t: typeof TASK) => linksByTask?.[t.id] ?? [{ type: 'candidate', group: 'tp-kho' }] as Array<{ type: string; group?: string; user?: string }>
      if (body.candidateUser) return { data: taskList.filter((t) => linksOf(t).some((l) => l.user === body.candidateUser)) }
      return { data: body.candidateGroupIn ? taskList.filter((t) => linksOf(t).some((l) => body.candidateGroupIn!.includes(l.group!))) : taskList }
    }
    if (opts.raw) return '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="mua-sam"/></definitions>'
    if (path.startsWith('/workflow/repository/process-definitions?')) return { data: [{ id: 'mua-sam:2:x', key: 'mua-sam', name: 'Mua sắm' }] }
    const linkMatch = path.match(/^\/workflow\/runtime\/tasks\/([^/]+)\/identitylinks$/)
    if (linkMatch) {
      if (brokenLinks) throw new HttpError(502, 'down')
      if (opts.method === 'POST') return {}
      const tid = decodeURIComponent(linkMatch[1])
      return linksByTask?.[tid] ?? [{ type: 'candidate', group: 'tp-kho' }]
    }
    if (path === '/data/ns_can_bo?select=ma_cb,ho_ten,don_vi,chuc_vu') return staff
    if (path === '/data/ns_can_bo?select=ho_ten&ma_cb=eq.' + user.username) return staff.filter((s) => s.ma_cb === user.username)
    if (path === '/data/chat_outbox') {
      const inserted: OutboxRow[] = []
      for (const row of opts.body as OutboxRow[] ?? []) {
        if (outboxKeys.has(row.key)) continue
        outboxKeys.add(row.key)
        inserted.push(row)
      }
      return inserted
    }
    if (path.startsWith('/data/giao_tam?')) return handed
    if (path.startsWith('/data/ns_can_bo?select=ma_cb,ho_ten&ma_cb=in.')) return staff.filter((s) => decodeURIComponent(path).includes(`"${s.ma_cb}"`))
    if (path.endsWith('/candidate') && opts.method === 'DELETE') return null
    if (path === '/data/giao_tam' || path === '/data/ban_tin_da_xem') return null
    if (path.startsWith('/data/cau_hinh?')) return []
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const idp = async (path: string) => {
    const account = (username: string) => ({ username, enabled: !locked.includes(username) })
    const one = path.match(/^\/users\?username=([^&]+)&exact=true$/)?.[1]
    if (one) return { status: 200, body: staff.filter((s) => s.ma_cb === decodeURIComponent(one)).map((s) => account(s.ma_cb)) }
    const role = decodeURIComponent(path.match(/^\/roles\/([^/]+)\/users/)?.[1] ?? '')
    return holders[role] ? { status: 200, body: holders[role].map(account) } : { status: 404, body: null }
  }
  const app = await buildApp({ logger: false, gw, idp, bffToken: async () => 'service',
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async (header: string | undefined) => { if (!header) throw new HttpError(401, 'Chưa đăng nhập'); return user as AuthUser },
    narrateBulletin: async () => ({ text: 'tóm tắt', by: 'template' }) } as unknown as AppDeps)
  if (chat) app.chat = {} as typeof app.chat
  t.after(() => app.close())
  const send = (method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) => app.inject({ method, url, payload, headers: { authorization: 'Bearer test' } })
  return { asked, send, outboxKeys }
}
const LEADER: MockUser = { username: 'giamdoc', name: 'Khang', roles: ['ban-giam-doc'], token: 'u' }
const HEAD: MockUser = { username: 'tp.kt', name: 'Tú', roles: ['tp-kt', 'tp-kho'], token: 'u' }

test('the bulletin answers with cards, and an item marked as checked is gone', async (t) => {
  const { send } = await harness(t, LEADER, { checked: [CONTACT] })
  const body = (await send('GET', '/api/ban-tin')).json<Omit<BanTinResponse, 'the'> & { the: Array<{ key: string; so: number; nut: Array<{ ma: string }> }> }>()
  assert.deepEqual(body.items.map((i) => i.key), [OVERDUE])
  assert.deepEqual(body.daXuLy, [], 'checked on another day')
  assert.deepEqual(body.the.map((c) => [c.key, c.so, c.nut.map((n) => n.ma)]), [[OVERDUE, 1, ['nhac', 'giao-tam', 'xem']]])
})

const buttons = async (send: Awaited<ReturnType<typeof harness>>['send']) => {
  const found = (await send('GET', '/api/ban-tin')).json<{ the: Array<{ key: string; ketLuan: string; nut: Array<{ ma: string; link?: { route: string } }> }> }>().the.find((c) => c.key === OVERDUE)!
  return { ketLuan: found.ketLuan, nut: found.nut.map((n) => n.ma) }
}

test('a late step offers only what the reader can do: their own work first, a reminder only when it reaches somebody', async (t) => {
  const only: MockUser = { username: 'tp.kho', roles: ['tp-kho'], token: 'u' }
  assert.deepEqual(await buttons((await harness(t, only)).send), { ketLuan: '1 hồ sơ Mua sắm chờ bạn xử lý, lâu nhất 4 ngày', nut: ['xu-ly'] })
  assert.deepEqual((await buttons((await harness(t, HEAD)).send)).nut, ['xu-ly', 'nhac'], 'the other holder can be reminded')
  const leader = await buttons((await harness(t, LEADER)).send)
  assert.deepEqual(leader, { ketLuan: '1 hồ sơ Mua sắm chờ ở bước Trưởng kho duyệt, lâu nhất 4 ngày', nut: ['nhac', 'giao-tam', 'xem'] })
  assert.deepEqual((await buttons((await harness(t, LEADER, { chat: false })).send)).nut, ['nhac', 'giao-tam', 'xem'], 'a reminder needs no chat')
  const alone = { holders: { 'tp-kho': ['tp.kho'], 'ban-giam-doc': ['giamdoc'] }, staff: STAFF.filter((p) => p.ma_cb !== 'nv.kho2') }
  assert.deepEqual((await buttons((await harness(t, LEADER, alone)).send)).nut, ['nhac', 'giao-tam', 'xem'], 'the leader can take it over')
  const mine = { ...TASK, variables: [...TASK.variables, { name: 'initiator', value: 'giamdoc' }] }
  assert.deepEqual((await buttons((await harness(t, LEADER, { ...alone, task: mine })).send)).nut, ['nhac', 'xem'], 'nobody to hand over to')
  assert.deepEqual((await buttons((await harness(t, LEADER, { brokenLinks: true })).send)).nut, ['xem'], 'the bulletin stands when the people cannot be read')
})

test('Nhắc: the reader sees by name who it reaches and who already had it, and seeing sends nothing', async (t) => {
  const { asked, send } = await harness(t, LEADER)
  const look = () => send('GET', `/api/ban-tin/nhac?key=${encodeURIComponent(OVERDUE)}`)
  assert.deepEqual((await look()).json(), { nguoiNhan: [{ username: 'tp.kho', ten: 'Lan', soHoSo: 1 }], daNhac: [], kenh: 'Mattermost' })
  assert.equal(asked.some((a) => a.path === '/data/chat_outbox'), false)
  await send('POST', '/api/ban-tin/nhac', { key: OVERDUE })
  assert.deepEqual((await look()).json(), { nguoiNhan: [], daNhac: [{ username: 'tp.kho', ten: 'Lan', soHoSo: 1 }], kenh: 'Mattermost' })
  assert.equal((await send('GET', '/api/ban-tin/nhac?key=khac')).statusCode, 404)
})

test('an item checked today is told apart, and only whoever checked it takes it back', async (t) => {
  const mark = { key: CONTACT, at: new Date().toISOString(), nguoi: 'giamdoc', ly_do: 'Đã gọi xác minh' }
  const own = await harness(t, LEADER, { checked: [mark] })
  const { daXuLy } = (await own.send('GET', '/api/ban-tin')).json<BanTinResponse>()
  assert.deepEqual(daXuLy, [{ key: CONTACT, ketLuan: 'Garage trùng số điện thoại với hồ sơ nhân sự', nguoi: 'Bạn', luc: mark.at, lyDo: mark.ly_do, cuaToi: true }])
  assert.equal((await own.send('POST', '/api/ban-tin/da-kiem-tra/hoan-tac', { key: CONTACT })).statusCode, 200)
  assert.match(own.asked.find((a) => a.method === 'DELETE')!.path, /nguoi=eq\.giamdoc&at=gte\.\d{4}-\d{2}-\d{2}T00%3A00%3A00%2B07%3A00$/)
  assert.equal((await own.send('POST', '/api/ban-tin/da-kiem-tra/hoan-tac', {})).statusCode, 404)
  const other = await harness(t, { ...LEADER, username: 'pgd' }, { checked: [mark] })
  assert.equal((await other.send('GET', '/api/ban-tin')).json<BanTinResponse>().daXuLy[0].cuaToi, false)
  assert.equal((await other.send('POST', '/api/ban-tin/da-kiem-tra/hoan-tac', { key: CONTACT })).statusCode, 404)
  const head = await harness(t, HEAD, { checked: [mark] })
  assert.equal((await head.send('POST', '/api/ban-tin/da-kiem-tra/hoan-tac', { key: CONTACT })).statusCode, 403)
  assert.deepEqual((await head.send('GET', '/api/ban-tin')).json<BanTinResponse>().daXuLy, [], 'a head never learns of a leaders-only item')
})

test('Nhắc: one direct message per reviewer of the step, never the presser, once a day', async (t) => {
  const { asked, send } = await harness(t, HEAD)
  const res = await send('POST', '/api/ban-tin/nhac', { key: OVERDUE })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), {
    daGui: 1,
    trangThai: 'da-xep-hang',
    soHoSo: 1,
    daNhacTruocDo: 0,
    kenh: 'Mattermost',
    nguoiNhan: [{ username: 'tp.kho', ten: 'Lan', soHoSo: 1 }],
    daNhac: [],
    thongBao: 'Bạn đã nhắc Lan về 1 hồ sơ quá hạn. Lời nhắc đã hiện trên việc của họ và đang được gửi qua Chat.',
  })
  const write = asked.find((a) => a.path === '/data/chat_outbox')!
  assert.match(write.prefer!, /resolution=ignore-duplicates/)
  assert.deepEqual((write.body as OutboxRow[]).map((r) => r.target), ['dm:tp.kho'])
  assert.match((write.body as OutboxRow[])[0].key, /^nhac:overdue:mua-sam:b1:tp\.kho:\d{4}-\d{2}-\d{2}$/)
  assert.match((write.body as OutboxRow[])[0].message, /^tp\.kt nhắc: 1 hồ sơ "Mua sắm" chờ bạn ở bước "Trưởng kho duyệt"/)
  assert.match((write.body as OutboxRow[])[0].message, /\[Mở hồ sơ\]\(http:\/\/localhost:9080\/#\/viec\/t1\)/)
  assert.equal((await send('POST', '/api/ban-tin/nhac', { key: 'overdue:khac:x' })).statusCode, 404)
})

test('Nhắc demo 1: 7 overdue tasks split across 2 reviewers with different permissions scopes each DM, truncates long list to 3 oldest, and counts distinct tasks', async (t) => {
  const daysAgo = (d: number) => new Date(Date.now() - (d * 24 + 2) * 3_600_000).toISOString()
  const mk = (id: string, title: string, days: number) => ({
    id, name: 'Trưởng phòng duyệt', taskDefinitionKey: 'b1', processDefinitionId: 'mua-sam:2:x', processInstanceId: `p-${id}`,
    createTime: daysAgo(days), assignee: null, variables: [{ name: 'title', value: title }],
  })
  // 5 tasks for tp.mkt (tp-mkt), 2 tasks for tp.kho (tp-kho); total 7 distinct tasks.
  const seven = [
    mk('m1', 'Mua 50 thùng giấy in A4', 9),
    mk('m2', 'In banner sự kiện quý 4', 7),
    mk('m3', 'Thuê hội trường khách hàng', 6),
    mk('m4', 'Mua 4 hộp mực màu', 5),
    mk('m5', 'Đặt áo đồng phục sự kiện', 4),
    mk('k1', 'Mua xe nâng tay kho B', 8),
    mk('k2', 'Thay đèn LED kho chính', 4),
  ]
  const linksByTask = {
    m1: [{ type: 'candidate', group: 'tp-mkt' }],
    m2: [{ type: 'candidate', group: 'tp-mkt' }],
    m3: [{ type: 'candidate', group: 'tp-mkt' }],
    m4: [{ type: 'candidate', group: 'tp-mkt' }],
    m5: [{ type: 'candidate', group: 'tp-mkt' }],
    k1: [{ type: 'candidate', group: 'tp-kho' }],
    k2: [{ type: 'candidate', group: 'tp-kho' }],
  }
  const holders = { 'tp-mkt': ['tp.mkt'], 'tp-kho': ['tp.kho'] }
  const staff = [...STAFF, { ma_cb: 'tp.mkt', ho_ten: 'Hoàng Thu Hà', don_vi: 'mkt' }]
  const { asked, send } = await harness(t, LEADER, { tasks: seven, linksByTask, holders, staff })

  const res = await send('POST', '/api/ban-tin/nhac', { key: OVERDUE })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), {
    daGui: 2,
    trangThai: 'da-xep-hang',
    soHoSo: 7,
    daNhacTruocDo: 0,
    kenh: 'Mattermost',
    nguoiNhan: [
      { username: 'tp.kho', ten: 'Lan', soHoSo: 2 },
      { username: 'tp.mkt', ten: 'Hoàng Thu Hà', soHoSo: 5 },
    ],
    daNhac: [],
    thongBao: 'Bạn đã nhắc Lan, Hoàng Thu Hà về 7 hồ sơ quá hạn. Lời nhắc đã hiện trên việc của họ và đang được gửi qua Chat.',
  })

  const rows = asked.find((a) => a.path === '/data/chat_outbox')!.body as OutboxRow[]
  assert.equal(rows.length, 2)
  const dmMkt = rows.find((r) => r.target === 'dm:tp.mkt')!.message
  const dmKho = rows.find((r) => r.target === 'dm:tp.kho')!.message

  // tp.mkt sees ONLY their 5 tasks (3 oldest + "Còn 2 hồ sơ quá hạn khác."), never tp.kho's titles
  assert.match(dmMkt, /^Khang nhắc: 5 hồ sơ "Mua sắm" chờ bạn ở bước "Trưởng phòng duyệt" \(lâu nhất 9 ngày\):/)
  assert.match(dmMkt, /- Mua 50 thùng giấy in A4 \(chờ 9 ngày\)\n- In banner sự kiện quý 4 \(chờ 7 ngày\)\n- Thuê hội trường khách hàng \(chờ 6 ngày\)/)
  assert.match(dmMkt, /Còn 2 hồ sơ quá hạn khác\./)
  assert.doesNotMatch(dmMkt, /Mua 4 hộp mực|Đặt áo đồng phục|xe nâng tay|đèn LED|Xem đúng/)
  assert.match(dmMkt, /\[Mở Việc cần làm tại bước này\]\(http:\/\/localhost:9080\/#\/viec\?quy-trinh=mua-sam&buoc=b1\)/)

  // tp.kho sees ONLY their 2 tasks, no overflow line, never tp.mkt's titles
  assert.match(dmKho, /Khang nhắc: 2 hồ sơ "Mua sắm" chờ bạn ở bước "Trưởng phòng duyệt" \(lâu nhất 8 ngày\):/)
  assert.match(dmKho, /- Mua xe nâng tay kho B \(chờ 8 ngày\)\n- Thay đèn LED kho chính \(chờ 4 ngày\)/)
  assert.doesNotMatch(dmKho, /Còn \d+ hồ sơ quá hạn khác|giấy in A4|banner/)
  assert.match(dmKho, /\[Mở Việc cần làm tại bước này\]\(http:\/\/localhost:9080\/#\/viec\?quy-trinh=mua-sam&buoc=b1\)/)

  // Pressing again the same day -> all recipients already reminded today
  const again = await send('POST', '/api/ban-tin/nhac', { key: OVERDUE })
  assert.equal(again.statusCode, 200, again.body)
  assert.deepEqual(again.json(), {
    daGui: 0,
    trangThai: 'da-nhac-hom-nay',
    soHoSo: 0,
    daNhacTruocDo: 2,
    kenh: 'Mattermost',
    nguoiNhan: [],
    daNhac: [
      { username: 'tp.kho', ten: 'Lan', soHoSo: 2 },
      { username: 'tp.mkt', ten: 'Hoàng Thu Hà', soHoSo: 5 },
    ],
    thongBao: 'Hôm nay Lan, Hoàng Thu Hà đã được nhắc rồi.',
  })
})

test('Nhắc demo 2: mixed new + already-reminded counts both groups separately and counts distinct tasks for new reminders only', async (t) => {
  const daysAgo = (d: number) => new Date(Date.now() - (d * 24 + 2) * 3_600_000).toISOString()
  const mk = (id: string, title: string, days: number) => ({
    id, name: 'Trưởng phòng duyệt', taskDefinitionKey: 'b1', processDefinitionId: 'mua-sam:2:x', processInstanceId: `p-${id}`,
    createTime: daysAgo(days), assignee: null, variables: [{ name: 'title', value: title }],
  })
  const seven = [
    mk('m1', 'Hồ sơ 1', 10), mk('m2', 'Hồ sơ 2', 9), mk('m3', 'Hồ sơ 3', 8),
    mk('m4', 'Hồ sơ 4', 7), mk('m5', 'Hồ sơ 5', 6), mk('k1', 'Hồ sơ 6', 5), mk('k2', 'Hồ sơ 7', 4),
  ]
  // pgd holds all 7 tasks (shared with tp.mkt on 5 and tp.kho on 2); tp.kho was already reminded earlier today.
  const linksByTask = {
    m1: [{ type: 'candidate', group: 'tp-mkt' }, { type: 'candidate', user: 'pgd' }],
    m2: [{ type: 'candidate', group: 'tp-mkt' }, { type: 'candidate', user: 'pgd' }],
    m3: [{ type: 'candidate', group: 'tp-mkt' }, { type: 'candidate', user: 'pgd' }],
    m4: [{ type: 'candidate', group: 'tp-mkt' }, { type: 'candidate', user: 'pgd' }],
    m5: [{ type: 'candidate', group: 'tp-mkt' }, { type: 'candidate', user: 'pgd' }],
    k1: [{ type: 'candidate', group: 'tp-kho' }, { type: 'candidate', user: 'pgd' }],
    k2: [{ type: 'candidate', group: 'tp-kho' }, { type: 'candidate', user: 'pgd' }],
  }
  const holders = { 'tp-mkt': ['tp.mkt'], 'tp-kho': ['tp.kho'] }
  const staff = [...STAFF, { ma_cb: 'tp.mkt', ho_ten: 'Hoàng Thu Hà', don_vi: 'mkt' }]
  const { asked, send, outboxKeys } = await harness(t, LEADER, { tasks: seven, linksByTask, holders, staff })
  // Pre-seed tp.kho as already reminded today (exact today key prefix)
  const firstRun = await harness(t, LEADER, { tasks: [seven[5]], linksByTask, holders, staff })
  await firstRun.send('POST', '/api/ban-tin/nhac', { key: OVERDUE })
  const khoKey = [...firstRun.outboxKeys].find((k) => k.includes(':tp.kho:'))!
  outboxKeys.add(khoKey)

  const res = await send('POST', '/api/ban-tin/nhac', { key: OVERDUE })
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json<BanTinNhacResponse>()
  // Newly queued: pgd (7 tasks) + tp.mkt (5 tasks, overlapping with pgd) -> distinct covered tasks = 7 (NOT 12!), already reminded = 1 (tp.kho)
  assert.equal(body.daGui, 2)
  assert.equal(body.daNhacTruocDo, 1)
  assert.equal(body.soHoSo, 7)
  assert.equal(body.trangThai, 'da-xep-hang-mot-phan')
  assert.equal(body.thongBao, 'Bạn đã nhắc Hà, Hoàng Thu Hà về 7 hồ sơ quá hạn. Lời nhắc đã hiện trên việc của họ và đang được gửi qua Chat. Hôm nay Lan đã được nhắc rồi.')
  assert.deepEqual(body.nguoiNhan.map((x) => [x.username, x.soHoSo]), [['pgd', 7], ['tp.mkt', 5]])
  assert.deepEqual(body.daNhac.map((x) => x.username), ['tp.kho'])

  // pgd's 7-task DM shows 3 oldest + "Còn 4 hồ sơ quá hạn khác."
  const rows = asked.find((a) => a.path === '/data/chat_outbox')!.body as OutboxRow[]
  const dmPgd = rows.find((r) => r.target === 'dm:pgd')!.message
  assert.match(dmPgd, /Còn 4 hồ sơ quá hạn khác\./)
})

test('Nhắc demo 3: when only the presser holds the step, writes nothing and explains no other approver exists', async (t) => {
  const onlyKho = { username: 'tp.kho', name: 'Lan', roles: ['tp-kho'], token: 'u' }
  const { asked, send } = await harness(t, onlyKho)
  const res = await send('POST', '/api/ban-tin/nhac', { key: OVERDUE })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), {
    daGui: 0,
    trangThai: 'khong-co-nguoi-nhan',
    soHoSo: 0,
    daNhacTruocDo: 0,
    kenh: 'Mattermost',
    nguoiNhan: [],
    daNhac: [],
    thongBao: 'Không có người duyệt nào khác để nhắc.',
  })
  assert.equal(asked.some((a) => a.path === '/data/chat_outbox'), false)
})

test('nhacMessage chooses link label matching destination: Mở hồ sơ, Mở Việc cần làm tại bước này, or Mở Việc cần làm fallback', () => {
  const now = Date.parse('2026-11-24T12:00:00Z')
  const t1 = { id: 't1', name: 'Duyệt', createTime: '2026-11-19T12:00:00Z', variables: [{ name: 'title', value: 'Mua máy in' }] }
  const t2 = { id: 't2', name: 'Duyệt', createTime: '2026-11-20T12:00:00Z', variables: [{ name: 'title', value: 'Mua giấy' }] }
  const one = nhacMessage({ sender: 'Khang', process: 'Mua sắm', step: 'Duyệt', processKey: 'mua-sam', stepKey: 'tpReview', tasks: [t1], now, publicUrl: 'http://localhost:9080' })
  assert.match(one, /\[Mở hồ sơ\]\(http:\/\/localhost:9080\/#\/viec\/t1\)/)

  const stepFiltered = nhacMessage({ sender: 'Khang', process: 'Mua sắm', step: 'Duyệt', processKey: 'mua-sam', stepKey: 'tpReview', tasks: [t1, t2], now, publicUrl: 'http://localhost:9080' })
  assert.match(stepFiltered, /\[Mở Việc cần làm tại bước này\]\(http:\/\/localhost:9080\/#\/viec\?quy-trinh=mua-sam&buoc=tpReview\)/)

  const uuidFallback = nhacMessage({ sender: 'Khang', process: 'Mua sắm', step: 'Duyệt', processKey: '90981fba-e6df-11f1-8d32-46f659fe38c2', stepKey: 'tpReview', tasks: [t1, t2], now, publicUrl: 'http://localhost:9080' })
  assert.match(uuidFallback, /\[Mở Việc cần làm\]\(http:\/\/localhost:9080\/#\/viec\)/)
})

test('Nhắc: a definition id Flowable left without its key is queried by id, never by a null key', async (t) => {
  const uuid = '90981fba-e6df-11f1-8d32-46f659fe38c2'
  const { asked, send } = await harness(t, HEAD, { task: { ...TASK, processDefinitionId: uuid } })
  const res = await send('POST', '/api/ban-tin/nhac', { key: `overdue:${uuid}:b1` })
  assert.equal(res.statusCode, 200, res.body)
  const body = asked.filter((a) => a.path === '/workflow/query/tasks').at(-1)!.body as Record<string, unknown>
  assert.equal(body.processDefinitionId, uuid)
  assert.equal('processDefinitionKey' in body, false)
})

test('Nhắc without chat: it stands on the task of the person reminded, names who reminds, and waits for no chat', async (t) => {
  const { asked, send } = await harness(t, LEADER, { chat: false })
  assert.equal((await send('GET', `/api/ban-tin/nhac?key=${encodeURIComponent(OVERDUE)}`)).json().kenh, null)
  const res = await send('POST', '/api/ban-tin/nhac', { key: OVERDUE })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual([res.json().kenh, res.json().thongBao], [null, 'Bạn đã nhắc Lan về 1 hồ sơ quá hạn. Lời nhắc đã hiện trên việc của họ.'])
  const [row] = asked.find((a) => a.path === '/data/chat_outbox')!.body as OutboxRow[]
  assert.deepEqual([row!.target, row!.viec, row!.nguoi_nhac, row!.status], ['dm:tp.kho', ['t1'], 'Ban Giám đốc', 'skipped'])
  assert.equal((await send('POST', '/api/ban-tin/nhac', { key: OVERDUE })).json().trangThai, 'da-nhac-hom-nay')
  const head = await harness(t, { ...HEAD, username: 'nv.kt' })
  await head.send('POST', '/api/ban-tin/nhac', { key: OVERDUE })
  const [sent] = head.asked.find((a) => a.path === '/data/chat_outbox')!.body as OutboxRow[]
  assert.deepEqual([sent!.nguoi_nhac, sent!.status], ['Tú', 'pending'], 'a head reminds by name, and the chat sends it too')
})

test('Giao tạm: leaders only; the present holder beside the case, the leaders with the presser first, then the staff of the unit', async (t) => {
  const head = await harness(t, HEAD)
  assert.equal((await head.send('GET', `/api/ban-tin/giao-tam?key=${encodeURIComponent(OVERDUE)}`)).statusCode, 403)
  const { send } = await harness(t, LEADER)
  const res = await send('GET', `/api/ban-tin/giao-tam?key=${encodeURIComponent(OVERDUE)}`)
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json<BanTinGiaoTamListResponse>()
  assert.deepEqual(body.viec.map((v) => [v.id, v.tieuDe, v.soNgay, v.dangGiu]), [['t1', 'Mua pallet', 4, ['Lan']]])
  assert.deepEqual(body.goiY, [{ username: 'giamdoc', ten: 'Khang', ly: 'Ban Giám đốc', nhom: 'bgd', viec: ['t1'], toi: true }, { username: 'pgd', ten: 'Hà', ly: 'Ban Giám đốc', nhom: 'bgd', viec: ['t1'] },
    { username: 'nv.kho2', ten: 'Minh', ly: 'Phòng Kho vận', nhom: 'nhan-vien', viec: ['t1'] }])
  assert.deepEqual(body.vang, [{ ten: 'Lan', vi: 'giu', viec: ['t1'] }])
})

// D68: the cases of two heads in one item. Each head may take the other's; nobody takes what they sent or hold; a locked account takes nothing.
test('Giao tạm: worked out for each case, heads of units first; what a person sent or holds stays out, and so does a locked account', async (t) => {
  const sent = (id: string, by: string) => ({ ...TASK, id, variables: [{ name: 'title', value: id }, { name: 'initiator', value: by }] })
  const holders = { 'tp-kho': ['tp.kho'], 'tp-kt': ['tp.kt', 'tp.kt2'], 'ban-giam-doc': ['giamdoc', 'pgd'] }
  const staff = [...STAFF, { ma_cb: 'tp.kt', ho_ten: 'An', don_vi: 'kt', chuc_vu: 'Kế toán trưởng' }, { ma_cb: 'tp.kt2', ho_ten: 'Cúc', don_vi: 'kt' }, { ma_cb: 'nv.khoa', ho_ten: 'Dũng', don_vi: 'kho' }]
  const h = await harness(t, LEADER, { holders, staff, locked: ['tp.kt2', 'nv.khoa'], tasks: [sent('t1', 'giamdoc'), sent('t2', 'nv.kt')],
    linksByTask: { t1: [{ type: 'candidate', group: 'tp-kho' }], t2: [{ type: 'candidate', group: 'tp-kt' }] } })
  const { goiY, vang, viec } = (await h.send('GET', `/api/ban-tin/giao-tam?key=${encodeURIComponent(OVERDUE)}`)).json<BanTinGiaoTamListResponse>()
  assert.deepEqual(viec.map((v) => v.dangGiu), [['Lan'], ['An']])
  assert.deepEqual(goiY.map((p) => [p.username, p.nhom, p.viec]), [['tp.kt', 'truong', ['t1']], ['tp.kho', 'truong', ['t2']], ['giamdoc', 'bgd', ['t2']], ['pgd', 'bgd', ['t1', 't2']], ['nv.kho2', 'nhan-vien', ['t1']]])
  assert.equal(goiY[0]!.ly, 'Kế toán trưởng · Phòng Kế toán')
  assert.deepEqual(vang, [{ ten: 'An', vi: 'giu', viec: ['t2'] }, { ten: 'Cúc', vi: 'khoa', viec: ['t1', 't2'] }, { ten: 'Lan', vi: 'giu', viec: ['t1'] }, { ten: 'Khang', vi: 'gui', viec: ['t1'], toi: true },
    { ten: 'Dũng', vi: 'khoa', viec: ['t1'] }, { ten: 'Tú', vi: 'gui', viec: ['t2'] }])
  const give = async (username: string, ...ids: string[]) => { const r = await h.send('POST', '/api/ban-tin/giao-tam', { key: OVERDUE, viec: ids, username, lyDo: 'Nghỉ phép' }); return [r.statusCode, r.json().message ?? ''] }
  assert.deepEqual(await give('giamdoc', 't1'), [422, 'Bạn đã gửi một hồ sơ bạn chọn nên không tự quyết định được. Hãy chọn người khác'])
  assert.deepEqual(await give('tp.kho', 't1'), [422, 'Lan đang giữ một hồ sơ bạn chọn rồi. Hãy chọn người khác'])
  assert.deepEqual(await give('nv.kho2', 't1', 't2'), [422, 'Minh chỉ nhận được hồ sơ của phòng mình. Hãy chọn người khác'])
  for (const locked of ['tp.kt2', 'nv.khoa']) assert.deepEqual(await give(locked, 't1'), [422, 'Hãy chọn một người trong danh sách gợi ý'])
  assert.equal(h.asked.some((a) => a.method === 'POST' && a.path.endsWith('/identitylinks')), false)
  assert.equal((await give('tp.kt', 't1'))[0], 200)
  h.asked.length = 0
  assert.equal((await give('giamdoc', 't2'))[0], 200, 'the leader takes over what somebody else sent')
  assert.deepEqual(h.asked.find((a) => a.path === '/data/giao_tam')!.body, [{ task_id: 't2', process_instance_id: 'p1', nguoi_giao: 'giamdoc', nguoi_nhan: 'giamdoc', ly_do: 'Nghỉ phép' }])
  assert.equal(h.asked.some((a) => a.path === '/data/chat_outbox'), false, 'no message to oneself')
  const nhac = (await h.send('GET', `/api/ban-tin/nhac?key=${encodeURIComponent(OVERDUE)}`)).json<{ nguoiNhan: { username: string }[] }>()
  assert.deepEqual(nhac.nguoiNhan.map((p) => p.username), ['tp.kho', 'tp.kt'], 'a locked account is not reminded either')
})

test('Giao tạm: a case never goes to the person who sent it: neither offered nor accepted, and nobody is reminded of their own', async (t) => {
  const sent = (id: string, by: string) => ({ ...TASK, id, variables: [{ name: 'title', value: id }, { name: 'initiator', value: by }] })
  const staff = STAFF.map((p) => (p.ma_cb === 'nv.kho2' ? { ...p, chuc_vu: 'Thủ kho' } : p))
  const list = async (h: Awaited<ReturnType<typeof harness>>) => (await h.send('GET', `/api/ban-tin/giao-tam?key=${encodeURIComponent(OVERDUE)}`)).json<BanTinGiaoTamListResponse>()
  const only = await harness(t, LEADER, { task: sent('t1', 'nv.kho2') })
  assert.deepEqual((await list(only)).goiY.map((p) => p.username), ['giamdoc', 'pgd'])
  const two = await harness(t, LEADER, { tasks: [sent('t1', 'nv.kho2'), sent('t2', 'nv.kt')], staff })
  const { goiY } = await list(two)
  assert.deepEqual(goiY.at(-1), { username: 'nv.kho2', ten: 'Minh', ly: 'Thủ kho · Phòng Kho vận', nhom: 'nhan-vien', viec: ['t2'] })
  const give = (viec: string[]) => two.send('POST', '/api/ban-tin/giao-tam', { key: OVERDUE, viec, username: 'nv.kho2', lyDo: 'Nghỉ phép' })
  const refused = await give(['t1', 't2'])
  assert.equal(refused.statusCode, 422)
  assert.equal(refused.json().message, 'Minh đã gửi một hồ sơ bạn chọn nên không tự quyết định được. Hãy chọn người khác')
  assert.equal(two.asked.some((a) => a.method === 'POST' && a.path.endsWith('/identitylinks')), false)
  assert.equal((await give(['t2'])).statusCode, 200)
  const own = await harness(t, LEADER, { task: sent('t1', 'tp.kho') })
  assert.deepEqual((await own.send('GET', `/api/ban-tin/nhac?key=${encodeURIComponent(OVERDUE)}`)).json(), { nguoiNhan: [], daNhac: [], kenh: 'Mattermost' })
})

test('Giao tạm: a reason and a suggested person, then the link, the log and a message', async (t) => {
  const { asked, send } = await harness(t, LEADER)
  const post = (body: Record<string, unknown>) => send('POST', '/api/ban-tin/giao-tam', { key: OVERDUE, viec: ['t1'], username: 'nv.kho2', lyDo: 'Chị Lan nghỉ phép', ...body })
  assert.equal((await post({ lyDo: 'x' })).statusCode, 422)
  assert.equal((await post({ username: 'nv.kt' })).statusCode, 422)
  assert.equal((await post({ viec: ['t9'] })).statusCode, 422)
  assert.equal(asked.some((a) => a.method === 'POST' && a.path.endsWith('/identitylinks')), false)
  const res = await post({})
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), { daGiao: 1 })
  assert.deepEqual(asked.find((a) => a.method === 'POST' && a.path === '/workflow/runtime/tasks/t1/identitylinks')!.body, { user: 'nv.kho2', type: 'candidate' })
  assert.deepEqual(asked.find((a) => a.path === '/data/giao_tam')!.body,
    [{ task_id: 't1', process_instance_id: 'p1', nguoi_giao: 'giamdoc', nguoi_nhan: 'nv.kho2', ly_do: 'Chị Lan nghỉ phép' }])
  const dm = asked.find((a) => a.path === '/data/chat_outbox')!.body as OutboxRow[]
  assert.equal(dm[0].target, 'dm:nv.kho2')
  assert.match(dm[0].message, /Khang giao tạm cho bạn 1 hồ sơ "Mua sắm".*Lý do: Chị Lan nghỉ phép/)
})

test('Giao tạm: who has it now is shown; a new person takes it over from the one before', async (t) => {
  const linksByTask = { t1: [{ type: 'candidate', group: 'tp-kho' }, { type: 'candidate', user: 'pgd' }] }
  const handed = [{ task_id: 't1', nguoi_nhan: 'pgd', at: '2026-11-23T06:58:00Z' }]
  const { asked, send } = await harness(t, LEADER, { linksByTask, handed })
  const list = (await send('GET', `/api/ban-tin/giao-tam?key=${encodeURIComponent(OVERDUE)}`)).json<BanTinGiaoTamListResponse>()
  assert.deepEqual(list.viec[0]!.daGiao, { ten: 'Hà', luc: '2026-11-23T06:58:00Z' })
  const removed = () => asked.filter((a) => a.method === 'DELETE').map((a) => a.path)
  const give = (username: string) => send('POST', '/api/ban-tin/giao-tam', { key: OVERDUE, viec: ['t1'], username, lyDo: 'Đổi người' })
  assert.equal((await give('pgd')).statusCode, 200)
  assert.deepEqual(removed(), [], 'the same person again changes nothing')
  assert.equal((await give('nv.kho2')).statusCode, 200)
  assert.deepEqual(removed(), ['/workflow/runtime/tasks/t1/identitylinks/users/pgd/candidate'])
})

test('Đã kiểm tra: leaders only, a leaders-only item, a reason', async (t) => {
  const head = await harness(t, HEAD)
  assert.equal((await head.send('POST', '/api/ban-tin/da-kiem-tra', { key: CONTACT, lyDo: 'Đã gọi xác minh' })).statusCode, 403)
  const { asked, send } = await harness(t, LEADER)
  assert.equal((await send('POST', '/api/ban-tin/da-kiem-tra', { key: OVERDUE, lyDo: 'Đã gọi xác minh' })).statusCode, 422)
  assert.equal((await send('POST', '/api/ban-tin/da-kiem-tra', { key: CONTACT, lyDo: '' })).statusCode, 422)
  const res = await send('POST', '/api/ban-tin/da-kiem-tra', { key: CONTACT, lyDo: 'Đã gọi xác minh' })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(asked.find((a) => a.path === '/data/ban_tin_da_xem' && a.method === 'POST')!.body, { key: CONTACT, nguoi: 'giamdoc', ly_do: 'Đã gọi xác minh' })
})

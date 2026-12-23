// SPDX-License-Identifier: Apache-2.0
// The bulletin's route through the real app with a fake gateway: who gets which items, the overdue reviews scoped to the
// head's groups, the summary only when there is something to say.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import type { BanTinResponse } from '../types.ts'

type MockUser = { username: string; roles: string[]; token: string }

const UNITS = [{ ma_dv: 'doi-xe', ten: 'Đội xe', nhom_truong: 'truong-doi-xe' }, { ma_dv: 'ke-toan', ten: 'Phòng Kế toán', nhom_truong: 'truong-ke-toan' }]
const READ = {
  contacts: [{ vendor: { key: 'Vendor:mst:1', label: 'Garage' }, via: 'phone', tail: '103', record: 'Record:ns:a', person: null }],
  conflicts: [], budgets: [],
  assets: [{ key: 'Record:tb:1', label: 'TB-1', name: 'Máy nén', expiresAt: '2026-12-01', unit: 'doi-xe', unitLabel: 'Đội xe', department: 'Đội xe' }],
  state: { version: 3, syncedAt: '2026-11-06T13:00:00Z', error: null },
}
const OLD = new Date(Date.now() - 4 * 24 * 3_600_000).toISOString()

async function harness(t: TestContext, user: MockUser, { tickets = [], ticketLog = [], narrate }: { tickets?: unknown[]; ticketLog?: unknown[]; narrate?: () => Promise<{ text: string; by: string }> } = {}) {
  const asked: Array<{ path: string; body: unknown }> = []
  const gw = async (_token: string, path: string, opts: GwOptions = {}) => {
    asked.push({ path, body: opts.body })
    if (path === '/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv') return UNITS
    if (path === '/data/rpc/ekg_ban_tin') return READ
    if (path === '/data/ban_tin_da_xem?select=key,at,nguoi,ly_do') return []
    if (path.startsWith('/data/nguon_ngoai?kieu=eq.tep') || path.startsWith('/data/ekg_nguon?view=like.ngoai_')) return []
    if (path.startsWith('/data/phieu_du_lieu_nhat_ky?')) return ticketLog
    if (path.startsWith('/data/phieu_du_lieu?')) return tickets
    if (path === '/workflow/query/tasks') return { data: [
      { id: 't1', name: 'Đội trưởng duyệt', taskDefinitionKey: 'b1', processDefinitionId: 'sua-xe:2:x', createTime: OLD, assignee: null },
      { id: 't2', name: 'Bổ sung', taskDefinitionKey: 'sup', processDefinitionId: 'sua-xe:2:x', createTime: OLD, assignee: 'lx.son' },
      { id: 't3', name: 'Xác nhận', taskDefinitionKey: 'x', processDefinitionId: 'xac-nhan-lien-thong:1:y', createTime: OLD, assignee: null }] }
    if (path.startsWith('/workflow/repository/process-definitions?')) return { data: [{ id: 'sua-xe:2:x', key: 'sua-xe', name: 'Sửa xe' }] }
    if (path.startsWith('/data/cau_hinh?')) return []
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service',
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async (header: string | undefined) => { if (!header) throw new HttpError(401, 'Chưa đăng nhập'); return user as AuthUser },
    narrateBulletin: narrate ?? (async ({ level, factors }: { level: string; factors: unknown[] }) => ({ text: `${factors.length} mục, mức ${level}`, by: 'template' })) } as AppDeps)
  t.after(() => app.close())
  const get = () => app.inject({ method: 'GET', url: '/api/ban-tin', headers: { authorization: 'Bearer test' } })
  const post = () => app.inject({ method: 'POST', url: '/api/admin/ban-tin/gui', headers: { authorization: 'Bearer test' } })
  return { asked, get, post, app }
}

test('the leaders get every item, the overdue reviews of every group and a summary', async (t) => {
  const { asked, get } = await harness(t, { username: 'gd.khang', roles: ['ban-giam-doc'], token: 'u' })
  const res = await get()
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json<BanTinResponse>()
  assert.deepEqual(body.items.map((i) => i.code), ['sharedContact', 'overdue', 'warrantySoon'])
  assert.equal(body.level, 'cao')
  assert.deepEqual(body.summary, { text: '3 mục, mức cao', by: 'template' })
  assert.equal(body.syncedAt, '2026-11-06T13:00:00Z')
  const q = asked.find((a) => a.path === '/workflow/query/tasks')!.body as { candidateGroupIn?: string[]; createdBefore: string }
  assert.equal(q.candidateGroupIn, undefined, 'no group filter for the leaders')
  assert.ok(Date.parse(q.createdBefore) < Date.now() - 71 * 3_600_000)
  assert.deepEqual((asked.find((a) => a.path === '/data/rpc/ekg_ban_tin')!.body as { p: { from: string } }).p.from.length, 10)
})

test('a quiet read (gon=1) gives the same items without the AI summary', async (t) => {
  const { app } = await harness(t, { username: 'gd.khang', roles: ['ban-giam-doc'], token: 'u' })
  const res = await app.inject({ method: 'GET', url: '/api/ban-tin?gon=1', headers: { authorization: 'Bearer test' } })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json<BanTinResponse>().items.map((i) => i.code), ['sharedContact', 'overdue', 'warrantySoon'])
  assert.equal(res.json<BanTinResponse>().summary, null)
})

test('the items come at once while the model still writes; its sentence has its own route, for the same viewer', async (t) => {
  let write!: (r: { text: string; by: string }) => void
  const { app, get } = await harness(t, { username: 'gd.khang', roles: ['ban-giam-doc'], token: 'u' }, { narrate: () => new Promise((r) => { write = r }) })
  const body = (await get()).json<BanTinResponse>()
  assert.deepEqual([body.items.length, (body.summary as { by: string }).by, body.dangViet], [3, 'template', true])
  const later = app.inject({ method: 'GET', url: '/api/ban-tin/tom-tat', headers: { authorization: 'Bearer test' } })
  setTimeout(() => write({ text: 'Câu của AI', by: 'ai' }), 50)
  assert.deepEqual((await later).json(), { summary: { text: 'Câu của AI', by: 'ai' } })
  const other = await harness(t, { username: 'lx.son', roles: ['lai-xe'], token: 'u' })
  assert.deepEqual((await other.app.inject({ method: 'GET', url: '/api/ban-tin/tom-tat', headers: { authorization: 'Bearer test' } })).json(), { summary: null })
})

test('a head gets the items of their unit, overdue reviews of their groups only, never a contact match', async (t) => {
  const { asked, get } = await harness(t, { username: 'dt.doixe', roles: ['truong-doi-xe'], token: 'u' })
  const body = (await get()).json<BanTinResponse>()
  assert.deepEqual(body.items.map((i) => i.code), ['overdue', 'warrantySoon'])
  assert.deepEqual((asked.find((a) => a.path === '/workflow/query/tasks')!.body as { candidateGroupIn?: string[] }).candidateGroupIn, ['truong-doi-xe'])
})

test('anyone else gets nothing and the graph is not read', async (t) => {
  const { asked, get } = await harness(t, { username: 'lx.son', roles: ['lai-xe'], token: 'u' })
  const res = await get()
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.json(), { level: null, items: [], the: [], summary: null, syncedAt: null, syncError: false, daXuLy: [] })
  assert.equal(asked.some((a) => a.path === '/data/rpc/ekg_ban_tin'), false)
})

test('Gửi bản tin ngay: system administrators only, 409 while chat is off, the posts written otherwise', async (t) => {
  const { post } = await harness(t, { username: 'gd.khang', roles: ['ban-giam-doc'], token: 'u' })
  assert.equal((await post()).statusCode, 403)
  const admin = await harness(t, { username: 'qt', roles: ['quan-tri-he-thong'], token: 'u' })
  const off = await admin.post()
  assert.equal(off.statusCode, 409)
  assert.match(off.json().error ?? off.body, /Chat chưa được bật/)
  const runs: Array<{ run: string }> = []
  admin.app.chat = { bulletin: async (o: { run: string }) => { runs.push(o); return 2 } } as unknown as typeof admin.app.chat
  const res = await admin.post()
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), { posts: 2 })
  assert.ok(Date.parse(runs[0].run) > Date.now() - 60_000, 'its own post, not the morning one')
})

test('a system administrator gets the tickets that never reached the receiving software, and no reviews are read', async (t) => {
  const { asked, get } = await harness(t, { username: 'qt', roles: ['quan-tri-he-thong'], token: 'u' }, { tickets: [
    { id: 3, nguon_nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', don_vi: 'mh', trang_thai: 'gui-loi', tao_luc: '2026-11-09T01:00:00Z', doi_luc: '2026-11-09T05:00:00Z', gui_loi: 'HTTP 503', ly_do: { loai: 'ho-so' } }] })
  const res = await get()
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json<BanTinResponse>().items.map((i) => i.code), ['phieuGuiLoi'])
  assert.equal(asked.some((a) => a.path === '/workflow/query/tasks'), false)
  assert.match(asked.find((a) => a.path.startsWith('/data/phieu_du_lieu?'))!.path, /gui-loi/)
})

test('a request ticket refused by the receiving software tells the source owner\'s head; one refused by the head does not', async (t) => {
  const recent = new Date(Date.now() - 2 * 3_600_000).toISOString()
  const { get } = await harness(t, { username: 'tp.kt', roles: ['truong-ke-toan'], token: 'u' }, {
    tickets: [
      { id: 11, nguon_nhan: 'Đối tượng thanh toán', phong_ban: 'Phòng Kế toán', don_vi: 'ke-toan', trang_thai: 'tu-choi',
        tao_luc: recent, doi_luc: recent, gui_loi: null, loi_nhan: 'Trùng mã đối tượng', ly_do: { loai: 'ho-so' } },
      { id: 12, nguon_nhan: 'Đối tượng thanh toán', phong_ban: 'Phòng Kế toán', don_vi: 'ke-toan', trang_thai: 'tu-choi',
        tao_luc: recent, doi_luc: recent, gui_loi: null, loi_nhan: null, ly_do: { loai: 'ho-so' } },
    ],
    ticketLog: [
      { phieu_id: 11, trang_thai: 'tu-choi', boi: 'he-thong' },
      { phieu_id: 12, trang_thai: 'tu-choi', boi: 'tp.kt' },
    ],
  })
  const res = await get()
  assert.equal(res.statusCode, 200, res.body)
  const cards = res.json<BanTinResponse>().items.filter((i) => i.code === 'phieuKhongApDung')
  assert.deepEqual(cards.map((i) => [i.key, i.text]), [
    ['phieuKhongApDung:11', 'Phòng Kế toán không áp dụng PT-000011 vào dữ liệu của mình: Trùng mã đối tượng.'],
  ])
})

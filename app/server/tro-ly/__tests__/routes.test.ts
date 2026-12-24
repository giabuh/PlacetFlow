// SPDX-License-Identifier: Apache-2.0
// The assistant's routes through the real app, with a fake gateway and a fake Hỏi đáp.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import { HttpError } from '../../errors.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import type { ActiveDraftInput, DeNghiDraft, DeNghiSuaResult, HoiDapResult, HoiDapStep, LamGiupResult, LiveSources, PageContext, PageRef, PreviousTurn, SlashCommandBody } from '../types.ts'

type AskFn = (user: AuthUser, q: string, opts: { onStep?: (e: HoiDapStep) => void; nguCanh?: PageContext | null; truoc?: PreviousTurn | null; nguon?: LiveSources | null }) => Promise<HoiDapResult>

async function harness(t: TestContext, { leader = true, ask, deNghi, docTrang, lamGiup, pingMs }: {
  leader?: boolean
  ask?: AskFn
  deNghi?: { soan: (user: AuthUser, q: string) => Promise<Partial<DeNghiDraft> | null>; sua?: (user: AuthUser, nhap: ActiveDraftInput, q: string) => Promise<DeNghiSuaResult> }
  docTrang?: (p: PageRef) => Promise<PageContext | null>
  lamGiup?: { thu: (args: { text: string; trang: PageRef | null }) => Promise<Partial<LamGiupResult> | null>; goiY: () => Promise<{ cau: string; nhan: string } | null> }
  pingMs?: number
} = {}) {
  const seen: Array<[string, string, string, Record<string, unknown> | undefined]> = []
  const asked: AuthUser[] = []
  const gw = async (token: string, path: string, opts: GwOptions = {}) => {
    seen.push([token, opts.method ?? 'GET', path, opts.body as Record<string, unknown> | undefined])
    if (path === '/data/rpc/tro_ly_ghi') return null
    if (path.startsWith('/data/tro_ly_nhat_ky?at=lt.')) return null
    if (path === '/data/rpc/tro_ly_xem_duoc') return leader
    if (path.startsWith('/data/tro_ly_nhat_ky_xem?select=lenh')) return [{ cach: 'ai', ket_qua: 'tra-loi', ms: 900 }]
    if (path.startsWith('/data/tro_ly_nhat_ky_xem?')) return [{ id: 7, cau_hoi: 'x' }]
    if (path.startsWith('/data/cau_hinh?')) return []
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const hoiDap = { ask: ask ?? (async (user: AuthUser, q: string) => (asked.push(user), { answer: { text: `đáp: ${q}`, by: 'ai' }, citations: [{ key: 'k' }], steps: [], search: null })) }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', hoiDap, ...(deNghi && { deNghi }), ...(docTrang && { docTrang }), ...(lamGiup && { lamGiup }), ...(pingMs && { pingMs }),
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async (header: string | undefined) => { if (!header) throw new HttpError(401, 'Chưa đăng nhập'); return { username: 'nv.mkt', name: 'Long', roles: ['nhan-vien'], token: 'user' } } } as unknown as AppDeps)
  t.after(() => app.close())
  const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: Record<string, unknown>, auth = true) => app.inject({ method, url, headers: auth ? { authorization: 'Bearer test' } : {}, ...(payload && { payload }) })
  return { app, seen, asked, call }
}

test('POST /api/tro-ly answers as the signed-in person and writes the log with the service token', async (t) => {
  const { seen, call } = await harness(t)
  const res = await call('POST', '/api/tro-ly', { cauHoi: '  ngân sách còn bao nhiêu?  ' })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().answer.text, 'đáp: ngân sách còn bao nhiêu?')
  assert.equal(res.json().cach, 'ai')
  assert.deepEqual(seen.find((s) => s[2] === '/data/rpc/tro_ly_ghi')!.slice(0, 2), ['service', 'POST'])
})

test('no way to ask as someone else, and no sign-in no answer', async (t) => {
  const { seen, asked, call } = await harness(t)
  const res = await call('POST', '/api/tro-ly', { cauHoi: 'việc của tôi', asUser: 'giamdoc', username: 'giamdoc' })
  assert.equal(res.statusCode, 200)
  assert.deepEqual(asked.map((u) => [u.token, u.username]), [['user', 'nv.mkt']])
  assert.equal((seen.find((s) => s[2] === '/data/rpc/tro_ly_ghi')![3]!.p as { username: string }).username, 'nv.mkt')
  assert.equal((await call('POST', '/api/tro-ly', { cauHoi: 'việc của tôi' }, false)).statusCode, 401)
})

test('the route takes 60 requests a minute from one client, help and refusals included', async (t) => {
  const { call } = await harness(t)
  // /tro-giup never reaches the AI queue, so its own per-person limit cannot be what answers 429 here.
  for (let i = 0; i < 60; i++) assert.equal((await call('POST', '/api/tro-ly', { cauHoi: '/tro-giup' })).statusCode, 200, `call ${i + 1}`)
  assert.equal((await call('POST', '/api/tro-ly', { cauHoi: '/tro-giup' })).statusCode, 429)
})

test('a question must be text', async (t) => {
  const { call } = await harness(t)
  for (const cauHoi of [42, null, undefined, ['a']]) assert.equal((await call('POST', '/api/tro-ly', { cauHoi })).statusCode, 400)
})

test('the old unlogged route is gone', async (t) => {
  const { call } = await harness(t)
  assert.equal((await call('POST', '/api/hoi-dap', { cauHoi: 'ngân sách' })).statusCode, 404)
})

test('the log: who may read it, filters checked, figures of the week', async (t) => {
  const { seen, call } = await harness(t)
  assert.deepEqual((await call('GET', '/api/tro-ly/nhat-ky/quyen')).json(), { xem: true })
  const res = await call('GET', '/api/tro-ly/nhat-ky?donVi=mkt&kenh=web&ketQua=khong-du')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().items, [{ id: 7, cau_hoi: 'x' }])
  assert.equal(res.json().thongKe.tong, 1)
  assert.ok(seen.filter((s) => s[2].startsWith('/data/tro_ly_nhat_ky_xem')).every((s) => s[0] === 'user'), 'read with the reader token')
  for (const q of ['donVi=mkt%27', 'kenh=email', 'ketQua=x', `donVi=${'a'.repeat(41)}`, 'donVi=a&donVi=b']) {
    assert.equal((await call('GET', `/api/tro-ly/nhat-ky?${q}`)).statusCode, 400, q)
  }
})

test('the log is refused to someone who may not read it', async (t) => {
  const { call } = await harness(t, { leader: false })
  assert.deepEqual((await call('GET', '/api/tro-ly/nhat-ky/quyen')).json(), { xem: false })
  assert.equal((await call('GET', '/api/tro-ly/nhat-ky')).statusCode, 403)
})

test('the slash command door: Mattermost form posts reach the chat bot; without its token nothing happens', async (t) => {
  const seen: SlashCommandBody[] = []
  const troLyChat = { lenh: async (b: SlashCommandBody) => { seen.push(b); return b.token === 'ok' ? { body: { response_type: 'ephemeral', text: 'xin chào' } } : { status: 401 } } }
  const app = await buildApp({ logger: false, gw: async () => [], bffToken: async () => 'service', hoiDap: {},
    ekgSync: { run: async () => ({}), touch() {}, start() {} }, verifyUser: async () => { throw new HttpError(401, 'Chưa đăng nhập') }, troLyChat } as unknown as AppDeps)
  t.after(() => app.close())
  const form = (body: Record<string, string>) => app.inject({ method: 'POST', url: '/noi-bo/chat/lenh', headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: new URLSearchParams(body).toString() })
  const ok = await form({ token: 'ok', user_id: 'u1', command: '/tro-giup', text: '' })
  assert.equal(ok.statusCode, 200)
  assert.deepEqual(ok.json(), { response_type: 'ephemeral', text: 'xin chào' })
  assert.equal(seen[0].command, '/tro-giup')
  assert.equal((await form({ token: 'bad' })).statusCode, 401)
})

type SseData = {
  ma?: string
  trangThai?: string
  nut?: Array<{ key: string }>
  deNghi?: { key: string; values: Record<string, unknown> } | null
  trang?: PageRef | null
  nguCanhLoi?: boolean
  hanhDong?: { viec: string }
  cach?: string
  answer?: { text: string; by?: string }
  khaNang?: { loai: string; macDinh?: number; muc?: Array<{ id: string }>; gioiHan?: Array<{ id: string }>; dieuKien?: string[] }
  message?: string
}

// The live reading: the steps as events, then the answer with the drafted request.
const events = (body: string): Array<[string, SseData]> => body.trim().split(String.fromCharCode(10, 10)).filter((b) => !b.startsWith(':')).map((b) => {
  const [e, d] = b.split(String.fromCharCode(10))
  return [e.slice('event: '.length), JSON.parse(d.slice('data: '.length))]
})

test('POST /api/tro-ly/suy-luan streams each step, then the answer and the request drafted for a spending question', async (t) => {
  const drafted: Array<[string, string]> = []
  const { call } = await harness(t, {
    ask: async (_user, q, { onStep }) => {
      onStep!({ ma: 'hieu', trangThai: 'dang', nhan: 'Đọc câu hỏi' })
      onStep!({ ma: 'buoc-1', trangThai: 'xong', nhan: 'Ngân sách', nut: [{ key: 'Budget:mkt:2026', kind: 'Budget', nhan: 'Ngân sách' }] })
      return { answer: { text: 'Gửi được.', by: 'ai' }, citations: [], steps: [], search: null, chi: { moTa: q, soTien: 80e6, goiY: { muc: 'ok' } } }
    },
    deNghi: { soan: async (user, q) => (drafted.push([user.username, q]), { processId: 'mua-sam:1:a', key: 'mua-sam', name: 'Mua sắm', values: {}, conThieu: [], buocDuyet: [], dieu: [{ ma: 'qc', ref: 'Điều 5', tieuDe: 'Thẩm quyền' }], boi: 'ai' }) },
  })
  const res = await call('POST', '/api/tro-ly/suy-luan', { cau: 'Mua laptop 80 triệu được không?' })
  assert.equal(res.statusCode, 200)
  assert.match(res.headers['content-type'] as string, /text\/event-stream/)
  const ev = events(res.body)
  assert.deepEqual(ev.map(([e, d]) => `${e}:${d.ma ?? ''}:${d.trangThai ?? ''}`), ['buoc:hieu:dang', 'buoc:buoc-1:xong', 'buoc:de-nghi:dang', 'buoc:de-nghi:xong', 'ket-qua::'])
  assert.deepEqual(ev[3][1].nut!.map((n) => n.key), ['Process:mua-sam', 'Clause:qc#Điều 5'])
  assert.equal(ev.at(-1)![1].deNghi!.key, 'mua-sam')
  assert.deepEqual(drafted, [['nv.mkt', 'Mua laptop 80 triệu được không?']])
})

test('the live reading: a short question is a 400 before the stream; a failure is a loi event; no spending, no draft', async (t) => {
  const { call } = await harness(t, { ask: async () => { throw new HttpError(502, 'Chưa tra cứu được dữ liệu, hãy thử lại sau') } })
  assert.equal((await call('POST', '/api/tro-ly/suy-luan', { cau: 'a' })).statusCode, 400)
  assert.deepEqual(events((await call('POST', '/api/tro-ly/suy-luan', { cau: 'ngân sách còn bao nhiêu' })).body),
    [['loi', { message: 'Chưa tra cứu được dữ liệu, hãy thử lại sau' }]])
  const plain = await harness(t)
  const ev = events((await plain.call('POST', '/api/tro-ly/suy-luan', { cau: 'ngân sách còn bao nhiêu' })).body)
  assert.deepEqual(ev.map(([e]) => e), ['ket-qua'])
  assert.equal(ev[0][1].deNghi, null)
})

test('the question is read from the body alone: the old address is gone, and a body without text is a 400', async (t) => {
  const { asked, call } = await harness(t)
  assert.equal((await call('GET', '/api/tro-ly/suy-luan?cau=ngan-sach')).statusCode, 404)
  assert.equal((await call('POST', '/api/tro-ly/suy-luan?cau=ngan-sach', {})).statusCode, 400)
  for (const cau of [undefined, null, 42, ['ngân sách'], 'x'.repeat(501)]) assert.equal((await call('POST', '/api/tro-ly/suy-luan', { cau })).statusCode, 400)
  assert.equal(asked.length, 0)
  assert.equal((await call('POST', '/api/tro-ly/suy-luan', { cau: 'ngân sách' }, false)).statusCode, 401)
})

test('the live reading takes 60 requests a minute from one client', async (t) => {
  const { call } = await harness(t)
  for (let i = 0; i < 60; i++) assert.equal((await call('POST', '/api/tro-ly/suy-luan', { cau: 'a' })).statusCode, 400, `call ${i + 1}`)
  assert.equal((await call('POST', '/api/tro-ly/suy-luan', { cau: 'a' })).statusCode, 429)
})

test('whoever leaves while the page is read starts no answer; whoever has sent the question and waits still gets one', async (t) => {
  let entered: () => void = () => {}, release: () => void = () => {}, left: () => void = () => {}
  let questions = 0
  const { app } = await harness(t, { pingMs: 5, ask: async () => { questions++; return { answer: { text: 'a', by: 'ai' }, citations: [], steps: [], search: null } },
    docTrang: async () => { entered(); await new Promise<void>((r) => { release = r }); return { moTa: 'Việc cần làm', facts: [] } } })
  app.addHook('onRequest', async (_req, reply) => { reply.raw.on('close', () => left()) })
  const base = await app.listen({ port: 0, host: '127.0.0.1' })
  const ask = (signal?: AbortSignal) => fetch(base + '/api/tro-ly/suy-luan', { method: 'POST', signal, body: JSON.stringify({ cau: 'ngân sách còn bao nhiêu', trang: 'hop-viec' }), headers: { authorization: 'Bearer test', 'content-type': 'application/json' } })
  // The body has long been read by now, so only the answer's own close can tell that nobody is there.
  const stay = new Promise<void>((r) => { entered = r })
  const waiting = ask()
  await stay
  await new Promise((r) => setTimeout(r, 30))
  release()
  assert.match(await (await waiting).text(), /: ping[\s\S]*event: ket-qua/)
  assert.equal(questions, 1)

  const gone = new Promise<void>((r) => { left = r }), reading = new Promise<void>((r) => { entered = r }), abort = new AbortController()
  const res = await ask(abort.signal)
  await reading
  abort.abort()
  await assert.rejects(res.text())
  await gone
  release()
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(questions, 1, 'no model is asked for someone who left')
})

test('the live reading takes the page: it is read first, given to Hỏi đáp, and named on the answer; an unreadable page says so', async (t) => {
  let given: PageContext | null | undefined
  const { call } = await harness(t, { ask: async (_u, _q, { nguCanh }) => { given = nguCanh; return { answer: { text: 'Đúng 48.', by: 'ai' }, citations: [], steps: [], search: null } },
    docTrang: async (p) => ({ moTa: `Trang Tổng quan, kỳ ${(p as { ky: number }).ky} ngày`, facts: [{ key: 'trang:x', id: 'trang:x', kind: 'Trang', loai: 'Thẻ', ten: 'x', chiTiet: [], cho: 'so-lieu-x' }] }) })
  const ev = events((await call('POST', '/api/tro-ly/suy-luan', { cau: 'con số này tính thế nào?', trang: 'tong-quan', ky: 30 })).body)
  assert.deepEqual(ev.map(([e, d]) => `${e}:${d.ma ?? ''}:${d.trangThai ?? ''}`), ['buoc:trang:dang', 'buoc:trang:xong', 'ket-qua::'])
  assert.equal(given!.moTa, 'Trang Tổng quan, kỳ 30 ngày')
  assert.deepEqual(ev.at(-1)![1].trang, { loai: 'tong-quan', ky: 30 })
  assert.equal(ev.at(-1)![1].nguCanhLoi, false)

  const down = await harness(t, { ask: async (_u, _q, { nguCanh }) => { given = nguCanh; return { answer: { text: 'a', by: 'mau' }, citations: [], steps: [], search: null } }, docTrang: async () => null })
  const ev2 = events((await down.call('POST', '/api/tro-ly/suy-luan', { cau: 'hồ sơ này ổn không?', trang: 'ho-so', id: '07a34093-dcfa-11f1-9bfd-4276d83d2a5f' })).body)
  assert.equal(given, null)
  assert.equal(ev2.at(-1)![1].nguCanhLoi, true)
  assert.equal(ev2.at(-1)![1].trang, null)
})

test('the live reading passes the previous turn and the asker\'s task reader to Hỏi đáp', async (t) => {
  let opts: { truoc?: PreviousTurn | null; nguon?: LiveSources | null } | undefined
  const { call } = await harness(t, { ask: async (_u, _q, o) => { opts = o; return { answer: { text: 'a', by: 'ai' }, citations: [], steps: [], search: null } } })
  const truoc = { cau: 'Năm 2026 có bao nhiêu đề nghị bị từ chối?', traLoi: 'Có 3.' }
  await call('POST', '/api/tro-ly/suy-luan', { cau: 'Còn 2025?', truoc })
  assert.deepEqual(opts!.truoc, truoc)
  assert.equal(typeof opts!.nguon!.viecCho, 'function')
})

test('a request to do something on a page comes back as a card to confirm, and Hỏi đáp is not asked', async (t) => {
  const tried: Array<[string, PageRef | null]> = []
  const lamGiup = {
    thu: async ({ text, trang }: { text: string; trang: PageRef | null }) => (tried.push([text, trang]), text.startsWith('duyệt')
      ? { answer: { text: 'Duyệt nhanh 2 hồ sơ. Bạn xem lại rồi bấm xác nhận.', by: 'tro-ly' }, hanhDong: { viec: 'duyet-nhanh' as const, tieuDe: 'Duyệt nhanh 2 hồ sơ', muc: [] } as unknown as LamGiupResult['hanhDong'] }
      : null),
    goiY: async () => ({ cau: 'duyệt giúp các hồ sơ hợp lệ', nhan: 'Có 2 hồ sơ duyệt nhanh được, xem?' }),
  }
  const { asked, seen, call } = await harness(t, { lamGiup, docTrang: async () => ({ moTa: 'Việc cần làm', facts: [] }) })
  const ev = events((await call('POST', '/api/tro-ly/suy-luan', { cau: 'duyệt giúp các hồ sơ hợp lệ', trang: 'hop-viec' })).body)
  assert.deepEqual(ev.map(([e, d]) => `${e}:${d.ma ?? ''}`), ['buoc:trang', 'buoc:trang', 'buoc:lam-giup', 'ket-qua:'])
  const out = ev.at(-1)![1]
  assert.equal(out.hanhDong!.viec, 'duyet-nhanh')
  assert.equal(out.cach, 'lam-giup')
  assert.deepEqual(out.trang, { loai: 'hop-viec' })
  assert.equal(asked.length, 0)
  assert.equal((seen.find((s) => s[2] === '/data/rpc/tro_ly_ghi')![3]!.p as { ket_qua: string }).ket_qua, 'tra-loi')
  // A question on the same page, or any sentence without a page, still goes to Hỏi đáp.
  assert.equal(events((await call('POST', '/api/tro-ly/suy-luan', { cau: 'ngân sách còn bao nhiêu', trang: 'hop-viec' })).body).at(-1)![1].answer!.by, 'ai')
  await call('POST', '/api/tro-ly/suy-luan', { cau: 'duyệt giúp các hồ sơ hợp lệ' })
  assert.equal(tried.length, 2)
  assert.equal(asked.length, 2)
  assert.deepEqual((await call('GET', '/api/tro-ly/goi-y-viec?trang=hop-viec')).json(), { cau: 'duyệt giúp các hồ sơ hợp lệ', nhan: 'Có 2 hồ sơ duyệt nhanh được, xem?' })
  assert.deepEqual((await call('GET', '/api/tro-ly/goi-y-viec?trang=tong-quan')).json(), {})
})

test('a slow answer keeps the stream open with comment lines, which a reader of events skips', async (t) => {
  const { call } = await harness(t, { pingMs: 10, ask: async () => { await new Promise((r) => setTimeout(r, 60)); return { answer: { text: 'a', by: 'ai' }, citations: [], steps: [], search: null } } })
  const res = await call('POST', '/api/tro-ly/suy-luan', { cau: 'ngân sách còn bao nhiêu' })
  assert.match(res.body, /^: ping$/m)
  assert.deepEqual(events(res.body).map(([e]) => e), ['ket-qua'])
})

test('capability and condition queries answer via SSE without calling model, docTrang, /api/tasks, or deNghi, and respect real user permissions', async (t) => {
  let modelCalls = 0
  let pageReads = 0
  let taskReads = 0
  let draftCalls = 0
  let lamGiupCalls = 0
  let currentUser = { username: 'tp.mkt', name: 'Trưởng phòng MKT', roles: ['nhan-vien', 'tp-mkt'], token: 'user' }
  const gw = async (_token: string, path: string) => {
    if (path === '/data/rpc/tro_ly_ghi') return null
    if (path.startsWith('/data/vai_tro')) return [{ ma: 'nhan-vien', ten: 'Nhân viên', phong_ban: '' }, { ma: 'tp-mkt', ten: 'Trưởng phòng Marketing', phong_ban: 'Phòng Marketing' }]
    if (path.startsWith('/data/ns_don_vi')) return [{ ma_dv: 'mkt', ten: 'Phòng Marketing', nhom_truong: 'tp-mkt' }]
    if (path.startsWith('/workflow/repository/process-definitions')) return { data: [{ id: 'mua-sam:1:a', key: 'mua-sam', name: 'Đề nghị mua sắm' }] }
    if (path.endsWith('/identitylinks')) return [{ type: 'candidate', group: 'nhan-vien' }]
    if (path.includes('/tasks')) { taskReads++; throw new Error('must not scan tasks on capability query') }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({
    logger: false, gw, bffToken: async () => 'service',
    hoiDap: { ask: async () => { modelCalls++; throw new Error('must not call model on capability query') } },
    deNghi: { soan: async () => { draftCalls++; throw new Error('must not draft on capability query') } },
    docTrang: async () => { pageReads++; throw new Error('must not scan page/inbox on capability query') },
    lamGiup: { thu: async () => { lamGiupCalls++; throw new Error('must not call lamGiup on capability query') }, goiY: async () => null },
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async () => currentUser,
  } as unknown as AppDeps)
  app.processCatalog = async () => [{ id: 'mua-sam:1:a', key: 'mua-sam', name: 'Đề nghị mua sắm' }]
  t.after(() => app.close())
  const ask = (cau: string) => app.inject({ method: 'POST', url: '/api/tro-ly/suy-luan', payload: { cau, trang: 'hop-viec' }, headers: { authorization: 'Bearer test' } })

  // 1) Screenshot question for reviewer+sender
  const ev1 = events((await ask('Hiện tại bạn có thể giúp tôi duyệt đề nghị và tạo đề nghị được không?')).body)
  const out1 = ev1.at(-1)![1]
  assert.equal(out1.cach, 'kha-nang')
  assert.deepEqual(out1.khaNang!.muc!.map((m) => m.id), ['duyet-nhanh', 'soan-de-nghi'])
  assert.equal(out1.deNghi, null)

  // 2) Same question for sender-only account
  currentUser = { username: 'nv.mkt', name: 'Nhân viên MKT', roles: ['nhan-vien'], token: 'user' }
  const ev2 = events((await ask('Hiện tại bạn có thể giúp tôi duyệt đề nghị và tạo đề nghị được không?')).body)
  const out2 = ev2.at(-1)![1]
  assert.deepEqual(out2.khaNang!.muc!.map((m) => m.id), ['soan-de-nghi'])
  assert.equal(out2.khaNang!.gioiHan![0].id, 'duyet-nhanh')

  // 3) Condition question even when inbox is never scanned
  currentUser = { username: 'tp.mkt', name: 'Trưởng phòng MKT', roles: ['nhan-vien', 'tp-mkt'], token: 'user' }
  const ev3 = events((await ask('Khi nào hồ sơ được duyệt nhanh?')).body)
  const out3 = ev3.at(-1)![1]
  assert.equal(out3.khaNang!.loai, 'dieu-kien-duyet-nhanh')
  assert.equal(out3.khaNang!.dieuKien!.length, 4)

  // 4) General question
  const ev4 = events((await ask('Bạn làm được gì?')).body)
  const out4 = ev4.at(-1)![1]
  assert.equal(out4.khaNang!.loai, 'tong-quat')
  assert.equal(out4.khaNang!.macDinh, 3)

  assert.equal(modelCalls, 0, 'zero LLM calls on capability queries')
  assert.equal(pageReads, 0, 'zero docTrang / inbox scans on capability queries')
  assert.equal(taskReads, 0, 'zero /tasks calls on capability queries')
  assert.equal(draftCalls, 0, 'zero draft calls on capability queries')
  assert.equal(lamGiupCalls, 0, 'zero lamGiup calls on capability queries')
})

test('real drafting need and approval criteria still route to existing drafting and approval flows on hop-viec', async (t) => {
  const drafted: string[] = []
  const approved: string[] = []
  const { call } = await harness(t, {
    docTrang: async () => ({ moTa: 'Việc cần làm: 1 việc', facts: [] }),
    lamGiup: {
      thu: async ({ text }) => {
        if (text.includes('hợp lệ dưới 5 triệu')) {
          approved.push(text)
          return { answer: { text: 'Duyệt nhanh 1 hồ sơ.', by: 'tro-ly' }, hanhDong: { viec: 'duyet-nhanh' as const, tieuDe: 'Duyệt nhanh 1 hồ sơ', muc: [] } as unknown as LamGiupResult['hanhDong'] }
        }
        return null
      },
      goiY: async () => null,
    },
    ask: async (_u, q) => ({ answer: { text: 'Có thể gửi.', by: 'tra-thang' }, citations: [], steps: [], search: null, chi: { moTa: q, soTien: 1_500_000, goiY: { muc: 'ok', chips: [] } } }),
    deNghi: { soan: async (_u, q) => (drafted.push(q), { processId: 'mua-sam:1:a', key: 'mua-sam', name: 'Đề nghị mua sắm', values: { title: 'Mua 4 hộp mực', soTien: 1500000 }, conThieu: [], buocDuyet: [], dieu: [], boi: 'tu-khoa' }) },
  })
  const evDraft = events((await call('POST', '/api/tro-ly/suy-luan', { cau: 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu', trang: 'hop-viec' })).body)
  assert.equal(evDraft.at(-1)![1].deNghi!.key, 'mua-sam')
  assert.deepEqual(drafted, ['Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu'])

  const evApp = events((await call('POST', '/api/tro-ly/suy-luan', { cau: 'Duyệt giúp các hồ sơ hợp lệ dưới 5 triệu được không?', trang: 'hop-viec' })).body)
  assert.equal(evApp.at(-1)![1].hanhDong!.viec, 'duyet-nhanh')
  assert.equal(approved.length, 1)
})

test('multi-turn draft edit via nhap updates active draft without hitting lamGiup or docTrang; distinct need starts a new draft; fresh talk separates context', async (t) => {
  const edited: Array<[string, string]> = []
  const drafted: string[] = []
  let lamGiupCalls = 0
  let pageReads = 0
  const { call } = await harness(t, {
    docTrang: async () => { pageReads++; return { moTa: 'Việc cần làm', facts: [] } },
    lamGiup: { thu: async () => { lamGiupCalls++; return null }, goiY: async () => null },
    ask: async (_u, q) => ({ answer: { text: `đáp: ${q}`, by: 'tra-thang' }, citations: [], steps: [], search: null,
      ...(q.includes('5 triệu') ? { chi: { moTa: q, soTien: 5_000_000, goiY: { muc: 'ok', chips: [] } } } : {}) }),
    deNghi: {
      soan: async (_u, q) => (drafted.push(q), { requestId: 'r2', processId: 'tam-ung:1:a', key: 'tam-ung', name: 'Đề nghị tạm ứng', values: { title: q, soTien: 5_000_000 }, muc: [], conThieu: ['Ngày dự kiến hoàn ứng'], buocDuyet: [], dieu: [], boi: 'tu-khoa' }),
      sua: async (_u, nhap, q) => (edited.push([nhap.key, q]), {
        answer: { text: 'Đã cập nhật mục Thuyết minh trên bản nháp.', by: 'tro-ly' },
        deNghi: { requestId: 'r1', processId: 'mua-sam:1:a', key: nhap.key, name: 'Đề nghị mua sắm', values: { ...nhap.values, note: 'Kho chỉ còn một hộp dự phòng' },
          muc: [{ id: 'title', ten: 'Nội dung đề nghị', giaTri: nhap.values.title as string }, { id: 'soTien', ten: 'Số tiền (đồng)', giaTri: '1.500.000 đ' }, { id: 'note', ten: 'Thuyết minh', giaTri: 'Kho chỉ còn một hộp dự phòng' }],
          daCapNhat: ['note'], conThieu: ['Mã số thuế nhà cung cấp'], buocDuyet: [], dieu: [], boi: 'cap-nhat' },
      }),
    },
  })

  const nhap = { key: 'mua-sam', values: { title: 'Mua 4 hộp mực cho Kho', soTien: 1_500_000 } }
  // 1) Follow-up edit on hop-viec with active draft -> calls deNghi.sua directly, skipping lamGiup & docTrang
  const evEdit = events((await call('POST', '/api/tro-ly/suy-luan', { cau: 'Bổ sung lý do là kho chỉ còn một hộp dự phòng', trang: 'hop-viec', nhap })).body)
  const outEdit = evEdit.at(-1)![1]
  assert.equal(outEdit.cach, 'sua-nhap')
  assert.equal(outEdit.deNghi!.values.soTien, 1_500_000)
  assert.equal(outEdit.deNghi!.values.note, 'Kho chỉ còn một hộp dự phòng')
  assert.deepEqual(edited, [['mua-sam', 'Bổ sung lý do là kho chỉ còn một hộp dự phòng']])
  assert.equal(lamGiupCalls, 0)
  assert.equal(pageReads, 0)

  // 2) Distinct second business need even while old draft is in talk -> starts a new draft via deNghi.soan
  const evNew = events((await call('POST', '/api/tro-ly/suy-luan', { cau: 'Tạm ứng 5 triệu đi công tác Hà Nội', trang: 'hop-viec', nhap })).body)
  assert.equal(evNew.at(-1)![1].deNghi!.key, 'tam-ung')
  assert.deepEqual(drafted, ['Tạm ứng 5 triệu đi công tác Hà Nội'])

  // 3) After "Trò chuyện mới" (no nhap) -> same sentence does NOT call deNghi.sua
  const editedBefore = edited.length
  await call('POST', '/api/tro-ly/suy-luan', { cau: 'Bổ sung lý do là kho chỉ còn một hộp dự phòng' })
  assert.equal(edited.length, editedBefore)

  // 4) Entry via "Soạn đề nghị" (soan) without money still drafts via deNghi.soan
  const evPrompted = events((await call('POST', '/api/tro-ly/suy-luan', { cau: 'Mua 4 hộp mực cho Kho', soan: true })).body)
  assert.equal(evPrompted.at(-1)![1].deNghi!.key, 'tam-ung')
  assert.equal(drafted.at(-1), 'Mua 4 hộp mực cho Kho')
})

test('a question is never drafted, also when it names an amount; what it checked is still said', async (t) => {
  const drafted: string[] = []
  const { call } = await harness(t, {
    ask: async (_u, q) => ({ answer: { text: 'Trong ngân sách.', by: 'tra-thang' }, citations: [], steps: [], search: null, chi: { moTa: q, soTien: 45_000_000, goiY: { muc: 'ok', chips: [] } } }),
    deNghi: { soan: async (_u, q) => (drafted.push(q), { processId: 'mua-sam:1:a', key: 'mua-sam', name: 'Đề nghị mua sắm', values: {}, conThieu: [], buocDuyet: [], dieu: [], boi: 'tu-khoa' }) },
  })
  const last = events((await call('POST', '/api/tro-ly/suy-luan', { cau: 'muốn mua máy in 45tr được không và làm sao' })).body).at(-1)![1]
  assert.deepEqual([drafted, last.deNghi], [[], null])
  assert.match((last.answer as { text: string }).text, /^Trong ngân sách\. Muốn gửi thì mở Tạo đề nghị/)
})

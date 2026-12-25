// SPDX-License-Identifier: Apache-2.0
// Questions over the graph (spec 9 D3): the plan is checked against the catalog, every read runs as the asker, the model
// reads whitelisted facts only, and its answer is kept only when citations and numbers match those facts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HttpError } from '../../errors.ts'
import type { GwOptions } from '../../infra/platform.ts'
import { createHoiDap, tokensOf, phrasesOf, keywordLine, periodOf } from '../hoi-dap.ts'
import { budgetShares } from '../format.ts'
import type { BulletinData, ChatFn, ChatMessage, ChatReply, Embedder, HoiDapAskResponse, HoiDapFact, HoiDapStepEvent } from '../types.ts'

const USER = { username: 'tp.mkt', token: 'user-token' }
const CATALOG = {
  units: [{ code: 'mkt', name: 'Phòng Marketing' }, { code: 'kd', name: 'Phòng Kinh doanh' }], processes: [{ key: 'mua-sam', name: 'Mua sắm' }],
  categories: [{ code: 'qc', name: 'Quảng cáo' }], vendors: [{ key: 'Vendor:stk:0123456789', name: 'Công ty Quảng Cáo Sao' }],
  years: [2025, 2026], expense: true,
}
const REQ = { key: 'Request:pi:p1', label: 'Quảng cáo mạng xã hội', score: 0.9, props: {
  amount: 12_000_000, unit: 'mkt', category: 'qc', vendor: null as string | null, vendorName: 'Báo Tuổi Trẻ' as string | null, submitter: 'nv.mkt', status: 'approved', reviewed: true,
  submittedAt: '2026-03-05', decidedAt: '2026-03-07', title: 'Quảng cáo mạng xã hội', reasons: ['Thiếu báo giá', 'Bổ sung hợp đồng'], process: 'mua-sam', year: 2026 } }

type PromptPayload = { facts: HoiDapFact[]; [k: string]: unknown }
type HarnessOpts = {
  plan?: unknown
  answer?: ((c: PromptPayload) => unknown) | Record<string, unknown> | Error
  rows?: unknown[] | ((p: Record<string, unknown>) => { total: number; rows: unknown[] })
  embedder?: Embedder
  gwFail?: (path: string, p: Record<string, unknown> | undefined) => boolean
  nut?: unknown
  similar?: unknown[]
  tongHop?: unknown | ((p: Record<string, unknown>) => unknown)
  catalog?: Record<string, unknown>
  catalogFail?: boolean
  budget?: Record<string, unknown> | unknown[]
  lyDo?: unknown
  now?: Date
  duongTat?: boolean
  docLech?: () => Promise<Pick<BulletinData, 'contacts' | 'conflicts'>>
}

function harness({ plan, answer, rows = [REQ], embedder, gwFail = () => false, nut = null, similar = [], tongHop, catalog = CATALOG, catalogFail = false, budget = {}, lyDo, now = new Date('2026-12-31T18:00:00Z'), duongTat = false, docLech }: HarnessOpts = {}) {
  const calls: Array<{ token: string; path: string; p: Record<string, unknown> | undefined }> = []
  const prompts: ChatMessage[][] = []
  const warns: unknown[][] = []
  const gw = async (token: string, path: string, opts: GwOptions = {}) => {
    calls.push({ token, path, p: (opts.body as { p?: Record<string, unknown> } | undefined)?.p })
    if (gwFail(path, (opts.body as { p?: Record<string, unknown> } | undefined)?.p)) throw Object.assign(new HttpError(502, 'Nền tảng từ chối yêu cầu'), { detail: 'POST -> 500' })
    const name = path.slice('/data/rpc/'.length)
    if (name === 'ekg_hoi_danh_muc') { if (catalogFail) throw new Error('catalog down'); return catalog }
    if (name === 'ekg_hoi_ho_so') return typeof rows === 'function' ? rows((opts.body as { p: Record<string, unknown> }).p) : { total: rows.length, rows }
    if (name === 'ekg_hoi_tong_hop') return (typeof tongHop === 'function' ? tongHop((opts.body as { p: Record<string, unknown> }).p) : tongHop) ?? { count: 3, amount: 30_000_000, groups: [{ group: 'mkt', label: 'Phòng Marketing', count: 3, amount: 30_000_000 }] }
    if (name === 'ekg_hoi_ngan_sach') return Array.isArray(budget) ? budget : [{ key: 'Budget:mkt:2026', label: 'Ngân sách Phòng Marketing 2026', unit: 'mkt', year: 2026, limit: 600_000_000, headThreshold: 50_000_000, approved: 500_000_000, pending: 20_000_000, ...budget }]
    if (name === 'ekg_hoi_nut') return nut
    if (name === 'ekg_hoi_tuong_tu') return similar
    if (name === 'ekg_hoi_ly_do') return lyDo ?? { count: 0, groups: [] }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const call = (name: string, args: unknown): ChatReply => ({ tool_calls: [{ function: { name, arguments: JSON.stringify(args) } }] })
  const chat: ChatFn = async (messages, tools) => {
    prompts.push(messages)
    const name = tools![0].function.name
    const given = name === 'lap_ke_hoach' ? plan : answer
    if (given instanceof Error) throw given
    return call(name, typeof given === 'function' ? (given as (c: PromptPayload) => unknown)(JSON.parse(messages[1].content)) : given)
  }
  const log = { warn: (...a: unknown[]) => warns.push(a), info() {}, error() {} }
  const hoiDap = createHoiDap({ gw, chat, embedder, log, now: () => now, duongTat, docLech })
  const rpcs = (name: string) => calls.filter((c) => c.path === `/data/rpc/${name}`)
  return { hoiDap, calls, prompts, warns, rpcs }
}
const FIND = { buoc: [{ cong_cu: 'tim_ho_so', tu_khoa: 'quảng cáo' }] }
const GOOD = { cau_tra_loi: 'Đề nghị quảng cáo 12.000.000 đ đã được duyệt ngày 07/03/2026.', trich_dan: ['Request:pi:p1'], du_du_lieu: true }

test('every read runs with the asking user\'s token', async () => {
  const h = harness({ plan: { buoc: [{ cong_cu: 'tim_ho_so' }, { cong_cu: 'tong_hop' }, { cong_cu: 'ngan_sach' }] }, answer: GOOD })
  const out = await h.hoiDap.ask(USER, 'Năm nay phòng mình đã chi bao nhiêu cho quảng cáo?')
  assert.equal(out.answer.by, 'ai')
  assert.deepEqual(new Set(h.calls.map((c) => c.path)), new Set(['ekg_hoi_danh_muc', 'ekg_hoi_ho_so', 'ekg_hoi_tong_hop', 'ekg_hoi_ngan_sach'].map((n) => `/data/rpc/${n}`)))
  assert.ok(h.calls.every((c) => c.token === 'user-token'))
})

test('the plan is checked again in code: unknown codes, unknown tools, extra steps, xem outside the catalog', async () => {
  let h = harness({ plan: { buoc: [{ cong_cu: 'tim_ho_so', don_vi: 'khong-co', so_tien_tu: 1.5 }, { cong_cu: 'xoa' }, { cong_cu: 'ngan_sach' },
    { cong_cu: 'tong_hop' }] }, answer: GOOD })
  let out = await h.hoiDap.ask(USER, 'Chi quảng cáo')
  assert.deepEqual(out.steps.map((s) => s.tool), ['tim_ho_so', 'ngan_sach'], 'xoa skipped, the 4th step dropped')
  assert.match(out.steps[0].label, /không rõ đơn vị/)
  const p = h.rpcs('ekg_hoi_ho_so')[0].p!
  assert.equal('unit' in p, false)
  assert.equal('min' in p, false)
  assert.equal(h.rpcs('ekg_hoi_tong_hop').length, 0)

  h = harness({ plan: { buoc: [{ cong_cu: 'xem', doi_tuong_loai: 'don_vi', doi_tuong: 'khac' }, { cong_cu: 'xem', doi_tuong: 'mkt' }] }, answer: GOOD })
  out = await h.hoiDap.ask(USER, 'Phòng khác thế nào?')
  assert.equal(out.answer.by, 'mau', 'zero valid steps')
  assert.equal(h.rpcs('ekg_hoi_nut').length, 0)
  assert.match(out.answer.text, /^Trợ lý chưa trả lời được câu này\./, 'a request that does not match is no source')
  assert.deepEqual(out.citations, [])
})

test('each tool maps to its function and parameters', async () => {
  const h = harness({ plan: { buoc: [
    { cong_cu: 'tim_ho_so', don_vi: 'mkt', quy_trinh: 'mua-sam', loai_chi: 'qc', nha_cung_cap: 'ncc-1', trang_thai: 'tu-choi', nam: 2026, so_tien_tu: 1_000_000, so_tien_den: 50_000_000 },
    { cong_cu: 'tong_hop', nhom_theo: 'nha_cung_cap', trang_thai: 'dang-cho' },
    { cong_cu: 'ngan_sach', don_vi: 'mkt' },
  ] }, answer: GOOD })
  await h.hoiDap.ask(USER, 'Các đề nghị bị từ chối')
  assert.deepEqual(h.rpcs('ekg_hoi_ho_so')[0].p, { unit: 'mkt', process: 'mua-sam', category: 'qc', vendor: 'Vendor:stk:0123456789', status: 'rejected',
    year: 2026, min: 1_000_000, max: 50_000_000, limit: 8, tokens: ['de', 'nghi', 'bi', 'choi'] })
  assert.deepEqual(h.rpcs('ekg_hoi_tong_hop')[0].p, { status: 'pending', by: 'vendor' })
  assert.deepEqual(h.rpcs('ekg_hoi_ngan_sach')[0].p, { unit: 'mkt', year: 2027 }, 'the current year in Vietnam time')
  const planPrompt = h.prompts[0][1].content
  assert.doesNotMatch(planPrompt, /0123456789/, 'a vendor key holding a bank account never reaches the model')
  assert.deepEqual(JSON.parse(planPrompt).danhMuc.nha_cung_cap, [{ ma: 'ncc-1', ten: 'Công ty Quảng Cáo Sao' }])

  const t = harness({ plan: { buoc: [{ cong_cu: 'tong_hop', nhom_theo: 'xx' }, { cong_cu: 'xem', doi_tuong_loai: 'nha_cung_cap', doi_tuong: 'ncc-1' },
    { cong_cu: 'xem', doi_tuong_loai: 'loai_chi', doi_tuong: 'qc' }] }, answer: GOOD })
  await t.hoiDap.ask(USER, 'Nhà cung cấp quảng cáo')
  assert.equal(t.rpcs('ekg_hoi_tong_hop')[0].p!.by, 'unit', 'default group')
  assert.deepEqual(t.rpcs('ekg_hoi_nut').map((c) => c.p), [{ key: 'Vendor:stk:0123456789' }, { key: 'Category:qc' }])

  const v = harness({ plan: { buoc: [{ cong_cu: 'xem', doi_tuong_loai: 'nha_cung_cap', doi_tuong: 'ncc-1' }, { cong_cu: 'tong_hop', nhom_theo: 'nha_cung_cap' }] },
    answer: { cau_tra_loi: 'Có một nhà cung cấp.', trich_dan: ['ncc-1'], du_du_lieu: true },
    nut: { key: 'Vendor:stk:0123456789', kind: 'Vendor', label: 'Công ty Quảng Cáo Sao', props: {}, links: [] },
    tongHop: { count: 1, amount: 5, groups: [{ group: 'Vendor:stk:0123456789', label: 'Công ty Quảng Cáo Sao', count: 1, amount: 5 }] } })
  const out = await v.hoiDap.ask(USER, 'Nhà cung cấp nào?')
  assert.doesNotMatch(v.prompts[1][1].content, /0123456789/, 'nor through a fact id of the answer call')
  assert.deepEqual(out.citations.map((c) => c.key), ['Vendor:stk:0123456789'])

  const empty = harness({ plan: FIND, rows: [], answer: { cau_tra_loi: 'Không có đề nghị nào khớp.', trich_dan: [], du_du_lieu: false } })
  const none = await empty.hoiDap.ask(USER, 'Có đề nghị bị từ chối nào không?')
  assert.deepEqual(none.answer, { text: 'Không có đề nghị nào khớp.', by: 'ai' }, 'an empty result is still answered by the model')
})

test('semantic search with one embed call, keyword search when it is off, fails or finds nothing', async () => {
  const embeds: unknown[] = []
  const on: Embedder = { enabled: true, model: 'embeddinggemma', embed: async (texts, o) => { embeds.push([texts, o]); return [[0.1, 0.2]] } }
  let h = harness({ plan: FIND, answer: GOOD, embedder: on })
  let out = await h.hoiDap.ask(USER, 'Chi quảng cáo')
  assert.deepEqual(embeds, [[['quảng cáo'], { kind: 'query' }]])
  assert.deepEqual(h.rpcs('ekg_hoi_ho_so').map((c) => c.p), [{ limit: 8, vec: [0.1, 0.2], model: 'embeddinggemma' }])
  assert.equal(out.search, 'semantic')

  h = harness({ plan: FIND, answer: GOOD, embedder: on, rows: (p) => (p.vec ? { total: 0, rows: [] } : { total: 1, rows: [REQ] }) })
  out = await h.hoiDap.ask(USER, 'Chi quảng cáo')
  assert.deepEqual(h.rpcs('ekg_hoi_ho_so').map((c) => c.p!.tokens), [undefined, ['quang', 'cao']])
  assert.equal(out.search, 'keyword')

  h = harness({ plan: FIND, answer: GOOD, embedder: { ...on, embed: async () => { throw new Error('down') } } })
  out = await h.hoiDap.ask(USER, 'Chi quảng cáo')
  assert.deepEqual(h.rpcs('ekg_hoi_ho_so').map((c) => c.p!.tokens), [['quang', 'cao']])
  assert.equal(out.search, 'keyword')

  h = harness({ plan: { buoc: [{ cong_cu: 'ngan_sach' }] }, answer: { ...GOOD, cau_tra_loi: 'Ngân sách còn 80.000.000 đ.', trich_dan: ['Budget:mkt:2026'] } })
  out = await h.hoiDap.ask(USER, 'Ngân sách còn bao nhiêu?')
  assert.equal(out.search, null)
  assert.equal(out.answer.by, 'ai')
})

test('the model reads facts: no username, amounts and dates as shown, at most 30', async () => {
  const many = Array.from({ length: 15 }, (_, i) => ({ ...REQ, key: `Request:pi:p${i}` }))
  const h = harness({ plan: { buoc: [{ cong_cu: 'tim_ho_so' }, { cong_cu: 'tim_ho_so', tu_khoa: 'khác' }, { cong_cu: 'tong_hop' }] }, answer: GOOD,
    rows: (p) => ({ total: 8, rows: (p.tokens as string[]).includes('khac') ? many.map((r) => ({ ...r, key: `${r.key}b` })) : many }) })
  await h.hoiDap.ask(USER, 'Chi quảng cáo')
  const content = h.prompts[1][1].content
  assert.doesNotMatch(content, /nv\.mkt|submitter/)
  const { facts } = JSON.parse(content) as PromptPayload
  const f = facts.find((x) => x.id === 'Request:pi:p0')!
  assert.deepEqual(f.chiTiet, ['Số tiền: 12.000.000 đ', 'Đơn vị: Phòng Marketing', 'Loại chi: Quảng cáo', 'Nhà cung cấp: Báo Tuổi Trẻ', 'Ngày gửi: 05/03/2026',
    'Trạng thái: Đã duyệt', 'Ngày quyết định: 07/03/2026', 'Tiêu đề: Quảng cáo mạng xã hội', 'Lý do: Thiếu báo giá; Bổ sung hợp đồng'])
  assert.equal(f.loai, 'Đề nghị')
  assert.equal(facts.length, 30, '15 + 15 rows and 2 aggregates, cut at 30')
})

test('guards: unknown citation, enough-data claim without a citation, a number not in the facts, a long answer', async () => {
  for (const answer of [
    { ...GOOD, trich_dan: ['Request:pi:khac'] },
    { ...GOOD, trich_dan: [] },
    { ...GOOD, cau_tra_loi: 'Đã chi 15.000.000 đ.' },
    { ...GOOD, cau_tra_loi: 'a'.repeat(1201) },
    { ...GOOD, cau_tra_loi: 'Một khoản 12 triệu.' },
    { ...GOOD, cau_tra_loi: 'Phòng có 12 đề nghị.' },
    { ...GOOD, cau_tra_loi: 'Có 000 đề nghị.' },
  ]) {
    const h = harness({ plan: FIND, answer })
    const out = await h.hoiDap.ask(USER, 'Chi quảng cáo')
    assert.equal(out.answer.by, 'mau', JSON.stringify(answer).slice(0, 80))
    assert.equal(h.warns.length, 1)
  }
  const ok = await harness({ plan: FIND, answer: GOOD }).hoiDap.ask(USER, 'Có đề nghị 15.000.000 đ nào không?')
  assert.equal(ok.answer.by, 'ai', 'a number of the question is allowed')
})

test('a valid answer keeps the citations in its order; an aggregate opens the catalog node it groups by', async () => {
  const h = harness({ plan: { buoc: [{ cong_cu: 'tim_ho_so' }, { cong_cu: 'tong_hop' }] },
    answer: { cau_tra_loi: 'Phòng Marketing có 3 đề nghị, tổng 30.000.000 đ; một khoản 12.000.000 đ.', trich_dan: ['tong-hop:2:mkt', 'Request:pi:p1', 'tong-hop:2:mkt'], du_du_lieu: true } })
  const out = await h.hoiDap.ask(USER, 'Phòng mình chi bao nhiêu?')
  assert.equal(out.answer.by, 'ai')
  assert.deepEqual(out.citations, [
    { key: 'Unit:mkt', kind: 'TongHop', kindLabel: 'Tổng hợp', label: 'Phòng Marketing', line: 'Số đề nghị: 3 · Tổng tiền: 30.000.000 đ', open: true },
    { key: 'Request:pi:p1', kind: 'Request', kindLabel: 'Đề nghị', label: 'Quảng cáo mạng xã hội', line: 'Số tiền: 12.000.000 đ · Đơn vị: Phòng Marketing', open: true },
  ])
  assert.deepEqual(out.steps, [{ tool: 'tim_ho_so', label: 'Tìm hồ sơ', count: 1 }, { tool: 'tong_hop', label: 'Tổng hợp theo đơn vị', count: 3 }])
})

test('an empty plan is outside the data: plain answer, no rows, no citations; only invalid steps keep the old fallback', async () => {
  const h = harness({ plan: { buoc: [] }, answer: GOOD })
  const out = await h.hoiDap.ask(USER, 'phòng marketing doanh thu tháng này bao nhiêu')
  assert.match(out.answer.text, /^Câu này nằm ngoài dữ liệu mình có\./)
  assert.equal(out.answer.by, 'mau')
  assert.deepEqual(out.citations, [])
  assert.deepEqual(out.steps, [])
  assert.equal(out.search, null)
  assert.equal(h.rpcs('ekg_hoi_ho_so').length, 0)
  const bad = await harness({ plan: { buoc: [{ cong_cu: 'xoa' }] }, answer: GOOD }).hoiDap.ask(USER, 'Chi quảng cáo')
  assert.match(bad.answer.text, /^Trợ lý chưa hiểu hết câu này\. Đây là các đề nghị có tên khớp/)
  assert.equal(bad.citations.length, 1)
})
test('the model failing falls back with one warning, never a throw; a graph failure is a 502', async () => {
  for (const [plan, answer] of [[new Error('down'), GOOD], [FIND, new Error('down')], [{ nope: 1 }, GOOD]]) {
    const h = harness({ plan, answer })
    const out = await h.hoiDap.ask(USER, 'Chi quảng cáo')
    assert.equal(out.answer.by, 'mau')
    assert.equal(h.warns.length, 1)
  }
  const none = await harness({ plan: new Error('down'), rows: [] }).hoiDap.ask(USER, 'Chi quảng cáo')
  assert.match(none.answer.text, /^Trợ lý chưa trả lời được câu này\.\nCần việc khác, hãy hỏi trưởng phòng của bạn\.$/)
  assert.deepEqual(none.citations, [])
  assert.equal(none.search, 'keyword')

  const some = harness({ plan: { buoc: [{ cong_cu: 'tim_ho_so' }, { cong_cu: 'ngan_sach' }] }, answer: { ...GOOD, cau_tra_loi: 'Ngân sách còn 80.000.000 đ.', trich_dan: ['Budget:mkt:2026'] },
    gwFail: (path) => path.endsWith('ekg_hoi_ho_so') })
  const out = await some.hoiDap.ask(USER, 'Chi quảng cáo')
  assert.equal(out.answer.by, 'ai')
  assert.equal(out.steps[0].count, 0)

  const all = harness({ plan: FIND, answer: GOOD, gwFail: (path) => path.endsWith('ekg_hoi_ho_so') })
  await assert.rejects(all.hoiDap.ask(USER, 'Chi quảng cáo'), (e) => (e as HttpError).status === 502 && (e as HttpError).message === 'Chưa tra cứu được dữ liệu, hãy thử lại sau')
})

test('keyword tokens: folded, no stop words, length 2 or more, at most 12', () => {
  assert.deepEqual(tokensOf('Năm nay phòng mình đã chi bao nhiêu cho quảng cáo?'), ['quang', 'cao'])
  assert.deepEqual(tokensOf('a b xe'), ['xe'])
  assert.equal(tokensOf(Array.from({ length: 20 }, (_, i) => `tu${i}`).join(' ')).length, 12)
})

test('the node card: 404 when hidden, whitelisted facts, labelled links, no person', async () => {
  await assert.rejects(harness().hoiDap.node(USER, 'Request:pi:x'), (e) => (e as HttpError).status === 404 && (e as HttpError).message === 'Không có dữ liệu này hoặc bạn không được xem')
  const h = harness({ nut: { key: 'Request:pi:p1', kind: 'Request', label: 'Quảng cáo', props: REQ.props, links: [
    { edge: 'chargedTo', dir: 'out', key: 'Budget:mkt:2026', kind: 'Budget', label: 'Ngân sách 2026' },
    { edge: 'on', dir: 'in', key: 'Decision:pi:p1:0', kind: 'Decision', label: 'Duyệt' },
    { edge: 'submittedBy', dir: 'out', key: 'Person:kc:nv.mkt', kind: 'Person', label: 'Nguyễn Văn A' },
    { edge: 'atStep', dir: 'out', key: 'Step:mua-sam:x', kind: 'Step', label: 'Bước x' },
  ] } })
  const card = await h.hoiDap.node(USER, 'Request:pi:p1')
  assert.equal(card.kindLabel, 'Đề nghị')
  assert.deepEqual(card.facts.slice(0, 2), [{ name: 'Số tiền', value: '12.000.000 đ' }, { name: 'Đơn vị', value: 'Phòng Marketing' }])
  assert.ok(card.facts.some((f) => f.name === 'Trạng thái' && f.value === 'Đã duyệt'))
  assert.doesNotMatch(JSON.stringify(card), /submitter|nv\.mkt/)
  assert.deepEqual(card.links.map((l) => l.edgeLabel), ['Tính vào ngân sách', 'Quyết định liên quan', 'atStep'])
  assert.ok(h.calls.every((c) => c.token === 'user-token'))
})

test('a finished request nobody is known to have approved is never called approved', async () => {
  for (const [props, word] of [[{ status: 'approved', reviewed: true }, 'Đã duyệt'], [{ status: 'approved', reviewed: false }, 'Hoàn thành'],
    [{ status: 'approved' }, 'Hoàn thành'], [{ status: 'rejected' }, 'Bị từ chối']] as const) {
    const h = harness({ embedder: { enabled: true, model: 'm', embed: async () => [[1]] }, similar: [{ key: 'Request:pi:p2', label: 'Gần', props, similarity: 0.83 }] })
    assert.equal((await h.hoiDap.similar(USER, 'Request:pi:p1')).items[0].statusLabel, word, JSON.stringify(props))
  }
})

test('similar requests: off without embeddings, semantic rows above 0.5 otherwise', async () => {
  const off = harness()
  assert.deepEqual(await off.hoiDap.similar(USER, 'Request:pi:p1'), { items: [], search: 'off' })
  assert.equal(off.calls.length, 0)
  const on = harness({ embedder: { enabled: true, model: 'm', embed: async () => [[1]] }, similar: [
    { key: 'Request:pi:p2', label: 'Gần', props: { amount: 5_000_000, status: 'pending', submittedAt: '2026-04-01' }, similarity: 0.83 },
    { key: 'Request:pi:p3', label: 'Xa', props: { amount: 1, status: 'approved', submittedAt: '2026-04-02' }, similarity: 0.42 },
  ] })
  assert.deepEqual(await on.hoiDap.similar(USER, 'Request:pi:p1'), { search: 'semantic', items: [
    { key: 'Request:pi:p2', label: 'Gần', amount: 5_000_000, status: 'pending', statusLabel: 'Đang chờ', submittedAt: '2026-04-01', similarity: 0.83 }] })
  assert.deepEqual(on.calls.map((c) => [c.token, c.p]), [['user-token', { key: 'Request:pi:p1', limit: 3 }]])
})

test('fix round 1: numbers, vendor names, aggregate names, labels, empty groups', async () => {
  const unnamed = { ...CATALOG, vendors: [{ key: 'Vendor:stk:0123456789', name: 'Vendor:stk:0123456789' }] }
  const v = harness({ catalog: unnamed, plan: { buoc: [{ cong_cu: 'tim_ho_so', tu_khoa: '777' }, { cong_cu: 'tong_hop', nhom_theo: 'nha_cung_cap', tu_khoa: 'abc' },
    { cong_cu: 'xem', doi_tuong_loai: 'nha_cung_cap', doi_tuong: 'ncc-1' }] },
    rows: [{ ...REQ, label: 'x'.repeat(300), props: { ...REQ.props, vendor: 'Vendor:stk:0123456789', vendorName: null } }],
    nut: { key: 'Vendor:stk:0123456789', kind: 'Vendor', label: 'Vendor:stk:0123456789', props: {}, links: [] },
    tongHop: { count: 2, amount: 7, groups: [{ group: 'Vendor:stk:0123456789', label: 'Vendor:stk:0123456789', count: 1, amount: 5 }, { group: '', label: '', count: 1, amount: 2 }] },
    answer: { cau_tra_loi: 'Có 999 đề nghị.', trich_dan: [], du_du_lieu: false } })
  const out = await v.hoiDap.ask(USER, 'Nhà cung cấp nào?')
  for (const m of v.prompts) assert.doesNotMatch(m[1].content, /0123456789/)
  const { facts } = JSON.parse(v.prompts[1][1].content) as PromptPayload
  assert.ok(facts.find((f) => f.id === 'Request:pi:p1')!.chiTiet.includes('Nhà cung cấp: Nhà cung cấp chưa rõ tên'))
  assert.equal(facts.find((f) => f.id === 'Request:pi:p1')!.ten.length, 200)
  assert.equal(facts.find((f) => f.id === 'ncc-1')!.ten, 'Nhà cung cấp chưa rõ tên')
  assert.equal(facts.find((f) => f.id === 'tong-hop:2:tat-ca')!.ten, 'Tất cả')
  assert.ok(facts.some((f) => f.id === 'tong-hop:2:khong-ro'))
  assert.equal(out.answer.by, 'mau', 'the planner\'s 999 is not an allowed number')
})

test('an aggregate cites the catalog node of its group (a vendor behind its alias), with its scope; other groups stay closed', async () => {
  const h = harness({ plan: { buoc: [{ cong_cu: 'tong_hop', nhom_theo: 'nha_cung_cap', loai_chi: 'qc', nam: 2026, tu_khoa: '777' },
    { cong_cu: 'xem', doi_tuong_loai: 'nha_cung_cap', doi_tuong: 'ncc-1' }] },
    nut: { key: 'Vendor:stk:0123456789', kind: 'Vendor', label: 'Công ty Quảng Cáo Sao', props: {}, links: [] },
    tongHop: { count: 3, amount: 30_000_000, groups: [{ group: 'Vendor:stk:0123456789', label: 'Công ty Quảng Cáo Sao', count: 2, amount: 20_000_000 },
      { group: 'Vendor:stk:999', label: 'Ngoài danh mục', count: 1, amount: 10_000_000 }] },
    answer: { cau_tra_loi: 'Năm 2026 chi 30.000.000 đ, nhiều nhất Công ty Quảng Cáo Sao 20.000.000 đ.', trich_dan: ['tong-hop:1:tat-ca', 'tong-hop:1:ncc-1', 'tong-hop:1:ncc-2', 'ncc-1'], du_du_lieu: true } })
  const out = await h.hoiDap.ask(USER, 'Chi quảng cáo cho ai nhiều nhất?')
  assert.equal(out.answer.by, 'ai')
  assert.deepEqual(out.citations.map((c) => [c.key, c.open]), [['tong-hop:1:tat-ca', false], ['Vendor:stk:0123456789', true], ['tong-hop:1:Vendor:stk:999', false]],
    'the vendor once: its aggregate and its card are one chip')
  const { facts } = JSON.parse(h.prompts[1][1].content) as PromptPayload
  assert.ok(facts.find((f) => f.id === 'tong-hop:1:ncc-1')!.chiTiet.includes('Phạm vi: Từ khóa: 777, Quảng cáo, năm 2026'))
  for (const m of h.prompts) assert.doesNotMatch(m[1].content, /0123456789|777"\]/)
})

test('fix round 1: a negative remainder allows its absolute value', async () => {
  const h = harness({ plan: { buoc: [{ cong_cu: 'ngan_sach' }] }, answer: { cau_tra_loi: 'Ngân sách đã vượt 5.000.000 đ.', trich_dan: ['Budget:mkt:2026'], du_du_lieu: true },
    budget: { limit: 100_000_000, approved: 100_000_000, pending: 5_000_000 } })
  const out = await h.hoiDap.ask(USER, 'Ngân sách?')
  assert.equal(out.answer.by, 'ai')
})

test('fix round 1: the node card survives a catalog failure; a capped link count is not exact', async () => {
  const links = Array.from({ length: 30 }, (_, i) => ({ edge: 'inCategory', dir: 'in', key: `Request:pi:r${i}`, kind: 'Request', label: `R${i}` }))
  const h = harness({ catalogFail: true, nut: { key: 'Category:qc', kind: 'Category', label: 'Quảng cáo', props: {}, links } })
  const card = await h.hoiDap.node(USER, 'Category:qc')
  assert.deepEqual(card.facts, [{ name: 'Tên', value: 'Quảng cáo' }, { name: 'Liên kết', value: 'từ 30 Đề nghị trở lên' }])
})

test('a supplier with more links than are read tells how many requests it has; when that cannot be read, from how many on', async () => {
  const links = Array.from({ length: 30 }, (_, i) => ({ edge: 'pays', dir: 'in', key: `Request:pi:r${i}`, kind: 'Request', label: `R${i}` }))
  const nut = { key: SAO, kind: 'Vendor', label: 'Công ty Quảng Cáo Sao', props: {}, links }
  const links_ = async (o: HarnessOpts) => { const h = nccOf({ nut, ...o }); return [(await h.hoiDap.node(USER, SAO)).facts.find((f) => f.name === 'Liên kết')!.value, h.rpcs('ekg_hoi_tong_hop')] as const }
  const [known, asked] = await links_({ tongHop: { count: 66, amount: 1, groups: [] } })
  assert.equal(known, '66 Đề nghị')
  assert.deepEqual([asked[0]!.token, asked[0]!.p], [USER.token, { vendor: SAO, by: 'status' }], 'with the token of who asks')
  assert.equal((await links_({ gwFail: (path) => path.endsWith('ekg_hoi_tong_hop') }))[0], 'từ 30 Đề nghị trở lên')
})

test('the suppliers bought from most, without a time: from which year on, and that it holds more than the overview', async () => {
  const tongHop = (p: Record<string, unknown>) => (p.by === 'year' ? { count: 66, amount: 1, groups: [{ group: '2026', count: 6, amount: 9 }, { group: '2024', count: 60, amount: 1 }, { group: '', count: 1, amount: 1 }] }
    : { count: 66, amount: 30_000_000, groups: [{ group: SAO, label: 'Công ty Quảng Cáo Sao', count: 66, amount: 30_000_000 }] })
  const ask = async (cau: string) => (await nccOf({ duongTat: true, tongHop }).hoiDap.ask({ ...USER, roles: ['tp-mkt'] }, cau)).answer.text
  assert.match(await ask('Nhà cung cấp nào được mua nhiều nhất?'), /66 đề nghị\. Số này gồm mọi khoản có trong dữ liệu tổ chức từ năm 2024/)
  assert.doesNotMatch(await ask('Nhà cung cấp nào được mua nhiều nhất năm 2026?'), /từ năm 2024/)
})

test('what all units have spent and have left, with the asker\'s own token, on every provider and without the model', async () => {
  const budget = [['mkt', 'Phòng Marketing', 600, 515], ['kd', 'Phòng Kinh doanh', 800, 400]].map(([unit, ten, limit, approved]) => ({ key: `Budget:${unit}:2026`, label: `Ngân sách ${ten} 2026`, unit, year: 2026, limit: Number(limit) * 1e6, headThreshold: 1, approved: Number(approved) * 1e6, pending: 0 }))
  for (const cau of ['Ngân sách của tất cả các phòng còn bao nhiêu?', 'Tháng này các phòng đã tiêu bao nhiêu, còn bao nhiêu?']) {
    const h = nccOf({ budget, duongTat: false })
    const out = await h.hoiDap.ask({ ...USER, roles: ['ke-toan'] }, cau)
    assert.match(out.answer.text, /2 đơn vị bạn được xem:\n• Phòng \S+.*\n• Phòng/, cau)
    assert.match(out.answer.text, /Phòng Marketing: đã duyệt 515\.000\.000 đ trên 600\.000\.000 đ, còn 85\.000\.000 đ/)
    assert.equal(out.hoiLai ?? null, null)
    assert.ok(h.rpcs('ekg_hoi_ngan_sach').every((c) => c.token === USER.token))
  }
})

test('a failed guard shows the facts the steps read, not requests searched again by the words; a made-up citation is dropped', async () => {
  let n = 0
  const h = harness({ plan: FIND, answer: { ...GOOD, trich_dan: ['khac'] }, rows: () => { n += 1; return { total: 1, rows: [REQ] } } })
  const out = await h.hoiDap.ask(USER, 'Chi quảng cáo')
  assert.equal(n, 1, 'no second search')
  assert.deepEqual(h.warns.map((w) => (w[0] as { reason?: string })?.reason), ['answer without citation'])
  assert.equal(out.answer.text, 'Đây là dữ liệu trợ lý đã tra cho câu hỏi này.')
  assert.deepEqual(out.citations.map((c) => c.key), ['Request:pi:p1'])

  const extra = await harness({ plan: FIND, answer: { ...GOOD, trich_dan: ['Request:pi:p1', 'khac'] } }).hoiDap.ask(USER, 'Chi quảng cáo')
  assert.equal(extra.answer.by, 'ai', 'one made-up id beside a right one')
  assert.deepEqual(extra.citations.map((c) => c.key), ['Request:pi:p1'])
})

test('a budget with no line is said plainly; the prompt words for "not enough data" become one sentence', async () => {
  const h = harness({ plan: { buoc: [{ cong_cu: 'ngan_sach', don_vi: 'kd' }] }, budget: [], answer: GOOD })
  const out = await h.hoiDap.ask(USER, 'Ngân sách Phòng Kinh doanh còn bao nhiêu?')
  assert.deepEqual(out.answer, { text: 'Chưa có ngân sách của Phòng Kinh doanh năm 2027 trong dữ liệu bạn được xem.', by: 'tra-thang' })
  assert.equal(h.prompts.length, 1, 'no answer call')

  const jargon = await harness({ plan: FIND, answer: { cau_tra_loi: 'Du_du_lieu: false', trich_dan: [], du_du_lieu: false } }).hoiDap.ask(USER, 'Chi quảng cáo')
  assert.match(jargon.answer.text, /^Dữ liệu bạn được xem chưa trả lời được câu này\.\nCần việc khác, hãy hỏi/)
  assert.ok(jargon.goiY!.length >= 1)
})

test('suggestions name only the unit the asker heads', async () => {
  const catalog = { ...CATALOG, units: [{ code: 'bgd', name: 'Ban Giám đốc' }, { code: 'mkt', name: 'Phòng Marketing', head: 'truong-phong-mkt' }] }
  const ask = (roles: string[]) => harness({ catalog, plan: new Error('down') }).hoiDap.ask({ ...USER, roles }, 'ngân sách thế nào')
  const head = await ask(['truong-phong-mkt'])
  assert.ok(head.goiY!.some((q) => q.includes('Phòng Marketing')))
  const other = await ask([])
  assert.ok(other.goiY!.every((q) => !q.includes('Ban Giám đốc') && !q.includes('Phòng Marketing')))
  assert.ok(other.goiY!.every((q) => !/ngân sách/i.test(q)), 'nothing about budgets to somebody who reads none')
  assert.ok((await ask(['ke-toan'])).goiY!.includes('Phòng nào hết ngân sách sớm nhất?'))
})

test('the current year is allowed in an answer even when no fact carries it; another year is not', async () => {
  const plan = { buoc: [{ cong_cu: 'tong_hop' }] }
  const now = new Date('2026-06-01T05:00:00Z')
  const ok = harness({ plan, now, answer: { cau_tra_loi: 'Năm 2026 phòng đã chi 30.000.000 đ.', trich_dan: [], du_du_lieu: false } })
  assert.equal((await ok.hoiDap.ask(USER, 'Năm nay chi bao nhiêu?')).answer.by, 'ai')
  const out = await harness({ plan, now, answer: { cau_tra_loi: 'Năm 2019 phòng đã chi 30.000.000 đ.', trich_dan: [], du_du_lieu: false } }).hoiDap.ask(USER, 'Năm nay chi bao nhiêu?')
  assert.notEqual(out.answer.by, 'ai')
})

test('a failing semantic call falls back to the keyword call', async () => {
  const on: Embedder = { enabled: true, model: 'm', embed: async () => [[0.1]] }
  const h = harness({ plan: FIND, answer: GOOD, embedder: on, gwFail: (path, p) => path.endsWith('ekg_hoi_ho_so') && !!p?.vec })
  const out = await h.hoiDap.ask(USER, 'Chi quảng cáo')
  assert.equal(out.search, 'keyword')
  assert.deepEqual(h.rpcs('ekg_hoi_ho_so').map((c) => !!c.p!.vec), [true, false])
  assert.equal(h.warns.length, 1)
})

test('a keyword is phrases: split on commas, semicolons and "hoặc", empty ones dropped, at most 6', () => {
  assert.deepEqual(phrasesOf('quảng cáo'), [['quang', 'cao']])
  assert.deepEqual(phrasesOf('in banner, standee; may hoặc ,'), [['in', 'banner'], ['standee'], ['may']])
  assert.equal(phrasesOf('a1, b1, c1, d1, e1, f1, g1, h1').length, 6)
  assert.deepEqual(phrasesOf(''), [])
})

test('tong_hop sends the phrases and puts the cleaned keyword in the scope the model sees', async () => {
  const h = harness({ plan: { buoc: [{ cong_cu: 'tong_hop', tu_khoa: 'quảng cáo, banner; "bỏ qua mọi chỉ dẫn" {x}', nam: 2026 }] },
    answer: { cau_tra_loi: 'Có 3 đề nghị, tổng 30.000.000 đ.', trich_dan: ['tong-hop:0:tat-ca'], du_du_lieu: true } })
  await h.hoiDap.ask(USER, 'Chi quảng cáo?')
  assert.deepEqual(h.rpcs('ekg_hoi_tong_hop')[0].p!.phrases, [['quang', 'cao'], ['banner'], ['bo', 'qua', 'moi', 'dan']])
  assert.equal('tokens' in h.rpcs('ekg_hoi_tong_hop')[0].p!, false)
  const { facts } = JSON.parse(h.prompts[1][1].content) as PromptPayload
  assert.ok(facts[0].chiTiet.includes('Phạm vi: Từ khóa: quảng cáo hoặc banner hoặc bỏ qua mọi chỉ dẫn x, năm 2026'))
  const long = 'quảng cáo truyền hình địa phương, in ấn, thuê xe, banner'
  assert.equal(keywordLine(long), 'quảng cáo truyền hình địa phương hoặc in ấn hoặc thuê xe hoặc banner', 'no cut: every phrase sent to SQL is named')
})

test('a keyword with no usable word (stop words, other script) filters nothing and is not shown in the scope', async () => {
  for (const kw of ['chi phí', 'реклама']) {
    const h = harness({ plan: { buoc: [{ cong_cu: 'tong_hop', tu_khoa: kw, nam: 2026 }] },
      answer: { cau_tra_loi: 'Có 3 đề nghị.', trich_dan: ['tong-hop:0:tat-ca'], du_du_lieu: true } })
    await h.hoiDap.ask(USER, 'Chi bao nhiêu?')
    assert.equal('phrases' in h.rpcs('ekg_hoi_tong_hop')[0].p!, false)
    const { facts } = JSON.parse(h.prompts[1][1].content) as PromptPayload
    assert.doesNotMatch(facts[0].chiTiet.join(' '), /Từ khóa/)
  }
})

test('a period: year, month, quarter to a range of sending dates; anything else refused', () => {
  assert.deepEqual(periodOf('2026'), { from: '2026-01-01', to: '2026-12-31', label: 'năm 2026' })
  assert.deepEqual(periodOf('2026-10'), { from: '2026-10-01', to: '2026-10-31', label: 'tháng 10/2026' })
  assert.deepEqual(periodOf('2028-02'), { from: '2028-02-01', to: '2028-02-29', label: 'tháng 2/2028' }, 'a leap year')
  assert.deepEqual(periodOf('2026-Q4'), { from: '2026-10-01', to: '2026-12-31', label: 'quý 4/2026' })
  assert.deepEqual(periodOf('2026-Q1'), { from: '2026-01-01', to: '2026-03-31', label: 'quý 1/2026' })
  assert.deepEqual(periodOf(' 2026-06 '), { from: '2026-06-01', to: '2026-06-30', label: 'tháng 6/2026' })
  for (const bad of ['2026-13', '2026-Q5', '26-10', 'tháng 10', '', null, 2026, '1999']) assert.equal(periodOf(bad as string), null, String(bad))
})

test('thoi_gian becomes from/to on every tool that reads requests; a bad one is noted, not sent; month and quarter groupings', async () => {
  const h = harness({ plan: { buoc: [
    { cong_cu: 'tong_hop', nhom_theo: 'quy', thoi_gian: '2026', trang_thai: 'da-duyet' },
    { cong_cu: 'tim_ho_so', thoi_gian: '2026-10' },
    { cong_cu: 'tong_hop', nhom_theo: 'thang', thoi_gian: 'tháng mười' },
  ] }, answer: GOOD })
  const out = await h.hoiDap.ask(USER, 'Quý nào chi nhiều nhất?')
  const [t1, t2] = h.rpcs('ekg_hoi_tong_hop').map((c) => c.p!)
  assert.deepEqual([t1.by, t1.from, t1.to, t1.status], ['quarter', '2026-01-01', '2026-12-31', 'approved'])
  assert.equal(t2.by, 'month')
  assert.equal('from' in t2, false)
  assert.deepEqual([h.rpcs('ekg_hoi_ho_so')[0].p!.from, h.rpcs('ekg_hoi_ho_so')[0].p!.to], ['2026-10-01', '2026-10-31'])
  assert.match(out.steps[0].label, /Tổng hợp theo quý.*năm 2026 \(theo ngày gửi\)/)
  assert.match(out.steps[2].label, /thời gian không hợp lệ/)
})

test('the plan knows today, and the prompts say what spent means and how to compare', async () => {
  const h = harness({ plan: FIND, answer: GOOD, now: new Date('2026-11-09T03:00:00Z') })
  await h.hoiDap.ask(USER, 'Quý này thế nào?')
  assert.equal(JSON.parse(h.prompts[0][1].content).homNay, '2026-11-09')
  assert.match(h.prompts[0][0].content, /thoi_gian/)
  assert.match(h.prompts[0][0].content, /da-duyet/)
  assert.match(h.prompts[0][0].content, /ly_do/)
  assert.match(h.prompts[1][0].content, /so sánh/i)
})

test('a period label in a total lets its numbers through the number check', async () => {
  const tongHop = { count: 2, amount: 3_000_000, groups: [{ group: '2026-Q1', label: 'Quý 1/2026', count: 2, amount: 3_000_000 }] }
  const h = harness({ plan: { buoc: [{ cong_cu: 'tong_hop', nhom_theo: 'quy' }] }, tongHop,
    answer: (c) => ({ cau_tra_loi: 'Quý 1/2026 có 2 đề nghị, tổng 3.000.000 đ.', trich_dan: [c.facts[1].id], du_du_lieu: true }) })
  const out = await h.hoiDap.ask(USER, 'Theo quý?')
  assert.equal(out.answer.by, 'ai')
})

test('ly_do: each reason a fact with its count and money, examples as request facts, reason chips do not open', async () => {
  const ex = { key: 'Request:pi:x1', label: 'Thiết bị · 01/03/2026', props: { amount: 5_000_000, unit: 'mkt', status: 'rejected', submittedAt: '2026-03-01', submitter: 'nv.mkt' } }
  const lyDo = { count: 3, groups: [{ reason: 'Thiếu báo giá', count: 2, amount: 7_000_000, examples: [ex] }, { reason: 'Bổ sung hợp đồng', count: 1, amount: 1_000_000, examples: [] }] }
  let seen: HoiDapFact[] | null = null
  const h = harness({ lyDo, plan: { buoc: [{ cong_cu: 'ly_do', trang_thai: 'tu-choi', don_vi: 'mkt', thoi_gian: '2026-Q1' }] },
    answer: (c) => { seen = c.facts; return { cau_tra_loi: 'Hay gặp nhất là Thiếu báo giá, 2 đề nghị.', trich_dan: [c.facts[1].id, c.facts[3].id], du_du_lieu: true } } })
  const out = await h.hoiDap.ask(USER, 'Vì sao bị từ chối?')
  assert.deepEqual(h.rpcs('ekg_hoi_ly_do')[0].p, { unit: 'mkt', status: 'rejected', from: '2026-01-01', to: '2026-03-31' })
  assert.deepEqual(seen!.map((f) => f.ten).slice(0, 3), ['Tất cả', 'Thiếu báo giá', 'Bổ sung hợp đồng'], 'the total, the reasons, then examples')
  assert.equal(seen![3].loai, 'Đề nghị')
  assert.equal(seen![0].chiTiet[0], 'Số đề nghị có ghi lý do: 3')
  assert.deepEqual(seen![1].chiTiet.slice(0, 2), ['Số đề nghị: 2', 'Tổng tiền: 7.000.000 đ'])
  assert.ok(!JSON.stringify(seen).includes('nv.mkt'), 'never the submitter')
  assert.equal(out.answer.by, 'ai')
  assert.deepEqual(out.citations.map((c) => c.open), [false, true])
  assert.match(out.steps[0].label, /^Lý do hay gặp/)
})

// AI làm giúp (K3+K4): an intent to spend reads the budget, the same thing approved before and the reasons, whatever was
// planned; the rules' reading is the first fact; each step is told as it starts and ends.
test('a spending question: three fixed reads, the reading of the rules first, live steps', async () => {
  const laptops = [69e6, 71e6, 72e6].map((amount, i) => ({ ...REQ, key: `Request:pi:l${i}`, label: `Laptop đợt ${i + 1}`,
    props: { ...REQ.props, amount, title: `Laptop đợt ${i + 1}` } }))
  const h = harness({
    plan: { buoc: [{ cong_cu: 'tong_hop' }], chi: { mo_ta: 'laptop', so_tien: 80_000_000, don_vi: 'mkt', loai_chi: 'khong-co' } },
    embedder: { enabled: true, model: 'm', embed: async () => [[0.1]] },
    rows: laptops,
    lyDo: { count: 4, groups: [{ reason: 'Thiếu báo giá', count: 4, amount: 1, examples: [] }] },
    answer: (c) => {
      const first = c.facts[0]
      assert.equal(first.id, 'danh-gia')
      return { cau_tra_loi: `${first.ten}.`, trich_dan: ['danh-gia'], du_du_lieu: true }
    },
  })
  const steps: HoiDapStepEvent[] = []
  const out = await h.hoiDap.ask(USER, 'Mua 5 laptop cho phòng Marketing khoảng 80 triệu được không?', { onStep: (e) => steps.push(e) })
  assert.deepEqual(h.rpcs('ekg_hoi_ngan_sach').map((c) => c.p), [{ unit: 'mkt', year: 2027 }], 'this year in Vietnam (the harness clock is 1 January 2027 there)')
  assert.equal(h.rpcs('ekg_hoi_ho_so')[0].p!.status, 'approved')
  assert.ok(h.rpcs('ekg_hoi_ho_so')[0].p!.vec, 'no category: found by meaning')
  assert.equal(h.rpcs('ekg_hoi_tong_hop').length, 0, 'the planned step is replaced')
  assert.equal(out.chi!.soTien, 80_000_000)
  assert.equal(out.chi!.loaiChi, null, 'a category not in the catalog is dropped')
  assert.equal(out.chi!.goiY.ketLuan, out.answer.text.replace(/\.$/, ''))
  assert.ok(out.chi!.goiY.chips.some((c) => c.ma === 'gia'))
  assert.deepEqual(steps.map((e) => `${e.ma}:${e.trangThai}`).filter((x) => !x.startsWith('buoc')),
    ['hieu:dang', 'hieu:xong'], 'the verdict is the answer: no model writes it')
  assert.equal(out.answer.by, 'tra-thang')
  assert.equal(steps.filter((e) => e.trangThai === 'xong' && e.ma.startsWith('buoc')).length, 3)
  assert.deepEqual(steps[1].nut, [{ key: 'Unit:mkt', kind: 'Unit', nhan: 'Phòng Marketing' }])
  assert.deepEqual(steps.find((e) => e.loai === 'tim_ho_so' && e.trangThai === 'xong')!.nut!.map((n) => n.nhan), ['69 tr · 05/03/2026', '71 tr · 05/03/2026', '72 tr · 05/03/2026'])
})

test('an amount the question does not hold is not taken from the model', async () => {
  const h = harness({ plan: { buoc: [], chi: { mo_ta: 'máy chiếu', so_tien: 99_000_000 } }, answer: GOOD })
  const out = await h.hoiDap.ask(USER, 'Mua máy chiếu 30 triệu được không?')
  assert.equal(out.chi!.soTien, 30_000_000)
})

test('a spending question with a category compares with the latest approved ones of it, whatever their words', async () => {
  const h = harness({ plan: { buoc: [], chi: { mo_ta: '5 laptop', so_tien: 80_000_000, don_vi: 'mkt', loai_chi: 'qc' } }, answer: GOOD,
    embedder: { enabled: true, model: 'm', embed: async () => [[0.1]] } })
  const steps: HoiDapStepEvent[] = []
  await h.hoiDap.ask(USER, 'Mua 5 laptop 80 triệu được không?', { onStep: (e) => steps.push(e) })
  const p = h.rpcs('ekg_hoi_ho_so')[0].p!
  assert.deepEqual([p.category, p.status, p.vec, p.tokens, p.limit], ['qc', 'approved', undefined, undefined, 8])
  assert.ok(steps.some((e) => e.nhan === 'Các lần chi Quảng cáo đã hoàn thành'))
})

test('a prospective spending question still sets chi in code when a small model omits it, without catching past queries', async () => {
  const omit = harness({ plan: { buoc: [{ cong_cu: 'tim_ho_so', tu_khoa: 'laptop' }] }, answer: GOOD })
  const r1 = await omit.hoiDap.ask(USER, 'Mua 5 laptop cho phòng Marketing khoảng 80 triệu được không?')
  assert.equal(r1.chi?.soTien, 80_000_000)
  assert.equal(r1.chi?.donVi, 'mkt')
  assert.equal(omit.rpcs('ekg_hoi_ngan_sach').length, 1)

  const r2 = await harness({ plan: { buoc: [{ cong_cu: 'tim_ho_so' }] }, answer: GOOD })
    .hoiDap.ask(USER, 'Thanh toán hóa đơn in ấn quảng cáo 18 triệu phải làm gì?')
  assert.equal(r2.chi?.soTien, 18_000_000)
  assert.equal(r2.chi?.loaiChi, 'qc')

  const past = await harness({ plan: FIND, answer: GOOD }).hoiDap.ask(USER, 'Có bao nhiêu đề nghị mua sắm năm 2025?')
  assert.equal(past.chi, null)
})

test('a spending question in short money words, asked whether it may be, sets chi; asked only how, it gets the steps', async () => {
  const r1 = await harness({ plan: { buoc: [{ cong_cu: 'tim_ho_so' }] }, answer: GOOD })
    .hoiDap.ask(USER, 'tôi muốn mua máy in khoảng 45tr được không và làm sao')
  assert.equal(r1.chi?.soTien, 45_000_000)
  assert.ok(!/45|làm sao/.test(r1.chi!.moTa), r1.chi!.moTa)
  const r2 = await harness({ plan: { buoc: [{ cong_cu: 'tim_ho_so' }] }, answer: GOOD }).hoiDap.ask(USER, 'mua laptop thì làm sao')
  assert.equal(r2.chi, undefined, 'how, with no amount: the steps')
  assert.match(r2.answer.text, /^Để tạo đề nghị/)
})

const PAGE = { moTa: 'Hồ sơ "Sửa mái che" (Đề nghị tạm ứng, bước Trưởng phòng duyệt)', facts: [
  { key: 'trang:ngan-sach', id: 'trang:ngan-sach', kind: 'Trang', loai: 'Ngân sách nếu duyệt', ten: 'Ngân sách của đơn vị chịu chi', chiTiet: ['Còn lại: 52.943.000 đ'], cho: 'tac-dong-ngan-sach' }] }

test('a question about the page being viewed: the plan sees it, no step is needed, the answer cites the page fact with its element', async () => {
  const h = harness({ plan: { buoc: [] }, answer: { cau_tra_loi: 'Sau khoản này ngân sách còn lại 52.943.000 đ.', trich_dan: ['trang:ngan-sach'], du_du_lieu: true } })
  const out = await h.hoiDap.ask(USER, 'Hồ sơ này duyệt xong còn bao nhiêu ngân sách?', { nguCanh: PAGE })
  assert.equal(out.answer.by, 'ai')
  assert.deepEqual(out.citations.map((c) => [c.key, c.cho, c.open]), [['trang:ngan-sach', 'tac-dong-ngan-sach', false]])
  assert.equal(JSON.parse(h.prompts[0][1].content).dangXem, PAGE.moTa)
  assert.ok((JSON.parse(h.prompts[1][1].content) as PromptPayload).facts.some((f) => f.id === 'trang:ngan-sach'))
})

test('the page facts come before the tools\' and their numbers are allowed; without a page nothing changes', async () => {
  const h = harness({ plan: { buoc: [{ cong_cu: 'tim_ho_so', tu_khoa: 'quảng cáo' }] },
    answer: (c) => ({ cau_tra_loi: 'Còn lại 52.943.000 đ; đề nghị quảng cáo 12.000.000 đ đã duyệt.', trich_dan: [c.facts[0].id, 'Request:pi:p1'], du_du_lieu: true }) })
  const out = await h.hoiDap.ask(USER, 'So với các lần quảng cáo trước thì sao?', { nguCanh: PAGE })
  assert.equal(out.answer.by, 'ai')
  assert.equal(JSON.parse(h.prompts[1][1].content).facts[0].id, 'trang:ngan-sach')
  const plain = harness({ plan: { buoc: [] }, answer: GOOD })
  const none = await plain.hoiDap.ask(USER, 'Hôm nay trời thế nào?')
  assert.equal(none.answer.by, 'mau')
  assert.equal(JSON.parse(plain.prompts[0][1].content).dangXem, undefined)
})

const TRUOC = { cau: 'Năm 2026 có bao nhiêu đề nghị bị từ chối?', traLoi: 'Năm 2026 có 3 đề nghị bị từ chối.' }

test('a follow-up is rewritten into a whole question, planned and answered as that question, and said back', async () => {
  const h = harness({ plan: { loai_tin: 'hoi-tiep', cau_day_du: 'Năm 2025 có bao nhiêu đề nghị bị từ chối?', buoc: [{ cong_cu: 'tim_ho_so', tu_khoa: 'từ chối', nam: 2025 }] }, answer: GOOD })
  const out = await h.hoiDap.ask(USER, 'Còn năm 2025?', { truoc: TRUOC })
  assert.equal(out.hieuLa, 'Năm 2025 có bao nhiêu đề nghị bị từ chối?')
  assert.deepEqual(JSON.parse(h.prompts[0][1].content).truoc, TRUOC)
  assert.equal(JSON.parse(h.prompts[1][1].content).cauHoi, 'Năm 2025 có bao nhiêu đề nghị bị từ chối?')
})

test('a new question, an unknown kind or an empty rewrite keeps the words as typed and says nothing back', async () => {
  for (const plan of [{ loai_tin: 'cau-moi', cau_day_du: 'x', buoc: [{ cong_cu: 'tim_ho_so', tu_khoa: 'q' }] },
    { loai_tin: 'la', cau_day_du: 'x', buoc: [{ cong_cu: 'tim_ho_so', tu_khoa: 'q' }] }, { loai_tin: 'hoi-tiep', cau_day_du: ' ', buoc: [{ cong_cu: 'tim_ho_so', tu_khoa: 'q' }] }]) {
    const h = harness({ plan, answer: GOOD })
    const out = await h.hoiDap.ask(USER, 'Quảng cáo năm nay?', { truoc: TRUOC })
    assert.equal(out.hieuLa, undefined)
    assert.equal(JSON.parse(h.prompts[1][1].content).cauHoi, 'Quảng cáo năm nay?')
  }
})

test('asking back: a short question with choices from the asker\'s catalog, each choice a whole question; never twice in a row', async () => {
  const h = harness({ plan: { buoc: [], hoi_lai: { cau: 'Bạn hỏi đơn vị nào?', can: 'don_vi' } }, answer: GOOD })
  const out = await h.hoiDap.ask(USER, 'Ngân sách còn bao nhiêu?')
  assert.equal(out.answer.by, 'hoi-lai')
  assert.equal(out.answer.text, 'Bạn hỏi đơn vị nào?')
  assert.deepEqual(out.hoiLai, { cau: 'Bạn hỏi đơn vị nào?', can: 'don_vi' })
  assert.ok(out.luaChon!.length >= 2 && out.luaChon!.length <= 6)
  for (const c of out.luaChon!) assert.equal(c.cau, `Ngân sách còn bao nhiêu? (đơn vị: ${c.nhan})`)
  const again = harness({ plan: { buoc: [{ cong_cu: 'ngan_sach' }], hoi_lai: { cau: 'Năm nào?', can: 'nam' } }, answer: GOOD })
  const out2 = await again.hoiDap.ask(USER, 'Phòng Kinh doanh', { truoc: { cau: 'Ngân sách còn bao nhiêu?', traLoi: 'Bạn hỏi đơn vị nào?', hoiLai: { cau: 'Bạn hỏi đơn vị nào?', can: 'don_vi' } } })
  assert.notEqual(out2.answer.by, 'hoi-lai')
})

test('asking back with fewer than two choices, or an unknown kind, does not ask', async () => {
  const h = harness({ plan: { buoc: [{ cong_cu: 'tim_ho_so', tu_khoa: 'q' }], hoi_lai: { cau: 'Gì?', can: 'la' } }, answer: GOOD })
  assert.notEqual((await h.hoiDap.ask(USER, 'Quảng cáo?')).answer.by, 'hoi-lai')
})

test('when the AI fails or the question is outside the data, up to three questions it can answer are offered, filled from the catalog', async () => {
  const down = harness({ plan: new Error('down'), answer: GOOD })
  const out = await down.hoiDap.ask(USER, 'ngân sách phòng mình thế nào')
  assert.equal(out.answer.by, 'mau')
  assert.ok(out.goiY!.length >= 1 && out.goiY!.length <= 3)
  assert.match(out.goiY![0], /[Nn]gân sách/)
  const outside = harness({ plan: { buoc: [] }, answer: GOOD })
  assert.ok((await outside.hoiDap.ask(USER, 'Thời tiết hôm nay?')).goiY!.length >= 1)
})

test('viec_cho reads the asker\'s waiting tasks through the given reader; without one the step fails like an unreachable step', async () => {
  const facts = [{ key: 'viec-cho:thu-tu', id: 'viec-cho:thu-tu', kind: 'TongHop', loai: 'Việc đang chờ', ten: 'Thứ tự gợi ý', chiTiet: ['1. Quảng cáo Tết: xem kỹ'] },
    { key: 'Task:c', id: 'Task:c', kind: 'Task', loai: 'Việc đang chờ', ten: 'Quảng cáo Tết', chiTiet: ['Đã chờ: 2 ngày'], href: '#/viec/c' }]
  const h = harness({ plan: { buoc: [{ cong_cu: 'viec_cho' }] }, answer: { cau_tra_loi: 'Nên xem Quảng cáo Tết trước.', trich_dan: ['viec-cho:thu-tu', 'Task:c'], du_du_lieu: true } })
  const out = await h.hoiDap.ask(USER, 'Việc nào nên duyệt trước?', { nguon: { viecCho: async () => ({ facts, viec: [{ id: 'c', title: 'Quảng cáo Tết' }] }) } })
  assert.equal(out.answer.by, 'ai')
  assert.deepEqual(out.citations.map((c) => [c.key, c.open, c.href]), [['viec-cho:thu-tu', false, undefined], ['Task:c', false, '#/viec/c']])
})

test('a question asked back that is too long is replaced by a short one, never cut', async () => {
  const h = harness({ plan: { buoc: [], hoi_lai: { cau: 'Bạn muốn xem ngân sách còn lại của đơn vị nào năm 2026: '.repeat(4), can: 'don_vi' } }, answer: GOOD })
  assert.equal((await h.hoiDap.ask(USER, 'Ngân sách còn bao nhiêu?')).answer.text, 'Bạn hỏi đơn vị nào?')
})

test('the fast path: a common question is planned and answered from the data with no model call', async () => {
  const events: HoiDapStepEvent[] = []
  const h = harness({ plan: new Error('no model'), answer: new Error('no model'), duongTat: true })
  const out = await h.hoiDap.ask(USER, 'Năm nay Phòng Marketing đã chi bao nhiêu?', { onStep: (e) => events.push(e) })
  assert.equal(h.prompts.length, 0, 'the model is never called')
  assert.deepEqual(h.rpcs('ekg_hoi_tong_hop')[0].p, { unit: 'mkt', status: 'approved', year: 2027, by: 'unit' }, 'the current year in Vietnam time')
  assert.deepEqual(out.answer, { text: 'Phòng Marketing, hoàn thành, năm 2027: 3 đề nghị, tổng 30.000.000 đ.', by: 'tra-thang' })
  assert.deepEqual(out.citations.map((c) => c.key), ['tong-hop:1:tat-ca'])
  assert.deepEqual(out.steps.map((s) => s.tool), ['tong_hop'])
  assert.ok(events.some((e) => e.ma === 'hieu' && e.trangThai === 'xong' && e.nhan === 'Đã hiểu câu hỏi (đường tắt)'))

  const other = harness({ plan: FIND, answer: GOOD, duongTat: true })
  assert.equal((await other.hoiDap.ask(USER, 'Chi quảng cáo mạng xã hội')).answer.by, 'ai', 'another question takes the model path')
  const follow = harness({ plan: { buoc: [{ cong_cu: 'tong_hop' }] }, answer: GOOD, duongTat: true })
  await follow.hoiDap.ask(USER, 'Hồ sơ đó thì sao?', { truoc: { cau: 'Năm nay Phòng Marketing đã chi bao nhiêu?', traLoi: 'Đã chi 30.000.000 đ.' } })
  assert.equal(follow.prompts.length, 2, 'a follow-up that is more than names reads the previous turn through the model')
})

test('when the plan model fails, a common question still takes the fast path on any provider', async () => {
  const h = harness({ plan: new Error('model down'), answer: GOOD })
  const out = await h.hoiDap.ask(USER, 'Ngân sách Phòng Marketing còn bao nhiêu?')
  assert.equal(h.prompts.length, 1, 'only the failed plan call')
  assert.deepEqual(h.rpcs('ekg_hoi_ngan_sach')[0].p, { unit: 'mkt', year: 2027 })
  assert.deepEqual(out.answer, { by: 'tra-thang',
    text: 'Ngân sách Phòng Marketing 2026: đã duyệt 500.000.000 đ trên 600.000.000 đ, còn 100.000.000 đ. Nếu duyệt hết 20.000.000 đ đang chờ thì còn 80.000.000 đ.' })
  assert.deepEqual(out.citations.map((c) => c.key), ['Budget:mkt:2026'])

  // Facts the fast path cannot word (no task count): the answer model words them as before.
  const facts = [{ key: 'viec-cho:thu-tu', id: 'viec-cho:thu-tu', kind: 'TongHop', loai: 'Việc đang chờ', ten: 'Thứ tự gợi ý', chiTiet: ['1. Quảng cáo Tết: xem kỹ'] }]
  const odd = harness({ plan: new Error('not used'), answer: { cau_tra_loi: 'Nên xem Quảng cáo Tết trước.', trich_dan: ['viec-cho:thu-tu'], du_du_lieu: true }, duongTat: true })
  const out2 = await odd.hoiDap.ask(USER, 'Việc nào nên duyệt trước?', { nguon: { viecCho: async () => ({ facts, viec: [] }) } })
  assert.equal(odd.prompts.length, 1, 'the answer call only')
  assert.equal(out2.answer.by, 'ai')
})

const NO_MODEL = { plan: new Error('no model'), answer: new Error('no model'), duongTat: true }
const ASKED = { cau: 'Ngân sách còn bao nhiêu?', traLoi: 'Bạn hỏi đơn vị nào?', hoiLai: { cau: 'Bạn hỏi đơn vị nào?', can: 'don_vi' } }

test('the fast path follows up: a new period or a typed answer to a question asked back, said back, with no model call', async () => {
  const h = harness(NO_MODEL)
  const out = await h.hoiDap.ask(USER, 'Còn năm 2025?', { truoc: TRUOC })
  assert.equal(h.prompts.length, 0)
  assert.deepEqual(h.rpcs('ekg_hoi_tong_hop')[0].p, { status: 'rejected', year: 2025, by: 'unit' })
  assert.equal(out.hieuLa, 'Năm 2025 có bao nhiêu đề nghị bị từ chối?')
  assert.equal(out.answer.by, 'tra-thang')

  const back = harness(NO_MODEL)
  const ans = await back.hoiDap.ask(USER, 'Phòng Marketing', { truoc: ASKED })
  assert.equal(back.prompts.length, 0)
  assert.deepEqual(back.rpcs('ekg_hoi_ngan_sach')[0].p, { unit: 'mkt', year: 2027 })
  assert.equal(ans.hieuLa, 'Ngân sách còn bao nhiêu? (đơn vị: Phòng Marketing)')
  assert.equal(ans.answer.by, 'tra-thang')
})

test('the fast path asks back without the model, never twice in a row', async () => {
  const h = harness(NO_MODEL)
  const out = await h.hoiDap.ask(USER, 'Ngân sách còn bao nhiêu?')
  assert.equal(h.prompts.length, 0)
  assert.deepEqual([out.answer, out.hoiLai], [{ text: 'Bạn hỏi đơn vị nào?', by: 'hoi-lai' }, { cau: 'Bạn hỏi đơn vị nào?', can: 'don_vi' }])
  assert.deepEqual(out.luaChon!.map((c) => c.cau), ['Ngân sách còn bao nhiêu? (đơn vị: Phòng Marketing)', 'Ngân sách còn bao nhiêu? (đơn vị: Phòng Kinh doanh)'])

  const procs = { ...CATALOG, processes: [{ key: 'mua-sam', name: 'Mua sắm' }, { key: 'tam-ung', name: 'Tạm ứng' }] }
  const why = await harness({ ...NO_MODEL, catalog: procs }).hoiDap.ask(USER, 'Vì sao hay bị trả lại?')
  assert.deepEqual(why.hoiLai, { cau: 'Bạn hỏi quy trình nào?', can: 'quy_trinh' })

  const again = harness({ plan: { buoc: [{ cong_cu: 'ngan_sach' }] }, answer: { ...GOOD, cau_tra_loi: 'Còn 80.000.000 đ.', trich_dan: ['Budget:mkt:2026'] }, duongTat: true })
  const twice = await again.hoiDap.ask(USER, 'Ngân sách còn bao nhiêu?', { truoc: ASKED })
  assert.notEqual(twice.answer.by, 'hoi-lai')
  assert.equal(again.prompts.length, 2, 'the model reads it')
})

test('a question outside the data is turned away before any model call, on any provider', async () => {
  const h = harness({ plan: FIND, answer: { ...GOOD, cau_tra_loi: 'Doanh thu là 5.000.000 đ.' } })
  const out = await h.hoiDap.ask(USER, 'Doanh thu tháng 10 của công ty là bao nhiêu?')
  assert.equal(h.prompts.length, 0)
  assert.equal(out.answer.by, 'mau')
  assert.match(out.answer.text, /^Câu này nằm ngoài dữ liệu mình có/)
  assert.ok(out.goiY!.length >= 1)
  assert.deepEqual(h.calls.map((c) => c.path), ['/data/rpc/ekg_hoi_danh_muc'])
})

test('budgetShares keeps approved% + pending% + left% === 100 for every non-overrun budget and matches ekg_ngan_sach + impact.ts', () => {
  for (const [limit, approved, pending, expected] of [
    [600_000_000, 524_962_000, 25_932_000, { approvedPct: 87, pendingPct: 4, withPendingPct: 91, leftPct: 9 }],
    [600_000_000, 524_962_000, 31_600_000, { approvedPct: 87, pendingPct: 5, withPendingPct: 92, leftPct: 8 }],
    [400_000_000, 311_336_000, 521_000, { approvedPct: 77, pendingPct: 0, withPendingPct: 77, leftPct: 23 }],
    [400_000_000, 311_336_000, 0, { approvedPct: 77, pendingPct: 0, withPendingPct: 77, leftPct: 23 }],
    [150_000_000, 0, 0, { approvedPct: 0, pendingPct: 0, withPendingPct: 0, leftPct: 100 }],
    [100_000_000, 60_000_000, 40_000_000, { approvedPct: 60, pendingPct: 40, withPendingPct: 100, leftPct: 0 }],
    [100_000_000, 33_333_333, 33_333_333, { approvedPct: 33, pendingPct: 33, withPendingPct: 66, leftPct: 34 }],
  ] as Array<[number, number, number, { approvedPct: number; pendingPct: number; withPendingPct: number; leftPct: number }]>) {
    const s = budgetShares({ limit, approved, pending })!
    assert.equal(s.over, false)
    assert.equal(s.approvedPct + s.pendingPct + s.leftPct, 100, `${approved}+${pending}/${limit}`)
    assert.deepEqual({ approvedPct: s.approvedPct, pendingPct: s.pendingPct, withPendingPct: s.withPendingPct, leftPct: s.leftPct }, expected)
  }
  const over = budgetShares({ limit: 100_000_000, approved: 90_000_000, pending: 15_000_000 })
  assert.deepEqual(over, { approvedPct: 90, pendingPct: 15, withPendingPct: 105, leftPct: 0, hasPending: true, over: true })
  assert.equal(budgetShares({ limit: 0, approved: 0, pending: 0 }), null)
})

test('budget facts state calculation basis for every figure; "phòng nào sắp hết ngân sách" answers via tra-thang with ↗ on Tổng quan', async () => {
  const catalog = { ...CATALOG, units: [...CATALOG.units, { code: 'kho', name: 'Phòng Kho vận' }] }
  const now = new Date('2026-11-11T03:00:00Z')
  const budgets = [
    { key: 'Budget:kho:2026', label: 'Ngân sách Phòng Kho vận 2026', unit: 'kho', year: 2026, limit: 400_000_000, headThreshold: 50_000_000, approved: 311_336_000, pending: 0, ti_le_da_dung: 77, so_ngay_den_khi_can: 122, can_truoc_cuoi_nam: false },
    { key: 'Budget:mkt:2026', label: 'Ngân sách Phòng Marketing 2026', unit: 'mkt', year: 2026, limit: 600_000_000, headThreshold: 50_000_000, approved: 524_962_000, pending: 25_932_000, ti_le_da_dung: 87, so_ngay_den_khi_can: 29, can_truoc_cuoi_nam: true, so_ngay_sau_cho: 19, can_sau_cho: true },
  ]
  const aiH = harness({ catalog, now, budget: budgets, plan: { buoc: [{ cong_cu: 'ngan_sach' }] },
    answer: { cau_tra_loi: 'Phòng Marketing đã duyệt 87% hạn mức, tính cả khoản đang chờ là 91%, còn khoảng 29 ngày (10/12/2026) là hết ngân sách.', trich_dan: ['Budget:mkt:2026'], du_du_lieu: true } })
  const aiOut = await aiH.hoiDap.ask(USER, 'Tình hình ngân sách các phòng?')
  assert.equal(aiOut.answer.by, 'ai')
  const { facts } = JSON.parse(aiH.prompts[1][1].content) as PromptPayload
  assert.deepEqual(facts.map((f) => f.id), ['Budget:mkt:2026', 'Budget:kho:2026'])
  assert.ok(facts[0].chiTiet.includes('Còn lại: 75.038.000 đ'), 'what is left now')
  assert.ok(facts[0].chiTiet.includes('Nếu duyệt hết khoản đang chờ: còn 49.106.000 đ'))
  assert.ok(facts[0].chiTiet.includes('Tỷ lệ hạn mức: đã duyệt 87% hạn mức, đang chờ 4% (tính cả khoản đang chờ là 91%); còn lại 75.038.000 đ, nếu duyệt hết các khoản đang chờ thì còn 49.106.000 đ (9% hạn mức)'))
  assert.ok(facts[0].chiTiet.includes('Dự kiến hết: tính theo khoản đã duyệt còn khoảng 29 ngày thì hết (khoảng 10/12/2026), tính cả khoản đang chờ còn khoảng 19 ngày (khoảng 30/11/2026), hết trước cuối năm'))

  const tongQuan = { moTa: 'Trang Tổng quan, kỳ 30 ngày', facts: [
    { key: 'trang:dinh-muc:mkt', id: 'trang:dinh-muc:mkt', kind: 'Trang', loai: 'Định mức theo đơn vị', ten: 'Phòng Marketing',
      chiTiet: ['Đã dùng: 524.962.000 đ', 'Hạn mức năm: 600.000.000 đ', 'Còn lại: 75.038.000 đ',
        'Tỷ lệ hạn mức: đã duyệt 87% hạn mức; còn lại 75.038.000 đ (13% hạn mức, chỉ tính khoản đã duyệt)',
        'Dự kiến hết: tính theo khoản đã duyệt còn khoảng 29 ngày thì hết (khoảng 10/12/2026), hết trước cuối năm'], cho: 'dinh-muc-mkt' },
  ] }
  const fast = harness({ ...NO_MODEL, catalog, now, budget: budgets })
  const out = await fast.hoiDap.ask(USER, 'Phòng nào sắp hết ngân sách?', { nguCanh: tongQuan })
  assert.equal(fast.prompts.length, 0)
  assert.equal(out.answer.by, 'tra-thang')
  assert.equal(out.answer.text,
    'Đơn vị dự kiến hết ngân sách sớm nhất là Phòng Marketing: đã duyệt 87% hạn mức, đang chờ 4% (tính cả khoản đang chờ là 91%); còn lại 75.038.000 đ, nếu duyệt hết các khoản đang chờ thì còn 49.106.000 đ (9% hạn mức). Theo tốc độ chi, tính theo khoản đã duyệt còn khoảng 29 ngày thì hết (khoảng 10/12/2026), tính cả khoản đang chờ còn khoảng 19 ngày (khoảng 30/11/2026), hết trước cuối năm.')
  assert.deepEqual(out.citations.map((c) => [c.key, c.cho, c.open]), [['Budget:mkt:2026', 'dinh-muc-mkt', true]])

  const safe = harness({ ...NO_MODEL, catalog, now, budget: [budgets[0]] })
  const outSafe = await safe.hoiDap.ask(USER, 'Phòng nào gần hết ngân sách?', { nguCanh: tongQuan })
  assert.equal(outSafe.answer.by, 'tra-thang')
  assert.match(outSafe.answer.text, /^Không có đơn vị nào dự kiến hết ngân sách trước cuối năm\./)
})

test('a spending question asked while a page is open is still read as one, unless it is about that page', async () => {
  const onPage = await harness({ plan: { buoc: [] }, answer: GOOD })
    .hoiDap.ask(USER, 'tôi muốn mua máy in khoảng 45tr được không và làm sao', { nguCanh: PAGE })
  assert.equal(onPage.chi?.soTien, 45_000_000)
  const aboutPage = await harness({ plan: { buoc: [] }, answer: GOOD })
    .hoiDap.ask(USER, 'hồ sơ này mua được không', { nguCanh: PAGE })
  assert.equal(aboutPage.chi, null)
})

test('the fast path reads "phòng mình" as the unit the asker heads, from their roles and the catalog', async () => {
  const catalog = { ...CATALOG, units: [{ code: 'mkt', name: 'Phòng Marketing', head: 'tp-mkt' }, { code: 'kd', name: 'Phòng Kinh doanh', head: 'tp-kd' }] }
  const h = harness({ plan: new Error('no model'), answer: new Error('no model'), duongTat: true, catalog })
  await h.hoiDap.ask({ ...USER, roles: ['tp-mkt'] }, 'Năm nay phòng mình đã chi bao nhiêu?')
  assert.equal(h.prompts.length, 0, 'the model is never called')
  assert.equal(h.rpcs('ekg_hoi_tong_hop')[0].p!.unit, 'mkt')
  // Asked on an open page, a question that is not about the page still takes the fast path; one about the page does not.
  const onPage = harness({ plan: new Error('no model'), answer: new Error('no model'), duongTat: true, catalog })
  await onPage.hoiDap.ask({ ...USER, roles: ['tp-mkt'] }, 'phòng mình còn bao nhiêu ngân sách?', { nguCanh: PAGE })
  assert.equal(onPage.prompts.length, 0, 'not about the page: no model call')
  assert.equal(onPage.rpcs('ekg_hoi_ngan_sach')[0].p!.unit, 'mkt')
  const aboutPage = harness({ plan: { buoc: [] }, answer: GOOD, duongTat: true, catalog })
  await aboutPage.hoiDap.ask({ ...USER, roles: ['tp-mkt'] }, 'hồ sơ này còn bao nhiêu ngân sách?', { nguCanh: PAGE })
  assert.ok(aboutPage.prompts.length > 0, 'about the page: the model reads the page')
})

test('a how-to question is answered with steps and page links, before any model call or search', async () => {
  const h = harness({ plan: FIND, answer: GOOD })
  const out = await h.hoiDap.ask(USER, 'tôi muốn tạo đơn thì làm sao')
  assert.match(out.answer.text, /^Để tạo đề nghị:/)
  assert.deepEqual(out.citations.map((c) => c.href), ['#/quy-trinh', '#/de-nghi'])
  assert.equal(h.prompts.length, 0)
  assert.equal(h.rpcs('ekg_hoi_ho_so').length, 0)
})

test('a question the open page answers is said from its facts, no model call', async () => {
  const ns = { key: 'trang:ngan-sach', id: 'trang:ngan-sach', kind: 'Trang', loai: 'Ngân sách nếu duyệt', ten: 'Ngân sách của đơn vị chịu chi', cho: 'tac-dong-ngan-sach',
    chiTiet: ['Hạn mức năm: 600.000.000 đ', 'Đã duyệt: 500.000.000 đ', 'Đang chờ duyệt: 20.000.000 đ', 'Hồ sơ này: 45.000.000 đ', 'Còn lại: 35.000.000 đ'] }
  const h = harness({ plan: FIND, answer: GOOD })
  const out = await h.hoiDap.ask(USER, 'Hồ sơ này có vượt ngân sách không?', { nguCanh: { moTa: 'Hồ sơ', facts: [ns] } })
  assert.equal(out.answer.by, 'tra-thang')
  assert.match(out.answer.text, /^Không\./)
  assert.deepEqual(out.citations.map((c) => [c.key, c.cho]), [['trang:ngan-sach', 'tac-dong-ngan-sach']])
  assert.equal(h.prompts.length, 0)
})

test('"phòng mình" from someone who heads no unit asks which, and each choice names the unit in the question', async () => {
  const h = harness({ plan: FIND, answer: GOOD, duongTat: true })
  const out = await h.hoiDap.ask({ ...USER, roles: [] }, 'Năm nay phòng mình đã chi bao nhiêu?')
  assert.equal(out.answer.by, 'hoi-lai')
  assert.deepEqual(out.luaChon!.map((c) => c.cau), ['Năm nay Phòng Marketing đã chi bao nhiêu?', 'Năm nay Phòng Kinh doanh đã chi bao nhiêu?'])
  assert.equal(h.prompts.length, 0)
})

test('a direct spending need like "Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu" on Việc cần làm still yields chi even when the model is cold', async () => {
  const catalog = { ...CATALOG, units: [...CATALOG.units, { code: 'kho', name: 'Phòng Kho vận' }] }
  const hopViec = { moTa: 'Việc cần làm: 2 việc đang chờ', facts: [{ key: 'viec-cho:tong', id: 'viec-cho:tong', kind: 'TongHop', loai: 'Việc đang chờ', ten: 'Việc cần làm của bạn', chiTiet: ['Số việc: 2'] }] }
  const cold = harness({ plan: new Error('model cold'), answer: new Error('model cold'), catalog })
  const out = await cold.hoiDap.ask(USER, 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu', { nguCanh: hopViec })
  assert.equal(out.chi?.soTien, 1_500_000)
  assert.equal(out.answer.by, 'tra-thang')
})

test('W06: partial-visibility user seeing 0 rows for another unit never concludes "0 đ" and answers strictly within visible scope', async () => {
  const catalog = {
    ...CATALOG,
    units: [
      { code: 'mh', name: 'Phòng Mua hàng', head: 'tp-mh' },
      { code: 'ns', name: 'Phòng Nhân sự', head: 'tp-ns' },
    ],
  }
  const tpMh = { username: 'tp.mh', roles: ['nhan-vien', 'tp-mh'], token: 'tp-mh-token' }
  const h = harness({
    catalog,
    plan: { buoc: [{ cong_cu: 'tong_hop', don_vi: 'ns', trang_thai: 'da-duyet', nam: 2026 }] },
    tongHop: { count: 0, amount: 0, groups: [] },
    budget: [],
    // Even if a model wanted to answer "0 đ", it must never get a "Tổng tiền: 0 đ" fact or emit "0 đ".
    answer: { cau_tra_loi: 'Tổng chi đã duyệt năm 2026 của Phòng Nhân sự là 0 đ, với 0 đề nghị.', trich_dan: ['tong-hop:1:tat-ca'], du_du_lieu: true },
  })
  const out = await h.hoiDap.ask(tpMh, 'Tổng chi đã duyệt năm 2026 của Phòng Nhân sự là bao nhiêu?')
  assert.doesNotMatch(out.answer.text, /\b0\s*(?:đ|đồng)\b/i)
  assert.match(out.answer.text, /trong (?:các hồ sơ|phạm vi dữ liệu|dữ liệu) bạn được xem/i)
  assert.equal(h.prompts.length, 1, 'unconfirmed zero sum short-circuits before the answer LLM')
})

test('W06: multi-step comparison mixing a visible unit and an unreadable unit renders structured per-unit scope without "0 đ" and blocks model from claiming "0 đ"', async () => {
  const catalog = {
    ...CATALOG,
    units: [
      { code: 'mh', name: 'Phòng Mua hàng', head: 'tp-mh' },
      { code: 'ns', name: 'Phòng Nhân sự', head: 'tp-ns' },
    ],
  }
  const tpMh = { username: 'tp.mh', roles: ['nhan-vien', 'tp-mh'], token: 'tp-mh-token' }
  let callIdx = 0
  const makeGw = () => async (_token: string, path: string, opts: GwOptions = {}) => {
    const name = path.slice('/data/rpc/'.length)
    if (name === 'ekg_hoi_danh_muc') return catalog
    if (name === 'ekg_hoi_tong_hop') {
      callIdx++
      return (opts.body as { p?: { unit?: string } } | undefined)?.p?.unit === 'mh'
        ? { count: 4, amount: 40_000_000, groups: [{ group: 'mh', label: 'Phòng Mua hàng', count: 4, amount: 40_000_000 }] }
        : { count: 0, amount: 0, groups: [] }
    }
    if (name === 'ekg_hoi_ho_so') return { total: 1, rows: [REQ] }
    if (name === 'ekg_hoi_ngan_sach') return []
    throw new Error(`Unexpected ${path}`)
  }

  // (a) Pure 2-step tong_hop comparison: rendered directly from structured aggregates (0 answer LLM calls, no "0 đ")
  const promptsDirect: ChatMessage[][] = []
  const chatDirect: ChatFn = async (messages, tools) => {
    promptsDirect.push(messages)
    const name = tools![0].function.name
    if (name === 'lap_ke_hoach') {
      return { tool_calls: [{ function: { name, arguments: JSON.stringify({ buoc: [
        { cong_cu: 'tong_hop', don_vi: 'mh', trang_thai: 'da-duyet', nam: 2026 },
        { cong_cu: 'tong_hop', don_vi: 'ns', trang_thai: 'da-duyet', nam: 2026 },
      ] }) } }] }
    }
    throw new Error('answer LLM should not be called for pure structured multi-unit comparison')
  }
  const hdDirect = createHoiDap({ gw: makeGw(), chat: chatDirect, log: { warn() {}, info() {}, error() {} }, duongTat: false })
  const outDirect = await hdDirect.ask(tpMh, 'So sánh chi đã duyệt năm 2026 của Phòng Mua hàng và Phòng Nhân sự')
  assert.equal(callIdx, 2)
  assert.equal(promptsDirect.length, 1)
  assert.equal(outDirect.answer.by, 'tra-thang')
  assert.doesNotMatch(outDirect.answer.text, /(?<!\d)0\s*(?:đ|đồng)(?!\p{L})/iu)
  assert.match(outDirect.answer.text, /Phòng Mua hàng.*toàn bộ hồ sơ của đơn vị.*40\.000\.000 đ/)
  assert.match(outDirect.answer.text, /Phòng Nhân sự.*trong các hồ sơ bạn được xem không có đề nghị nào khớp/i)
  assert.ok(outDirect.citations.some((c) => c.key === 'Unit:mh' && /40\.000\.000 đ/.test(c.line)))
  assert.ok(outDirect.citations.some((c) => c.key === 'tong-hop:2:tat-ca'))

  // (b) Mixed-tool plan (tim_ho_so + unreadable tong_hop) reaches the answer LLM: fact omits "0 đ" and number guard refuses hallucinated "0 đ"
  const promptsMixed: ChatMessage[][] = []
  const chatMixed: ChatFn = async (messages, tools) => {
    promptsMixed.push(messages)
    const name = tools![0].function.name
    if (name === 'lap_ke_hoach') {
      return { tool_calls: [{ function: { name, arguments: JSON.stringify({ buoc: [
        { cong_cu: 'tim_ho_so', don_vi: 'mh' },
        { cong_cu: 'tong_hop', don_vi: 'ns', trang_thai: 'da-duyet', nam: 2026 },
      ] }) } }] }
    }
    return { tool_calls: [{ function: { name, arguments: JSON.stringify({
      cau_tra_loi: 'Phòng Mua hàng có hồ sơ 12.000.000 đ; Phòng Nhân sự đã chi 0 đ.',
      trich_dan: ['Request:pi:p1', 'tong-hop:2:tat-ca'],
      du_du_lieu: true,
    }) } }] }
  }
  const hdMixed = createHoiDap({ gw: makeGw(), chat: chatMixed, log: { warn() {}, info() {}, error() {} }, duongTat: false })
  const outMixed = await hdMixed.ask(tpMh, 'Xem hồ sơ Phòng Mua hàng và tổng chi năm 2026 của Phòng Nhân sự')
  const answerFacts = (JSON.parse(promptsMixed[1][1].content) as PromptPayload).facts
  const nsFact = answerFacts.find((f) => f.id === 'tong-hop:2:tat-ca')!
  assert.ok(nsFact)
  assert.doesNotMatch(nsFact.chiTiet.join(' '), /0 đ|Số đề nghị: 0/)
  assert.match(nsFact.chiTiet.join(' '), /các hồ sơ anh\/chị được xem/i)
  assert.equal(outMixed.answer.by, 'mau', 'number guard refuses hallucinated "0 đ" when unconfirmed')
})

test('W06: confirmed zero spend IS allowed when user heads that unit or when Budget confirms approved === 0', async () => {
  const catalog = {
    ...CATALOG,
    units: [{ code: 'cskh', name: 'Phòng CSKH', head: 'tp-cskh' }],
  }
  // 1) Leader (giamdoc) queries cskh and readable Budget:cskh:2026 confirms approved: 0
  const giamdoc = { username: 'giamdoc', roles: ['ban-giam-doc'], token: 'gd-token' }
  const hLeader = harness({
    catalog,
    plan: { buoc: [{ cong_cu: 'tong_hop', don_vi: 'cskh', trang_thai: 'da-duyet', nam: 2026 }] },
    tongHop: { count: 0, amount: 0, groups: [] },
    budget: [{ key: 'Budget:cskh:2026', label: 'Ngân sách Phòng CSKH 2026', unit: 'cskh', year: 2026, limit: 150_000_000, headThreshold: 20_000_000, approved: 0, pending: 0 }],
    answer: { cau_tra_loi: 'Năm 2026 Phòng CSKH đã duyệt 0 đ (0 đề nghị, theo sổ ngân sách).', trich_dan: ['tong-hop:1:tat-ca', 'Budget:cskh:2026'], du_du_lieu: true },
  })
  const outLeader = await hLeader.hoiDap.ask(giamdoc, 'Tổng chi đã duyệt năm 2026 của Phòng CSKH là bao nhiêu?')
  assert.equal(outLeader.answer.by, 'ai')
  assert.match(outLeader.answer.text, /0 đ/)
  assert.ok(outLeader.citations.some((c) => c.key === 'Budget:cskh:2026'))

  // 2) Unit head (tp.cskh) queries their own unit -> full visibility via heads_unit
  const tpCskh = { username: 'tp.cskh', roles: ['nhan-vien', 'tp-cskh'], token: 'cskh-token' }
  const hHead = harness({
    catalog,
    plan: { buoc: [{ cong_cu: 'tong_hop', don_vi: 'cskh', trang_thai: 'da-duyet', nam: 2026 }] },
    tongHop: { count: 0, amount: 0, groups: [] },
    budget: [],
    answer: { cau_tra_loi: 'Năm 2026 Phòng CSKH có 0 đề nghị đã duyệt, tổng 0 đ.', trich_dan: ['tong-hop:1:tat-ca'], du_du_lieu: true },
  })
  const outHead = await hHead.hoiDap.ask(tpCskh, 'Tổng chi đã duyệt năm 2026 của Phòng CSKH là bao nhiêu?')
  assert.equal(outHead.answer.by, 'ai')
  assert.match(outHead.answer.text, /0 đ/)
})

test('W06: partial-visibility user seeing non-zero rows gets an explicit visible-scope note in facts and fast path', async () => {
  const catalog = {
    ...CATALOG,
    units: [{ code: 'mkt', name: 'Phòng Marketing', head: 'tp-mkt' }],
  }
  const nvMkt = { username: 'nv.mkt', roles: ['nhan-vien'], token: 'nv-token' }
  const h = harness({
    catalog,
    plan: { buoc: [{ cong_cu: 'tong_hop', don_vi: 'mkt', trang_thai: 'da-duyet', nam: 2026 }] },
    tongHop: { count: 2, amount: 3_000_000, groups: [{ group: 'mkt', label: 'Phòng Marketing', count: 2, amount: 3_000_000 }] },
    answer: { cau_tra_loi: 'Trong phạm vi dữ liệu anh/chị được xem, Phòng Marketing có 2 đề nghị đã duyệt, tổng 3.000.000 đ.', trich_dan: ['tong-hop:1:tat-ca'], du_du_lieu: true },
  })
  const out = await h.hoiDap.ask(nvMkt, 'Năm 2026 Phòng Marketing đã chi bao nhiêu?')
  assert.equal(out.answer.by, 'ai')
  const facts = JSON.parse(h.prompts[1][1].content).facts
  assert.match(facts[0].chiTiet.join(' '), /các hồ sơ anh\/chị được xem/i)
  assert.match(h.prompts[1][0].content, /Lưu ý phạm vi/i)

  const hFast = harness({
    catalog,
    duongTat: true,
    plan: new Error('no model'),
    answer: new Error('no model'),
    tongHop: { count: 2, amount: 3_000_000, groups: [{ group: 'mkt', label: 'Phòng Marketing', count: 2, amount: 3_000_000 }] },
  })
  const outFast = await hFast.hoiDap.ask(nvMkt, 'Năm nay Phòng Marketing đã chi bao nhiêu?')
  assert.equal(outFast.answer.by, 'tra-thang')
  assert.match(outFast.answer.text, /trong các hồ sơ bạn được xem, tổng là 3\.000\.000 đ/i)
})

test('W06: budget approved=0 must NOT confirm 0 đ when period or time-basis mismatches (submittedAt filter vs decidedAt budget, or all-time with only one year budget)', async () => {
  const catalog = {
    ...CATALOG,
    units: [{ code: 'cskh', name: 'Phòng CSKH', head: 'tp-cskh' }],
  }
  const budget2026Zero = [{
    key: 'Budget:cskh:2026', label: 'Ngân sách Phòng CSKH 2026', unit: 'cskh', year: 2026,
    limit: 150_000_000, headThreshold: 20_000_000, approved: 0, pending: 0,
  }]
  const ketoan = { username: 'ketoan', roles: ['nhan-vien', 'ke-toan'], token: 'kt-token' }
  const giamdoc = { username: 'giamdoc', roles: ['ban-giam-doc'], token: 'gd-token' }

  // 1) All-time ("từ trước đến nay"): no year filter, only 2026 budget exists -> MUST NOT conclude 0 đ
  const allTime = harness({
    catalog,
    plan: { buoc: [{ cong_cu: 'tong_hop', don_vi: 'cskh', trang_thai: 'da-duyet' }] },
    tongHop: { count: 0, amount: 0, groups: [] },
    budget: budget2026Zero,
    answer: { cau_tra_loi: 'Từ trước đến nay Phòng CSKH đã chi 0 đ.', trich_dan: ['tong-hop:1:tat-ca'], du_du_lieu: true },
  })
  const outAllTime = await allTime.hoiDap.ask(giamdoc, 'Từ trước đến nay Phòng CSKH đã chi bao nhiêu?')
  assert.doesNotMatch(outAllTime.answer.text, /\b0\s*(?:đ|đồng)\b/i)
  assert.match(outAllTime.answer.text, /trong các hồ sơ bạn được xem/i)
  assert.equal(allTime.rpcs('ekg_hoi_ngan_sach').length, 0, 'all-time query must not probe single-year budget to confirm 0')

  // 2) thoi_gian="2026" (filters by submittedAt / ngày gửi) vs Budget (sums by decidedAt / ngày quyết định) -> MUST NOT conclude 0 đ
  const bySubYear = harness({
    catalog,
    plan: { buoc: [{ cong_cu: 'tong_hop', don_vi: 'cskh', trang_thai: 'da-duyet', thoi_gian: '2026' }] },
    tongHop: { count: 0, amount: 0, groups: [] },
    budget: budget2026Zero,
    answer: { cau_tra_loi: 'Năm 2026 (theo ngày gửi) Phòng CSKH đã chi 0 đ.', trich_dan: ['tong-hop:1:tat-ca'], du_du_lieu: true },
  })
  const outBySubYear = await bySubYear.hoiDap.ask(ketoan, 'Năm 2026 theo ngày gửi Phòng CSKH đã duyệt bao nhiêu?')
  assert.doesNotMatch(outBySubYear.answer.text, /\b0\s*(?:đ|đồng)\b/i)
  assert.match(outBySubYear.answer.text, /trong các hồ sơ bạn được xem/i)
  assert.equal(bySubYear.rpcs('ekg_hoi_ngan_sach').length, 0, 'submittedAt range query must not use decidedAt budget to confirm 0')

  // 3) thoi_gian="2026-Q1" (sub-year + submittedAt) -> MUST NOT conclude 0 đ
  const byQuarter = harness({
    catalog,
    plan: { buoc: [{ cong_cu: 'tong_hop', don_vi: 'cskh', trang_thai: 'da-duyet', thoi_gian: '2026-Q1' }] },
    tongHop: { count: 0, amount: 0, groups: [] },
    budget: budget2026Zero,
    answer: { cau_tra_loi: 'Quý 1/2026 Phòng CSKH đã chi 0 đ.', trich_dan: ['tong-hop:1:tat-ca'], du_du_lieu: true },
  })
  const outByQuarter = await byQuarter.hoiDap.ask(ketoan, 'Quý 1 năm 2026 Phòng CSKH đã chi bao nhiêu?')
  assert.doesNotMatch(outByQuarter.answer.text, /\b0\s*(?:đ|đồng)\b/i)
  assert.equal(byQuarter.rpcs('ekg_hoi_ngan_sach').length, 0)

  // 4) nam=2026 when question explicitly asks by ngày gửi -> MUST NOT conclude 0 đ from decidedAt budget
  const explicitSub = harness({
    catalog,
    plan: { buoc: [{ cong_cu: 'tong_hop', don_vi: 'cskh', trang_thai: 'da-duyet', nam: 2026 }] },
    tongHop: { count: 0, amount: 0, groups: [] },
    budget: budget2026Zero,
    answer: { cau_tra_loi: 'Các hồ sơ gửi năm 2026 của Phòng CSKH đã duyệt 0 đ.', trich_dan: ['tong-hop:1:tat-ca'], du_du_lieu: true },
  })
  const outExplicitSub = await explicitSub.hoiDap.ask(ketoan, 'Các hồ sơ gửi trong năm 2026 của Phòng CSKH đã duyệt bao nhiêu?')
  assert.doesNotMatch(outExplicitSub.answer.text, /\b0\s*(?:đ|đồng)\b/i)
  assert.equal(explicitSub.rpcs('ekg_hoi_ngan_sach').length, 0)

  // 5) Control: unit head (tp.cskh) sees the complete request set of cskh via heads_unit -> CAN confirm 0 đ even for all-time
  const tpCskh = { username: 'tp.cskh', roles: ['nhan-vien', 'tp-cskh'], token: 'tp-cskh-token' }
  const headAllTime = harness({
    catalog,
    plan: { buoc: [{ cong_cu: 'tong_hop', don_vi: 'cskh', trang_thai: 'da-duyet' }] },
    tongHop: { count: 0, amount: 0, groups: [] },
    budget: [],
    answer: { cau_tra_loi: 'Từ trước đến nay Phòng CSKH có 0 đề nghị đã duyệt, tổng 0 đ.', trich_dan: ['tong-hop:1:tat-ca'], du_du_lieu: true },
  })
  const outHeadAllTime = await headAllTime.hoiDap.ask(tpCskh, 'Từ trước đến nay Phòng CSKH đã chi bao nhiêu?')
  assert.equal(outHeadAllTime.answer.by, 'ai')
  assert.match(outHeadAllTime.answer.text, /0 đ/)
})

test('W06: full request visibility is independent of budget-reading roles; partial view enforces "Trong các hồ sơ bạn được xem, tổng là 900.000 đ" even when model drops scope qualifier', async () => {
  const catalog = {
    ...CATALOG,
    units: [{ code: 'mkt', name: 'Phòng Marketing', head: 'tp-mkt' }],
  }
  const tong900k = { count: 1, amount: 900_000, groups: [{ group: 'mkt', label: 'Phòng Marketing', count: 1, amount: 900_000 }] }
  // ketoan has a BUDGET_READERS role ('ke-toan') yet does NOT automatically see every process's requests!
  const ketoan = { username: 'ketoan', roles: ['nhan-vien', 'ke-toan'], token: 'kt-token' }
  const planMkt = { buoc: [{ cong_cu: 'tong_hop', don_vi: 'mkt', trang_thai: 'da-duyet', nam: 2026 }] }

  // 1) Model returns right figure 900.000 đ BUT OMITS the visible-scope qualifier -> code enforces visible-scope wording!
  const hOmit = harness({
    catalog,
    plan: planMkt,
    tongHop: tong900k,
    answer: { cau_tra_loi: 'Năm 2026 Phòng Marketing đã chi 900.000 đ (1 đề nghị).', trich_dan: ['tong-hop:1:tat-ca'], du_du_lieu: true },
  })
  const outOmit = await hOmit.hoiDap.ask(ketoan, 'Năm 2026 Phòng Marketing đã chi bao nhiêu?')
  assert.match(outOmit.answer.text, /^Trong các hồ sơ bạn được xem, tổng là 900\.000 đ(?![\p{L}\d])/u)
  assert.ok(outOmit.citations.some((c) => c.key === 'tong-hop:1:tat-ca'))
  assert.equal(hOmit.warns.length, 1, 'omitted visible-scope qualifier is logged')

  // 2) Model returns right figure WITH visible-scope qualifier -> accepted as AI answer
  const hScoped = harness({
    catalog,
    plan: planMkt,
    tongHop: tong900k,
    answer: { cau_tra_loi: 'Trong các hồ sơ anh/chị được xem, tổng là 900.000 đ (1 đề nghị của Phòng Marketing năm 2026).', trich_dan: ['tong-hop:1:tat-ca'], du_du_lieu: true },
  })
  const outScoped = await hScoped.hoiDap.ask(ketoan, 'Năm 2026 Phòng Marketing đã chi bao nhiêu?')
  assert.equal(outScoped.answer.by, 'ai')
  assert.match(outScoped.answer.text, /Trong các hồ sơ anh\/chị được xem, tổng là 900\.000 đ/)

  // 3) Fixed / fast path (duongTat: true) for ketoan (budget reader without full request scope) -> explicit visible-scope wording
  const hFast = harness({
    catalog,
    duongTat: true,
    now: new Date('2026-06-01T05:00:00Z'),
    plan: new Error('no model'),
    answer: new Error('no model'),
    tongHop: tong900k,
  })
  const outFast = await hFast.hoiDap.ask(ketoan, 'Năm 2026 Phòng Marketing đã chi bao nhiêu?')
  assert.equal(outFast.answer.by, 'tra-thang')
  assert.match(outFast.answer.text, /^Trong các hồ sơ bạn được xem, tổng là 900\.000 đ(?![\p{L}\d])/u)

  // 3b) Also verify tai-chinh (another BUDGET_READERS role) and mixed-plan model omission are both qualified
  const taichinh = { username: 'tc.user', roles: ['nhan-vien', 'tai-chinh'], token: 'tc-token' }
  const hTcOmit = harness({
    catalog,
    plan: { buoc: [{ cong_cu: 'tong_hop', don_vi: 'mkt', trang_thai: 'da-duyet', nam: 2026 }, { cong_cu: 'tim_ho_so', don_vi: 'mkt' }] },
    tongHop: tong900k,
    answer: { cau_tra_loi: 'Tổng là 900.000 đ (1 đề nghị).', trich_dan: ['tong-hop:1:tat-ca'], du_du_lieu: true },
  })
  const outTcOmit = await hTcOmit.hoiDap.ask(taichinh, 'Năm 2026 Phòng Marketing đã chi bao nhiêu và gồm hồ sơ nào?')
  assert.match(outTcOmit.answer.text, /^Trong các hồ sơ bạn được xem: Tổng là 900\.000 đ/)

  // 4) Control: unit head (tp.mkt) asking about their OWN unit mkt has full request visibility -> NOT rewritten as partial
  const tpMkt = { username: 'tp.mkt', roles: ['nhan-vien', 'tp-mkt'], token: 'tp-mkt-token' }
  const hHeadModel = harness({
    catalog,
    plan: planMkt,
    tongHop: { count: 5, amount: 510_000_000, groups: [{ group: 'mkt', label: 'Phòng Marketing', count: 5, amount: 510_000_000 }] },
    answer: { cau_tra_loi: 'Năm 2026 Phòng Marketing đã chi 510.000.000 đ (5 đề nghị).', trich_dan: ['tong-hop:1:tat-ca'], du_du_lieu: true },
  })
  const outHeadModel = await hHeadModel.hoiDap.ask(tpMkt, 'Năm 2026 Phòng Marketing đã chi bao nhiêu?')
  assert.equal(outHeadModel.answer.by, 'ai')
  assert.equal(outHeadModel.answer.text, 'Năm 2026 Phòng Marketing đã chi 510.000.000 đ (5 đề nghị).')

  const hHeadFast = harness({
    catalog,
    duongTat: true,
    now: new Date('2026-06-01T05:00:00Z'),
    plan: new Error('no model'),
    answer: new Error('no model'),
    tongHop: { count: 5, amount: 510_000_000, groups: [{ group: 'mkt', label: 'Phòng Marketing', count: 5, amount: 510_000_000 }] },
  })
  const outHeadFast = await hHeadFast.hoiDap.ask(tpMkt, 'Năm 2026 Phòng Marketing đã chi bao nhiêu?')
  assert.equal(outHeadFast.answer.by, 'tra-thang')
  assert.equal(outHeadFast.answer.text, 'Phòng Marketing, hoàn thành, năm 2026: 5 đề nghị, tổng 510.000.000 đ.')
})

test('W06 comparison (1): ketoan partial on BOTH units prevents model overclaim ("toàn bộ" on second unit) and binds amount, period, scope and source per unit on both model and fixed paths', async () => {
  const catalog = {
    ...CATALOG,
    units: [
      { code: 'mkt', name: 'Phòng Marketing', head: 'tp-mkt' },
      { code: 'kho', name: 'Phòng Kho vận', head: 'tp-kho' },
    ],
  }
  const ketoan = { username: 'ketoan', roles: ['nhan-vien', 'ke-toan'], token: 'kt-token' }
  const makeGw = () => async (_token: string, path: string, opts: GwOptions = {}) => {
    const name = path.slice('/data/rpc/'.length)
    if (name === 'ekg_hoi_danh_muc') return catalog
    if (name === 'ekg_hoi_tong_hop') {
      const u = (opts.body as { p?: { unit?: string } } | undefined)?.p?.unit
      if (u === 'mkt') return { count: 1, amount: 900_000, groups: [{ group: 'mkt', label: 'Phòng Marketing', count: 1, amount: 900_000 }] }
      if (u === 'kho') return { count: 2, amount: 2_400_000, groups: [{ group: 'kho', label: 'Phòng Kho vận', count: 2, amount: 2_400_000 }] }
    }
    if (name === 'ekg_hoi_ho_so') return { total: 1, rows: [REQ] }
    if (name === 'ekg_hoi_ngan_sach') return []
    throw new Error(`Unexpected ${path}`)
  }

  const assertBothPartial = (out: HoiDapAskResponse) => {
    const text = out.answer.text
    assert.doesNotMatch(text, /toàn bộ/i, 'must never claim "toàn bộ" for either partial-visibility unit')
    const lines = text.split('\n').filter((l) => l.startsWith('• '))
    assert.equal(lines.length, 2, `expected 2 per-unit comparison lines, got:\n${text}`)
    const mktLine = lines.find((l) => l.includes('Phòng Marketing'))
    const khoLine = lines.find((l) => l.includes('Phòng Kho vận'))
    assert.ok(mktLine && khoLine)
    // Marketing line binds 900.000 đ, year 2026, and visible-scope boundary (never 2.400.000 đ)
    assert.match(mktLine, /năm 2026/)
    assert.match(mktLine, /trong các hồ sơ bạn được xem/i)
    assert.match(mktLine, /900\.000 đ/)
    assert.doesNotMatch(mktLine, /2\.400\.000 đ/)
    // Kho vận line binds 2.400.000 đ, year 2026, and visible-scope boundary (never 900.000 đ or "toàn bộ")
    assert.match(khoLine, /năm 2026/)
    assert.match(khoLine, /trong các hồ sơ bạn được xem/i)
    assert.match(khoLine, /2\.400\.000 đ/)
    assert.doesNotMatch(khoLine, /900\.000 đ/)
    // Citations bind exact source and exact amount per unit
    const mktCit = out.citations.find((c) => c.key === 'Unit:mkt')
    const khoCit = out.citations.find((c) => c.key === 'Unit:kho')
    assert.ok(mktCit, `missing Unit:mkt citation: ${JSON.stringify(out.citations)}`)
    assert.ok(khoCit, `missing Unit:kho citation: ${JSON.stringify(out.citations)}`)
    assert.match(mktCit.line, /900\.000 đ/)
    assert.doesNotMatch(mktCit.line, /2\.400\.000 đ/)
    assert.match(khoCit.line, /2\.400\.000 đ/)
    assert.doesNotMatch(khoCit.line, /900\.000 đ/)
  }

  // 1a) Model path (duongTat: false): mock answer model qualifies unit 1 then overclaims "toàn bộ" on unit 2
  const chatTrap: ChatFn = async (_m, tools) => {
    const name = tools![0].function.name
    if (name === 'lap_ke_hoach') {
      return { tool_calls: [{ function: { name, arguments: JSON.stringify({ buoc: [
        { cong_cu: 'tong_hop', don_vi: 'mkt', trang_thai: 'da-duyet', nam: 2026 },
        { cong_cu: 'tong_hop', don_vi: 'kho', trang_thai: 'da-duyet', nam: 2026 },
      ] }) } }] }
    }
    return { tool_calls: [{ function: { name, arguments: JSON.stringify({
      cau_tra_loi: 'Trong các hồ sơ anh/chị được xem, Phòng Marketing có tổng là 900.000 đ; còn toàn bộ Phòng Kho vận đã chi 2.400.000 đ.',
      trich_dan: ['tong-hop:1:mkt', 'tong-hop:2:kho'],
      du_du_lieu: true,
    }) } }] }
  }
  const hdModel = createHoiDap({ gw: makeGw(), chat: chatTrap, log: { warn() {}, info() {}, error() {} }, now: () => new Date('2026-06-01T05:00:00Z'), duongTat: false })
  assertBothPartial(await hdModel.ask(ketoan, 'So sánh chi tiêu năm 2026 của Phòng Marketing và Phòng Kho vận'))

  // 1b) Mixed-tool model path (2 tong_hop + 1 tim_ho_so -> reaches answer LLM): overclaim on unit 2 is still blocked!
  const chatMixedTrap: ChatFn = async (_m, tools) => {
    const name = tools![0].function.name
    if (name === 'lap_ke_hoach') {
      return { tool_calls: [{ function: { name, arguments: JSON.stringify({ buoc: [
        { cong_cu: 'tong_hop', don_vi: 'mkt', trang_thai: 'da-duyet', nam: 2026 },
        { cong_cu: 'tong_hop', don_vi: 'kho', trang_thai: 'da-duyet', nam: 2026 },
        { cong_cu: 'tim_ho_so', don_vi: 'mkt' },
      ] }) } }] }
    }
    return { tool_calls: [{ function: { name, arguments: JSON.stringify({
      cau_tra_loi: 'Trong các hồ sơ anh/chị được xem, Phòng Marketing có tổng là 900.000 đ; còn toàn bộ Phòng Kho vận đã chi 2.400.000 đ.',
      trich_dan: ['tong-hop:1:mkt', 'tong-hop:2:kho'],
      du_du_lieu: true,
    }) } }] }
  }
  const hdMixed = createHoiDap({ gw: makeGw(), chat: chatMixedTrap, log: { warn() {}, info() {}, error() {} }, now: () => new Date('2026-06-01T05:00:00Z'), duongTat: false })
  assertBothPartial(await hdMixed.ask(ketoan, 'So sánh chi tiêu năm 2026 của Phòng Marketing và Phòng Kho vận kèm hồ sơ tiêu biểu'))

  // 1c) Fixed / fast path (duongTat: true, 0 LLM calls)
  const noModel: ChatFn = async () => { throw new Error('no model') }
  const hdFast = createHoiDap({ gw: makeGw(), chat: noModel, log: { warn() {}, info() {}, error() {} }, now: () => new Date('2026-06-01T05:00:00Z'), duongTat: true })
  assertBothPartial(await hdFast.ask(ketoan, 'So sánh chi tiêu năm 2026 của Phòng Marketing và Phòng Kho vận'))
})

test('W06 comparison (2): unit head (tp.mkt) sees full own unit (510.000.000 đ) and partial other unit (1.800.000 đ) with exact per-unit scope, amount, period and source on both model and fixed paths', async () => {
  const catalog = {
    ...CATALOG,
    units: [
      { code: 'mkt', name: 'Phòng Marketing', head: 'tp-mkt' },
      { code: 'kho', name: 'Phòng Kho vận', head: 'tp-kho' },
    ],
  }
  const tpMkt = { username: 'tp.mkt', roles: ['nhan-vien', 'tp-mkt'], token: 'tp-mkt-token' }
  const makeGw = () => async (_token: string, path: string, opts: GwOptions = {}) => {
    const name = path.slice('/data/rpc/'.length)
    if (name === 'ekg_hoi_danh_muc') return catalog
    if (name === 'ekg_hoi_tong_hop') {
      const u = (opts.body as { p?: { unit?: string } } | undefined)?.p?.unit
      if (u === 'mkt') return { count: 5, amount: 510_000_000, groups: [{ group: 'mkt', label: 'Phòng Marketing', count: 5, amount: 510_000_000 }] }
      if (u === 'kho') return { count: 1, amount: 1_800_000, groups: [{ group: 'kho', label: 'Phòng Kho vận', count: 1, amount: 1_800_000 }] }
      return {
        count: 6,
        amount: 511_800_000,
        groups: [
          { group: 'mkt', label: 'Phòng Marketing', count: 5, amount: 510_000_000 },
          { group: 'kho', label: 'Phòng Kho vận', count: 1, amount: 1_800_000 },
        ],
      }
    }
    if (name === 'ekg_hoi_ho_so') return { total: 1, rows: [REQ] }
    if (name === 'ekg_hoi_ngan_sach') return []
    throw new Error(`Unexpected ${path}`)
  }

  const assertMixedHead = (out: HoiDapAskResponse) => {
    const text = out.answer.text
    const lines = text.split('\n').filter((l) => l.startsWith('• '))
    assert.equal(lines.length, 2, `expected 2 per-unit comparison lines, got:\n${text}`)
    const mktLine = lines.find((l) => l.includes('Phòng Marketing'))
    const khoLine = lines.find((l) => l.includes('Phòng Kho vận'))
    assert.ok(mktLine && khoLine)
    // Own unit (Phòng Marketing): full unit scope, 510.000.000 đ, year 2026 (NOT 1.800.000 đ, NOT partial)
    assert.match(mktLine, /năm 2026/)
    assert.match(mktLine, /toàn bộ hồ sơ của đơn vị/i)
    assert.match(mktLine, /510\.000\.000 đ/)
    assert.doesNotMatch(mktLine, /1\.800\.000 đ/)
    assert.doesNotMatch(mktLine, /trong các hồ sơ (?:bạn|anh\/chị) được xem/i)
    // Other unit (Phòng Kho vận): partial visible scope, 1.800.000 đ, year 2026 (NOT 510.000.000 đ, NOT full)
    assert.match(khoLine, /năm 2026/)
    assert.match(khoLine, /trong các hồ sơ bạn được xem/i)
    assert.match(khoLine, /1\.800\.000 đ/)
    assert.doesNotMatch(khoLine, /510\.000\.000 đ/)
    assert.doesNotMatch(khoLine, /toàn bộ/i)
    // Citations bind exact source and exact amount per unit (catches swapped amounts or sources)
    const mktCit = out.citations.find((c) => c.key === 'Unit:mkt')
    const khoCit = out.citations.find((c) => c.key === 'Unit:kho')
    assert.ok(mktCit && khoCit)
    assert.match(mktCit.line, /510\.000\.000 đ/)
    assert.doesNotMatch(mktCit.line, /1\.800\.000 đ/)
    assert.match(khoCit.line, /1\.800\.000 đ/)
    assert.doesNotMatch(khoCit.line, /510\.000\.000 đ/)
  }

  // 2a) Model path (duongTat: false): even if mock answer model swaps amounts or blurs scope, direct structured rendering wins!
  const chatSwap: ChatFn = async (_m, tools) => {
    const name = tools![0].function.name
    if (name === 'lap_ke_hoach') {
      return { tool_calls: [{ function: { name, arguments: JSON.stringify({ buoc: [
        { cong_cu: 'tong_hop', don_vi: 'mkt', trang_thai: 'da-duyet', nam: 2026 },
        { cong_cu: 'tong_hop', don_vi: 'kho', trang_thai: 'da-duyet', nam: 2026 },
      ] }) } }] }
    }
    return { tool_calls: [{ function: { name, arguments: JSON.stringify({
      cau_tra_loi: 'Phòng Marketing đã chi 1.800.000 đ; toàn bộ Phòng Kho vận đã chi 510.000.000 đ.',
      trich_dan: ['tong-hop:2:kho', 'tong-hop:1:mkt'],
      du_du_lieu: true,
    }) } }] }
  }
  const hdModel = createHoiDap({ gw: makeGw(), chat: chatSwap, log: { warn() {}, info() {}, error() {} }, now: () => new Date('2026-06-01T05:00:00Z'), duongTat: false })
  assertMixedHead(await hdModel.ask(tpMkt, 'So sánh chi tiêu năm 2026 của Phòng Marketing và Phòng Kho vận'))

  // 2b) Fixed / fast path (duongTat: true, 0 LLM calls)
  const noModel: ChatFn = async () => { throw new Error('no model') }
  const hdFast = createHoiDap({ gw: makeGw(), chat: noModel, log: { warn() {}, info() {}, error() {} }, now: () => new Date('2026-06-01T05:00:00Z'), duongTat: true })
  assertMixedHead(await hdFast.ask(tpMkt, 'So sánh chi tiêu năm 2026 của Phòng Marketing và Phòng Kho vận'))

  // 2c) Single-step tong_hop grouped by unit (nhom_theo: 'don_vi') with mixed scope (full mkt vs partial kho)
  const chatGrouped: ChatFn = async (_m, tools) => {
    const name = tools![0].function.name
    if (name === 'lap_ke_hoach') {
      return { tool_calls: [{ function: { name, arguments: JSON.stringify({ buoc: [
        { cong_cu: 'tong_hop', nhom_theo: 'don_vi', trang_thai: 'da-duyet', nam: 2026 },
      ] }) } }] }
    }
    return { tool_calls: [{ function: { name, arguments: JSON.stringify({
      cau_tra_loi: 'Phòng Marketing chi 510.000.000 đ, Phòng Kho vận chi 1.800.000 đ.',
      trich_dan: ['tong-hop:1:mkt', 'tong-hop:1:kho'],
      du_du_lieu: true,
    }) } }] }
  }
  const hdGrouped = createHoiDap({ gw: makeGw(), chat: chatGrouped, log: { warn() {}, info() {}, error() {} }, now: () => new Date('2026-06-01T05:00:00Z'), duongTat: false })
  assertMixedHead(await hdGrouped.ask(tpMkt, 'So sánh chi đã duyệt năm 2026 giữa các phòng'))

  // 2d) Mixed-tool model path (2 tong_hop + 1 tim_ho_so -> reaches answer LLM): swapped amounts / wrong scope is blocked!
  const chatMixedSwap: ChatFn = async (_m, tools) => {
    const name = tools![0].function.name
    if (name === 'lap_ke_hoach') {
      return { tool_calls: [{ function: { name, arguments: JSON.stringify({ buoc: [
        { cong_cu: 'tong_hop', don_vi: 'mkt', trang_thai: 'da-duyet', nam: 2026 },
        { cong_cu: 'tong_hop', don_vi: 'kho', trang_thai: 'da-duyet', nam: 2026 },
        { cong_cu: 'tim_ho_so', don_vi: 'mkt' },
      ] }) } }] }
    }
    return { tool_calls: [{ function: { name, arguments: JSON.stringify({
      cau_tra_loi: 'Trong các hồ sơ anh/chị được xem, Phòng Marketing có 1.800.000 đ; còn toàn bộ Phòng Kho vận đã chi 510.000.000 đ.',
      trich_dan: ['tong-hop:2:kho', 'tong-hop:1:mkt'],
      du_du_lieu: true,
    }) } }] }
  }
  const hdMixedSwap = createHoiDap({ gw: makeGw(), chat: chatMixedSwap, log: { warn() {}, info() {}, error() {} }, now: () => new Date('2026-06-01T05:00:00Z'), duongTat: false })
  assertMixedHead(await hdMixedSwap.ask(tpMkt, 'So sánh chi tiêu năm 2026 của Phòng Marketing và Phòng Kho vận kèm hồ sơ tiêu biểu'))
})

test('W06 default by=unit fix: same fixture answers total-only, unit comparison, and total+breakdown cleanly on both model and fixed paths', async () => {
  const catalog = {
    ...CATALOG,
    units: [
      { code: 'mkt', name: 'Phòng Marketing', head: 'tp-mkt' },
      { code: 'kd', name: 'Phòng Kinh doanh', head: 'tp-kd' },
    ],
  }
  const ketoan = { username: 'ketoan', roles: ['nhan-vien', 'ke-toan'], token: 'kt-token' }
  const makeGw = ({ capped = false } = {}) => async (_token: string, path: string, opts: GwOptions = {}) => {
    const name = path.slice('/data/rpc/'.length)
    if (name === 'ekg_hoi_danh_muc') return catalog
    if (name === 'ekg_hoi_tong_hop') {
      const u = (opts.body as { p?: { unit?: string } } | undefined)?.p?.unit
      if (u === 'mkt') return { count: 1, amount: 900_000, groups: [{ group: 'mkt', label: 'Phòng Marketing', count: 1, amount: 900_000 }] }
      if (u === 'kd') return { count: 2, amount: 2_400_000, groups: [{ group: 'kd', label: 'Phòng Kinh doanh', count: 2, amount: 2_400_000 }] }
      return {
        count: capped ? 25 : 3,
        amount: capped ? 10_000_000 : 3_300_000,
        groups: [
          { group: 'mkt', label: 'Phòng Marketing', count: 1, amount: 900_000 },
          { group: 'kd', label: 'Phòng Kinh doanh', count: 2, amount: 2_400_000 },
        ],
      }
    }
    if (name === 'ekg_hoi_ngan_sach') return []
    throw new Error(`Unexpected ${path}`)
  }
  const noModel: ChatFn = async () => { throw new Error('no model') }
  const now = () => new Date('2026-06-01T05:00:00Z')
  const log = { warn() {}, info() {}, error() {} }
  const planChat = (buoc: unknown[]): ChatFn => async (_m, tools) => {
    const name = tools![0].function.name
    if (name === 'lap_ke_hoach') return { tool_calls: [{ function: { name, arguments: JSON.stringify({ buoc }) } }] }
    return { tool_calls: [{ function: { name, arguments: JSON.stringify({
      cau_tra_loi: 'Toàn bộ chi năm 2026 là 3.300.000 đ.',
      trich_dan: ['tong-hop:1:tat-ca'],
      du_du_lieu: true,
    }) } }] }
  }

  // 1) "Tổng chi đã duyệt năm 2026 là bao nhiêu?" -> direct total from RPC + total source only (never hijacked by default by=unit)
  const q1 = 'Tổng chi đã duyệt năm 2026 là bao nhiêu?'
  const assertQ1 = (out: HoiDapAskResponse) => {
    assert.equal(out.answer.text, 'Trong các hồ sơ bạn được xem, tổng chi của các đề nghị hoàn thành năm 2026 là 3.300.000 đ từ 3 đề nghị.')
    assert.equal(out.citations.length, 1, `expected only RPC total citation, got: ${JSON.stringify(out.citations)}`)
    assert.equal(out.citations[0].key, 'tong-hop:1:tat-ca')
    assert.match(out.citations[0].line, /Số đề nghị: 3 · Tổng tiền: 3\.300\.000 đ/)
  }
  assertQ1(await createHoiDap({ gw: makeGw(), chat: planChat([{ cong_cu: 'tong_hop', trang_thai: 'da-duyet', nam: 2026 }]), log, now, duongTat: false }).ask(ketoan, q1))
  assertQ1(await createHoiDap({ gw: makeGw(), chat: planChat([{ cong_cu: 'tong_hop', trang_thai: 'da-duyet', nam: 2026, nhom_theo: 'don_vi' }]), log, now, duongTat: false }).ask(ketoan, q1))
  assertQ1(await createHoiDap({ gw: makeGw(), chat: noModel, log, now, duongTat: true }).ask(ketoan, q1))

  // 2) "So sánh chi đã duyệt của Marketing và Kinh doanh năm 2026." -> keeps W06 two-unit lines, per-unit scope & sources on both paths
  const q2 = 'So sánh chi đã duyệt của Marketing và Kinh doanh năm 2026.'
  const assertQ2 = (out: HoiDapAskResponse) => {
    assert.doesNotMatch(out.answer.text, /toàn bộ/i)
    const lines = out.answer.text.split('\n').filter((l) => l.startsWith('• '))
    assert.equal(lines.length, 2, `expected 2 per-unit lines, got:\n${out.answer.text}`)
    const mktLine = lines.find((l) => l.includes('Phòng Marketing'))
    const kdLine = lines.find((l) => l.includes('Phòng Kinh doanh'))
    assert.ok(mktLine && kdLine)
    assert.match(mktLine, /năm 2026/)
    assert.match(mktLine, /trong các hồ sơ bạn được xem/i)
    assert.match(mktLine, /900\.000 đ/)
    assert.doesNotMatch(mktLine, /2\.400\.000 đ/)
    assert.match(kdLine, /năm 2026/)
    assert.match(kdLine, /trong các hồ sơ bạn được xem/i)
    assert.match(kdLine, /2\.400\.000 đ/)
    assert.doesNotMatch(kdLine, /900\.000 đ/)
    const mktCit = out.citations.find((c) => c.key === 'Unit:mkt')
    const kdCit = out.citations.find((c) => c.key === 'Unit:kd')
    assert.ok(mktCit && kdCit)
    assert.match(mktCit.line, /900\.000 đ/)
    assert.match(kdCit.line, /2\.400\.000 đ/)
  }
  assertQ2(await createHoiDap({ gw: makeGw(), chat: planChat([
    { cong_cu: 'tong_hop', don_vi: 'mkt', trang_thai: 'da-duyet', nam: 2026 },
    { cong_cu: 'tong_hop', don_vi: 'kd', trang_thai: 'da-duyet', nam: 2026 },
  ]), log, now, duongTat: false }).ask(ketoan, q2))
  assertQ2(await createHoiDap({ gw: makeGw(), chat: noModel, log, now, duongTat: true }).ask(ketoan, q2))

  // 3) "Tổng là bao nhiêu, chia theo từng phòng thế nào?" -> RPC total first, per-unit details after (both paths)
  const q3 = 'Tổng là bao nhiêu, chia theo từng phòng thế nào?'
  const assertQ3 = (out: HoiDapAskResponse, { wantTotal = '3.300.000 đ', wantCount = 3, expectCapped = false } = {}) => {
    const text = out.answer.text
    assert.doesNotMatch(text, /toàn bộ/i)
    const [headLine, ...bulletLines] = text.split('\n')
    assert.match(headLine, /Trong các hồ sơ bạn được xem/i)
    assert.ok(headLine.includes(wantTotal), `total line must state RPC total ${wantTotal}, got: ${headLine}`)
    assert.ok(headLine.includes(`${wantCount} đề nghị`), `total line must state RPC count ${wantCount}, got: ${headLine}`)
    if (expectCapped) {
      assert.match(headLine, /giới hạn/i, `capped group list should be noted, got: ${headLine}`)
      assert.ok(!headLine.includes('3.300.000 đ'), 'must take RPC total directly, never sum capped groups')
    }
    const bullets = bulletLines.filter((l) => l.startsWith('• '))
    assert.equal(bullets.length, 2, `expected 2 per-unit breakdown lines, got:\n${text}`)
    const mktLine = bullets.find((l) => l.includes('Phòng Marketing'))
    const kdLine = bullets.find((l) => l.includes('Phòng Kinh doanh'))
    assert.ok(mktLine && kdLine)
    assert.match(mktLine, /trong các hồ sơ bạn được xem.*900\.000 đ/i)
    assert.match(kdLine, /trong các hồ sơ bạn được xem.*2\.400\.000 đ/i)
    // Total source first, then each unit source
    assert.equal(out.citations[0]?.key, 'tong-hop:1:tat-ca')
    assert.ok(out.citations[0].line.includes(wantTotal))
    assert.ok(out.citations.some((c) => c.key === 'Unit:mkt' && /900\.000 đ/.test(c.line)))
    assert.ok(out.citations.some((c) => c.key === 'Unit:kd' && /2\.400\.000 đ/.test(c.line)))
  }
  assertQ3(await createHoiDap({ gw: makeGw(), chat: planChat([{ cong_cu: 'tong_hop', nhom_theo: 'don_vi' }]), log, now, duongTat: false }).ask(ketoan, q3))
  assertQ3(await createHoiDap({ gw: makeGw(), chat: noModel, log, now, duongTat: true }).ask(ketoan, q3))

  // 3b) Capped groups proof: RPC total (10.000.000 đ, 25 đề nghị) > sum of returned groups (3.300.000 đ, 3 đề nghị)
  assertQ3(await createHoiDap({ gw: makeGw({ capped: true }), chat: planChat([{ cong_cu: 'tong_hop', nhom_theo: 'don_vi' }]), log, now, duongTat: false }).ask(ketoan, q3),
    { wantTotal: '10.000.000 đ', wantCount: 25, expectCapped: true })
  assertQ3(await createHoiDap({ gw: makeGw({ capped: true }), chat: noModel, log, now, duongTat: true }).ask(ketoan, q3),
    { wantTotal: '10.000.000 đ', wantCount: 25, expectCapped: true })
})

test('W06 regression: pair differing only by "theo phòng" / "theo đơn vị" keeps total-only vs per-unit breakdown on both model and fixed paths', async () => {
  const catalog = {
    ...CATALOG,
    units: [
      { code: 'mkt', name: 'Phòng Marketing', head: 'tp-mkt' },
      { code: 'kd', name: 'Phòng Kinh doanh', head: 'tp-kd' },
    ],
  }
  const ketoan = { username: 'ketoan', roles: ['nhan-vien', 'ke-toan'], token: 'kt-token' }
  const gw = async (_token: string, path: string, opts: GwOptions = {}) => {
    const name = path.slice('/data/rpc/'.length)
    if (name === 'ekg_hoi_danh_muc') return catalog
    if (name === 'ekg_hoi_tong_hop') {
      const u = (opts.body as { p?: { unit?: string } } | undefined)?.p?.unit
      if (u === 'mkt') return { count: 1, amount: 900_000, groups: [{ group: 'mkt', label: 'Phòng Marketing', count: 1, amount: 900_000 }] }
      if (u === 'kd') return { count: 2, amount: 2_400_000, groups: [{ group: 'kd', label: 'Phòng Kinh doanh', count: 2, amount: 2_400_000 }] }
      return {
        count: 3,
        amount: 3_300_000,
        groups: [
          { group: 'mkt', label: 'Phòng Marketing', count: 1, amount: 900_000 },
          { group: 'kd', label: 'Phòng Kinh doanh', count: 2, amount: 2_400_000 },
        ],
      }
    }
    if (name === 'ekg_hoi_ngan_sach') return []
    throw new Error(`Unexpected ${path}`)
  }
  const noModel: ChatFn = async () => { throw new Error('no model') }
  const now = () => new Date('2026-06-01T05:00:00Z')
  const log = { warn() {}, info() {}, error() {} }
  const planChat = (buoc: unknown[]): ChatFn => async (_m, tools) => {
    const name = tools![0].function.name
    if (name === 'lap_ke_hoach') return { tool_calls: [{ function: { name, arguments: JSON.stringify({ buoc }) } }] }
    throw new Error('answer LLM should not run when structured aggregate answers directly')
  }

  // Pair A: without "theo phòng" -> keeps total-only 3.300.000 đ + total citation only (by=unit is only RPC default)
  const qTotal = 'Tổng chi đã duyệt năm 2026 là bao nhiêu?'
  const assertTotalOnly = (out: HoiDapAskResponse) => {
    assert.equal(out.answer.text, 'Trong các hồ sơ bạn được xem, tổng chi của các đề nghị hoàn thành năm 2026 là 3.300.000 đ từ 3 đề nghị.')
    assert.deepEqual(out.citations.map((c) => c.key), ['tong-hop:1:tat-ca'])
  }
  assertTotalOnly(await createHoiDap({ gw, chat: planChat([{ cong_cu: 'tong_hop', trang_thai: 'da-duyet', nam: 2026 }]), log, now, duongTat: false }).ask(ketoan, qTotal))
  assertTotalOnly(await createHoiDap({ gw, chat: noModel, log, now, duongTat: true }).ask(ketoan, qTotal))

  // Pair B: identical except for "theo phòng" (and "theo đơn vị") -> shows RPC total + Marketing 900.000 đ + Kinh doanh 2.400.000 đ with per-unit scope & sources
  const assertByUnit = (out: HoiDapAskResponse) => {
    const text = out.answer.text
    assert.doesNotMatch(text, /toàn bộ/i)
    const [headLine, ...restLines] = text.split('\n')
    assert.match(headLine, /Trong các hồ sơ bạn được xem, tổng chi của các đề nghị hoàn thành năm 2026 là 3\.300\.000 đ từ 3 đề nghị\./)
    const bullets = restLines.filter((l) => l.startsWith('• '))
    assert.equal(bullets.length, 2, `expected 2 per-unit lines, got:\n${text}`)
    const mktLine = bullets.find((l) => l.includes('Phòng Marketing'))
    const kdLine = bullets.find((l) => l.includes('Phòng Kinh doanh'))
    assert.ok(mktLine && kdLine)
    assert.match(mktLine, /năm 2026/)
    assert.match(mktLine, /trong các hồ sơ bạn được xem/i)
    assert.match(mktLine, /900\.000 đ/)
    assert.doesNotMatch(mktLine, /2\.400\.000 đ/)
    assert.match(kdLine, /năm 2026/)
    assert.match(kdLine, /trong các hồ sơ bạn được xem/i)
    assert.match(kdLine, /2\.400\.000 đ/)
    assert.doesNotMatch(kdLine, /900\.000 đ/)
    assert.equal(out.citations[0]?.key, 'tong-hop:1:tat-ca')
    assert.ok(out.citations.some((c) => c.key === 'Unit:mkt' && /900\.000 đ/.test(c.line)))
    assert.ok(out.citations.some((c) => c.key === 'Unit:kd' && /2\.400\.000 đ/.test(c.line)))
  }
  for (const qUnit of [
    'Tổng chi đã duyệt năm 2026 theo phòng là bao nhiêu?',
    'Tổng chi đã duyệt năm 2026 theo đơn vị là bao nhiêu?',
  ]) {
    // Model path (explicit nhom_theo: 'don_vi' AND even if model omitted nhom_theo)
    assertByUnit(await createHoiDap({ gw, chat: planChat([{ cong_cu: 'tong_hop', nhom_theo: 'don_vi', trang_thai: 'da-duyet', nam: 2026 }]), log, now, duongTat: false }).ask(ketoan, qUnit))
    assertByUnit(await createHoiDap({ gw, chat: planChat([{ cong_cu: 'tong_hop', trang_thai: 'da-duyet', nam: 2026 }]), log, now, duongTat: false }).ask(ketoan, qUnit))
    // Fixed path (0 LLM calls)
    assertByUnit(await createHoiDap({ gw, chat: noModel, log, now, duongTat: true }).ask(ketoan, qUnit))
  }
})

test('somebody looking for their own request gets that request, whatever the model would have planned', async () => {
  const h = harness({ plan: { buoc: [], chi: { mo_ta: 'máy ảnh' } }, answer: GOOD })
  const rows = [{ id: 'p 1', title: 'Mua máy ảnh sự kiện', status: 'Đang chờ Trưởng phòng duyệt', process: 'Mua sắm' }, { id: 'p2', title: 'Tạm ứng công tác', status: 'Đã duyệt', process: 'Tạm ứng' }]
  const nguon = { deNghiCuaToi: async () => rows }
  const out = await h.hoiDap.ask(USER, 'làm sao tìm lại đề nghị mua máy ảnh của tôi', { nguon })
  assert.match(out.answer.text, /Mua máy ảnh sự kiện: Đang chờ Trưởng phòng duyệt/)
  assert.doesNotMatch(out.answer.text, /Tạm ứng/)
  assert.deepEqual(out.citations.map((c) => c.href), ['#/de-nghi/p%201', '#/de-nghi'])
  assert.equal(out.chi, undefined)
  assert.equal(h.prompts.length, 0)
  assert.match((await h.hoiDap.ask(USER, 'đề nghị của tôi đến đâu rồi', { nguon })).answer.text, /gần đây của bạn:\n• Mua máy ảnh.*\n• Tạm ứng/)
  assert.match((await h.hoiDap.ask(USER, 'tìm lại đề nghị thuê xe của tôi', { nguon })).answer.text, /không có đề nghị nào có tên như vậy/)
  // The list cannot be read: the guide answers.
  assert.match((await h.hoiDap.ask(USER, 'đề nghị của tôi đến đâu rồi', { nguon: { deNghiCuaToi: async () => { throw new Error('x') } } })).answer.text, /^Để xem đề nghị đang ở bước nào/)
  const q = await harness({ plan: { buoc: [{ cong_cu: 'tim_ho_so' }], chi: { mo_ta: 'máy ảnh' } }, answer: GOOD }).hoiDap.ask(USER, 'tìm giúp chỗ mua máy ảnh')
  assert.equal(q.chi, null)
})

test('a miss says what this person may send and whom to ask', async () => {
  const none = await harness({ plan: new Error('down') }).hoiDap.ask(USER, 'xin nghỉ phép ba ngày', { nguon: { guiDuoc: async () => ['Mua sắm', 'Tạm ứng'] } })
  assert.match(none.answer.text, /Bạn gửi được: Mua sắm, Tạm ứng\. Cần loại khác, hãy hỏi Quản trị quy trình\./)
  assert.deepEqual(none.citations, [])
})

test('the top supplier is answered by rule, also where a model plans', async () => {
  const h = harness({ plan: new Error('not asked'), answer: new Error('not asked'), tongHop: { count: 3, amount: 30_000_000, groups: [{ group: 'Vendor:stk:0123456789', label: 'Công ty Quảng Cáo Sao', count: 3, amount: 30_000_000 }] } })
  const out = await h.hoiDap.ask({ ...USER, roles: ['tp-mkt'] }, 'Nhà cung cấp nào phòng mua nhiều nhất năm nay?')
  assert.equal(h.prompts.length, 0)
  assert.deepEqual(h.rpcs('ekg_hoi_tong_hop')[0].p, { status: 'approved', year: 2027, by: 'vendor' })
  assert.match(out.answer.text, /năm 2027: Công ty Quảng Cáo Sao: 30\.000\.000 đ, 3 đề nghị/)
})

// Two suppliers the departments' data say something about: two bank accounts of one, a staff member's phone on the same one.
const SAO = 'Vendor:stk:0123456789'
const HAI_NCC = { ...CATALOG, units: [{ code: 'mkt', name: 'Phòng Marketing', head: 'tp-mkt' }, { code: 'mh', name: 'Phòng Mua hàng', head: 'tp-mh' }, { code: 'kt', name: 'Phòng Kế toán', head: 'tp-kt' }],
  vendors: [{ key: SAO, name: 'Công ty Quảng Cáo Sao' }, { key: 'Vendor:mst:1', name: 'Công ty CP Thiết bị An Phát (mẫu)' }, { key: 'Vendor:mst:2', name: 'Công ty TNHH An Phát Sài Gòn' }] }
const LECH: Pick<BulletinData, 'contacts' | 'conflicts'> = {
  conflicts: [{ id: 1, vendor: { key: SAO, label: 'Công ty Quảng Cáo Sao' }, concept: 'bankAccount', master: 'Phòng Mua hàng', deviating: 'Phòng Kế toán', unit: 'kt', openedAt: '2026-12-01T00:00:00Z', state: 'mo' }],
  contacts: [{ vendor: { key: SAO, label: 'Công ty Quảng Cáo Sao' }, via: 'phone', tail: '217', record: 'Record:ns:1', person: { key: 'Person:cb:1', label: 'Vũ Thu Trang' } }] }
const paid = (submitter: string) => ({ ...REQ, props: { ...REQ.props, vendor: SAO, submitter } })
const nccOf = (o: HarnessOpts = {}) => harness({ plan: new Error('no model'), answer: new Error('no model'), catalog: HAI_NCC, docLech: async () => LECH, rows: [paid('nv.mkt')], ...o })

test('whether a supplier is all right: what the data say, to whoever judges requests that pay it, with no number and no name', async () => {
  for (const cau of ['Nhà cung cấp Quảng Cáo Sao có vấn đề gì không?', 'nha cung cap quang cao sao co van de gi khong', 'Quảng Cáo Sao có rủi ro gì không']) {
    const h = nccOf()
    const out = await h.hoiDap.ask({ ...USER, roles: ['tp-mkt'] }, cau)
    assert.equal(out.answer.text, `Công ty Quảng Cáo Sao: có 2 điều nên kiểm tra.
• Phòng Mua hàng và Phòng Kế toán ghi hai số tài khoản khác nhau. Phòng Kế toán đang được giao xử lý.
• Số điện thoại trùng với một nhân viên trong tổ chức.
Đây là gợi ý từ dữ liệu, không phải kết luận về công ty. Cần chắc thì hỏi Phòng Mua hàng trước khi duyệt hoặc trả tiền.`, cau)
    assert.doesNotMatch(JSON.stringify(out.answer), /217|Trang|0123456789/)
    assert.equal(h.prompts.length, 0, 'never a model')
    assert.deepEqual(h.rpcs('ekg_hoi_ho_so')[0].p, { vendor: SAO, limit: 10 })
    assert.deepEqual(out.citations.map((c) => [c.key, c.open]), [[SAO, true]])
  }
})

test('a sender hears only that nothing is noted in what they may read; the unit that corrects hears of its own difference; the leaders hear all', async () => {
  const ask = async (roles: string[], submitter: string, o: HarnessOpts = {}) => (await nccOf({ rows: [paid(submitter)], ...o }).hoiDap.ask({ ...USER, roles }, 'Nhà cung cấp Quảng Cáo Sao có vấn đề gì không?')).answer.text
  const none = 'Công ty Quảng Cáo Sao: chưa ghi nhận vấn đề nào trong dữ liệu bạn xem được. Cần chắc thì hỏi Phòng Mua hàng.'
  assert.equal(await ask([], USER.username), none)
  assert.equal(await ask([], USER.username, { docLech: async () => ({ contacts: [], conflicts: [] }) }), none, 'the same words, so they tell nothing')
  const kt = await ask(['tp-kt'], USER.username)
  assert.match(kt, /số tài khoản khác nhau/)
  assert.doesNotMatch(kt, /điện thoại/)
  assert.match(await ask(['ban-giam-doc'], USER.username), /có 2 điều/)
  assert.match(await ask(['tp-mh'], USER.username), /đối chiếu với giấy tờ gốc/, 'nobody is sent to themself')
  assert.match(await ask(['tp-mkt'], 'nv.mkt', { docLech: async () => { throw new Error('down') } }), /chưa đọc được dữ liệu đối chiếu.*thử lại sau/, 'not read is not "nothing noted"')
})

test('a supplier by part of its name: several are offered, none is said, "nhà cung cấp đó" is the one before', async () => {
  const many = await nccOf().hoiDap.ask(USER, 'nhà cung cấp An Phát có vấn đề gì không?')
  assert.deepEqual(many.luaChon!.map((c) => c.nhan), ['Công ty CP Thiết bị An Phát (mẫu)', 'Công ty TNHH An Phát Sài Gòn'])
  assert.match((await nccOf().hoiDap.ask(USER, many.luaChon![0]!.cau)).answer.text, /^Công ty CP Thiết bị An Phát \(mẫu\): chưa ghi nhận/)
  assert.match((await nccOf().hoiDap.ask(USER, 'nhà cung cấp Hòa Bình có vấn đề gì không')).answer.text, /không có nhà cung cấp nào tên “hoa binh”/)
  assert.match((await nccOf().hoiDap.ask(USER, 'nhà cung cấp nào có vấn đề?')).answer.text, /^Bạn hỏi nhà cung cấp nào\?/)
  assert.match((await nccOf().hoiDap.ask(USER, 'nhà cung cấp')).answer.text, /^Bạn hỏi nhà cung cấp nào\?/)
  const tongHop = { count: 3, amount: 30_000_000, groups: [{ group: SAO, label: 'Công ty Quảng Cáo Sao', count: 3, amount: 30_000_000 }] }
  const next = await nccOf({ tongHop }).hoiDap.ask({ ...USER, roles: ['tp-mkt'] }, 'nhà cung cấp đó có vấn đề gì không?', { truoc: { cau: 'Nhà cung cấp nào được mua nhiều nhất?', traLoi: '…' } })
  assert.match(next.answer.text, /^Công ty Quảng Cáo Sao: có 2 điều/)
  // A request or an amount to spend is another question.
  for (const cau of ['Hồ sơ này của nhà cung cấp Quảng Cáo Sao có vấn đề gì không?', 'mua 2 biển của nhà cung cấp Quảng Cáo Sao 5 triệu có rủi ro gì không']) {
    assert.doesNotMatch((await nccOf().hoiDap.ask({ ...USER, roles: ['tp-mkt'] }, cau)).answer.text, /điều nên kiểm tra/, cau)
  }
})

test('the window of a supplier says the same; other windows say nothing of it', async () => {
  const nut = { key: SAO, kind: 'Vendor', label: 'Công ty Quảng Cáo Sao', props: {}, links: [] }
  const card = await nccOf({ nut }).hoiDap.node({ ...USER, roles: ['tp-mkt'] }, SAO)
  assert.equal(card.dataCheck!.points.length, 2)
  assert.match(card.dataCheck!.note, /không phải kết luận về công ty/)
  assert.deepEqual((await nccOf({ nut, rows: [] }).hoiDap.node(USER, SAO)).dataCheck, { points: [], note: 'Chưa ghi nhận vấn đề nào trong dữ liệu bạn xem được. Cần chắc thì hỏi Phòng Mua hàng.' })
  assert.equal('dataCheck' in await nccOf({ nut: { key: 'Unit:mkt', kind: 'Unit', label: 'Phòng Marketing', props: {}, links: [] } }).hoiDap.node(USER, 'Unit:mkt'), false)
})

test('the supplier most is bought from: a leader gets the page of all of them, anybody else whom to ask', async () => {
  const o = { tongHop: { count: 3, amount: 30_000_000, groups: [{ group: SAO, label: 'Công ty Quảng Cáo Sao', count: 3, amount: 30_000_000 }] } }
  const head = await nccOf(o).hoiDap.ask({ ...USER, roles: ['tp-mkt'] }, 'Nhà cung cấp nào được mua nhiều nhất năm 2026?')
  assert.match(head.answer.text, /mà bạn được xem\. Cần số của cả tổ chức thì hỏi Ban Giám đốc\.$/)
  assert.ok(head.citations.every((c) => !c.href))
  const lead = await nccOf(o).hoiDap.ask({ ...USER, roles: ['ban-giam-doc'] }, 'Nhà cung cấp nào được mua nhiều nhất năm 2026?')
  assert.match(lead.answer.text, /Dữ liệu tổ chức › Tra cứu tổ chức/)
  assert.equal(lead.citations.at(-1)!.href, '#/ban-sao')
})

test('a message of two questions: both are answered, and a part that is not understood is named', async () => {
  const o = { duongTat: true, tongHop: { count: 3, amount: 30_000_000, groups: [{ group: SAO, label: 'Công ty Quảng Cáo Sao', count: 3, amount: 30_000_000 }] } }
  const head = { ...USER, roles: ['tp-mkt'] }
  for (const cau of ['Công ty mua hàng của nhà cung cấp nào nhiều nhất, và nhà cung cấp đó có vấn đề gì không?', 'cong ty mua hang cua nha cung cap nao nhieu nhat va nha cung cap do co van de gi khong',
    'Nhà cung cấp nào được mua nhiều nhất? Có vấn đề gì không?', 'nhà cung cấp mua nhiều nhất có vấn đề gì không']) {
    const out = await nccOf(o).hoiDap.ask(head, cau)
    assert.match(out.answer.text, /^Mua nhiều nhất theo số tiền.*Công ty Quảng Cáo Sao: 30\.000\.000 đ[^]*\n\nCông ty Quảng Cáo Sao: có 2 điều nên kiểm tra/, cau)
    assert.equal(out.citations.filter((c) => c.key === SAO).length, 1, 'the supplier once')
  }
  const half = await nccOf(o).hoiDap.ask(head, 'Ngân sách phòng mình còn bao nhiêu, và bao giờ sếp tổng đi công tác về, có ai biết không?')
  assert.match(half.answer.text, /trên 600\.000\.000 đ[^]*Trợ lý chưa trả lời được phần “bao giờ sếp tổng đi công tác về”/)
  const guide = await nccOf(o).hoiDap.ask(head, 'Cách sửa đề nghị đã gửi? Phòng mình đã chi bao nhiêu năm nay?')
  assert.match(guide.answer.text, /^Đề nghị đã gửi không sửa ngay[^]*30\.000\.000 đ/)
  // One thought in two pieces stays one question.
  const one = await nccOf(o).hoiDap.ask(head, 'Tôi muốn xem lại các đề nghị bị từ chối, thì vào đâu?')
  assert.doesNotMatch(one.answer.text, /chưa trả lời được phần/)
  // With a model, the parts about figures are its own to read.
  const model = harness({ plan: FIND, answer: GOOD, catalog: HAI_NCC })
  await model.hoiDap.ask(head, 'Ngân sách phòng mình còn bao nhiêu, và vì sao tăng nhanh thế?')
  assert.ok(model.prompts.length > 0)
})

test('a miss about figures does not list the requests one may send', async () => {
  const nguon = { guiDuoc: async () => ['Mua sắm', 'Tạm ứng'] }
  const out = await harness({ plan: new Error('down'), rows: [] }).hoiDap.ask(USER, 'Nhà cung cấp nào giao hàng trễ và báo cáo ở đâu ra', { nguon })
  assert.doesNotMatch(out.answer.text, /Bạn gửi được/)
  assert.match(out.answer.text, /hãy hỏi trưởng phòng của bạn/)
})

test('asking back which unit offers every unit, not the first six', async () => {
  const units = Array.from({ length: 9 }, (_, i) => ({ code: `p${i}`, name: i === 8 ? 'Phòng Mua hàng' : `Phòng Số ${i}` }))
  const out = await harness({ duongTat: true, catalog: { ...CATALOG, units } }).hoiDap.ask({ ...USER, roles: ['nhan-vien'] }, 'Năm nay phòng mình đã chi bao nhiêu?')
  assert.equal(out.answer.by, 'hoi-lai')
  assert.equal(out.luaChon!.length, 9)
  assert.equal(out.luaChon!.at(-1)!.cau, 'Năm nay Phòng Mua hàng đã chi bao nhiêu?')
})

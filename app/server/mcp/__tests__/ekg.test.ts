// SPDX-License-Identifier: Apache-2.0
// The graph and decision-record read tools, run against a fake context that answers like the routes (shapes read from the route handlers).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ekgTools } from '../tools/ekg.ts'
import { allowed } from '../reach.ts'
import { sees, AUD } from '../vai-tro.ts'
import type { McpTool, ToolCtx } from '../types.ts'

const by = Object.fromEntries(ekgTools.map((t) => [t.name, t]))
// Every path a tool asks for must be one it declared, as at runtime.
const ctx = (routes: Record<string, unknown>, sub = 'u1', tool?: McpTool) => {
  const asked: string[] = []
  return { sub, asked, get: async (p: string) => {
    if (tool) assert.ok(allowed(tool.routes, 'GET', p), 'undeclared: ' + p)
    asked.push(p)
    const r = routes[p]
    return r === undefined ? { status: 404, body: null } : typeof r === 'number' ? { status: r, body: null } : { status: 200, body: r }
  } } as unknown as ToolCtx & { asked: string[] }
}
const run = (name: string, args: Record<string, unknown>, routes: Record<string, unknown>, sub?: string) => by[name].run(args, ctx(routes, sub, by[name]))
const NO = 'Bạn không có quyền với việc này.'
const many = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i))

test('visibility follows the spec table', () => {
  assert.ok(ekgTools.length === 5 && ekgTools.every((t) => t.kind === 'read'))
  for (const n of ['bai_hoc_quy_trinh', 'hop_den', 'do_thi']) assert.equal(by[n].for, 'anyone')
  assert.ok(sees(by.ban_tin_rui_ro, [AUD.BGD]) && sees(by.ban_tin_rui_ro, ['truong-kt']) && sees(by.ban_tin_rui_ro, [AUD.QTHT]) && !sees(by.ban_tin_rui_ro, ['nhan-vien']))
  assert.ok(sees(by.to_chuc_theo_ngay, [AUD.BGD]) && sees(by.to_chuc_theo_ngay, [AUD.QTQT]) && !sees(by.to_chuc_theo_ngay, [AUD.QTHT]))
})

test('bai_hoc_quy_trinh lists lessons under the reviewer-text label and skips hidden ones', async () => {
  const body = { processes: [{ key: 'tam-ung', name: 'Đề nghị tạm ứng' }, { key: 'mua-sam', name: 'Mua sắm' }], quyTrinh: 'tam-ung', quanTri: true, fields: null, reasonsTable: true,
    items: [{ ma: 'k1', text: 'Thiếu báo giá, gọi 0912345678', count: 7, requests: 5, categories: [{ id: 'vp', label: 'Văn phòng phẩm', count: 4 }], hidden: false, rule: null },
      { ma: 'k2', text: 'đã ẩn rồi', count: 3, requests: 3, categories: [], hidden: true }] }
  const r = await run('bai_hoc_quy_trinh', {}, { '/api/bai-hoc': body })
  for (const s of ['Đề nghị tạm ứng', 'Lý do ghi lại', '«Thiếu báo giá', '7 lần trong 5 hồ sơ', 'Văn phòng phẩm 4', 'Mua sắm (mua-sam)', 'bảng lý do']) assert.ok(r.text.includes(s), s)
  assert.ok(!r.text.includes('đã ẩn rồi') && !r.text.includes('0912345678') && r.text.includes('…678'))
  assert.ok(!r.text.includes('k1'))
})

test('bai_hoc_quy_trinh with a key asks that process; with a definition id it gives the warnings', async () => {
  const c = ctx({ '/api/bai-hoc?quyTrinh=a%2Fb': { processes: [], quyTrinh: null, items: [] }, '/api/bai-hoc/canh-bao?processId=d%3A1': { items: [{ text: 'Thiếu hóa đơn', count: 4, categories: ['vp'] }] } })
  assert.equal((await by.bai_hoc_quy_trinh.run({ quyTrinh: 'a/b' }, c)).text, 'Chưa có quy trình nào để xem lý do hay bị trả lại.')
  const w = await by.bai_hoc_quy_trinh.run({ quyTrinhId: 'd:1' }, c)
  assert.ok(w.text.includes('«Thiếu hóa đơn» · 4 lần') && !w.text.includes('vp'))
})

test('bai_hoc_quy_trinh: 403 becomes a sentence, 25 lessons show "còn 5"', async () => {
  assert.equal((await run('bai_hoc_quy_trinh', {}, { '/api/bai-hoc': 403 })).text, NO)
  assert.equal((await run('bai_hoc_quy_trinh', {}, { '/api/bai-hoc': 500 })).isError, true)
  const items = many(25, (i) => ({ text: 'lý do ' + i, count: 2, requests: 2, categories: [] }))
  const r = await run('bai_hoc_quy_trinh', {}, { '/api/bai-hoc': { processes: [{ key: 'p', name: 'P' }], quyTrinh: 'p', items } })
  assert.ok(r.text.includes('… còn 5'))
})

const tin = (o?: Record<string, unknown>) => ({ key: 'budgetRunOut:kt:2026', code: 'budgetRunOut', level: 'cao', text: 'Ngân sách Kế toán sẽ hết sớm', units: ['kt'], leadersOnly: false, path: [{ node: 'Budget:kt:2026' }], link: { route: 'overview' }, ...o })

test('ban_tin_rui_ro lists every item with its key and level, drops path and link, never prints a shared contact key', async () => {
  const shared = tin({ key: 'sharedContact:Vendor:stk:0071000123456:Record:x', code: 'sharedContact', leadersOnly: true, units: [],
    text: 'Công ty A có cùng số tài khoản (…456) với nhân viên Lan (Kế toán). Cần kiểm tra.' })
  const r = await run('ban_tin_rui_ro', {}, { '/api/ban-tin?gon=1': { items: [tin(), shared], level: 'cao' } })
  for (const s of ['2 mục', '[cao]', 'mục: budgetRunOut:kt:2026', 'đơn vị: kt', 'chỉ ban giám đốc', '(…456)']) assert.ok(r.text.includes(s), s)
  for (const s of ['0071000123456', 'sharedContact:', 'Budget:kt', 'overview']) assert.ok(!r.text.includes(s), s)
  const one = await run('ban_tin_rui_ro', { muc: 'budgetRunOut:kt:2026' }, { '/api/ban-tin?gon=1': { items: [tin(), shared] } })
  assert.ok(one.text.includes('1 mục') && !one.text.includes('Công ty A'))
  assert.ok((await run('ban_tin_rui_ro', { muc: 'zzz' }, { '/api/ban-tin?gon=1': { items: [tin()] } })).text.includes('Không tìm thấy'))
})

test('ban_tin_rui_ro prints a key that embeds a graph key as a ref the model can pass back', async () => {
  const w = tin({ key: 'warrantySoon:Record:thiet-bi:TB-991:2026-12-01', code: 'warrantySoon', text: 'Bảo hành sắp hết' })
  const routes = { '/api/ban-tin?gon=1': { items: [w, tin()] } }
  const r = await run('ban_tin_rui_ro', {}, routes, 'bt')
  assert.ok(!r.text.includes('TB-991') && r.text.includes('mục: budgetRunOut:kt:2026'))
  const ref = /mục: (ref:[\w-]+)/.exec(r.text)![1]
  const one = await run('ban_tin_rui_ro', { muc: ref }, routes, 'bt')
  assert.ok(one.text.includes('1 mục') && one.text.includes('Bảo hành sắp hết'))
})

test('ban_tin_rui_ro: empty bulletin, 403, 25 items, and a phone in the text is masked', async () => {
  assert.equal((await run('ban_tin_rui_ro', {}, { '/api/ban-tin?gon=1': { items: [] } })).text, 'Bản tin hôm nay không có mục nào.')
  assert.equal((await run('ban_tin_rui_ro', {}, { '/api/ban-tin?gon=1': 403 })).text, NO)
  const r = await run('ban_tin_rui_ro', {}, { '/api/ban-tin?gon=1': { items: [tin({ text: 'Gọi 0912345678 hoặc a.b@x.vn' }), ...many(24, (i) => tin({ key: 'k' + i }))] } })
  assert.ok(r.text.includes('… còn 5') && !r.text.includes('0912345678') && !r.text.includes('a.b@x.vn'))
})

const row = (o: Record<string, unknown> = {}) => ({ seq: 41, at: '2026-11-20T03:00:00Z', processInstanceId: '9001', process: 'Đề nghị tạm ứng', title: 'Xin ứng 0912345678', decision: 'duyet', by: { username: 'tp.kt', name: 'Trưởng phòng KT' }, level: 'cao', ...o })

test('hop_den lists decisions, shows a record with its check and never its sealed body, QR or device values', async () => {
  const l = await run('hop_den', {}, { '/api/hop-den': { items: [row(), row({ seq: 40, title: null })], next: 30 } })
  for (const s of ['#41', 'Đề nghị tạm ứng', '«Xin ứng', 'duyet', 'Trưởng phòng KT', 'mức: cao', 'xem trên web']) assert.ok(l.text.includes(s), s)
  assert.ok(!l.text.includes('0912345678'))
  const d = await run('hop_den', { seq: 41 }, { '/api/hop-den/41': { ...row(), step: 'Trưởng phòng duyệt', xacThuc: { acr: 'x', sid: 'SID-SECRET' }, thietBi: { cam: 'ANH-BASE64' },
    body: { request: { values: { stk: '0071000123456' } } }, qr: 'data:image/png;base64,AAAA', check: { bamKhop: true, soKhop: true, chuoiKhop: false, dauSo: { seq: 41, hash: 'abc' } } } })
  for (const s of ['Bản ghi #41', 'Xác nhận bằng vân tay hoặc khuôn mặt: có', 'bằng chứng thiết bị: có', 'KHÔNG đạt', 'chuỗi không đạt', 'băm đạt', 'Trưởng phòng duyệt']) assert.ok(d.text.includes(s), s)
  for (const s of ['SID-SECRET', 'ANH-BASE64', '0071000123456', 'data:image', 'abc']) assert.ok(!d.text.includes(s), s)
})

test('hop_den: queue, follow rate, 403, 404, 25 rows, a bad seq', async () => {
  const q = await run('hop_den', { cho: true }, { '/api/hop-den/cho': { pending: 1, reconciling: 1, total: 2, items: [
    { processKey: 'tam-ung', decision: 'duyet', by: 'tp.kt', stage: 'pending', ageMs: 7200000 }, { processKey: 'mua', decision: 'tu-choi', by: 'tp.kt', stage: 'reconciling', ageMs: 60000 }] } })
  for (const s of ['1 chờ gửi, 1 đang đối chiếu', 'tam-ung', 'đã 2 giờ', 'đã 1 phút']) assert.ok(q.text.includes(s), s)
  assert.equal((await run('hop_den', { cho: true }, { '/api/hop-den/cho': { total: 0, items: [] } })).text, 'Không có quyết định nào đang chờ ghi vào nhật ký.')
  assert.ok((await run('hop_den', { theoGoiY: true }, { '/api/hop-den/theo-goi-y': { coGoiY: 10, theo: 7 } })).text.includes('10 quyết định') )
  assert.equal((await run('hop_den', { cho: true }, { '/api/hop-den/cho': 403 })).text, NO)
  assert.ok((await run('hop_den', { seq: 5 }, { '/api/hop-den/5': 404 })).text.includes('Không tìm thấy'))
  assert.equal((await run('hop_den', { seq: -1 }, {})).isError, true)
  const r = await run('hop_den', {}, { '/api/hop-den': { items: many(25, (i) => row({ seq: i })), next: null } })
  assert.ok(r.text.includes('… còn 5') && !r.text.includes('xem trên web'))
  assert.equal((await run('hop_den', {}, { '/api/hop-den': 403 })).text, NO)
})

const VKEY = 'Vendor:stk:0071000123456'
const card = { key: 'Request:pi:77', kind: 'Request', kindLabel: 'Đề nghị', label: 'Xin ứng tháng 11', facts: [{ name: 'Số tiền', value: '12.500.000 đ' }, { name: 'Tiêu đề', value: 'Xin ứng, gọi 0912345678' }],
  links: [{ edge: 'pays', edgeLabel: 'Trả cho', key: VKEY, kind: 'Vendor', kindLabel: 'Nhà cung cấp', label: 'Công ty A' },
    { edge: 'ofUnit', edgeLabel: 'Của đơn vị', key: 'Unit:kt', kind: 'Unit', kindLabel: 'Đơn vị', label: 'Kế toán' },
    { edge: 'x', edgeLabel: 'Liên quan', key: 'Record:view:0912345678', kind: 'Record', kindLabel: 'Hồ sơ', label: 'Bản ghi: 0912345678' }] }
const quyen = { '/api/hoi-dap/quyen': { xem: true } }
const refIn = (text: string, label: string) => new RegExp(label + '[^\\n]*khóa: (ref:[\\w-]+)').exec(text)![1]

test('do_thi prints a node card, plain keys whole, sensitive keys as refs, and the ref round-trips for the same person only', async () => {
  const r = await run('do_thi', { key: 'Request:pi:77' }, { ...quyen, '/api/hoi-dap/nut/Request%3Api%3A77': card }, 'a')
  for (const s of ['Đề nghị: «Xin ứng tháng 11»', 'Số tiền: 12.500.000 đ', 'Tiêu đề: «Xin ứng, gọi', 'khóa: Unit:kt']) assert.ok(r.text.includes(s), s)
  for (const s of [VKEY, '0071000123456', '0912345678', 'Record:view']) assert.ok(!r.text.includes(s), s)
  const ref = refIn(r.text, 'Công ty A')
  assert.match(ref, /^ref:[\w-]{22}$/)
  const nut = { ...card, key: VKEY, kind: 'Vendor', kindLabel: 'Nhà cung cấp', label: 'Công ty A', facts: [], links: [] }
  const routes = { ...quyen, ['/api/hoi-dap/nut/' + encodeURIComponent(VKEY)]: nut }
  const same = await run('do_thi', { key: ref }, routes, 'a')
  assert.ok(same.text.includes('Nhà cung cấp: «Công ty A»') && same.text.includes('chưa có liên kết') && !same.text.includes(VKEY))
  const other = await run('do_thi', { key: ref }, routes, 'b')
  assert.ok(other.text.includes('không còn hợp lệ'))
  assert.equal(refIn((await run('do_thi', { key: 'Request:pi:77' }, { ...quyen, '/api/hoi-dap/nut/Request%3Api%3A77': card }, 'a')).text, 'Công ty A'), ref)
  assert.ok((await run('do_thi', { key: 'ref:AAAAAAAAAAAAAAAAAAAAAA' }, routes, 'a')).text.includes('không còn hợp lệ'))
})

test('do_thi search (leaders) masks keys, 403 and short queries are sentences, 25 links show "còn 5"', async () => {
  const s = await run('do_thi', { q: 'công ty', loai: 'Vendor' }, { '/api/ban-sao/tim?q=c%C3%B4ng%20ty&loai=Vendor': { items: [{ key: VKEY, kind: 'Vendor', label: 'Công ty A' }, { key: 'Unit:kt', kind: 'Unit', label: 'Kế toán' }] } }, 's')
  assert.ok(s.text.includes('khóa: ref:') && s.text.includes('khóa: Unit:kt') && !s.text.includes('0071000123456'))
  assert.equal((await run('do_thi', { q: 'ab' }, { '/api/ban-sao/tim?q=ab': 403 })).text, NO)
  assert.ok((await run('do_thi', { q: 'ab' }, { '/api/ban-sao/tim?q=ab': 400 })).isError)
  assert.equal((await run('do_thi', {}, {})).isError, true)
  const soft = (await run('do_thi', { key: 'Unit:kt' }, { '/api/hoi-dap/quyen': { xem: false } })).text
  assert.ok(soft.includes('Chưa xem được dữ liệu tổ chức lúc này') && soft !== NO)
  assert.equal((await run('do_thi', { key: 'Unit:zz' }, { ...quyen, '/api/hoi-dap/nut/Unit%3Azz': 404 })).text, 'Không tìm thấy, hoặc việc này đã được xử lý.')
  const links = many(25, (i) => ({ edge: 'e', key: 'Unit:u' + i, kind: 'Unit', kindLabel: 'Đơn vị', label: 'U' + i }))
  const r = await run('do_thi', { key: 'Unit:kt' }, { ...quyen, '/api/hoi-dap/nut/Unit%3Akt': { ...card, links } })
  assert.ok(r.text.includes('… còn 5'))
})

test('do_thi ref map is bounded per person: the oldest ref is dropped past 200', async () => {
  const mk = (a: number, b: number) => ({ ...card, links: many(b - a, (i) => ({ edge: 'e', key: 'Vendor:stk:' + (a + i), kind: 'Vendor', label: 'V' + (a + i) })) })
  const first: string[] = []
  for (let a = 0; a < 1100; a += 20) {
    const t = (await run('do_thi', { key: 'Request:pi:77' }, { ...quyen, '/api/hoi-dap/nut/Request%3Api%3A77': mk(a, Math.min(a + 20, 1100)) }, 'big')).text
    if (!a) first.push(...[...t.matchAll(/ref:[\w-]{22}/g)].map((m) => m[0]))
  }
  const old = await run('do_thi', { key: first[0] }, quyen, 'big')
  assert.ok(old.text.includes('không còn hợp lệ'))
  const fresh = await run('do_thi', { key: 'Request:pi:77' }, { ...quyen, '/api/hoi-dap/nut/Request%3Api%3A77': mk(1099, 1100) }, 'big')
  const ref = /ref:[\w-]{22}/.exec(fresh.text)![0]
  assert.ok(!(await run('do_thi', { key: ref }, { ...quyen, ['/api/hoi-dap/nut/' + encodeURIComponent('Vendor:stk:1099')]: { ...card, links: [] } }, 'big')).text.includes('không còn hợp lệ'))
})

test('do_thi never prints a non-pattern id: nameless nodes and labels ending in the id become a generic label plus ref', async () => {
  const RK = 'Record:hop-dong:HD-A17'
  const c2 = { ...card, links: [{ edge: 'x', edgeLabel: 'Liên quan', key: RK, kind: 'Record', kindLabel: 'Hồ sơ', label: RK },
    { edge: 'x', edgeLabel: 'Liên quan', key: 'Record:hop-dong:HD-B18', kind: 'Record', kindLabel: 'Hồ sơ', label: 'Hợp đồng: HD-B18' },
    { edge: 'x', edgeLabel: 'Liên quan', key: 'Person:kc:lan.nv', kind: 'Person', kindLabel: 'Người', label: 'lan.nv' }] }
  const r = await run('do_thi', { key: 'Request:pi:77' }, { ...quyen, '/api/hoi-dap/nut/Request%3Api%3A77': c2 }, 'p')
  for (const s of ['HD-A17', 'HD-B18', 'lan.nv', 'Record:']) assert.ok(!r.text.includes(s), s)
  assert.equal([...r.text.matchAll(/khóa: ref:/g)].length, 3)
  const head = await run('do_thi', { key: RK }, { ...quyen, ['/api/hoi-dap/nut/' + encodeURIComponent(RK)]: { ...card, key: RK, kind: 'Record', kindLabel: 'Hồ sơ', label: RK, facts: [], links: [] } }, 'p')
  assert.ok(!head.text.includes('HD-A17') && head.text.includes('Hồ sơ: Bản ghi'))
  const s = await run('do_thi', { q: 'hợp đồng' }, { '/api/ban-sao/tim?q=h%E1%BB%A3p%20%C4%91%E1%BB%93ng': { items: [{ key: RK, kind: 'Record', label: RK }, { key: 'Person:kc:lan.nv', kind: 'Person', label: 'Lan' }] } }, 'p')
  assert.ok(!s.text.includes('HD-A17') && !s.text.includes('Person') && !s.text.includes('Lan') && s.text.includes('Bản ghi'))
})

const unit = (o: Record<string, unknown> = {}) => ({ unit: 'kt', label: 'Kế toán', head: 'truong-kt', head_label: 'Trưởng phòng Kế toán', han_muc: 500000000, da_duyet: 120000000, dang_cho: 30000000, so_de_nghi: 12, tu_ngay: null, ...o })

test('to_chuc_theo_ngay shows units at the date and today, budget lines unmasked, and the changes since', async () => {
  const body = { ngay: { ngay: '2026-01-15', nam: 2026, don_vi: [unit(), unit({ unit: 'mk', label: 'Marketing', han_muc: null, head_label: null })],
    thay_doi: [{ kind: 'Budget', key: 'Budget:kt:2026', label: 'Ngân sách Kế toán', at: '2026-03-01T00:00:00Z', truoc: { limit: 400000000, headThreshold: 10000000 }, sau: { limit: 500000000, headThreshold: 10000000 } }] },
  homNay: { ngay: '2026-11-25', nam: 2026, don_vi: [unit({ da_duyet: 300000000 })], thay_doi: [] } }
  const r = await run('to_chuc_theo_ngay', { ngay: '2026-01-15' }, { '/api/theo-ngay?ngay=2026-01-15': body })
  for (const s of ['Tổ chức ngày 2026-01-15 (2 đơn vị)', 'Kế toán (kt) · trưởng đơn vị: Trưởng phòng Kế toán', 'hạn mức 500.000.000 đ, đã duyệt 120.000.000 đ, đang chờ 30.000.000 đ, 12 đề nghị',
    'Marketing (mk) · ngân sách: chưa xem được', 'Hôm nay (1 đơn vị)', '300.000.000 đ', 'Thay đổi từ ngày đó đến nay', '2026-03-01 · Budget Ngân sách Kế toán: limit=400000000, headThreshold=10000000 → limit=500000000']) assert.ok(r.text.includes(s), s)
  assert.ok(r.text.length < 8000)
})

test('to_chuc_theo_ngay: bad date never calls, 400/403 are sentences, 25 units show "còn 5", empty is said', async () => {
  const c = ctx({})
  assert.equal((await by.to_chuc_theo_ngay.run({ ngay: '15/01/2026' }, c)).isError, true)
  assert.equal(c.asked.length, 0)
  assert.ok((await run('to_chuc_theo_ngay', { ngay: '1999-01-01' }, { '/api/theo-ngay?ngay=1999-01-01': 400 })).isError)
  assert.equal((await run('to_chuc_theo_ngay', { ngay: '2026-01-15' }, { '/api/theo-ngay?ngay=2026-01-15': 403 })).text, NO)
  const big = { ngay: { don_vi: many(25, (i) => unit({ unit: 'u' + i, label: 'Đơn vị ' + i })), thay_doi: [] }, homNay: { don_vi: [], thay_doi: [] } }
  const r = await run('to_chuc_theo_ngay', { ngay: '2026-01-15' }, { '/api/theo-ngay?ngay=2026-01-15': big })
  assert.ok(r.text.includes('… còn 5') && r.text.includes('Không có thay đổi nào') && r.text.includes('Không có đơn vị nào'))
})

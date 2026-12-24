// SPDX-License-Identifier: Apache-2.0
// The work-in-progress read tools, run against a fake context that answers like the routes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { congViecTools } from '../tools/cong-viec.ts'
import { allowed } from '../reach.ts'
import { sees, AUD } from '../vai-tro.ts'
import type { ToolCtx } from '../types.ts'

const by = Object.fromEntries(congViecTools.map((t) => [t.name, t]))
const link = (h: string) => `http://x/#/${h}`
// A path the tool did not declare fails the test, as it is refused at runtime.
const ctx = (name: string, routes: Record<string, unknown>, user = { username: 'sv1' }): ToolCtx => ({ link, user, get: async (p: string) => {
  assert.ok(allowed(by[name].routes, 'GET', p), `undeclared: ${p}`)
  const r = routes[p]; return r === undefined ? { status: 404, body: null } : typeof r === 'number' ? { status: r, body: null } : { status: 200, body: r } } }) as unknown as ToolCtx

test('the four tools exist and are read tools', () => {
  assert.deepEqual(congViecTools.map((t) => t.name), ['da_duyet_dang_chay', 'van_ban_cua_toi', 'tong_quan', 'nhat_ky_tro_ly'])
  assert.ok(congViecTools.every((t) => t.kind === 'read'))
})

test('da_duyet_dang_chay shows a short code, the wait and the title as typed text', async () => {
  const h = { processInstanceId: 'abcdef12-3456-7890', process: 'Tạm ứng', title: 'Xin ứng 0912345678', waitingFor: 'Ban Giám đốc duyệt', escalation: 'Đã chuyển lên BGD', issueError: null }
  const r = await by.da_duyet_dang_chay.run({}, ctx('da_duyet_dang_chay', { '/api/handled?dang-chay=1': { rows: [h], total: 1 } }))
  for (const s of ['«Xin ứng …678»', 'abcdef12', 'Ban Giám đốc duyệt', 'Đã chuyển lên BGD']) assert.ok(r.text.includes(s), s)
  assert.ok(!r.text.includes('3456-7890') && !r.text.includes('0912345678'))
  assert.equal((await by.da_duyet_dang_chay.run({}, ctx('da_duyet_dang_chay', { '/api/handled?dang-chay=1': { rows: [], total: 0 } }))).text, 'Không có hồ sơ nào bạn đã duyệt mà còn đang xử lý.')
  assert.equal((await by.da_duyet_dang_chay.run({}, ctx('da_duyet_dang_chay', { '/api/handled?dang-chay=1': 500 }))).isError, true)
})

const items20 = (text: string) => text.split('\n').filter((l) => l.startsWith('- ')).length
const many = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i))

test('the row cap: 25 rows print exactly 20 lines and "… còn 5"', async () => {
  const h = (i: number) => ({ processInstanceId: 'abcdef12-' + i, process: 'P', title: 't' + i, waitingFor: 'x' })
  const a = await by.da_duyet_dang_chay.run({}, ctx('da_duyet_dang_chay', { '/api/handled?dang-chay=1': { rows: many(25, h), total: 25 } }))
  const v = await by.van_ban_cua_toi.run({}, ctx('van_ban_cua_toi', { '/api/documents': many(25, (i) => doc({ id: 'd' + i })), '/api/documents/quyen': 404 }))
  const n = await by.nhat_ky_tro_ly.run({}, ctx('nhat_ky_tro_ly', { '/api/tro-ly/nhat-ky/quyen': { xem: true }, '/api/tro-ly/nhat-ky': { items: many(25, (i) => ({ at: '2026-11-20T08:30:00Z', ho_ten: 'A B', kenh: 'mcp', ket_qua: 'tra-loi', ms: i })) } }))
  for (const r of [a, v, n]) { assert.equal(items20(r.text), 20); assert.ok(r.text.includes('… còn 5')) }
})

const doc = (o?: Record<string, unknown>) => ({ id: 'd1', holder_id: 'sv1', full_name: 'Nguyễn Văn An', doc_type_label: 'Giấy xác nhận', issued_at: '2026-03-01T00:00:00Z', expires_at: '2026-09-01T00:00:00Z',
  status: 'hop-le', student_changed: false, issuer_group: 'ctsv', replaced_by: null, can_revoke: false, can_reissue: false,
  revoke_reason: 'Sai tên Trần Thị B', revoked_by: 'nv.x', reissue_note: 'ghi chú', pdf: 'http://pdf', hash: 'abc', ...o })

test('van_ban_cua_toi: the holder sees own paper in full, no reason, hash or PDF', async () => {
  const r = await by.van_ban_cua_toi.run({}, ctx('van_ban_cua_toi', { '/api/documents': [doc({ status: 'da-thu-hoi', can_reissue: true })], '/api/documents/quyen': { capPhat: false } }))
  for (const s of ['Giấy xác nhận', 'đã thu hồi', '2026-03-01', 'Nguyễn Văn An', 'cấp lại được', link('van-ban')]) assert.ok(r.text.includes(s), s)
  for (const s of ['Trần Thị B', 'nv.x', 'ghi chú', 'http://pdf', 'abc']) assert.ok(!r.text.includes(s), s)
})

test('van_ban_cua_toi: the issuer sees another holder abbreviated with the student id cut to 4', async () => {
  const r = await by.van_ban_cua_toi.run({}, ctx('van_ban_cua_toi', { '/api/documents': [doc({ id: 'd2', holder_id: '20201234567', full_name: 'Lê Thị Hoa', can_revoke: true })], '/api/documents/quyen': { capPhat: true } }, { username: 'ctsv1' }))
  for (const s of ['Lê H.', '…4567', 'bạn thu hồi được', 'Bạn thuộc nhóm cấp văn bản']) assert.ok(r.text.includes(s), s)
  assert.ok(!r.text.includes('Lê Thị Hoa') && !r.text.includes('20201234567'))
})

test('van_ban_cua_toi filters by status and code, and says so when nothing matches', async () => {
  const routes = { '/api/documents': [doc(), doc({ id: 'd3', status: 'het-han' })], '/api/documents/quyen': 404 }
  const c = ctx('van_ban_cua_toi', routes)
  assert.ok(!(await by.van_ban_cua_toi.run({ trangThai: 'het-han' }, c)).text.includes('mã: d1'))
  assert.ok((await by.van_ban_cua_toi.run({ ma: 'd1' }, c)).text.includes('mã: d1'))
  assert.equal((await by.van_ban_cua_toi.run({ ma: 'zz' }, c)).text, 'Không có văn bản nào khớp.')
  assert.equal((await by.van_ban_cua_toi.run({}, ctx('van_ban_cua_toi', { '/api/documents': 403 }))).text, 'Bạn không có quyền với việc này.')
})

test('tong_quan shows cards, per-process table and quotas for the chosen period', async () => {
  const body = { limited: false, cards: [{ id: 'running', label: 'Đang chạy', value: 4, note: null, trend: { prev: 2 } }],
    table: [{ key: 'tam-ung', name: 'Tạm ứng', running: 1, completed: 6, approved: 5, rejected: 2, approvalRate: 71, avgHours: 3.5, aiWarnRate: null }],
    quotas: [{ code: 'mkt', unit: 'Marketing', used: 100, limit: 500, left: 400 }] }
  const r = await by.tong_quan.run({ ky: 90 }, ctx('tong_quan', { '/api/overview?days=90': body }))
  for (const s of ['90 ngày', 'Đang chạy [running]: 4 (kỳ trước 2)', 'Tạm ứng [tam-ung]: đang xử lý 1, hoàn thành 6 (đã duyệt 5), từ chối 2, TB 3.5 giờ, có cảnh báo khi kiểm tra ?%', 'Marketing [mkt]: đã dùng 100, hạn mức 500, còn 400']) assert.ok(r.text.includes(s), s)
  assert.equal((await by.tong_quan.run({ ky: 10 }, ctx('tong_quan', {}))).isError, true)
  assert.ok((await by.tong_quan.run({}, ctx('tong_quan', { '/api/overview?days=30': body }))).text.includes('30 ngày'))
})

test('403 is refused for da_duyet_dang_chay and tong_quan; the drill-down says 404 plainly', async () => {
  assert.equal((await by.da_duyet_dang_chay.run({}, ctx('da_duyet_dang_chay', { '/api/handled?dang-chay=1': 403 }))).text, 'Bạn không có quyền với việc này.')
  assert.equal((await by.tong_quan.run({}, ctx('tong_quan', { '/api/overview?days=30': 403 }))).text, 'Bạn không có quyền với việc này.')
  assert.equal((await by.tong_quan.run({ so: 'x' }, ctx('tong_quan', { '/api/overview/nguon-goc?days=30&so=x': 404 }))).text, 'Không có con số này trên trang tổng quan của bạn.')
})

test('tong_quan prints a number whole even when its label looks like contact data', async () => {
  const c = ctx('tong_quan', { '/api/overview?days=30': { cards: [{ id: 'sdt', label: 'Số điện thoại đã xác minh', value: 12 }] },
    '/api/overview/nguon-goc?days=30&so=sdt': { label: 'Số điện thoại đã xác minh', value: 12, items: [] } })
  assert.ok((await by.tong_quan.run({}, c)).text.includes('[sdt]: 12'))
  assert.ok((await by.tong_quan.run({ so: 'sdt' }, c)).text.includes('Số điện thoại đã xác minh: 12'))
})

test('tong_quan drill-down encodes the query, lists records as typed text and reports the check sum', async () => {
  const q = '/api/overview/nguon-goc?days=7&so=quota.used&quyTrinh=a+b&donVi=mkt%26x'
  const r = await by.tong_quan.run({ ky: 7, so: 'quota.used', quyTrinh: 'a b', donVi: 'mkt&x' }, ctx('tong_quan', { [q]: { label: 'Đã dùng · Marketing', value: 100, unit: 'vnd', rule: 'Tổng tiền', check: { sum: 100, matches: true },
    items: [{ title: 'Phiếu phê duyệt', at: '2026-05-01T00:00:00Z', note: '100 ₫' }], more: 3 } }))
  for (const s of ['Đã dùng · Marketing', '«Phiếu phê duyệt»', 'khớp', '2026-05-01', 'còn 3']) assert.ok(r.text.includes(s), s)
  assert.ok((await by.tong_quan.run({ so: 'x' }, ctx('tong_quan', {}))).text.includes('Không có con số'))
})

test('nhat_ky_tro_ly lists rows without question or answer text, names abbreviated', async () => {
  const body = { thongKe: { tong: 12, theoLuat: 80, trungViMs: 40, p95Ms: 200, chuaTraLoi: 1 },
    items: [{ at: '2026-11-20T08:30:00Z', ho_ten: 'Phạm Minh Tuấn', kenh: 'mcp', lenh: 'hom_nay', ket_qua: 'tra-loi', ms: 55, cau_hoi: 'lương của tôi bao nhiêu', tra_loi: 'secret answer' }] }
  const r = await by.nhat_ky_tro_ly.run({}, ctx('nhat_ky_tro_ly', { '/api/tro-ly/nhat-ky/quyen': { xem: true }, '/api/tro-ly/nhat-ky': body }))
  for (const s of ['12 lượt hỏi', '80%', 'Phạm T.', 'mcp', 'hom_nay', 'tra-loi', '55 ms']) assert.ok(r.text.includes(s), s)
  assert.ok(!r.text.includes('lương') && !r.text.includes('secret') && !r.text.includes('Minh Tuấn'))
  const f = await by.nhat_ky_tro_ly.run({ kenh: 'mcp', ketQua: 'loi' }, ctx('nhat_ky_tro_ly', { '/api/tro-ly/nhat-ky/quyen': { xem: true }, '/api/tro-ly/nhat-ky?kenh=mcp&ketQua=loi': { items: [] } }))
  assert.equal(f.text, 'Chưa có lượt hỏi nào khớp.')
})

test('nhat_ky_tro_ly says no right when the person may not view the log, and only leaders and heads see the tool', async () => {
  const r = await by.nhat_ky_tro_ly.run({}, ctx('nhat_ky_tro_ly', { '/api/tro-ly/nhat-ky/quyen': { xem: false } }))
  assert.equal(r.text, 'Bạn không có quyền với việc này.')
  assert.equal(sees(by.nhat_ky_tro_ly, ['nhan-vien']), false)
  assert.ok(sees(by.nhat_ky_tro_ly, [AUD.BGD]) && sees(by.nhat_ky_tro_ly, [AUD.QTHT]) && sees(by.nhat_ky_tro_ly, ['truong-mkt']))
})

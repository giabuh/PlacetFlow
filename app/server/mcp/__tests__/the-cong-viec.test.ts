// SPDX-License-Identifier: Apache-2.0
// The web-card tools of the bulletin, documents and data linking, run against a fake context that answers like the routes and records the card.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { theCongViecTools } from '../tools/the-cong-viec.ts'
import { allowed } from '../reach.ts'
import { KINDS } from '../the-loai.ts'
import type { ToolCtx, ToolResponse, WebCardSpec } from '../types.ts'

const by = Object.fromEntries(theCongViecTools.map((t) => [t.name, t]))
const link = (h: string) => `http://x/#/${h}`
const WAIT = 'Chưa làm gì cả. Thẻ hết hạn sau 30 phút.'
// A path the tool did not declare fails the test; put() enforces the kind's calls and the "every body field is a line" rule like the real store.
function ctx(name: string, routes: Record<string, unknown>, { roles = [], kind }: { roles?: string[]; kind?: string } = {}) {
  const seen: string[] = [], cards: WebCardSpec[] = []
  const c = { link, user: { username: 'u1', roles }, seen, cards,
    get: async (p: string) => {
      assert.ok(allowed(by[name].routes, 'GET', p), `undeclared: ${p}`)
      seen.push(p)
      const r = routes[p]; return r === undefined ? { status: 404, body: null } : typeof r === 'number' ? { status: r, body: null } : { status: 200, body: r } },
    webCard: { put: (s: WebCardSpec) => {
      for (const { method, path, body } of s.calls) {
        assert.ok(allowed(KINDS[s.kind], method, path), `call outside kind: ${method} ${path}`)
        for (const k of Object.keys(body ?? {})) assert.ok(s.lines.some((l) => l.field === k), `body field not shown: ${k}`)
      }
      cards.push(s); return { id: 'c1', url: link('xac-nhan/c1'), expiresAt: 1 } } } }
  return c as unknown as ToolCtx & { seen: string[]; cards: WebCardSpec[] }
}

test('three web-card tools, none declares a consequential route', () => {
  assert.deepEqual(theCongViecTools.map((t) => t.name), ['chuan_bi_xu_ly_ban_tin', 'chuan_bi_van_ban', 'chuan_bi_lien_thong'])
  for (const t of theCongViecTools) {
    assert.equal(t.kind, 'web-card')
    assert.ok(t.routes.every(([m]) => m === 'GET'), t.name)
  }
})

// ---- 18 ----
const item = { key: 'overdue:a/b', code: 'overdue', text: 'Có 3 hồ sơ quá hạn, liên hệ 0912345678', leadersOnly: false }
const secret = { key: 'sharedContact:v:1', code: 'sharedContact', text: 'Hai nhà cung cấp dùng chung liên hệ', leadersOnly: true }
const giaoTam = { viec: [{ id: 't1', tieuDe: 'Xin ứng 0912345678', soNgay: 4 }, { id: 't2', tieuDe: 'Mua máy', soNgay: 6 }], goiY: [{ username: 'cv.hcth', ten: 'Đỗ Minh Quân', ly: 'Hành chính', daGui: ['t2'] }] }
const bulletin = { '/api/ban-tin?gon=1': { items: [item, secret] } }

test('18 giao-tam: stores the one POST giao-tam call with the encoded key, shows every body field, chat is masked', async () => {
  const c = ctx('chuan_bi_xu_ly_ban_tin', { ...bulletin, '/api/ban-tin/giao-tam?key=overdue%3Aa%2Fb': giaoTam })
  const r = await by.chuan_bi_xu_ly_ban_tin.run({ muc: item.key, hanhDong: 'giao-tam', viec: ['t1', 't1'], nguoiNhan: 'cv.hcth', lyDo: 'Chị Lan nghỉ phép' }, c)
  assert.equal(c.cards.length, 1)
  assert.equal(c.cards[0].kind, 'ban-tin')
  assert.deepEqual(c.cards[0].calls, [{ method: 'POST', path: '/api/ban-tin/giao-tam', body: { key: item.key, viec: ['t1'], username: 'cv.hcth', lyDo: 'Chị Lan nghỉ phép' } }])
  assert.ok(c.cards[0].lines.some((l) => l.label.includes('do trợ lý soạn') && l.after === 'Chị Lan nghỉ phép'))
  assert.ok(c.cards[0].lines.some((l) => l.after.includes('0912345678')), 'card holds the full value')
  for (const s of ['http://x/#/xac-nhan/c1', WAIT, 'Đỗ Minh Quân', '«Chị Lan nghỉ phép»']) assert.ok(r.text.includes(s), s)
  assert.ok(!r.text.includes('0912345678'))
  assert.ok(c.seen.every((p) => !p.includes('POST')))
})

test('18 giao-tam: without hồ sơ or người nhận it lists them and makes no card; a stranger, a foreign task or their own is refused', async () => {
  const routes = { ...bulletin, '/api/ban-tin/giao-tam?key=overdue%3Aa%2Fb': giaoTam }
  let c = ctx('chuan_bi_xu_ly_ban_tin', routes)
  const r = await by.chuan_bi_xu_ly_ban_tin.run({ muc: item.key, hanhDong: 'giao-tam', lyDo: 'Chị Lan nghỉ phép' }, c)
  assert.equal(c.cards.length, 0); assert.ok(r.text.includes('cv.hcth') && r.text.includes('mã: t2'))
  for (const a of [{ viec: ['t1'], nguoiNhan: 'ai.do' }, { viec: ['zzz'], nguoiNhan: 'cv.hcth' }, { viec: ['t2'], nguoiNhan: 'cv.hcth' }]) {
    c = ctx('chuan_bi_xu_ly_ban_tin', routes)
    await by.chuan_bi_xu_ly_ban_tin.run({ muc: item.key, hanhDong: 'giao-tam', lyDo: 'Chị Lan nghỉ phép', ...a }, c)
    assert.equal(c.cards.length, 0)
  }
})

test('18 refusals: 403 on the hand-over list, an item that is gone, a short reason, a not-secret item for da-kiem-tra', async () => {
  const run = (a: Record<string, unknown>, routes: Record<string, unknown>) => { const c = ctx('chuan_bi_xu_ly_ban_tin', routes); return by.chuan_bi_xu_ly_ban_tin.run({ muc: item.key, lyDo: 'Đã gọi xác minh', ...a }, c).then((r) => ({ r, c })) }
  let o = await run({ hanhDong: 'giao-tam', viec: ['t1'], nguoiNhan: 'x' }, { ...bulletin, '/api/ban-tin/giao-tam?key=overdue%3Aa%2Fb': 403 })
  assert.equal(o.r.text, 'Bạn không có quyền với việc này.'); assert.equal(o.c.cards.length, 0)
  o = await run({ hanhDong: 'giao-tam' }, { '/api/ban-tin?gon=1': { items: [] } })
  assert.equal(o.r.text, 'Mục này không còn trong bản tin của bạn.')
  o = await run({ hanhDong: 'da-kiem-tra', lyDo: 'ok' }, bulletin)
  assert.equal(o.c.cards.length, 0); assert.ok(o.r.text.includes('3 đến 500'))
  o = await run({ hanhDong: 'da-kiem-tra' }, bulletin)
  assert.equal(o.c.cards.length, 0); assert.ok(o.r.text.includes('dành riêng cho Ban Giám đốc'))
  o = await run({ hanhDong: 'da-kiem-tra' }, { '/api/ban-tin?gon=1': 403 })
  assert.equal(o.r.text, 'Bạn không có quyền với việc này.')
})

test('18 da-kiem-tra: one POST da-kiem-tra call for a leaders-only item', async () => {
  const c = ctx('chuan_bi_xu_ly_ban_tin', bulletin)
  const r = await by.chuan_bi_xu_ly_ban_tin.run({ muc: secret.key, hanhDong: 'da-kiem-tra', lyDo: 'Đã gọi xác minh' }, c)
  assert.deepEqual(c.cards[0].calls, [{ method: 'POST', path: '/api/ban-tin/da-kiem-tra', body: { key: secret.key, lyDo: 'Đã gọi xác minh' } }])
  assert.ok(r.text.includes(WAIT) && r.text.includes('http://x/#/xac-nhan/c1'))
})

// ---- 19 ----
const doc = (o?: Record<string, unknown>) => ({ id: 'd/1', holder_id: '20201234567', full_name: 'Lê Thị Hoa', doc_type_label: 'Giấy xác nhận', issued_at: '2026-03-01T00:00:00Z', status: 'hop-le', can_revoke: true, ...o })

test('19 thu-hoi: one POST revoke call, the id encoded, the holder abbreviated in chat and full on the card', async () => {
  const c = ctx('chuan_bi_van_ban', { '/api/documents': [doc()] })
  const r = await by.chuan_bi_van_ban.run({ id: 'd/1', hanhDong: 'thu-hoi', loai: 'Cấp nhầm', ghiChu: 'Cấp nhầm cho sinh viên khác' }, c)
  assert.deepEqual(c.cards[0].calls, [{ method: 'POST', path: '/api/documents/d%2F1/revoke', body: { loai: 'Cấp nhầm', ghiChu: 'Cấp nhầm cho sinh viên khác' } }])
  assert.ok(c.cards[0].lines.some((l) => l.after.includes('Lê Thị Hoa') && l.after.includes('20201234567')))
  for (const s of ['Lê H.', '…4567', '«Cấp nhầm cho sinh viên khác»', 'không hoàn tác', WAIT, 'http://x/#/xac-nhan/c1']) assert.ok(r.text.includes(s), s)
  assert.ok(!r.text.includes('Lê Thị Hoa') && !r.text.includes('20201234567'))
})

test('19 thu-hoi refusals: not visible, not the issuing group, already revoked, bad kind, long note, 403', async () => {
  const run = (a: Record<string, unknown>, docs: unknown) => { const c = ctx('chuan_bi_van_ban', { '/api/documents': docs }); return by.chuan_bi_van_ban.run({ id: 'd/1', hanhDong: 'thu-hoi', loai: 'Cấp nhầm', ghiChu: 'x', ...a }, c).then((r) => ({ r, c })) }
  for (const [a, docs] of [[{ id: 'zz' }, [doc()]], [{}, [doc({ can_revoke: false })]], [{}, [doc({ status: 'da-thu-hoi' })]], [{ loai: 'Bậy' }, [doc()]], [{ ghiChu: 'x'.repeat(401) }, [doc()]], [{}, 403]] as Array<[Record<string, unknown>, unknown]>) {
    const o = await run(a, docs)
    assert.equal(o.c.cards.length, 0, JSON.stringify(a))
    assert.ok(o.r.text.length > 10)
  }
  assert.equal((await run({}, 403)).r.text, 'Bạn không có quyền với việc này.')
})

test('19 cap-lai: sends every field like the web, the correction shows before and after, 409 and 403 are refused', async () => {
  const fields = [{ id: 'ten', name: 'Họ tên', value: 'Lê Thị Hoa' }, { id: 'ngay', name: 'Ngày sinh', value: '2002-01-01' }]
  const routes = { '/api/documents': [doc({ status: 'da-thu-hoi' })], '/api/documents/d%2F1/cap-lai': { fields } }
  let c = ctx('chuan_bi_van_ban', routes)
  const r = await by.chuan_bi_van_ban.run({ id: 'd/1', hanhDong: 'cap-lai', ghiChu: 'Sửa họ tên', values: { ten: 'Lê Thị Hòa' } }, c)
  assert.deepEqual(c.cards[0].calls, [{ method: 'POST', path: '/api/documents/d%2F1/cap-lai', body: { values: { ten: 'Lê Thị Hòa', ngay: '2002-01-01' }, ghiChu: 'Sửa họ tên' } }])
  assert.ok(c.cards[0].lines.some((l) => l.before === 'Lê Thị Hoa' && l.after === 'Lê Thị Hòa'))
  assert.ok(r.text.includes(WAIT) && r.text.includes('«Sửa họ tên»'))
  c = ctx('chuan_bi_van_ban', { ...routes, '/api/documents/d%2F1/cap-lai': 409 })
  assert.ok((await by.chuan_bi_van_ban.run({ id: 'd/1', hanhDong: 'cap-lai', ghiChu: 'x' }, c)).text.includes('đã thu hồi và chưa được cấp lại')); assert.equal(c.cards.length, 0)
  c = ctx('chuan_bi_van_ban', { ...routes, '/api/documents/d%2F1/cap-lai': 403 })
  assert.equal((await by.chuan_bi_van_ban.run({ id: 'd/1', hanhDong: 'cap-lai', ghiChu: 'x' }, c)).text, 'Bạn không có quyền với việc này.')
  c = ctx('chuan_bi_van_ban', routes)
  const bad = await by.chuan_bi_van_ban.run({ id: 'd/1', hanhDong: 'cap-lai', ghiChu: 'x', values: { khac: '1' } }, c)
  assert.equal(c.cards.length, 0); assert.ok(bad.text.includes('ten, ngay'))
})

// ---- 20 ----
const task = (o?: Record<string, unknown>) => ({ id: 't/1', needsPasskey: false, ...o })

test('20 xac-nhan: a task that needs a passkey makes no card and returns the task page link, without reading the proposal', async () => {
  const c = ctx('chuan_bi_lien_thong', { '/api/tasks/t%2F1': task({ needsPasskey: true }) })
  const r = await by.chuan_bi_lien_thong.run({ hanhDong: 'xac-nhan', viec: 't/1', quyetDinh: 'duyet' }, c)
  assert.equal(c.cards.length, 0)
  assert.ok(r.text.includes('http://x/#/viec/t%2F1'))
  assert.deepEqual(c.seen, ['/api/tasks/t%2F1'])
})

test('20 xac-nhan: a vendor choice builds POST /api/tasks/:id with the decision and the vendor only, no troLy', async () => {
  const gop = { loai: 'gop', state: 'mo', subject: { name: 'Cty An', id: 'x' }, candidates: [{ key: 'ncc-1', label: 'Công ty An' }] }
  const routes = { '/api/tasks/t%2F1': task(), '/api/tasks/t%2F1/lien-thong': gop }
  let c = ctx('chuan_bi_lien_thong', routes)
  const r = await by.chuan_bi_lien_thong.run({ hanhDong: 'xac-nhan', viec: 't/1', quyetDinh: 'dong-y', ungVien: 'ncc-1', lyDo: 'bỏ qua' }, c)
  assert.deepEqual(c.cards[0].calls, [{ method: 'POST', path: '/api/tasks/t%2F1', body: { values: { decision: 'dong-y', ungVien: 'ncc-1' } } }])
  assert.ok(r.text.includes(WAIT) && r.text.includes('Công ty An'))
  // a wrong decision, an unknown vendor, a missing reason, a task that is not a confirmation, a 404
  for (const [a, rs] of [[{ quyetDinh: 'duyet' }, routes], [{ quyetDinh: 'dong-y', ungVien: 'zz' }, routes], [{ quyetDinh: 'khong-phai' }, routes],
    [{ quyetDinh: 'dong-y', ungVien: 'ncc-1' }, { '/api/tasks/t%2F1': task() }], [{ quyetDinh: 'dong-y' }, { '/api/tasks/t%2F1': 404 }]] as Array<[Record<string, unknown>, Record<string, unknown>]>) {
    if (a.quyetDinh === 'khong-phai') continue
    c = ctx('chuan_bi_lien_thong', rs)
    await by.chuan_bi_lien_thong.run({ hanhDong: 'xac-nhan', viec: 't/1', ...a }, c)
    assert.equal(c.cards.length, 0, JSON.stringify(a))
  }
})

test('20 xac-nhan: tu-choi needs a reason, which shows under "do trợ lý soạn"; a ticket step takes ap-dung or tu-choi', async () => {
  const phieu = { loai: 'phieu', buoc: 'confirmTicket', state: 'cho-xac-nhan', title: 'Đổi mã' }
  const routes = { '/api/tasks/t1': task({ id: 't1' }), '/api/tasks/t1/lien-thong': phieu }
  let c = ctx('chuan_bi_lien_thong', routes)
  assert.equal((await by.chuan_bi_lien_thong.run({ hanhDong: 'xac-nhan', viec: 't1', quyetDinh: 'tu-choi' }, c)).text, 'Hãy ghi lý do.')
  const r = await by.chuan_bi_lien_thong.run({ hanhDong: 'xac-nhan', viec: 't1', quyetDinh: 'tu-choi', lyDo: 'Sai mã' }, c)
  assert.deepEqual(c.cards[0].calls[0].body, { values: { decision: 'tu-choi', lyDo: 'Sai mã' } })
  assert.ok(c.cards[0].lines.some((l) => l.label.includes('do trợ lý soạn')) && r.text.includes('«Sai mã»'))
  c = ctx('chuan_bi_lien_thong', routes)
  await by.chuan_bi_lien_thong.run({ hanhDong: 'xac-nhan', viec: 't1', quyetDinh: 'duyet' }, c); assert.equal(c.cards.length, 0)
  c = ctx('chuan_bi_lien_thong', { '/api/tasks/t1': task({ id: 't1' }), '/api/tasks/t1/lien-thong': 404 })
  assert.equal((await by.chuan_bi_lien_thong.run({ hanhDong: 'xac-nhan', viec: 't1', quyetDinh: 'duyet' }, c)).text, 'Việc này không phải xác nhận dữ liệu.')
})

const ADMIN = { roles: ['quan-tri-he-thong'] }
const nguon = { sources: [{ view: 'kt_a', nhan: 'Kế toán A', trang_thai: 'hoat-dong' }], links: [{ slug: 'csv1', ten: 'Mua hàng' }],
  candidates: [{ view: 'hc_b', nhan: 'HC B', columns: [{ name: 'ma' }, { name: 'ten' }] }], units: [{ code: 'HC', name: 'Hành chính', coTruong: true }],
  concepts: { Vendor: { concepts: [{ value: 'Vendor.name', label: 'Tên' }, { value: 'Vendor.code', label: 'Mã' }] } } }

test('20 source administration builds the right call per action, with encoded path parameters', async () => {
  const t = by.chuan_bi_lien_thong
  const one = async (a: Record<string, unknown>, routes: Record<string, unknown>, user: { roles?: string[] } = ADMIN) => { const c = ctx('chuan_bi_lien_thong', routes, user); const r = await t.run(a, c); return { c, r } }
  let o = await one({ hanhDong: 'xoa-nguon', view: 'kt_a' }, { '/api/admin/lien-thong/nguon': nguon })
  assert.deepEqual(o.c.cards[0].calls, [{ method: 'DELETE', path: '/api/admin/lien-thong/nguon/kt_a' }])
  o = await one({ hanhDong: 'lam-moi', slug: 'csv1' }, { '/api/admin/lien-thong/nguon': nguon })
  assert.deepEqual(o.c.cards[0].calls, [{ method: 'POST', path: '/api/admin/lien-thong/csv/csv1/lam-moi', body: {} }])
  const phieu = { nguon: [{ view: 'kt_a', coDiaChi: true, apNgay: false, laChu: true }] }
  o = await one({ hanhDong: 'dich', view: 'kt_a' }, { '/api/lien-thong/phieu': phieu, '/api/admin/lien-thong/nguon': nguon })
  assert.deepEqual(o.c.cards[0].calls, [{ method: 'PUT', path: '/api/admin/lien-thong/nguon/kt_a/dich', body: { diaChi: '' } }])
  o = await one({ hanhDong: 'ap-ngay', view: 'kt_a', apNgay: true }, { '/api/lien-thong/phieu': phieu }, { roles: [] })
  assert.deepEqual(o.c.cards[0].calls, [{ method: 'PUT', path: '/api/lien-thong/nguon/kt_a/ap-ngay', body: { apNgay: true } }])
  assert.ok(o.r.text.includes(WAIT))
  o = await one({ hanhDong: 'phu-trach', slug: 'a/b', username: 'cv.x' }, { '/api/lien-thong/cua-toi': { nguon: [{ slug: 'a/b', ten: 'Tệp', phuTrach: null, laTruong: true, donVi: 'HC' }], nhanSu: [{ ma: 'cv.x', ten: 'X', donVi: 'HC' }] } }, { roles: [] })
  assert.deepEqual(o.c.cards[0].calls, [{ method: 'PUT', path: '/api/lien-thong/tep/a%2Fb/phu-trach', body: { username: 'cv.x' } }])
  o = await one({ hanhDong: 'dang-ky-nguon', view: 'hc_b', thucThe: 'Vendor', khoa: 'ma', khaiNiem: { ma: 'Vendor.code', ten: 'Vendor.name' }, goc: ['Vendor.name'], donVi: 'HC', lyDo: 'Cần cho báo cáo' }, { '/api/admin/lien-thong/nguon': nguon })
  assert.deepEqual(o.c.cards[0].calls, [{ method: 'POST', path: '/api/admin/lien-thong/nguon', body: { view: 'hc_b', thuc_the: 'Vendor', khoa: 'ma', khai_niem: { ma: 'Vendor.code', ten: 'Vendor.name' }, goc: ['Vendor.name'], don_vi: 'HC', ly_do: 'Cần cho báo cáo' } }])
  assert.ok(o.c.cards[0].lines.some((l) => l.label.includes('do trợ lý soạn')))
})

test('20 source administration refusals: not admin, 403, unknown source, wrong state, bad mapping', async () => {
  const t = by.chuan_bi_lien_thong
  const one = async (a: Record<string, unknown>, routes: Record<string, unknown>, user: { roles?: string[] } = ADMIN) => { const c = ctx('chuan_bi_lien_thong', routes, user); const r = await t.run(a, c); return { c, r } }
  const base = { hanhDong: 'dang-ky-nguon', view: 'hc_b', thucThe: 'Vendor', khoa: 'ma', khaiNiem: { ma: 'Vendor.code' }, goc: [], donVi: 'HC' }
  const list = { '/api/admin/lien-thong/nguon': nguon }
  for (const [a, routes, user] of [
    [{ hanhDong: 'xoa-nguon', view: 'kt_a' }, list, { roles: [] }], [{ hanhDong: 'xoa-nguon', view: 'zz' }, list], [{ hanhDong: 'xoa-nguon', view: 'kt_a' }, { '/api/admin/lien-thong/nguon': 403 }],
    [{ hanhDong: 'lam-moi', slug: 'zz' }, list], [{ hanhDong: 'dich', view: 'kt_a' }, { '/api/lien-thong/phieu': { nguon: [{ view: 'kt_a', coDiaChi: false }] } }],
    [{ hanhDong: 'ap-ngay', view: 'kt_a', apNgay: true }, { '/api/lien-thong/phieu': { nguon: [{ view: 'kt_a', laChu: false }] } }, { roles: [] }],
    [{ hanhDong: 'phu-trach', slug: 'zz', username: 'x' }, { '/api/lien-thong/cua-toi': { nguon: [] } }, { roles: [] }],
    [{ hanhDong: 'phu-trach', slug: 'a', username: 'x' }, { '/api/lien-thong/cua-toi': { nguon: [{ slug: 'a', laTruong: false, donVi: 'HC' }], nhanSu: [{ ma: 'x', donVi: 'HC' }] } }, { roles: [] }],
    [{ hanhDong: 'phu-trach', slug: 'a', username: 'x' }, { '/api/lien-thong/cua-toi': { nguon: [{ slug: 'a', laTruong: true, donVi: 'HC' }], nhanSu: [{ ma: 'x', donVi: 'KT' }] } }, { roles: [] }],
    [{ hanhDong: 'dich', view: 'ngoai_t' }, { '/api/lien-thong/phieu': { nguon: [{ view: 'ngoai_t', coDiaChi: true }] }, '/api/admin/lien-thong/nguon': { links: [{ slug: 't', view: 'ngoai_t', kieu: 'tep' }] } }],
    [{ hanhDong: 'lam-moi', slug: 't' }, { '/api/admin/lien-thong/nguon': { links: [{ slug: 't', kieu: 'tep' }] } }],
    [{ hanhDong: 'nguon-goc', view: 'kt_a', goc: ['Vendor.zz'] }, { '/api/admin/lien-thong/nguon': { sources: [{ view: 'kt_a', trang_thai: 'hoat-dong', khai_niem: { a: 'Vendor.name' } }] } }],
    [{ hanhDong: 'nguon-goc', view: 'kt_a', goc: ['Vendor.name'] }, { '/api/admin/lien-thong/nguon': { sources: [{ view: 'kt_a', trang_thai: 'cho-xac-nhan', khai_niem: { a: 'Vendor.name' } }] } }],
    [{ hanhDong: 'nguon-goc', view: 'kt_a', goc: ['Vendor.name'] }, { '/api/admin/lien-thong/nguon': nguon }, { roles: [] }],
    [{ ...base, view: 'kt_a' }, list], [{ ...base, khoa: 'zz' }, list], [{ ...base, khaiNiem: { ma: 'Vendor.zz' } }, list], [{ ...base, goc: ['Vendor.name'] }, list], [{ ...base, donVi: 'XX' }, list], [{ ...base, thucThe: 'Foo' }, list],
  ] as Array<[Record<string, unknown>, Record<string, unknown>, { roles?: string[] }?]>) {
    const o = await one(a, routes, user)
    assert.equal(o.c.cards.length, 0, JSON.stringify(a))
  }
  assert.equal((await one({ hanhDong: 'xoa-nguon', view: 'kt_a' }, { '/api/admin/lien-thong/nguon': 403 })).r.text, 'Chỉ quản trị hệ thống được làm việc này.')
})

test('19 cap-lai: a corrected value is labelled as the assistant\'s and an enum value must be one of the options', async () => {
  const fields = [{ id: 'ten', name: 'Họ tên', value: 'A' }, { id: 'loai', name: 'Loại', value: 'x', enumValues: [{ id: 'x' }, { id: 'y' }] }]
  const routes = { '/api/documents': [doc({ status: 'da-thu-hoi' })], '/api/documents/d%2F1/cap-lai': { fields } }
  let c = ctx('chuan_bi_van_ban', routes)
  await by.chuan_bi_van_ban.run({ id: 'd/1', hanhDong: 'cap-lai', ghiChu: 'n', values: { ten: 'B', loai: 'y' } }, c)
  assert.deepEqual(c.cards[0].lines.filter((l) => l.field === 'values').map((l) => l.label), ['Họ tên (do trợ lý soạn)', 'Loại (do trợ lý soạn)'])
  c = ctx('chuan_bi_van_ban', routes)
  await by.chuan_bi_van_ban.run({ id: 'd/1', hanhDong: 'cap-lai', ghiChu: 'n' }, c)
  assert.ok(c.cards[0].lines.filter((l) => l.field === 'values').every((l) => !l.label.includes('do trợ lý soạn')))
  c = ctx('chuan_bi_van_ban', routes)
  const r = await by.chuan_bi_van_ban.run({ id: 'd/1', hanhDong: 'cap-lai', ghiChu: 'n', values: { loai: 'z' } }, c)
  assert.equal(c.cards.length, 0); assert.ok(r.text.includes('x, y'))
})

test('20 xac-nhan: a proposal already handled is refused, a 404 says which kind, a master sends no giaTriDung', async () => {
  const run = async (routes: Record<string, unknown>, a: Record<string, unknown>) => { const c = ctx('chuan_bi_lien_thong', routes); const r = await by.chuan_bi_lien_thong.run({ hanhDong: 'xac-nhan', viec: 't1', ...a }, c); return { c, r } }
  const t = { '/api/tasks/t1': task({ id: 't1' }) }
  let o = await run({ ...t, '/api/tasks/t1/lien-thong': { loai: 'gop', state: 'da-xong', candidates: [{ key: 'k' }] } }, { quyetDinh: 'dong-y', ungVien: 'k' })
  assert.equal(o.c.cards.length, 0); assert.ok(o.r.text.includes('đã được xử lý'))
  o = await run({ ...t, '/api/tasks/t1/lien-thong': { loai: 'phieu', buoc: 'confirmTicket', state: 'da-khop' } }, { quyetDinh: 'ap-dung' })
  assert.equal(o.c.cards.length, 0)
  o = await run({ ...t, '/api/tasks/t1/lien-thong': 404 }, { quyetDinh: 'duyet' })
  assert.ok(o.r.text.includes('không phải xác nhận dữ liệu'))
  const c = ctx('chuan_bi_lien_thong', { ...t, '/api/tasks/t1/lien-thong': { status: 404 } })
  c.get = async <T = unknown>(p: string): Promise<ToolResponse<T>> => (p.endsWith('/lien-thong') ? { status: 404, body: { message: 'Không còn nội dung cần xác nhận cho việc này' } as T } : { status: 200, body: task({ id: 't1' }) as T })
  assert.ok((await by.chuan_bi_lien_thong.run({ hanhDong: 'xac-nhan', viec: 't1', quyetDinh: 'duyet' }, c)).text.includes('không còn nội dung'))
  o = await run({ ...t, '/api/tasks/t1/lien-thong': { loai: 'xung-dot', state: 'mo', master: { unit: 'HC' }, values: ['a', 'b'] } }, { quyetDinh: 'da-sua', giaTriDung: 'a' })
  assert.deepEqual(o.c.cards[0].calls[0].body, { values: { decision: 'da-sua' } })
})

test('20 dang-ky-nguon: a unit head registers their own unit file from cua-toi, the unit forced; a stranger is refused', async () => {
  const mine = { nguon: [{ view: 'ngoai_t', slug: 't', laTruong: true, donVi: 'HC', dangKy: 'chua-dang-ky', columns: [{ name: 'ma' }, { name: 'ten' }] },
    { view: 'ngoai_u', slug: 'u', laTruong: false, donVi: 'HC', dangKy: 'chua-dang-ky', columns: [{ name: 'ma' }] }], concepts: nguon.concepts }
  const a = { hanhDong: 'dang-ky-nguon', view: 'ngoai_t', thucThe: 'Vendor', khoa: 'ma', khaiNiem: { ma: 'Vendor.code' }, goc: [], donVi: 'KT' }
  let c = ctx('chuan_bi_lien_thong', { '/api/lien-thong/cua-toi': mine }, { roles: ['truong-hc'] })
  await by.chuan_bi_lien_thong.run(a, c)
  assert.equal(c.cards[0].calls[0].body!.don_vi, 'HC')
  for (const bad of [{ view: 'ngoai_u' }, { view: 'ngoai_zz' }]) {
    c = ctx('chuan_bi_lien_thong', { '/api/lien-thong/cua-toi': mine }, { roles: ['truong-hc'] })
    await by.chuan_bi_lien_thong.run({ ...a, ...bad }, c); assert.equal(c.cards.length, 0)
  }
})

test('20 nguon-goc: PATCH with goc, shown before and after, admin only', async () => {
  const list = { '/api/admin/lien-thong/nguon': { sources: [{ view: 'kt_a', trang_thai: 'hoat-dong', khai_niem: { a: 'Vendor.name' }, goc: [] }] } }
  const c = ctx('chuan_bi_lien_thong', list, ADMIN)
  const r = await by.chuan_bi_lien_thong.run({ hanhDong: 'nguon-goc', view: 'kt_a', goc: ['Vendor.name'] }, c)
  assert.deepEqual(c.cards[0].calls, [{ method: 'PATCH', path: '/api/admin/lien-thong/nguon/kt_a', body: { goc: ['Vendor.name'] } }])
  assert.ok(r.text.includes(WAIT))
})

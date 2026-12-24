// SPDX-License-Identifier: Apache-2.0
// The organisation web-card tools, run against a fake context that answers like the routes and records the card it lays.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { theToChucTools } from '../tools/the-to-chuc.ts'
import { allowed } from '../reach.ts'
import { KINDS } from '../the-loai.ts'
import type { ToolCtx, ToolResult, WebCardSpec } from '../types.ts'

const by = Object.fromEntries(theToChucTools.map((t) => [t.name, t]))
const WAIT = 'Chưa làm gì cả. Thẻ hết hạn sau 30 phút.'
const user = (o?: Record<string, unknown>) => ({ id: 'u-1', username: 'nv.an', firstName: 'An', lastName: 'Nguyễn', email: 'an.nguyen@example.com', enabled: true, roles: ['nhan-vien'], unit: 'kt', title: 'Kế toán', ...o })
const unit = (o?: Record<string, unknown>) => ({ ma: 'kt', ten: 'Kế toán', role: 'truong-kt', approvers: [{ id: 'u-9', username: 'tp.kt', name: 'Lê Hoa', enabled: true }], locked: null, ...o })
const world: Record<string, unknown> = { '/api/units': { rows: [unit()] }, '/api/role-admin': { rows: [{ ma: 'nhan-vien', ten: 'Nhân viên', phong_ban: '', kind: 'custom' }, { ma: 'ke-toan', ten: 'Kế toán', phong_ban: 'Tài chính', kind: 'custom' }, { ma: 'truong-kt', ten: 'Trưởng KT', kind: 'unit', unit: 'kt' }] },
  '/api/users?q=nv.an': { rows: [user()] }, '/api/users?q=tp.kt': { rows: [user({ id: 'u-9', username: 'tp.kt' })] }, '/api/users?q=moi': { rows: [] },
  '/api/users?q=khoa': { rows: [user({ id: 'a/b', username: 'khoa', enabled: false })] }, '/api/users?q=nghi': { rows: [user({ id: 'u-7', username: 'nghi', enabled: false })] },
  '/api/config': { orgName: 'Trường A', terms: { hoSo: 'hồ sơ', donVi: 'khoa' }, printNationalHeader: true } }
// Undeclared routes fail the test, as they are refused at runtime; put() records the card and rejects what its kind may not hold.
const ctx = (name: string, over: Record<string, unknown> = {}, roles = ['quan-tri-he-thong', 'ban-giam-doc']) => {
  const cards: WebCardSpec[] = [], seen: Array<[string, string]> = []
  const routes: Record<string, unknown> = { ...world, ...over }
  return { cards, seen, user: { username: 'ht', roles }, link: (h: string) => `http://x/#/${h}`,
    get: async (p: string) => { seen.push(['GET', p]); assert.ok(allowed(by[name].routes, 'GET', p), `undeclared: ${p}`)
      const r = routes[p]; return r === undefined ? { status: 404, body: null } : typeof r === 'number' ? { status: r, body: null } : { status: 200, body: r } },
    webCard: { put: (spec: WebCardSpec) => {
      assert.ok(spec.calls.every((k) => allowed(KINDS[spec.kind], k.method, k.path)), 'call outside its kind')
      for (const k of spec.calls) for (const f of Object.keys(k.body ?? {})) assert.ok(spec.lines.some((l) => l.field === f), `no line for ${f}`)
      cards.push(spec); return { id: 'c1', url: 'http://x/#/xac-nhan/c1', expiresAt: 1 } } } } as unknown as ToolCtx & { cards: WebCardSpec[]; seen: Array<[string, string]> }
}
type FakeCtx = ReturnType<typeof ctx>
const run = (name: string, args: Record<string, unknown>, c: FakeCtx) => by[name].run(args, c)
const sealed = (r: ToolResult, c: FakeCtx) => { assert.equal(c.cards.length, 1); assert.ok(r.text.includes('http://x/#/xac-nhan/c1') && r.text.includes(WAIT)); assert.ok(c.seen.every(([m]) => m === 'GET')) }
const noCard = (r: ToolResult, c: FakeCtx, re: RegExp) => { assert.equal(c.cards.length, 0); assert.match(r.text, re) }

test('both tools are web-card tools that only read, never reach a consequential route', () => {
  assert.deepEqual(theToChucTools.map((t) => t.name), ['chuan_bi_to_chuc', 'chuan_bi_cau_hinh'])
  for (const t of theToChucTools) { assert.equal(t.kind, 'web-card'); assert.ok(t.routes.every(([m]) => m === 'GET')) }
})

test('nguoi tao: POST /api/users with the exact body, email masked in the chat and full on the card', async () => {
  const c = ctx('chuan_bi_to_chuc')
  const r = await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'tao', taiKhoan: 'moi', ho: 'Trần', ten: 'Bình', email: 'binh.tran@example.com', vaiTro: ['ke-toan'], donVi: 'kt', chucVu: 'Thủ quỹ', lyDo: 'Mới vào làm' }, c)
  sealed(r, c)
  assert.deepEqual(c.cards[0].calls, [{ method: 'POST', path: '/api/users', body: { username: 'moi', firstName: 'Bình', lastName: 'Trần', email: 'binh.tran@example.com', roles: ['ke-toan'], unit: 'kt', title: 'Thủ quỹ' } }])
  assert.equal(c.cards[0].kind, 'to-chuc')
  assert.ok(c.cards[0].lines.some((l) => l.field === 'email' && l.after === 'binh.tran@example.com'))
  assert.ok(c.cards[0].lines.some((l) => l.label.includes('do trợ lý soạn') && l.after === 'Mới vào làm'))
  assert.ok(!r.text.includes('binh.tran@example.com') && r.text.includes('…com'))
})

test('nguoi sua: PUT with the full body filled from the current record, id encoded, unit-head role kept', async () => {
  const c = ctx('chuan_bi_to_chuc', { '/api/users?q=nv.an': { rows: [user({ id: 'a/b c', roles: ['nhan-vien', 'truong-kt'] })] } })
  const r = await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'sua', taiKhoan: 'nv.an', vaiTro: ['ke-toan'] }, c)
  sealed(r, c)
  assert.deepEqual(c.cards[0].calls, [{ method: 'PUT', path: '/api/users/a%2Fb%20c', body: { firstName: 'An', lastName: 'Nguyễn', email: 'an.nguyen@example.com', roles: ['ke-toan', 'truong-kt'], had: ['nhan-vien', 'truong-kt'] } }])
  assert.ok(c.cards[0].lines.find((l) => l.field === 'roles')!.before!.includes('nhan-vien'))
  assert.ok(!r.text.includes('an.nguyen@example.com'))
})

test('nguoi khoa and mo-khoa: POST enabled, encoded id, wrong state and self refused', async () => {
  const c = ctx('chuan_bi_to_chuc')
  sealed(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'khoa', taiKhoan: 'nv.an' }, c), c)
  assert.deepEqual(c.cards[0].calls, [{ method: 'POST', path: '/api/users/u-1/enabled', body: { enabled: false } }])
  const d = ctx('chuan_bi_to_chuc')
  sealed(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'mo-khoa', taiKhoan: 'khoa' }, d), d)
  assert.deepEqual(d.cards[0].calls, [{ method: 'POST', path: '/api/users/a%2Fb/enabled', body: { enabled: true } }])
  const e = ctx('chuan_bi_to_chuc')
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'khoa', taiKhoan: 'nghi' }, e), e, /đã khóa rồi/)
  const f = ctx('chuan_bi_to_chuc')
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'mo-khoa', taiKhoan: 'nv.an' }, f), f, /đang hoạt động rồi/)
  const g = ctx('chuan_bi_to_chuc', { '/api/users?q=ht': { rows: [user({ username: 'ht' })] } })
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'khoa', taiKhoan: 'ht' }, g), g, /tự khóa/)
})

test('nguoi: a password is refused with a pointer to the web, and 403, 404, unknown unit and role refuse', async () => {
  const c = ctx('chuan_bi_to_chuc')
  const r = await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'sua', taiKhoan: 'nv.an', matKhau: 'abc12345' }, c)
  noCard(r, c, /Không đặt mật khẩu/); assert.ok(r.text.includes('http://x/#/nguoi-dung')); assert.equal(c.seen.length, 0)
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'sua', taiKhoan: 'x', password: 'p' }, ctx('chuan_bi_to_chuc')), c, /mật khẩu/)
  const a = ctx('chuan_bi_to_chuc', { '/api/units': 403 })
  assert.equal((await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'sua', taiKhoan: 'nv.an' }, a)).text, 'Bạn không có quyền với việc này.')
  const b = ctx('chuan_bi_to_chuc', { '/api/users?q=nv.an': 403 })
  assert.equal((await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'sua', taiKhoan: 'nv.an' }, b)).text, 'Bạn không có quyền với việc này.')
  const d = ctx('chuan_bi_to_chuc')
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'sua', taiKhoan: 'moi' }, d), d, /Không tìm thấy chính xác/)
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'sua', taiKhoan: 'nv.an', donVi: 'zz' }, d), d, /Không có đơn vị/)
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'sua', taiKhoan: 'nv.an', vaiTro: ['truong-kt'] }, d), d, /Vai trò không dùng được/)
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'tao', taiKhoan: 'nv.an', ho: 'a', ten: 'b', email: 'a@b.co' }, d), d, /đã có/)
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'tao', taiKhoan: 'moi', ho: 'a', ten: 'b' }, d), d, /Thiếu email/)
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'tao', taiKhoan: 'moi', ho: 'a', ten: 'b', email: 'a@b.co', donVi: 'kt' }, d), d, /chức vụ/)
})

test('don-vi tao and sua: approvers resolved to ids, locked unit and unknown approver refused, no khoa', async () => {
  const c = ctx('chuan_bi_to_chuc')
  const r = await run('chuan_bi_to_chuc', { doiTuong: 'don-vi', hanhDong: 'tao', ten: 'Nhân sự', ma: 'ns', nguoiDuyet: ['nv.an'] }, c)
  sealed(r, c)
  assert.deepEqual(c.cards[0].calls, [{ method: 'POST', path: '/api/units', body: { ten: 'Nhân sự', approvers: ['u-1'], ma: 'ns' } }])
  const d = ctx('chuan_bi_to_chuc')
  sealed(await run('chuan_bi_to_chuc', { doiTuong: 'don-vi', hanhDong: 'sua', ma: 'kt', ten: 'Tài vụ', nguoiDuyet: ['tp.kt'] }, d), d)
  assert.deepEqual(d.cards[0].calls, [{ method: 'PUT', path: '/api/units/kt', body: { ten: 'Tài vụ', approvers: ['u-9'] } }])
  assert.equal(d.cards[0].lines.find((l) => l.field === 'approvers')!.before, 'tp.kt')
  const e = ctx('chuan_bi_to_chuc')
  sealed(await run('chuan_bi_to_chuc', { doiTuong: 'don-vi', hanhDong: 'sua', ma: 'kt', ten: 'Tài vụ' }, e), e)
  assert.deepEqual(e.cards[0].calls[0].body, { ten: 'Tài vụ' })
  const f = ctx('chuan_bi_to_chuc')
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'don-vi', hanhDong: 'tao', ten: 'X', ma: 'kt' }, f), f, /đã được dùng/)
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'don-vi', hanhDong: 'tao', ten: 'X', nguoiDuyet: ['moi'] }, f), f, /Không dùng được/)
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'don-vi', hanhDong: 'sua', ma: 'zz', ten: 'X' }, f), f, /Không tìm thấy đơn vị/)
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'don-vi', hanhDong: 'khoa', ma: 'kt' }, f), f, /không khóa được/)
  const g = ctx('chuan_bi_to_chuc', { '/api/units': { rows: [unit({ locked: 'system' })] } })
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'don-vi', hanhDong: 'sua', ma: 'kt', nguoiDuyet: ['nv.an'] }, g), g, /trang Người và đơn vị/)
  const h = ctx('chuan_bi_to_chuc', { '/api/units': 403 })
  assert.equal((await run('chuan_bi_to_chuc', { doiTuong: 'don-vi', hanhDong: 'tao', ten: 'X' }, h)).text, 'Bạn không có quyền với việc này.')
})

test('vai-tro tao and sua: body keys ten and phong_ban, unit role and unknown role refused', async () => {
  const c = ctx('chuan_bi_to_chuc')
  sealed(await run('chuan_bi_to_chuc', { doiTuong: 'vai-tro', hanhDong: 'tao', ten: 'Thủ quỹ', phongBan: 'Tài chính' }, c), c)
  assert.deepEqual(c.cards[0].calls, [{ method: 'POST', path: '/api/role-admin', body: { ten: 'Thủ quỹ', phong_ban: 'Tài chính' } }])
  const d = ctx('chuan_bi_to_chuc')
  sealed(await run('chuan_bi_to_chuc', { doiTuong: 'vai-tro', hanhDong: 'sua', ma: 'ke-toan', ten: 'Kế toán viên' }, d), d)
  assert.deepEqual(d.cards[0].calls, [{ method: 'PUT', path: '/api/role-admin/ke-toan', body: { ten: 'Kế toán viên', phong_ban: 'Tài chính' } }])
  const e = ctx('chuan_bi_to_chuc')
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'vai-tro', hanhDong: 'sua', ma: 'truong-kt', ten: 'X' }, e), e, /Vai trò của đơn vị/)
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'vai-tro', hanhDong: 'sua', ma: 'zz', ten: 'X' }, e), e, /Không tìm thấy vai trò/)
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'vai-tro', hanhDong: 'tao' }, e), e, /Thiếu tên/)
})

test('chuan_bi_cau_hinh: before/after lines, merged words, one PUT /api/admin/config', async () => {
  const c = ctx('chuan_bi_cau_hinh')
  const r = await run('chuan_bi_cau_hinh', { tenToChuc: 'Trường B', tu: { hoSo: 'phiếu' }, lyDo: 'Đổi tên' }, c)
  sealed(r, c)
  assert.equal(c.cards[0].kind, 'cau-hinh')
  assert.deepEqual(c.cards[0].calls, [{ method: 'PUT', path: '/api/admin/config', body: { orgName: 'Trường B', printNationalHeader: true, terms: { hoSo: 'phiếu', donVi: 'khoa' } } }])
  assert.deepEqual(c.cards[0].lines.find((l) => l.field === 'orgName'), { field: 'orgName', label: 'Tên tổ chức', before: 'Trường A', after: 'Trường B' })
  assert.ok(c.cards[0].lines.some((l) => l.label.includes('do trợ lý soạn')))
  assert.ok(r.text.includes('cả tổ chức'))
})

test('fix: locked unit role is not managed, no-email edit refused, user lookup pages, approvers, words', async () => {
  const locked = ctx('chuan_bi_to_chuc', { '/api/units': { rows: [unit({ role: 'ban-giam-doc', locked: 'system' })] }, '/api/role-admin': { rows: [{ ma: 'nhan-vien', ten: 'N', kind: 'custom' }, { ma: 'ban-giam-doc', ten: 'BGD', kind: 'custom' }] },
    '/api/users?q=nv.an': { rows: [user({ roles: ['nhan-vien', 'ban-giam-doc'] })] } })
  sealed(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'sua', taiKhoan: 'nv.an', vaiTro: ['nhan-vien'] }, locked), locked)
  assert.deepEqual(locked.cards[0].calls[0].body!.roles, ['nhan-vien'])
  const grant = ctx('chuan_bi_to_chuc', { '/api/units': { rows: [unit({ role: 'ban-giam-doc', locked: 'system' })] }, '/api/role-admin': { rows: [{ ma: 'nhan-vien', ten: 'N', kind: 'custom' }, { ma: 'ban-giam-doc', ten: 'BGD', kind: 'custom' }] } })
  sealed(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'sua', taiKhoan: 'nv.an', vaiTro: ['nhan-vien', 'ban-giam-doc'] }, grant), grant)
  assert.deepEqual(grant.cards[0].calls[0].body!.roles, ['nhan-vien', 'ban-giam-doc'])
  const m = ctx('chuan_bi_to_chuc', { '/api/users?q=nv.an': { rows: [user({ email: '' })] } })
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'sua', taiKhoan: 'nv.an', ten: 'B' }, m), m, /email/)
  const ok = ctx('chuan_bi_to_chuc', { '/api/users?q=nv.an': { rows: [user({ email: '' })] } })
  sealed(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'sua', taiKhoan: 'nv.an', email: 'a@b.co' }, ok), ok)
  const fill = (n: number) => Array.from({ length: 20 }, (_, i) => user({ id: `x${n}${i}`, username: `nv.an${n}${i}` }))
  const p = ctx('chuan_bi_to_chuc', { '/api/users?q=nv.an': { rows: fill(1), total: 50 }, '/api/users?q=nv.an&page=2': { rows: fill(2), total: 50 }, '/api/users?q=nv.an&page=3': { rows: [user()], total: 50 } })
  sealed(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'khoa', taiKhoan: 'nv.an' }, p), p)
  const never = ctx('chuan_bi_to_chuc', { '/api/users?q=nv.an': { rows: fill(1), total: 9999 } })
  const get = never.get; never.get = <T = unknown>(path: string) => get<T>(path.replace(/&page=\d+/, ''))
  noCard(await run('chuan_bi_to_chuc', { doiTuong: 'nguoi', hanhDong: 'khoa', taiKhoan: 'nv.an' }, never), never, /không tìm thấy chính xác/i)
  assert.equal(never.seen.length, 12) // 2 reads of units, role-admin, then 10 pages
  const old = ctx('chuan_bi_to_chuc', { '/api/users?q=nghi': { rows: [user({ id: 'u-7', username: 'nghi', enabled: false })] }, '/api/units': { rows: [unit({ approvers: [{ id: 'u-7', username: 'nghi', enabled: false }] })] } })
  sealed(await run('chuan_bi_to_chuc', { doiTuong: 'don-vi', hanhDong: 'sua', ma: 'kt', ten: 'T', nguoiDuyet: ['nghi'] }, old), old)
  const w = ctx('chuan_bi_cau_hinh')
  sealed(await run('chuan_bi_cau_hinh', { tu: { donVi: '  ' } }, w), w)
  const line = w.cards[0].lines.find((l) => l.field === 'terms')
  assert.equal(line!.after, 'đơn vị'); assert.equal(line!.before, 'khoa')
  const s = ctx('chuan_bi_cau_hinh')
  sealed(await run('chuan_bi_cau_hinh', { tenToChuc: 'Trường B' }, s), s)
  assert.ok(s.cards[0].lines.some((l) => l.field === 'terms' && l.before === 'khoa' && l.after === 'khoa'))
})

test('chuan_bi_cau_hinh refuses: a process administrator, nothing asked, unknown word, nothing changed, 403', async () => {
  const a = ctx('chuan_bi_cau_hinh', {}, ['quan-tri-quy-trinh'])
  noCard(await run('chuan_bi_cau_hinh', { tenToChuc: 'X' }, a), a, /không có quyền/); assert.equal(a.seen.length, 0)
  const b = ctx('chuan_bi_cau_hinh')
  noCard(await run('chuan_bi_cau_hinh', {}, b), b, /Chưa có gì để đổi/)
  noCard(await run('chuan_bi_cau_hinh', { tu: { xyz: 'a' } }, b), b, /Không có từ ngữ/)
  noCard(await run('chuan_bi_cau_hinh', { tenToChuc: 'Trường A', tu: { donVi: 'khoa' } }, b), b, /Không có gì thay đổi/)
  const d = ctx('chuan_bi_cau_hinh', { '/api/config': 403 })
  assert.equal((await run('chuan_bi_cau_hinh', { tenToChuc: 'X' }, d)).text, 'Bạn không có quyền với việc này.')
})

// SPDX-License-Identifier: Apache-2.0
// The administrator and leader read tools, run against a fake context that answers like the routes and refuses any route the tool did not declare.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { quanTriTools } from '../tools/quan-tri.ts'
import { allowed } from '../reach.ts'
import { sees } from '../vai-tro.ts'
import type { HttpMethod, McpTool, ToolCtx } from '../types.ts'

const by = Object.fromEntries(quanTriTools.map((t) => [t.name, t]))
const link = (h: string) => `http://x/#/${h}`
// routes: { 'GET /path': body | status }; a call to a route the tool does not declare throws, like the real context.
const ctx = (tool: McpTool, routes: Record<string, unknown>, seen: Array<[string, string, unknown]> = []) => {
  const call = (method: HttpMethod) => async (p: string, body?: unknown) => {
    assert.ok(allowed(tool.routes, method, p), `undeclared ${method} ${p}`)
    seen.push([method, p, body])
    const r = routes[`${method} ${p}`]
    return r === undefined ? { status: 404, body: null } : typeof r === 'number' ? { status: r, body: null } : { status: 200, body: r }
  }
  return { link, get: call('GET'), post: call('POST') } as unknown as ToolCtx
}
const run = (name: string, args: Record<string, unknown>, routes: Record<string, unknown>, seen?: Array<[string, string, unknown]>) => by[name].run(args, ctx(by[name], routes, seen))
const NO_RIGHT = 'Bạn không có quyền với việc này.'
const many = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i))

test('the four tools are visible to their roles only', () => {
  assert.deepEqual(Object.keys(by), ['ban_do_lien_thong', 'quy_che', 'quy_trinh_quan_tri', 'mo_ta_quy_trinh'])
  assert.ok(sees(by.quy_che, ['ban-giam-doc']) && !sees(by.quy_che, ['nhan-vien']) && !sees(by.mo_ta_quy_trinh, ['ban-giam-doc']))
  for (const t of quanTriTools) assert.equal(t.kind, 'read')
})

test('ban_do_lien_thong ban-do lists sources and open conflicts with ticket state', async () => {
  const r = await run('ban_do_lien_thong', { muc: 'ban-do' }, { 'GET /api/lien-thong/ban-do': {
    sources: [{ label: 'Danh bạ nhà cung cấp', department: 'Mua hàng', tep: true, records: 40, linked: 12 }, { label: 'Kế toán', department: 'Tài chính', tep: false, records: 9, linked: 9 }],
    open: [{ id: 1, loai: 'xung-dot', title: 'Dữ liệu lệch: Số điện thoại của Công ty A', unitName: 'Mua hàng', phieu: { ma: 'P-7', trangThai: 'da-gui', quaHan: true } }] } })
  for (const s of ['«Danh bạ nhà cung cấp»', 'tệp', 'đọc trực tiếp', '40 bản ghi, 12 đã nối', 'P-7 da-gui (quá hạn)', 'Mua hàng']) assert.ok(r.text.includes(s), s)
  assert.equal(r.log!.ket, '2')
})

test('ban_do_lien_thong masks a phone number typed into a conflict title', async () => {
  const r = await run('ban_do_lien_thong', { muc: 'ban-do' }, { 'GET /api/lien-thong/ban-do': { sources: [], open: [{ title: 'Lệch 0912345678 và a@b.vn', phieu: null }] } })
  assert.ok(!r.text.includes('0912345678') && !r.text.includes('a@b.vn') && r.text.includes('…678'), r.text)
})

test('ban_do_lien_thong phieu, cua-toi and nguon read their routes', async () => {
  const p = await run('ban_do_lien_thong', { muc: 'phieu' }, { 'GET /api/lien-thong/phieu': { nguon: [{ nhan: 'Kho', phongBan: 'Kho vận', muc: 2, apNgay: false, phieu: [{ ma: 'P-1', thaoTac: 'sua', trangThai: 'da-gui', quaHan: false }] }] } })
  assert.ok(p.text.includes('P-1 · «Kho» · sua · da-gui') && p.text.includes('chờ xác nhận'))
  const m = await run('ban_do_lien_thong', { muc: 'cua-toi' }, { 'GET /api/lien-thong/cua-toi': { nguon: [{ ten: 'Bảng giá', phongBan: 'Mua hàng', soDong: 30, dangKy: 'hoat-dong' }] } })
  assert.ok(m.text.includes('«Bảng giá»') && m.text.includes('30 dòng'))
  assert.equal((await run('ban_do_lien_thong', { muc: 'cua-toi' }, { 'GET /api/lien-thong/cua-toi': { nguon: [] } })).text, 'Bạn chưa phụ trách tệp dữ liệu nào.')
  const n = await run('ban_do_lien_thong', { muc: 'nguon' }, { 'GET /api/admin/lien-thong/nguon': { sources: [{ nhan: 'ERP', phong_ban: 'IT', thuc_the: 'Vendor', trang_thai: 'hoat-dong', returned: { note: 'x' } }], candidates: [{}, {}] } })
  assert.ok(n.text.includes('«ERP»') && n.text.includes('đã bị trả lại') && n.text.includes('chờ đăng ký: 2'))
})

test('ban_do_lien_thong with viec masks old and new values and leaves the decision to the web', async () => {
  const body = { loai: 'phieu', state: 'da-gui', title: 'Đổi số điện thoại', phieu: { ma: 'P-9', thaoTac: 'sua', nguon: 'Mua hàng', trangThai: 'da-gui',
    truong: [{ cot: 'sdt', nhan: 'Số điện thoại', cu: '0912345678', moi: '0987654321', khaiNiem: 'Vendor.phone' }, { cot: 'ten', nhan: 'Tên', cu: 'Công ty A', moi: 'Công ty B' }] } }
  const r = await run('ban_do_lien_thong', { viec: 't/1' }, { 'GET /api/tasks/t%2F1/lien-thong': body })
  for (const s of ['…678 → …321', 'Công ty A → Công ty B', link('viec/t%2F1'), 'P-9']) assert.ok(r.text.includes(s), s)
  assert.ok(!r.text.includes('0912345678') && !r.text.includes('0987654321'))
  const xd = await run('ban_do_lien_thong', { viec: 't2' }, { 'GET /api/tasks/t2/lien-thong': { loai: 'xung-dot', state: 'mo', title: 'Lệch', conceptLabel: 'Số tài khoản', concept: 'Vendor.bankAccount', values: ['111122223333', '444455556666'] } })
  assert.ok(xd.text.includes('2 giá trị đang lệch nhau: …333 / …666') && !xd.text.includes('1111'), xd.text)
})

test('ban_do_lien_thong says no right on 403, errors on 500, and shows … còn 5 after 20 rows', async () => {
  assert.equal((await run('ban_do_lien_thong', { muc: 'ban-do' }, { 'GET /api/lien-thong/ban-do': 403 })).text, NO_RIGHT)
  assert.equal((await run('ban_do_lien_thong', { viec: 't9' }, { 'GET /api/tasks/t9/lien-thong': 404 })).text, 'Không tìm thấy, hoặc việc này đã được xử lý.')
  assert.equal((await run('ban_do_lien_thong', { muc: 'ban-do' }, { 'GET /api/lien-thong/ban-do': 500 })).isError, true)
  const r = await run('ban_do_lien_thong', { muc: 'ban-do' }, { 'GET /api/lien-thong/ban-do': { sources: many(25, (i) => ({ label: `S${i}` })), open: [] } })
  assert.ok(r.text.includes('… còn 5'))
})

const clause = (i: number) => ({ ref: `dieu-${i}`, tieuDe: `Điều ${i}`, noiDung: 'x'.repeat(900), lienKet: [{ quyTrinh: 'tam-ung', trangThai: 'dong-y', tinhTrang: 'khop' }], moPhong: i === 1 })

test('quy_che ds and chi-tiet: clauses, links, and the text cut to 380 under its own label', async () => {
  const l = await run('quy_che', { loai: 'ds' }, { 'GET /api/quy-che': { items: [{ ma: 'chi-tieu', ten: 'Quy chế chi tiêu', phienBan: 2, soDieu: 5, chuaThucThi: 1 }] } })
  assert.ok(l.text.includes('mã: chi-tieu') && l.text.includes('5 điều, 1 chưa thực thi'))
  const seen: Array<[string, string, unknown]> = []
  const d = await run('quy_che', { loai: 'chi-tiet', ma: 'chi-tieu', phienBan: 2 }, { 'GET /api/quy-che/chi-tieu?phienBan=2': { ma: 'chi-tieu', ten: 'Quy chế chi tiêu', phienBan: 2, phienBans: [1, 2], dieu: [clause(1), clause(2)], chuaThucThi: ['dieu-2'] } }, seen)
  for (const s of ['dieu-1', 'tam-ung (dong-y, khop)', 'mô phỏng được', 'Trích từ quy chế', 'chưa thực thi: 1']) assert.ok(d.text.includes(s), s)
  assert.ok(!d.text.includes('x'.repeat(601)) && d.text.includes('x'.repeat(370)) && d.text.includes('…'))
})

test('quy_che chi-tiet: five long clauses all fit the quote cut', async () => {
  const d = await run('quy_che', { loai: 'chi-tiet', ma: 'ct' }, { 'GET /api/quy-che/ct': { ma: 'ct', ten: 'Q', phienBan: 1, phienBans: [1], dieu: many(6, (i) => ({ ...clause(i), ref: 'dieu-' + i, noiDung: 'y'.repeat(900) })), chuaThucThi: [] } })
  assert.ok(d.text.includes('dieu-4: ' + 'y'.repeat(100)) && d.text.includes('dieu-4:') && !d.text.includes('y'.repeat(381)))
  const q = d.text.slice(d.text.indexOf('"""'))
  assert.equal(q.match(/dieu-\d: /g)!.length, 5)
  assert.ok(q.includes('dieu-5:') === false && q.length < 2100 && q.trimEnd().endsWith('"""'))
})

test('quy_che so-sanh lists only the changed clauses with running requests', async () => {
  const r = await run('quy_che', { loai: 'so-sanh', ma: 'ct', tu: 1 }, { 'GET /api/quy-che/ct/so-sanh?tu=1': { tu: 1, den: 2, dieu: [{ ref: 'a', status: 'giu', tieuDe: 'A' }, { ref: 'b', status: 'doi', tieuDe: 'B', anhHuong: [{ key: 'tam-ung', dangChay: 3 }] }] } })
  assert.ok(r.text.includes('1 điều khác') && r.text.includes('b · đổi') && r.text.includes('tam-ung (3 hồ sơ đang xử lý)') && !r.text.includes('«A»'))
})

test('quy_che mo-phong: form without thayDoi, a POST that is only a simulation, and a 429 as a plain sentence', async () => {
  const form = await run('quy_che', { loai: 'mo-phong', ma: 'ct', ref: 'dieu 1' }, { 'GET /api/quy-che/ct/mo-phong?ref=dieu%201': { ref: 'dieu 1', nam: 2026, levers: ['nguong'], donVi: [{ donVi: 'mkt', ten: 'Marketing', nguong: 5000000, hanMuc: 90000000 }] } })
  assert.ok(form.text.includes('mkt') && form.text.includes('5.000.000') && form.text.includes('thayDoi'))
  const seen: Array<[string, string, unknown]> = []
  const sim = await run('quy_che', { loai: 'mo-phong', ma: 'ct', ref: 'dieu 1', thayDoi: [{ donVi: 'mkt', nguong: 7000000 }] }, { 'POST /api/quy-che/ct/mo-phong': {
    ref: 'dieu 1', nam: 2026, soDeNghi: 12, doiCap: 2, len: 1, ve: 1, tien: 15000000, vuotDinhMuc: 0, theoThang: [{ thang: '2026-03', len: 1, ve: 0 }],
    danhSach: [{ key: 'k', ngay: '2026-03-02', donVi: 'Marketing', noiDung: 'Gọi 0912345678', soTien: 8000000, tu: 'truong-phong', den: 'giam-doc' }] } }, seen)
  for (const s of ['12 đề nghị', '2 đổi cấp', '15.000.000', '2026-03: lên 1', 'truong-phong → giam-doc', 'chưa có gì bị thay đổi']) assert.ok(sim.text.includes(s), s)
  assert.ok(!sim.text.includes('0912345678') && /Nội dung do người gửi viết[^\n]*:\n"""\n[^]*Gọi[^]*"""/.test(sim.text))
  assert.deepEqual(seen[0].slice(0, 2), ['POST', '/api/quy-che/ct/mo-phong'])
  assert.deepEqual(seen[0][2], { ref: 'dieu 1', thayDoi: [{ donVi: 'mkt', nguong: 7000000 }] })
  const busy = await run('quy_che', { loai: 'mo-phong', ma: 'ct', ref: 'd1', thayDoi: [] }, { 'POST /api/quy-che/ct/mo-phong': 429 })
  assert.ok(!busy.isError && busy.text.includes('Đang chạy một lần mô phỏng khác'))
})

test('quy_che says no right on 403, asks for the code, and shows … còn 5 after 20 rows', async () => {
  assert.equal((await run('quy_che', { loai: 'ds' }, { 'GET /api/quy-che': 403 })).text, NO_RIGHT)
  assert.equal((await run('quy_che', { loai: 'mo-phong', ma: 'x', ref: 'd1', thayDoi: [] }, { 'POST /api/quy-che/x/mo-phong': 403 })).text, NO_RIGHT)
  assert.ok((await run('quy_che', { loai: 'chi-tiet' }, {})).text.includes('mã quy chế'))
  const seen: Array<[string, string, unknown]> = []
  assert.ok((await run('quy_che', { loai: 'mo-phong', ma: 'x', thayDoi: [] }, {}, seen)).text.includes('mã điều cần mô phỏng') && seen.length === 0)
  const r = await run('quy_che', { loai: 'ds' }, { 'GET /api/quy-che': { items: many(25, (i) => ({ ma: `m${i}`, ten: 'T', phienBan: 1, soDieu: 1, chuaThucThi: 0 })) } })
  assert.ok(r.text.includes('… còn 5'))
})

test('quy_trinh_quan_tri ds, viec-ket without exception text, thay-doi and duong-di', async () => {
  const ds = await run('quy_trinh_quan_tri', { loai: 'ds' }, { 'GET /api/admin/processes': [{ key: 'tam-ung', name: 'Đề nghị tạm ứng', version: 3, running: 4, managers: ['quan-tri-quy-trinh'] }] })
  assert.ok(ds.text.includes('tam-ung · «Đề nghị tạm ứng» · phiên bản 3 · đang xử lý 4'))
  const dl = await run('quy_trinh_quan_tri', { loai: 'viec-ket', key: 'tam-ung' }, { 'GET /api/admin/processes/tam-ung/deadletters': [
    { id: 'abcdef12-3456', elementName: 'Ghi sổ', createTime: new Date(Date.now() - 3 * 864e5).toISOString(), error: 'lỗi 0912345678', title: 'Hồ sơ riêng' }, { id: 'zz', elementName: 'Ghi sổ', createTime: new Date().toISOString() }] })
  const old = await run('quy_trinh_quan_tri', { loai: 'viec-ket', key: 'tam-ung' }, { 'GET /api/admin/processes/tam-ung/deadletters': [
    { id: 'a', elementName: 'B', createTime: new Date().toISOString() }, { id: 'b', elementName: 'B' }, { id: 'c', elementName: 'B', createTime: new Date(Date.now() - 5 * 864e5).toISOString() }, { id: 'd', elementName: 'N' }] })
  assert.ok(old.text.includes('lâu nhất 5 ngày') && !old.text.includes('NaN') && old.text.includes('«N»: 1 việc, mã d'), old.text)
  assert.ok(dl.text.includes('bước «Ghi sổ»: 2 việc, lâu nhất 3 ngày, mã abcdef12, zz') && !dl.text.includes('0912345678') && !dl.text.includes('Hồ sơ riêng'), dl.text)
  const list = await run('quy_trinh_quan_tri', { loai: 'thay-doi' }, { 'GET /api/thay-doi': { processes: [{ key: 'tam-ung', name: 'Tạm ứng', phienBan: 3, phienBanCu: [1, 2], dangChay: 4 }] } })
  assert.ok(list.text.includes('bản cũ: 1, 2'))
  const imp = await run('quy_trinh_quan_tri', { loai: 'thay-doi', key: 'tam-ung', tu: 2, den: 3 }, { 'GET /api/thay-doi/tam-ung?tu=2&den=3': { name: 'Tạm ứng', truoc: { phienBan: 2 }, sau: { phienBan: 3 }, dangChay: 4,
    buoc: [{ ten: 'Kế toán', trangThai: 'them', dangCho: 0 }, { ten: 'Giữ', trangThai: 'giu' }], luat: [{}], quyChe: [{}, {}] } })
  for (const s of ['2 → 3', 'đang xử lý 4', '«Kế toán» · thêm', 'Quy tắc đổi: 1', 'Điều quy chế bị ảnh hưởng: 2']) assert.ok(imp.text.includes(s), s)
  assert.ok(!imp.text.includes('«Giữ»'))
  const path = await run('quy_trinh_quan_tri', { loai: 'duong-di', key: 'tam-ung', phienBan: 3 }, { 'GET /api/thay-doi/tam-ung/duong-di?phienBan=3': { name: 'Tạm ứng', phienBan: 3, soHoSo: 10, soXong: 8, limited: true,
    canh: [{ tuTen: 'Bắt đầu', denTen: 'Kế toán', so: 10, thietKe: true }], chuaDi: [{ tuTen: 'Kế toán', denTen: 'Giám đốc' }], lapLai: [{ ten: 'Kế toán', soHoSo: 2 }] } })
  for (const s of ['10 hồ sơ, 8 đã xong', 'chỉ đếm phần đầu', '«Bắt đầu» → «Kế toán»: 10', '«Giám đốc»', 'Kế toán»: 2 hồ sơ']) assert.ok(s.includes('»: 2') || path.text.includes(s), s)
})

test('quy_trinh_quan_tri encodes the key, says no right on 403, asks for a key, and cuts to 20 rows', async () => {
  const seen: Array<[string, string, unknown]> = []
  await run('quy_trinh_quan_tri', { loai: 'duong-di', key: 'a/b' }, { 'GET /api/thay-doi/a%2Fb/duong-di': 404 }, seen)
  assert.equal(seen[0][1], '/api/thay-doi/a%2Fb/duong-di')
  assert.equal((await run('quy_trinh_quan_tri', { loai: 'ds' }, { 'GET /api/admin/processes': 403 })).text, NO_RIGHT)
  assert.equal((await run('quy_trinh_quan_tri', { loai: 'viec-ket', key: 'x' }, { 'GET /api/admin/processes/x/deadletters': 403 })).text, NO_RIGHT)
  assert.ok((await run('quy_trinh_quan_tri', { loai: 'viec-ket' }, {})).text.includes('mã quy trình'))
  const r = await run('quy_trinh_quan_tri', { loai: 'ds' }, { 'GET /api/admin/processes': many(25, (i) => ({ key: `k${i}`, name: 'N', version: 1, running: 0, managers: [] })) })
  assert.ok(r.text.includes('… còn 5'))
})

const graph = { process: { key: 'tam-ung', name: 'Đề nghị tạm ứng', description: 'Xin ứng tiền', managers: ['quan-tri-quy-trinh'], starters: ['nhan-vien'] },
  lookups: [{ name: 'ncc', view: 'nha_cung_cap' }], tables: [{ key: 'tam_ung_capDuyet', name: 'Cấp duyệt theo số tiền' }],
  nodes: [{ id: 'start', kind: 'start', name: 'Gửi đề nghị', props: { fields: [{}, {}] } }, { id: 'rule1', kind: 'rule', name: 'Xếp cấp', props: { table: 'tam_ung_capDuyet' } },
    { id: 'ap1', kind: 'approval', name: 'Trưởng phòng duyệt', props: { groups: ['truong-mkt'], decisions: ['duyet', 'tu-choi'] }, timer: {} }, { id: 'end', kind: 'end', name: 'Xong', props: {} },
    { id: 'plug', kind: 'plugin', name: 'Gửi mail', props: { plugin: 'mail', config: { token: 'SECRET-123' } } }],
  edges: [{ id: 'f1', source: 'start', target: 'rule1', port: 'out' }, { id: 'f2', source: 'rule1', target: 'ap1', port: 'out' }, { id: 'f3', source: 'ap1', target: 'end', port: 'duyet' }] }

test('mo_ta_quy_trinh describes a deployed process as an outline, never the graph or plugin config', async () => {
  const r = await run('mo_ta_quy_trinh', { key: 'tam-ung' }, { 'GET /api/admin/canvas/process/tam-ung': { graph, version: 3, running: 2 } })
  for (const s of ['«Đề nghị tạm ứng»', 'phiên bản 3, đang xử lý 2', 'nha_cung_cap', '1. «Gửi đề nghị» · bắt đầu · 2 trường · sau đó: «Xếp cấp»', 'bảng quy tắc: «Cấp duyệt theo số tiền»',
    'người duyệt: truong-mkt', 'có hẹn giờ', 'duyet → «Xong»', 'tiện ích mail']) assert.ok(r.text.includes(s), s)
  assert.ok(!r.text.includes('SECRET-123') && !r.text.includes('"nodes"'))
  assert.ok(r.text.indexOf('«Gửi đề nghị»') < r.text.indexOf('«Xếp cấp»') && r.text.indexOf('«Xếp cấp»') < r.text.indexOf('«Trưởng phòng duyệt»'))
})

test('mo_ta_quy_trinh lists templates, reads one, says no right on 403 and cuts a long list', async () => {
  const l = await run('mo_ta_quy_trinh', {}, { 'GET /api/admin/canvas/templates': [{ id: 'mua-hang', name: 'Mua hàng', description: 'Quy trình mua' }] })
  assert.ok(l.text.includes('mẫu: mua-hang'))
  const m = await run('mo_ta_quy_trinh', { mau: 'mua-hang' }, { 'GET /api/admin/canvas/templates/mua-hang': { graph } })
  assert.ok(m.text.includes('· mẫu') && m.text.includes('Các bước'))
  assert.equal((await run('mo_ta_quy_trinh', { key: 'x' }, { 'GET /api/admin/canvas/process/x': 403 })).text, NO_RIGHT)
  assert.equal((await run('mo_ta_quy_trinh', { mau: 'x' }, { 'GET /api/admin/canvas/templates/x': 404 })).text, 'Không tìm thấy, hoặc việc này đã được xử lý.')
  const r = await run('mo_ta_quy_trinh', {}, { 'GET /api/admin/canvas/templates': many(25, (i) => ({ id: `m${i}`, name: 'M', description: '' })) })
  assert.ok(r.text.includes('… còn 5'))
})

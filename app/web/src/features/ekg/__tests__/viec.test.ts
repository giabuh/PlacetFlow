// SPDX-License-Identifier: Apache-2.0
// Differing values and change tickets as one list, in the words of whoever reads it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { PhieuSourceGroup, PhieuView } from '../../../../../server/ekg/types.ts'
import { differing, tail, viecOf, type OpenItem } from '../viec.ts'

const at = '2026-11-03T02:00:00.000Z'
const ticket = (o: Partial<PhieuView>): PhieuView => ({ id: 7, ma: 'PT-000007', view: 'ngoai_ncc', nguon: 'Nhà cung cấp', phongBan: 'Phòng Mua hàng', donVi: 'mh', thaoTac: 'sua', ['kh' + 'oa']: { cot: 'ma', nhan: 'Mã', giaTri: 'NCC-07' },
  truong: [{ cot: 'stk', nhan: 'Số tài khoản', cu: '1903', moi: '1904', khaiNiem: null }], lyDo: { loai: 'ho-so', tieuDe: 'Đổi tài khoản An Phát' }, hoSo: 'p1', trangThai: 'cho-xac-nhan', muc: 'tep',
  taoLuc: at, doiLuc: at, khopLuc: null, khopBan: null, loiNhan: null, guiLoi: null, quaHan: false, nhatKy: [], ...o }) as unknown as PhieuView
const group = (...phieu: PhieuView[]): PhieuSourceGroup => ({ view: 'ngoai_ncc', nhan: 'Nhà cung cấp', phongBan: 'Phòng Mua hàng', donVi: 'mh', muc: 'tep', apNgay: false, coDiaChi: false, laChu: true, xemDuoc: false, phieu })
const open = (o: Partial<OpenItem>): OpenItem => ({ id: 1, loai: 'xung-dot', state: 'mo', unit: 'mh', unitName: 'Phòng Mua hàng', title: 'Dữ liệu lệch', view: 'ngoai_ncc', taoLuc: at, ...o })
const one = (p: Partial<PhieuView>) => viecOf([], [], [group(ticket(p))])[0]!

test('a ticket says what changes and why, and its state to the one who has to act and to the one who waits', () => {
  const mine = one({ viecId: 'tk-1' })
  assert.equal(mine.title, 'Sửa NCC-07 trong Nhà cung cấp')
  assert.deepEqual(mine.lines, ['Số tài khoản: 1903 → 1904'])
  assert.match(mine.meta, /^theo hồ sơ “Đổi tài khoản An Phát” · /)
  assert.match(one({}).meta, /^Phòng Mua hàng · /)
  assert.deepEqual([mine.state.label, mine.group], ['Chờ bạn xác nhận', 'ban'])
  assert.deepEqual([one({}).state.label, one({}).group], ['Chờ trưởng Phòng Mua hàng', 'cho'])
  assert.equal(one({ quaHan: true }).state.label, 'Chờ trưởng Phòng Mua hàng, đã quá hạn')
  assert.deepEqual([one({ trangThai: 'da-khop' }).state.label, one({ trangThai: 'da-khop' }).group], ['Đã xong', 'xong'])
  assert.deepEqual([one({ trangThai: 'da-gui' }).state.label, one({ trangThai: 'gui-loi', guiLoi: 'Trả mã 503' }).note], ['Đang sửa', 'Trả mã 503'])
})

test('a fix in a file is done by its new version; a refusal says who and why', () => {
  const fix = one({ trangThai: 'dang-ap-dung', viecId: 'tk-2' })
  assert.deepEqual([fix.state.label, fix.upload], ['Chờ bạn sửa', 'ncc'])
  assert.equal(one({ trangThai: 'dang-ap-dung', viecId: 'tk-2', muc: 'tu-doc' }).upload, undefined, 'their own software: no file to send')
  assert.equal(one({ trangThai: 'dang-ap-dung', viecId: 'tk-2', muc: 'tu-doc' }).note, 'Bạn cần tự sửa ở “Nhà cung cấp” trong phần mềm của Phòng Mua hàng. Yêu cầu tự đóng khi thấy giá trị mới.')
  assert.equal(one({ trangThai: 'dang-ap-dung' }).upload, undefined, 'somebody else fixes it')
  assert.equal(one({ trangThai: 'tu-choi', nhatKy: [{ trangThai: 'tu-choi', boi: 'tp.mh', luc: at, ghiChu: 'Số cũ đúng' }] }).note, 'Số cũ đúng · tp.mh')
  assert.equal(one({ trangThai: 'tu-choi', loiNhan: 'Mã không có', nhatKy: [{ trangThai: 'tu-choi', boi: 'he-thong', luc: at, ghiChu: null }] }).note, 'Mã không có')
})

test('a conflict and the open ticket it led to are one row; once that ticket is over the conflict stands again', () => {
  const led = (trangThai: string) => viecOf([open({ phieu: { id: 7, ma: 'PT-000007', trangThai } })], [], [group(ticket({ trangThai, lyDo: { loai: 'xung-dot', tieuDe: 'Dữ liệu lệch: Số tài khoản của An Phát' } }))])
  const [row, ...rest] = led('cho-xac-nhan')
  assert.deepEqual([row!.id, row!.item, row!.title, rest.length], ['phieu-7', 1, 'Số tài khoản của An Phát', 0])
  assert.deepEqual(led('tu-choi').map((x) => x.id), ['xung-dot-1', 'phieu-7'])
})

test('what waits for the reader comes first, the oldest on top; what is over comes last', () => {
  const rows = viecOf([open({ id: 1, viecId: 'tk-1', taoLuc: '2026-11-05T00:00:00Z' }), open({ id: 2, loai: 'gop', viecId: 'tk-2', taoLuc: '2026-11-01T00:00:00Z' }), open({ id: 3, unit: '', unitName: null, nguoiXuLy: 'Quản trị hệ thống' })], [], [group(ticket({ trangThai: 'da-khop' }))])
  assert.deepEqual(rows.map((x) => x.id), ['xung-dot-2', 'xung-dot-1', 'xung-dot-3', 'phieu-7'])
  assert.equal(rows[2]!.state.label, 'Chờ quản trị hệ thống')
})

test('differing values: ours, theirs and whose; nothing when no department is to be followed', () => {
  const p = { loai: 'xung-dot', conceptLabel: 'Số tài khoản', entityLabel: 'Công ty In Mẫu', master: { department: 'Phòng Vật tư' }, deviating: { view: 'a' }, concept: 'bankAccount',
    members: [{ view: 'a', label: 'Đối tác', department: 'Phòng Hành chính', value: '190355550770', muc: 'tu-doc', docLuc: at }, { view: 'b', department: 'Phòng Vật tư', value: '190355550777', master: true }] }
  const d = differing(p)!
  assert.deepEqual([d.title, d.ours, d.theirs, d.other], ['Số tài khoản của Công ty In Mẫu', '190355550770', '190355550777', 'Phòng Vật tư'])
  assert.deepEqual([d.oursFrom, d.theirsFrom], ['Danh sách “Đối tác”, đọc lúc 03/11/2026 09:00', 'Phần mềm của phòng, không rõ đọc lúc nào'], 'what is not known is said')
  assert.match(d.doubts.join(' '), /Không rõ ai đã ghi.*lấy làm chuẩn, chưa phải là đã kiểm tra.*gọi nhà cung cấp theo số điện thoại trên hợp đồng/)
  assert.equal(differing({ ...p, master: null }), null)
  assert.equal(differing({ loai: 'gop' }), null)
  assert.deepEqual([tail('190355550777'), tail('1904')], ['…0777', '1904'])
})

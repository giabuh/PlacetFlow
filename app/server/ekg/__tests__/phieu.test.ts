// SPDX-License-Identifier: Apache-2.0
// Data change tickets (Liên thông, luồng ghi): the pure part. What a write block or a conflict decision puts on a ticket, when a
// source's row matches it, the signed body of mức 3, and how it reads on the page and on the request.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { maPhieu, khop, tuKhoi, tuXungDot, thanGui, viewOf, phieuEvents, receiveUrlOk, mucOf } from '../phieu.ts'
import type { ConflictProposalRow, WriteBlockConfig } from '../phieu.ts'
import type { PhieuRow } from '../types.ts'

test('a ticket code is PT and six digits', () => {
  assert.equal(maPhieu(42), 'PT-000042')
})

const SUA = { thao_tac: 'sua' as const, truong: [{ cot: 'stk', moi: '190355550004', khaiNiem: 'bankAccount' }, { cot: 'ten', moi: 'Ánh Dương', khaiNiem: null }] }
test('a change matches when the row holds every new value, compared as the graph compares them; an addition when the row is there', () => {
  assert.equal(khop(SUA, { stk: '1903 5555 0004', ten: ' Ánh Dương ' }), true)
  assert.equal(khop(SUA, { stk: '190355550040', ten: 'Ánh Dương' }), false)
  assert.equal(khop(SUA, undefined), false)
  assert.equal(khop({ thao_tac: 'them', truong: [] }, { ma_so_thue: '0310000003' }), true)
})

const CFG: WriteBlockConfig = { view: 'ngoai_nha_cung_cap', op: 'them', key: { column: 'ma_so_thue', from: 'maSoThue' },
  fields: [{ column: 'ten_nha_cung_cap', from: 'title' }, { column: 'ngan_hang', value: 'Vietcombank' }] }
const SOURCE = { nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', cot: { ten_nha_cung_cap: { nhan: 'Tên nhà cung cấp' }, ngan_hang: { nhan: 'Ngân hàng' } } }
const VARS = { title: 'Công ty An Phát', maSoThue: ' 0310000003 ', initiator: 'nv.mh', lastApprover: 'tp.mh' }

test('a write block makes one ticket with only the columns it maps, its key from the form, and the request as its reason', () => {
  assert.deepEqual(tuKhoi(CFG, VARS, { pid: 'pi-1', task: 'write1', processKey: 'dang-ky-nha-cung-cap', source: SOURCE, unit: 'mh', title: VARS.title, concepts: {}, old: null }), {
    khoa_van_tay: 'ho-so:pi-1:write1', view: 'ngoai_nha_cung_cap', nguon_nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', don_vi: 'mh',
    thao_tac: 'them', khoa_cot: 'ma_so_thue', khoa_gia_tri: '0310000003',
    truong: [{ cot: 'ten_nha_cung_cap', nhan: 'Tên nhà cung cấp', cu: null, moi: 'Công ty An Phát', khaiNiem: null },
      { cot: 'ngan_hang', nhan: 'Ngân hàng', cu: null, moi: 'Vietcombank', khaiNiem: null }],
    ly_do: { loai: 'ho-so', tieuDe: 'Công ty An Phát', quyTrinh: 'dang-ky-nha-cung-cap', nguoiGui: 'nv.mh', nguoiDuyet: 'tp.mh' },
    ho_so: 'pi-1' })
  const sua = tuKhoi({ ...CFG, op: 'sua' }, VARS, { pid: 'pi-1', task: 'write1', processKey: 'k', source: SOURCE, unit: 'mh', title: VARS.title,
    concepts: { ten_nha_cung_cap: 'name' }, old: { ten_nha_cung_cap: 'An Phát cũ' } })
  assert.deepEqual(sua!.truong[0], { cot: 'ten_nha_cung_cap', nhan: 'Tên nhà cung cấp', cu: 'An Phát cũ', moi: 'Công ty An Phát', khaiNiem: 'name' })
  assert.equal(tuKhoi(CFG, { ...VARS, maSoThue: '  ' }, { pid: 'pi-1', task: 'write1', processKey: 'k', source: SOURCE, unit: 'mh', title: VARS.title, concepts: {}, old: null }), null)
})

const MEMBERS = [
  { view: 'kt_doi_tuong', department: 'Phòng Kế toán', unit: 'ktoan', id: 'DT-004', value: '190355550040', master: false },
  { view: 'mh_ncc', department: 'Phòng Mua hàng', unit: 'mh', id: 'NCC-04', value: '190355550004', master: true },
  { view: 'kho_ncc', department: 'Kho vận', unit: 'kho', id: 'K-9', value: '190355550099', master: false },
]
const COLUMNS = new Map([['kt_doi_tuong', { khoa: 'ma', cot: 'stk', nhan: 'Đối tượng', phong_ban: 'Phòng Kế toán', don_vi: 'ktoan' }],
  ['kho_ncc', { khoa: 'ma', cot: 'tk', nhan: 'Nhà cung cấp kho', phong_ban: 'Kho vận', don_vi: 'kho' }],
  ['mh_ncc', { khoa: 'ma_ncc', cot: 'stk', nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', don_vi: 'mh' }]])
const lech = (master: boolean): ConflictProposalRow => ({ id: 9, tao_luc: '2026-11-01T02:00:00Z', noi_dung: { title: 'Dữ liệu lệch: Số tài khoản', concept: 'bankAccount', conceptLabel: 'Số tài khoản',
  values: ['190355550004', '190355550040', '190355550099'], members: MEMBERS,
  master: master ? { view: 'mh_ncc', department: 'Phòng Mua hàng', unit: 'mh' } : null,
  deviating: master ? { view: 'kt_doi_tuong', department: 'Phòng Kế toán', unit: 'ktoan' } : null } })

test('a conflict with a master makes one ticket for the deviating source: its value becomes the master\'s', () => {
  const [t, more] = tuXungDot(lech(true), { pid: 'pi-7', giaTri: null, columns: COLUMNS })
  assert.equal(more, undefined)
  assert.deepEqual(t, { khoa_van_tay: 'xung-dot:9:kt_doi_tuong:DT-004:pi-7', view: 'kt_doi_tuong', nguon_nhan: 'Đối tượng', phong_ban: 'Phòng Kế toán',
    don_vi: 'ktoan', thao_tac: 'sua', khoa_cot: 'ma', khoa_gia_tri: 'DT-004',
    truong: [{ cot: 'stk', nhan: 'Số tài khoản', cu: '190355550040', moi: '190355550004', khaiNiem: 'bankAccount' }],
    ly_do: { loai: 'xung-dot', tieuDe: 'Dữ liệu lệch: Số tài khoản', deXuat: 9, goc: { donVi: 'mh', phongBan: 'Phòng Mua hàng' } },
    de_xuat_id: 9, luc: '2026-11-01T02:00:00Z' })
})

test('without a master, every record whose value is not the chosen one gets a ticket; nothing is chosen, nothing is made', () => {
  const made = tuXungDot(lech(false), { pid: 'pi-8', giaTri: '190355550004', columns: COLUMNS })
  assert.deepEqual(made.map((t) => [t.view, t.truong[0].moi, t.ly_do.goc]), [['kt_doi_tuong', '190355550004', null], ['kho_ncc', '190355550004', null]])
  assert.deepEqual(tuXungDot(lech(false), { pid: 'pi-8', giaTri: null, columns: COLUMNS }), [])
})

const ROW: PhieuRow = { id: 12, view: 'ngoai_nha_cung_cap', nguon_nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', don_vi: 'mh', thao_tac: 'them',
  khoa_cot: 'ma_so_thue', khoa_gia_tri: '0310000003', truong: [{ cot: 'ten_nha_cung_cap', nhan: 'Tên nhà cung cấp', cu: null, moi: 'An Phát', khaiNiem: null }],
  ly_do: { loai: 'ho-so', tieuDe: 'An Phát' }, ho_so: 'pi-1', de_xuat_id: null, trang_thai: 'dang-ap-dung', muc: 'ghi',
  tao_luc: '2026-11-01T02:00:00Z', doi_luc: '2026-11-01T03:00:00Z', khop_luc: null, khop_ban: null, loi_nhan: null, gui_loi: null }

test('the body sent to the receive address names the ticket, the change and the request, never a column the block does not map', () => {
  assert.equal(thanGui(ROW, { org: 'CÔNG TY MẪU', url: 'https://placetflow.example', at: '2026-11-10T03:00:00.000Z' }), JSON.stringify({
    id: 'PT-000012', event: 'phieu.thay-doi', at: '2026-11-10T03:00:00.000Z', org: 'CÔNG TY MẪU',
    data: { nguon: 'ngoai_nha_cung_cap', thaoTac: 'them', khoa: { cot: 'ma_so_thue', giaTri: '0310000003' },
      truong: [{ cot: 'ten_nha_cung_cap', cu: null, moi: 'An Phát' }],
      lyDo: { loai: 'ho-so', tieuDe: 'An Phát', link: 'https://placetflow.example/#/de-nghi/pi-1' } } }))
})

test('a ticket as the page reads it: its code, key label, late after a week while open, and its history', () => {
  const now = Date.parse('2026-11-10T02:00:00Z')
  const v = viewOf(ROW, now, [{ phieu_id: 12, trang_thai: 'cho-xac-nhan', boi: 'he-thong', luc: '2026-11-01T02:00:00Z', ghi_chu: '' }],
    { ma_so_thue: { nhan: 'Mã số thuế' } })
  assert.equal(v.ma, 'PT-000012')
  assert.deepEqual(v.khoa, { cot: 'ma_so_thue', nhan: 'Mã số thuế', giaTri: '0310000003' })
  assert.deepEqual(viewOf(ROW, now).khoa, { cot: 'ma_so_thue', nhan: 'ma_so_thue', giaTri: '0310000003' })
  assert.equal(v.quaHan, true)
  assert.deepEqual(v.nhatKy, [{ trangThai: 'cho-xac-nhan', boi: 'he-thong', luc: '2026-11-01T02:00:00Z', ghiChu: '' }])
  assert.equal(viewOf({ ...ROW, trang_thai: 'da-khop' }, now).quaHan, false)
  assert.equal(viewOf({ ...ROW, tao_luc: '2026-11-08T02:00:00Z' }, now).quaHan, false)
})

test('on the request, a matched ticket reads "Đã cập nhật vào dữ liệu <phòng>"', () => {
  assert.deepEqual(phieuEvents([{ ...ROW, trang_thai: 'da-khop', khop_luc: '2026-11-02T01:00:00Z' }, { ...ROW, trang_thai: 'tu-choi' }, ROW]), [
    { at: '2026-11-02T01:00:00Z', text: 'Đã cập nhật vào dữ liệu Phòng Mua hàng' },
    { at: '2026-11-01T03:00:00Z', text: 'Phòng Mua hàng không áp dụng thay đổi vào dữ liệu của mình' },
    { at: '2026-11-01T02:00:00Z', text: 'Đã gửi thay đổi tới dữ liệu Phòng Mua hàng' }])
})

test('the level a source takes changes at, and the receive address it may have', () => {
  assert.equal(mucOf(true, 'https://x'), 'tep')
  assert.equal(mucOf(false, 'https://x'), 'ghi')
  assert.equal(mucOf(false, null), 'tu-doc')
  assert.equal(receiveUrlOk('https://a.example/nhan', {}), true)
  assert.equal(receiveUrlOk('http://nodered:1880/mua-hang/thay-doi', {}), false)
  assert.equal(receiveUrlOk('http://nodered:1880/mua-hang/thay-doi', { WEBHOOK_ALLOW_HTTP: 'true' }), true)
  assert.equal(receiveUrlOk('ftp://a.example', { WEBHOOK_ALLOW_HTTP: 'true' }), false)
  assert.equal(receiveUrlOk('không phải link', {}), false)
})

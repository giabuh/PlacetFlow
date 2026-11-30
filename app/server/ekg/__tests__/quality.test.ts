// SPDX-License-Identifier: Apache-2.0
// Data quality across departments: a vendor named only by hand is matched by a fixed word rule (diacritics and legal forms
// out, word overlap), never for a personal source; values the records of one vendor disagree on go to the department whose
// value differs from the master source.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recordsOf, resolveVendors } from '../resolve.ts'
import { proposeMatches, findConflicts, qualityOf } from '../quality.ts'
import type { RegistryEntry } from '../types.ts'

const VENDOR = { ten: 'Vendor.name', mst: 'Vendor.taxCode', stk: 'Vendor.bankAccount' }
const REG: RegistryEntry[] = [
  { view: 'kho_ts', khoa: 'ma', thuc_the: 'Asset', khai_niem: { ten: 'Asset.name', ncc: 'Asset.vendorName', het: 'Asset.expiresAt' },
    nhan: 'Tài sản', phong_ban: 'Kho vận', don_vi: 'kho', ca_nhan: false, goc: [] },
  { view: 'kt_dt', khoa: 'ma', thuc_the: 'Vendor', khai_niem: VENDOR, nhan: 'Đối tượng', phong_ban: 'Phòng Kế toán', don_vi: 'ktoan', ca_nhan: false, goc: [] },
  { view: 'mh_ncc', khoa: 'ma', thuc_the: 'Vendor', khai_niem: VENDOR, nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', don_vi: 'mh', ca_nhan: false,
    goc: ['Vendor.taxCode', 'Vendor.bankAccount'] },
  { view: 'ns_lh', khoa: 'ma', thuc_the: 'Vendor', khai_niem: { ten: 'Vendor.name' }, nhan: 'Liên hệ', phong_ban: 'Phòng Nhân sự', don_vi: 'ns', ca_nhan: true, goc: [] },
]
const ROWS: Record<string, Array<Record<string, unknown>>> = {
  kho_ts: [{ ma: 'TS-1', ten: 'Máy in', ncc: 'An Phat', het: '2028-06-02' }, { ma: 'TS-2', ten: 'Kệ', ncc: 'Thiet bi An Phat', het: '2027-06-09' },
    { ma: 'TS-3', ten: 'Bản quyền', ncc: 'Phan mem Van Khe', het: '2026-11-25' }, { ma: 'TS-4', ten: 'Ghế', ncc: 'Nội thất Hòa Bình', het: '2027-01-01' }],
  kt_dt: [{ ma: 'DT-1', ten: 'CTY PM VAN KHE', mst: '', stk: '190355550001' }, { ma: 'DT-3', ten: 'An Phát (mẫu)', mst: '9900100003', stk: '190355550003' },
    { ma: 'DT-4', ten: 'Ánh Dương', mst: '9900100004', stk: '190355550040' }, { ma: 'DT-9', ten: 'Vân Khê chi nhánh', mst: '', stk: '' }],
  mh_ncc: [{ ma: 'NCC-1', ten: 'Công ty TNHH Phần mềm Vân Khê (mẫu)', mst: '9900100001', stk: '1903 5555 0001' },
    { ma: 'NCC-3', ten: 'Công ty CP Thiết bị An Phát (mẫu)', mst: '9900100003', stk: '1903 5555 0003' },
    { ma: 'NCC-4', ten: 'Công ty TNHH Quảng cáo Ánh Dương (mẫu)', mst: '9900100004', stk: '1903 5555 0004' }],
  ns_lh: [{ ma: 'X-1', ten: 'Phan mem Van Khe' }],
}
const setup = (registry: RegistryEntry[] = REG, rows: Record<string, Array<Record<string, unknown>>> = ROWS) => {
  const records = registry.flatMap((e) => recordsOf(e, rows[e.view] ?? []))
  return { records, vendors: resolveVendors(records), registry }
}

test('the hand-typed Kho rows match their vendors; a weak overlap, an unknown name and a personal source get nothing', () => {
  const m = proposeMatches({ ...setup(), links: [] })
  assert.deepEqual(m.map((x) => [x.subject.id, x.candidates.map((c) => `${c.key} ${c.shared}/${c.words}`)]), [
    ['TS-1', ['Vendor:mst:9900100003 2/2']],
    ['TS-2', ['Vendor:mst:9900100003 4/4']],
    ['TS-3', ['Vendor:mst:9900100001 4/4']],
  ])
  const ts3 = m[2]
  assert.deepEqual(ts3.subject, { key: 'Record:kho_ts:TS-3', view: 'kho_ts', id: 'TS-3', kind: 'Asset', name: 'Phan mem Van Khe', department: 'Kho vận', unit: 'kho' })
  assert.equal(ts3.candidates[0].reason, 'Trùng 4/4 từ sau khi bỏ dấu và các từ chỉ loại hình doanh nghiệp')
  assert.deepEqual(ts3.candidates[0].members, [
    { department: 'Phòng Kế toán', view: 'kt_dt', id: 'DT-1', name: 'CTY PM VAN KHE' },
    { department: 'Phòng Mua hàng', view: 'mh_ncc', id: 'NCC-1', name: 'Công ty TNHH Phần mềm Vân Khê (mẫu)' },
  ])
})

test('candidates rank by share, then Jaccard, then key, at most three', () => {
  const reg: RegistryEntry[] = [
    { view: 'a', khoa: 'ma', thuc_the: 'Asset', khai_niem: { ncc: 'Asset.vendorName' }, nhan: 'A', phong_ban: 'P', don_vi: 'u', ca_nhan: false, goc: [] },
    { view: 'v', khoa: 'ma', thuc_the: 'Vendor', khai_niem: { ten: 'Vendor.name', mst: 'Vendor.taxCode' }, nhan: 'V', phong_ban: 'Q', don_vi: 'w', ca_nhan: false, goc: [] },
  ]
  const rows = { a: [{ ma: '1', ncc: 'An Phat' }], v: [{ ma: '1', ten: 'An Phát Thiết bị', mst: '1' }, { ma: '2', ten: 'An Phát', mst: '2' },
    { ma: '3', ten: 'Tập đoàn An Phát Miền Nam', mst: '3' }, { ma: '4', ten: 'An Phát Logistics', mst: '4' }] }
  const [m] = proposeMatches({ ...setup(reg, rows), links: [] })
  assert.deepEqual(m.candidates.map((c) => c.key), ['Vendor:mst:2', 'Vendor:mst:4', 'Vendor:mst:1'])
})

test('a confirmed link ends the proposal; a rejected candidate is never proposed again', () => {
  const s = setup()
  const link = (trang_thai: string) => [{ view: 'kho_ts', record_id: 'TS-3', vendor_key: 'Vendor:mst:9900100001', trang_thai, nguoi: 'tp.kho' }]
  assert.equal(proposeMatches({ ...s, links: link('dong-y') }).some((x) => x.subject.id === 'TS-3'), false)
  assert.equal(proposeMatches({ ...s, links: link('tu-choi') }).some((x) => x.subject.id === 'TS-3'), false)
  assert.equal(proposeMatches({ ...s, links: link('tu-choi') }).length, 2, 'the other rows are unaffected')
})

test('a bank account that differs from the master source is a conflict for the deviating department', () => {
  const [c, ...rest] = findConflicts(setup())
  assert.equal(rest.length, 0, 'missing values and equal values are no conflict')
  assert.deepEqual([c.entity, c.entityLabel, c.concept, c.conceptLabel, c.values], ['Vendor:mst:9900100004', 'Ánh Dương', 'bankAccount', 'Số tài khoản', ['190355550004', '190355550040']])
  assert.deepEqual(c.master, { view: 'mh_ncc', label: 'Nhà cung cấp', department: 'Phòng Mua hàng', unit: 'mh' })
  assert.deepEqual(c.deviating, { view: 'kt_dt', label: 'Đối tượng', department: 'Phòng Kế toán', unit: 'ktoan' })
  assert.deepEqual(c.members.map((m) => [m.view, m.id, m.value, m.master]), [['kt_dt', 'DT-4', '190355550040', false], ['mh_ncc', 'NCC-4', '190355550004', true]])
})

test('without a master source the conflict is listed with no master and no deviating source; a personal record never makes one', () => {
  const noMaster = findConflicts(setup(REG.map((e) => ({ ...e, goc: [] }))))
  assert.deepEqual(noMaster.map((x) => [x.concept, x.master, x.deviating]), [['bankAccount', null, null]])
  const reg = [REG[2], { ...REG[1], view: 'ca_nhan', ca_nhan: true }]
  const rows = { mh_ncc: ROWS.mh_ncc, ca_nhan: [{ ma: 'P-1', ten: 'Vân Khê', mst: '9900100001', stk: '999' }] }
  assert.deepEqual(findConflicts(setup(reg, rows)), [])
})

test('two master sources that disagree leave the conflict without a master: neither is told to fix a value it owns', () => {
  const reg = REG.map((e) => (e.view === 'kt_dt' ? { ...e, goc: ['Vendor.bankAccount'] } : e))
  assert.deepEqual(findConflicts(setup(reg)).map((x) => [x.concept, x.master, x.deviating, x.members.map((m) => m.master)]),
    [['bankAccount', null, null, [false, false]]])
})

test('an entity a personal record belongs to is restricted: its other records never make a conflict', () => {
  const reg = [REG[2], REG[1], { ...REG[1], view: 'ca_nhan', ca_nhan: true }]
  const rows = { mh_ncc: [ROWS.mh_ncc[0]], kt_dt: [{ ma: 'DT-1', ten: 'Vân Khê', mst: '9900100001', stk: '190355550099' }],
    ca_nhan: [{ ma: 'P-1', ten: 'Vân Khê', mst: '9900100001', stk: '' }] }
  assert.deepEqual(findConflicts(setup(reg, rows)), [])
})

test('the items sent to the database: kind, fingerprint, owning unit and title; a conflict without a master is assigned to the system administrator, who picks the right value', () => {
  const items = qualityOf({ registry: REG, records: ROWS, links: [] })
  assert.deepEqual(items.map((i) => [i.loai, i.khoa_van_tay, i.doi_tuong, i.don_vi]), [
    ['gop', 'gop:kho_ts:TS-1:Vendor:mst:9900100003', 'Record:kho_ts:TS-1', 'kho'],
    ['gop', 'gop:kho_ts:TS-2:Vendor:mst:9900100003', 'Record:kho_ts:TS-2', 'kho'],
    ['gop', 'gop:kho_ts:TS-3:Vendor:mst:9900100001', 'Record:kho_ts:TS-3', 'kho'],
    ['xung-dot', 'xung-dot:Vendor:mst:9900100004:bankAccount:kt_dt:190355550004,190355550040', 'Vendor:mst:9900100004', 'ktoan'],
  ])
  assert.equal(items[2].noi_dung.title, 'Xác nhận nhà cung cấp: “Phan mem Van Khe” (Kho vận)')
  assert.equal(items[3].noi_dung.title, 'Dữ liệu lệch: Số tài khoản của Ánh Dương')
  assert.equal(qualityOf({ registry: REG.map((e) => ({ ...e, goc: [] })), records: ROWS, links: [] }).at(-1)!.don_vi, 'quan-tri-he-thong',
    'no master: the system administrator picks the right value')
})

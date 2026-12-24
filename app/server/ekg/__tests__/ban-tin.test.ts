// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bulletinOf, overdueItems, viewerOf, forViewer, sortItems, assetWindow } from '../ban-tin.ts'
import type { BulletinItem } from '../types.ts'

const TODAY = '2026-11-06'
const VENDOR = { key: 'Vendor:mst:0319000103', label: 'Garage Thành Đạt' }
const DATA = {
  contacts: [{ vendor: VENDOR, via: 'phone', tail: '103', record: 'Record:vt_ns_lien_he:kt.xuong',
    person: { key: 'Person:cb:kt.xuong', label: 'Hồ Văn Toàn', unit: 'xuong', unitLabel: 'Xưởng bảo dưỡng' } }],
  conflicts: [
    { id: 1, vendor: VENDOR, concept: 'bankAccount', master: 'Phòng Điều hành', deviating: 'Phòng Kế toán', unit: 'ke-toan', openedAt: '2026-11-04T02:00:00Z', state: 'mo' },
    { id: 2, vendor: null, concept: 'taxCode', master: 'A', deviating: 'B', unit: null, openedAt: '2026-10-20T02:00:00Z', state: 'mo' },
  ],
  budgets: [
    { unit: 'doi-xe', unitLabel: 'Đội xe', limit: 600_000_000, approved: 0, burnPerMonth: 0, daysLeft: -1 },
    { unit: 'dieu-hanh', unitLabel: 'Phòng Điều hành', limit: 120_000_000, approved: 110_000_000, burnPerMonth: 30_000_000, daysLeft: 10 },
    { unit: 'ke-toan', unitLabel: 'Phòng Kế toán', limit: 40_000_000, approved: 20_000_000, burnPerMonth: 2_000_000, daysLeft: 30 },
  ],
  assets: [{ key: 'Record:vt_dx_thiet_bi:TB-01', label: 'Phương tiện và thiết bị: TB-01', name: 'Máy chẩn đoán lỗi động cơ', expiresAt: '2026-12-01',
    unit: 'doi-xe', unitLabel: 'Đội xe', department: 'Đội xe' }],
}
const of = (items: BulletinItem[], code: string) => items.filter((i) => i.code === code)

test('a vendor sharing a staff contact: cao, the leaders only, the tail only', () => {
  const [c] = of(bulletinOf({ data: DATA, today: TODAY }), 'sharedContact')
  assert.equal(c.level, 'cao')
  assert.equal(c.leadersOnly, true)
  assert.equal(c.text, 'Garage Thành Đạt có cùng số điện thoại (…103) với nhân viên Hồ Văn Toàn (Xưởng bảo dưỡng). Cần kiểm tra, chưa phải kết luận sai phạm.')
  assert.deepEqual(c.path.map((s) => (s as { node?: string }).node ?? (s as { edge?: string }).edge), ['Vendor:mst:0319000103', 'sharesContact', 'Person:cb:kt.xuong'])
})

test('a data conflict: its unit, trung-binh while young, cao after a week; one with no unit is for the leaders', () => {
  const [young, old] = of(bulletinOf({ data: DATA, today: TODAY }), 'dataConflict').sort((a, b) => a.key.localeCompare(b.key))
  assert.deepEqual([young.level, young.units], ['trung-binh', ['ke-toan']])
  assert.match(young.text, /^Số tài khoản của Garage Thành Đạt khác nhau giữa Phòng Điều hành và Phòng Kế toán, đã treo 2 ngày\.$/)
  assert.deepEqual([old.level, old.units], ['cao', []])
  const sameNamed = of(bulletinOf({ today: TODAY, data: { conflicts: [{ id: 3, vendor: VENDOR, concept: 'bankAccount',
    master: 'Phòng Mua hàng', deviating: 'Phòng Mua hàng', masterSource: 'Nhà cung cấp', deviatingSource: 'Nhà cung cấp (phần mềm Mua hàng)',
    unit: 'mh', openedAt: '2026-11-06T01:00:00Z', state: 'mo' }] } }), 'dataConflict')[0]
  assert.equal(sameNamed.text, 'Số tài khoản của Garage Thành Đạt khác nhau giữa hai nguồn của Phòng Mua hàng (“Nhà cung cấp” và “Nhà cung cấp (phần mềm Mua hàng)”), mới phát hiện hôm nay.')
  assert.equal(sameNamed.facts.sameDepartment, true)
  assert.equal((sameNamed.path.at(-1) as { fact?: string }).fact, 'Nhà cung cấp ≠ Nhà cung cấp (phần mềm Mua hàng)')
  const samePlain = of(bulletinOf({ today: TODAY, data: { conflicts: [{ id: 4, vendor: VENDOR, concept: 'bankAccount',
    master: 'Phòng Mua hàng', deviating: 'Phòng Mua hàng', unit: 'mh', openedAt: '2026-11-06T01:00:00Z', state: 'mo' }] } }), 'dataConflict')[0]
  assert.equal(samePlain.text, 'Số tài khoản của Garage Thành Đạt khác nhau giữa hai nguồn của Phòng Mua hàng, mới phát hiện hôm nay.')
})

test('a budget is flagged only when it runs out more than the margin before year end', () => {
  const runOut = of(bulletinOf({ data: DATA, today: TODAY }), 'budgetRunOut')
  assert.deepEqual(runOut.map((i) => i.units[0]), ['dieu-hanh'], 'no spending: none; 25 days before year end: inside the margin')
  assert.equal(runOut[0].level, 'cao')
  assert.equal(runOut[0].text, 'Với tốc độ chi 30.000.000 đ mỗi tháng, ngân sách Phòng Điều hành còn 10.000.000 đ và hết vào khoảng 16/11/2026, trước cuối năm 45 ngày.')
})

test('an asset whose term ends soon goes to the unit that owns its source', () => {
  const [a] = of(bulletinOf({ data: DATA, today: TODAY }), 'warrantySoon')
  assert.deepEqual([a.level, a.units], ['trung-binh', ['doi-xe']])
  assert.equal(a.text, 'Máy chẩn đoán lỗi động cơ hết hạn ngày 01/12/2026, còn 25 ngày. Nơi quản lý: Đội xe.')
  assert.deepEqual(assetWindow(TODAY), { from: '2026-11-06', until: '2026-12-06' })
})

test('the leaders see everything; a head sees the items of their units, never a contact match', () => {
  const units = [{ ma_dv: 'doi-xe', nhom_truong: 'truong-doi-xe' }, { ma_dv: 'ke-toan', nhom_truong: 'truong-ke-toan' }, { ma_dv: 'xuong', nhom_truong: null }]
  const items = bulletinOf({ data: DATA, today: TODAY })
  assert.deepEqual(viewerOf(['ban-giam-doc'], units), { leader: true, heads: [], admin: false })
  assert.equal(forViewer(items, viewerOf(['ban-giam-doc'], units)).length, items.length)
  const head = viewerOf(['truong-doi-xe'], units)
  assert.deepEqual(head, { leader: false, heads: ['doi-xe'], admin: false })
  assert.deepEqual(forViewer(items, head).map((i) => i.code), ['warrantySoon'])
  assert.deepEqual(forViewer(items, viewerOf(['lai-xe'], units)), [])
})

test('reviews waiting past the overdue line: one item per process step, cao after a week', () => {
  const now = Date.parse('2026-11-10T00:00:00Z')
  const task = (id: string, created: string, step = 'Đội trưởng Đội xe duyệt') => ({ id, name: step, taskDefinitionKey: step === 'Đội trưởng Đội xe duyệt' ? 'buoc1Review' : 'buoc2Review',
    processDefinitionId: 'de-nghi-sua-chua-xe:2:x', createTime: created })
  const names = new Map([['de-nghi-sua-chua-xe', 'Đề nghị sửa chữa xe']])
  const items = overdueItems([task('a', '2026-11-06T00:00:00Z'), task('b', '2026-11-02T00:00:00Z'), task('c', '2026-11-09T00:00:00Z'),
    task('d', '2026-11-01T00:00:00Z', 'Giám đốc duyệt')], { now, names })
  // A bare definition id (Flowable dropped the key) stays its own group instead of merging as "null".
  const bare = overdueItems([{ processDefinitionId: '90981fba-e6df-11f1-8d32-46f659fe38c2', taskDefinitionKey: 'tp', name: 'TP', createTime: '2026-11-01T00:00:00Z' }], { now, names })
  assert.equal(bare[0].facts.processKey, '90981fba-e6df-11f1-8d32-46f659fe38c2')
  assert.deepEqual(items.map((i) => [i.level, i.text]), [
    ['cao', '2 hồ sơ "Đề nghị sửa chữa xe" đang chờ ở bước "Đội trưởng Đội xe duyệt" quá 3 ngày, lâu nhất 8 ngày.'],
    ['cao', '1 hồ sơ "Đề nghị sửa chữa xe" đang chờ ở bước "Giám đốc duyệt" quá 3 ngày, lâu nhất 9 ngày.'],
  ])
})

test('items are ordered by level, then kind, then key', () => {
  const items = sortItems([{ code: 'b', key: '1', level: 'trung-binh' as const }, { code: 'a', key: '2', level: 'cao' as const }, { code: 'a', key: '1', level: 'cao' as const }])
  assert.deepEqual(items.map((i) => `${i.code}${i.key}`), ['a1', 'a2', 'b1'])
})

test('every item opens the place where it is handled, naming the item to land on', () => {
  const items = bulletinOf({ data: DATA, today: TODAY })
  const link = (code: string) => of(items, code)[0].link
  assert.deepEqual(link('sharedContact'), { route: 'banSao', query: { nut: VENDOR.key } })
  assert.deepEqual(link('dataConflict'), { route: 'lienThong', query: { muc: 'xac-nhan', 'xung-dot': String(of(items, 'dataConflict')[0].key.split(':')[1]) } })
  assert.deepEqual(link('budgetRunOut'), { route: 'overview', query: { 'dinh-muc': 'dieu-hanh' } })
  assert.deepEqual(link('warrantySoon'), { route: 'banSao', query: { nut: (of(items, 'warrantySoon')[0].path[0] as { node: string }).node } })
  const [od] = overdueItems([{ createTime: '2026-10-30T00:00:00Z', processDefinitionId: 'mua-sam:3:x', taskDefinitionKey: 'tp', name: 'TP duyệt' }],
    { now: Date.parse('2026-11-07T00:00:00Z'), names: new Map() })
  assert.deepEqual(od.link, { route: 'operations', query: { 'quy-trinh': 'mua-sam', buoc: 'tp', loc: 'qua-han' } }, 'only the late ones, as many as it counts')
})

test('every item carries the facts its card needs', () => {
  const today = '2026-11-10'
  const items = bulletinOf({ today, data: {
    contacts: [{ vendor: { key: 'Vendor:mst:1', label: 'Ánh Dương' }, record: 'r1', via: 'phone', tail: '123', person: null }],
    conflicts: [{ id: 7, concept: 'bankAccount', vendor: { key: 'Vendor:mst:1', label: 'Ánh Dương' }, master: 'Mua hàng', deviating: 'Kế toán', unit: 'mh', openedAt: '2026-11-08T03:00:00Z' }],
    budgets: [{ unit: 'mkt', unitLabel: 'Phòng Marketing', limit: 600e6, approved: 500e6, burnPerMonth: 60e6, daysLeft: 20 }],
    assets: [{ key: 'Record:ts:1', label: 'Bản quyền', name: 'Bản quyền thiết kế', department: 'Kho vận', unit: 'kho', expiresAt: '2026-11-28' }],
  } })
  const by = Object.fromEntries(items.map((i) => [i.code, i.facts]))
  assert.deepEqual(by.sharedContact, { vendor: 'Ánh Dương', via: 'số điện thoại' })
  assert.deepEqual(by.dataConflict, { concept: by.dataConflict.concept, vendor: 'Ánh Dương', days: 2 })
  assert.deepEqual(by.budgetRunOut, { unitName: 'Phòng Marketing', daysLeft: 20, left: 100e6 })
  assert.deepEqual(by.warrantySoon, { name: 'Bản quyền thiết kế', days: 18 })
  const [late] = overdueItems([{ processDefinitionId: 'mua-sam:3:x', taskDefinitionKey: 'tp-duyet', name: 'Trưởng phòng duyệt', createTime: '2026-11-01T00:00:00Z' }],
    { now: Date.parse('2026-11-10T00:00:00Z'), names: new Map([['mua-sam', 'Mua sắm']]) })
  assert.deepEqual(late.facts, { count: 1, process: 'Mua sắm', step: 'Trưởng phòng duyệt', processKey: 'mua-sam', stepKey: 'tp-duyet', days: 9 })
})

test('a file source left staleFileDays is an item for its unit with the date it is as of; an unregistered one says it is not used yet', () => {
  const items = bulletinOf({ today: '2026-11-10', data: { files: [
    { slug: 'xe', ten: 'Danh sách xe', donVi: 'hc', docLuc: '2026-10-01T03:00:00Z', dangKy: 'hoat-dong' },
    { slug: 'moi', ten: 'Tài sản kho phụ', donVi: 'kho', docLuc: '2026-11-09T03:00:00Z', dangKy: 'chua-dang-ky' },
    { slug: 'tuoi', ten: 'Quà tặng', donVi: 'mkt', docLuc: '2026-11-01T03:00:00Z', dangKy: 'hoat-dong' },
  ] } })
  const stale = items.filter((i) => i.code === 'staleFile')
  assert.equal(stale.length, 1)
  assert.deepEqual([stale[0].units, stale[0].facts, stale[0].link.query], [['hc'], { ten: 'Danh sách xe', days: 40 }, { muc: 'cua-toi', nguon: 'xe' }])
  assert.match(stale[0].text, /tính đến ngày 01\/10\/2026, đã 40 ngày chưa cập nhật/)
  const [unregistered] = items.filter((i) => i.code === 'fileUnregistered')
  assert.deepEqual([unregistered.units, unregistered.level], [['kho'], 'trung-binh'])
})

test('tickets: a failed send is the administrators\', one open a week is its unit\'s, one refused against the master tells the master\'s unit', () => {
  const items = bulletinOf({ today: '2026-11-10', data: { tickets: [
    { id: 3, nguon: 'Nhà cung cấp', phongBan: 'Phòng Mua hàng', donVi: 'mh', trangThai: 'gui-loi', taoLuc: '2026-11-09T01:00:00Z', doiLuc: '2026-11-09T05:00:00Z', guiLoi: 'HTTP 503', goc: null },
    { id: 4, nguon: 'Đối tượng', phongBan: 'Phòng Kế toán', donVi: 'ktoan', trangThai: 'dang-ap-dung', taoLuc: '2026-11-01T01:00:00Z', doiLuc: '2026-11-01T01:00:00Z', guiLoi: null, goc: null },
    { id: 5, nguon: 'Đối tượng', phongBan: 'Phòng Kế toán', donVi: 'ktoan', trangThai: 'dang-ap-dung', taoLuc: '2026-11-08T01:00:00Z', doiLuc: '2026-11-08T01:00:00Z', guiLoi: null, goc: null },
    { id: 6, nguon: 'Đối tượng', phongBan: 'Phòng Kế toán', donVi: 'ktoan', trangThai: 'tu-choi', taoLuc: '2026-11-08T01:00:00Z', doiLuc: '2026-11-09T01:00:00Z', guiLoi: null, goc: 'mh' },
    { id: 7, nguon: 'Đối tượng', phongBan: 'Phòng Kế toán', donVi: 'ktoan', trangThai: 'tu-choi', taoLuc: '2026-11-08T01:00:00Z', doiLuc: '2026-11-09T01:00:00Z', guiLoi: null, goc: null },
    { id: 8, nguon: 'Nhà cung cấp', phongBan: 'Phòng Mua hàng', donVi: 'mh', trangThai: 'tu-choi', taoLuc: '2026-11-08T01:00:00Z', doiLuc: '2026-11-09T01:00:00Z',
      loiNhan: 'Mã số thuế không tồn tại', loaiLyDo: 'ho-so', tuChoiBoi: 'he-thong', goc: null },
    { id: 9, nguon: 'Nhà cung cấp', phongBan: 'Phòng Mua hàng', donVi: 'mh', trangThai: 'tu-choi', taoLuc: '2026-11-08T01:00:00Z', doiLuc: '2026-11-09T01:00:00Z',
      loiNhan: null, loaiLyDo: 'ho-so', tuChoiBoi: 'tp.mh', goc: null },
    { id: 10, nguon: 'Nhà cung cấp', phongBan: 'Phòng Mua hàng', donVi: 'mh', trangThai: 'tu-choi', taoLuc: '2026-11-01T01:00:00Z', doiLuc: '2026-11-02T01:00:00Z',
      loiNhan: 'Đã khóa kỳ', loaiLyDo: 'ho-so', tuChoiBoi: 'he-thong', goc: null },
  ] } })
  const of = (code: string) => items.filter((i) => i.code === code)
  assert.deepEqual(of('phieuGuiLoi').map((i) => [i.key, i.forAdmin, i.level]), [['phieuGuiLoi:3', true, 'cao']])
  assert.deepEqual(of('phieuQuaHan').map((i) => [i.key, i.units, i.facts.days]), [['phieuQuaHan:4', ['ktoan'], 9]])
  assert.deepEqual(of('phieuTuChoi').map((i) => [i.key, i.units]), [['phieuTuChoi:6', ['mh']]], 'a refusal with no master tells no one')
  assert.deepEqual(of('phieuKhongApDung').map((i) => [i.key, i.units, i.level]), [['phieuKhongApDung:8', ['mh'], 'trung-binh']])
  assert.equal(of('phieuKhongApDung')[0].text, 'Phòng Mua hàng không áp dụng PT-000008 vào dữ liệu của mình: Mã số thuế không tồn tại.')
  assert.deepEqual(of('phieuKhongApDung')[0].link, { route: 'lienThong', query: { phieu: '8' } })
  assert.deepEqual(of('phieuGuiLoi')[0].link, { route: 'lienThong', query: { phieu: '3' } })
})

test('an administrator sees the administrators\' items only; a head never sees them; the board sees all', () => {
  const items = [{ key: 'a', forAdmin: true, units: [], leadersOnly: false }, { key: 'b', units: ['mh'], leadersOnly: false }]
  assert.deepEqual(forViewer(items, viewerOf(['quan-tri-he-thong'], [])).map((i) => i.key), ['a'])
  assert.deepEqual(forViewer(items, viewerOf(['tp-mh'], [{ ma_dv: 'mh', nhom_truong: 'tp-mh' }])).map((i) => i.key), ['b'])
  assert.deepEqual(forViewer(items, viewerOf(['ban-giam-doc'], [])).map((i) => i.key), ['a', 'b'])
})

// SPDX-License-Identifier: Apache-2.0
// The demo guard of spec 2 (C10) on the committed enterprise seed: registering Kho's assets proposes the three vendor matches
// the demo shows, the planted bank account is one conflict for Kế toán, and once the head of Kho confirms Vân Khê the staged
// request names the licence Kho already holds. Today is the seed's NOW (01/11/2026); in the database the licence's dates follow
// the install day at the same distance (seed.mts, fromInstall).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NOW, ORG_NAME, UNITS, STAFF, ACCOUNTS, ROLES, CONTACTS, VENDORS, PAYEES, CATEGORIES, ASSETS, BUDGETS, STAGED, EKG_SOURCES,
  KHO_REGISTRATION, history } from '../data/doanh-nghiep/seed.mts'
import { project } from '../server/ekg/project.ts'
import { impactOf } from '../server/ekg/impact.ts'
import { qualityOf } from '../server/ekg/quality.ts'
import { KEY } from '../server/ekg/concepts.ts'
import { sliceOf } from './support/ekg-slice.ts'
import type { LinkRow, QualityItem } from '../server/ekg/types.ts'

const VAN_KHE = 'Vendor:mst:9900100001'
const ANH_DUONG = 'Vendor:mst:9900100004'
const YEAR = Number(NOW.slice(0, 4))
// What server/ekg/sources.ts reads once the head of Kho has approved the registration: active sources, by view.
const rows = (links: LinkRow[] = []) => ({
  orgName: ORG_NAME, units: UNITS, staff: STAFF, budgets: BUDGETS, history: history(),
  registry: [...EKG_SOURCES, KHO_REGISTRATION].sort((a, b) => (a.view < b.view ? -1 : 1)),
  records: { ns_lien_he: CONTACTS, mh_ncc: VENDORS, kt_doi_tuong: PAYEES, kt_loai_chi: CATEGORIES, kho_tai_san: ASSETS }, links, sources: [],
  roles: ROLES, users: ACCOUNTS.map(({ username, roles }) => ({ username, firstName: '', lastName: '', email: '', roles })),
  processes: [], instances: [], openTasks: [], documents: [], revoked: [],
})
function impact(r: typeof STAGED, links: LinkRow[] = []) {
  const items = qualityOf(rows(links))
  const request = { key: KEY.request('staged'), label: r.title, amount: r.amount, unit: r.unit, year: YEAR, submitter: r.submitter,
    process: r.process, category: r.category, vendorTaxCode: r.vendorTaxCode, submittedAt: NOW }
  const slice = sliceOf(project(rows(links)), { exclude: request.key, unit: r.unit, year: YEAR, vendorTaxCode: r.vendorTaxCode,
    category: r.category, process: r.process, submitter: r.submitter }, { conflicts: items.filter((i): i is Extract<QualityItem, { loai: 'xung-dot' }> => i.loai === 'xung-dot'), syncedAt: `${NOW}T01:00:00.000Z` })
  return impactOf({ request, slice, viewer: { username: r.reviewer }, today: NOW })
}

test('registering Kho proposes the three matches the demo shows, each for the head of Kho', () => {
  const gop = qualityOf(rows()).filter((i): i is Extract<QualityItem, { loai: 'gop' }> => i.loai === 'gop')
  assert.deepEqual(gop.map((i) => [i.doi_tuong, i.don_vi, i.noi_dung.candidates.map((c) => `${c.key} ${c.shared}/${c.words}`)]), [
    ['Record:kho_tai_san:TS-001', 'kho', ['Vendor:mst:9900100003 2/2']],
    ['Record:kho_tai_san:TS-002', 'kho', ['Vendor:mst:9900100003 4/4']],
    ['Record:kho_tai_san:TS-003', 'kho', [`${VAN_KHE} 4/4`]],
  ])
  assert.equal(gop[2].noi_dung.title, 'Xác nhận nhà cung cấp: “Phan mem Van Khe” (Kho vận)')
  assert.equal(gop[0].noi_dung.title, 'Xác nhận nhà cung cấp: “An Phat” (Kho vận)', 'the title scripts/e2e-ui.mts waits for')
})

test('the planted bank account is one conflict, for Kế toán, whose head is ketoan', () => {
  const conflicts = qualityOf(rows()).filter((i): i is Extract<QualityItem, { loai: 'xung-dot' }> => i.loai === 'xung-dot')
  assert.deepEqual(conflicts.map((c) => [c.doi_tuong, c.noi_dung.concept, c.noi_dung.master?.view, c.noi_dung.deviating?.view, c.don_vi]),
    [[ANH_DUONG, 'bankAccount', 'mh_ncc', 'kt_doi_tuong', 'ktoan']])
  assert.equal(conflicts[0].noi_dung.title, 'Dữ liệu lệch: Số tài khoản của Quảng cáo Ánh Dương (mẫu)')
  assert.equal(UNITS.find((u) => u.ma_dv === 'ktoan')!.nhom_truong, 'tp-ktoan')
  assert.ok(ACCOUNTS.find((a) => a.username === 'ketoan')!.roles.includes('tp-ktoan'))
})

test('once the head of Kho confirms Vân Khê, the staged request names the licence Kho holds and stays Cao', () => {
  const links: LinkRow[] = [{ view: 'kho_tai_san', record_id: 'TS-003', vendor_key: VAN_KHE, trang_thai: 'dong-y', nguoi: 'tp.kho' }]
  assert.equal(qualityOf(rows(links)).some((i) => i.doi_tuong === 'Record:kho_tai_san:TS-003'), false, 'a confirmed record is not proposed again')
  const i = impact(STAGED, links)
  assert.equal(i.level, 'cao')
  const held = i.factors.find((f) => f.code === 'anomaly.assetHeld')!
  assert.equal(held.level, 'thap')
  assert.equal(held.text, 'Kho vận đang giữ tài sản “Bản quyền phần mềm thiết kế (12 tháng)” của nhà cung cấp này, còn hạn đến 25/11/2026 (TS-003): sắp hết hạn, nhiều khả năng đây là gia hạn.')
  assert.equal(i.factors.some((f) => f.code === 'anomaly.dataConflict'), false, 'Vân Khê has no conflict')
  assert.equal(impact(STAGED).factors.some((f) => f.code === 'anomaly.assetHeld'), false, 'nothing before the confirmation')
})

test('a request paying Ánh Dương meets the conflict, Cao, and no account number is in the answer', () => {
  const i = impact({ ...STAGED, title: 'Quảng cáo mạng xã hội quý 4', amount: 20_000_000, category: 'quang-cao', vendorTaxCode: '9900100004' })
  const c = i.factors.find((f) => f.code === 'anomaly.dataConflict')!
  assert.equal(c.level, 'cao')
  assert.equal(c.text, 'Phòng Mua hàng và Phòng Kế toán ghi hai số tài khoản khác nhau cho Quảng cáo Ánh Dương (mẫu). Phòng Kế toán đang được giao xử lý. Chưa chắc thì yêu cầu bổ sung, hoặc hỏi Phòng Kế toán trước khi duyệt.')
  assert.equal(i.level, 'cao')
  const all = JSON.stringify(i)
  for (const value of ['190355550040', '190355550004', '1903 5555 0004']) assert.equal(all.includes(value), false, value)
})

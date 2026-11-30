// SPDX-License-Identifier: Apache-2.0
// The demo guard (spec A5): the graph built from the committed enterprise seed gives the staged request the impact the demo
// script promises. A change to the seed, the projection or the thresholds that would break the demo fails here first.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NOW, ORG_NAME, UNITS, STAFF, ACCOUNTS, ROLES, CONTACTS, VENDORS, PAYEES, CATEGORIES, BUDGETS, STAGED, EKG_SOURCES, history } from '../data/doanh-nghiep/seed.mts'
import { project } from '../server/ekg/project.ts'
import { impactOf } from '../server/ekg/impact.ts'
import { KEY } from '../server/ekg/concepts.ts'
import { sliceOf } from './support/ekg-slice.ts'

// What server/ekg/sources.ts reads on a fresh enterprise stack: no process definitions or live requests yet, so the staged
// request is the only one in flight, as when the demo starts.
const graph = project({
  orgName: ORG_NAME, units: UNITS, staff: STAFF, budgets: BUDGETS, history: history(), registry: EKG_SOURCES,
  records: { ns_lien_he: CONTACTS, mh_ncc: VENDORS, kt_doi_tuong: PAYEES, kt_loai_chi: CATEGORIES }, sources: [],
  roles: ROLES, users: ACCOUNTS.map(({ username, roles }) => ({ username, firstName: '', lastName: '', email: '', roles })),
  processes: [], instances: [], openTasks: [], documents: [], revoked: [],
})

const request = { key: KEY.request('staged'), label: STAGED.title, amount: STAGED.amount, unit: STAGED.unit, year: Number(NOW.slice(0, 4)),
  submitter: STAGED.submitter, process: STAGED.process, category: STAGED.category, vendorTaxCode: STAGED.vendorTaxCode, submittedAt: NOW }
const slice = sliceOf(graph, { exclude: request.key, unit: request.unit, year: request.year, vendorTaxCode: request.vendorTaxCode,
  category: request.category, process: request.process, submitter: request.submitter }, { syncedAt: `${NOW}T01:00:00.000Z` })
const seen = (viewer: string) => impactOf({ request, slice, viewer: { username: viewer }, today: NOW })

test('the staged request is Cao for the head of Marketing, for the reasons the demo script reads out', () => {
  const impact = seen(STAGED.reviewer)
  assert.equal(impact.level, 'cao')
  assert.deepEqual(impact.factors.map((f) => [f.code, f.level]), [
    ['budget.usage', 'cao'], ['budget.runOut', 'cao'], ['anomaly.sharedContact', 'cao'],
    ['budget.nearThreshold', 'trung-binh'], ['knockon.recurring', 'trung-binh'], ['precedent.insufficient', null],
  ])
  const text = (code: string) => impact.factors.find((f) => f.code === code)!.text
  assert.match(text('budget.usage'), /đã dùng 92% \(555\.000\.000 đ trên 600\.000\.000 đ/)
  assert.match(text('budget.runOut'), /hết vào khoảng 16\/11\/2026, trước cuối năm 45 ngày/)
  assert.match(text('anomaly.sharedContact'), /^Công ty TNHH Phần mềm Vân Khê \(mẫu\) có cùng số điện thoại \(…456\) với nhân viên Trần Thị Thu \(Phòng Kinh doanh\)\./)
  assert.match(text('knockon.recurring'), /^3\/3 khoản chi .* bằng 120% khoản trước: dự kiến khoảng 54\.000\.000 đ vào khoảng 08\/2027/)
})

test('the vendor is one entity from two departments, and no contact value is in the answer', () => {
  assert.deepEqual(slice.vendorRecords.map((r) => [r.key, r.source!.department]),
    [['Record:kt_doi_tuong:DT-001', 'Phòng Kế toán'], ['Record:mh_ncc:NCC-01', 'Phòng Mua hàng']])
  const all = JSON.stringify(seen(STAGED.reviewer))
  for (const value of ['0908123456', '0908 123 456', '908 123 456', 'thu.tran@', '071100001003', '0711 0000 1003']) assert.equal(all.includes(value), false, value)
})

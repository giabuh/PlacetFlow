// SPDX-License-Identifier: Apache-2.0
// The demo guard (spec A5): the graph built from the committed enterprise seed gives the staged request the impact the demo
// script promises. A change to the seed, the projection or the thresholds that would break the demo fails here first.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NOW, ORG_NAME, UNITS, STAFF, ACCOUNTS, ROLES, CONTACTS, VENDORS, PAYEES, CATEGORIES, BUDGETS, STAGED, EKG_SOURCES, history } from '../data/doanh-nghiep/seed.mjs'
import { project } from '../server/ekg/project.js'
import { impactOf } from '../server/ekg/impact.js'
import { KEY } from '../server/ekg/concepts.js'

// What server/ekg/sources.js reads on a fresh enterprise stack: no process definitions or live requests yet, so the staged
// request is the only one in flight, as when the demo starts.
const graph = project({
  orgName: ORG_NAME, units: UNITS, staff: STAFF, budgets: BUDGETS, history: history(), registry: EKG_SOURCES,
  records: { ns_lien_he: CONTACTS, mh_ncc: VENDORS, kt_doi_tuong: PAYEES, kt_loai_chi: CATEGORIES }, sources: [],
  roles: ROLES, users: ACCOUNTS.map(({ username, roles }) => ({ username, firstName: '', lastName: '', email: '', roles })),
  processes: [], instances: [], openTasks: [], documents: [], revoked: [],
})

// api.ekg_slice (sql/009_ekg.sql) over the projected rows, in its order. The enterprise e2e reads the real one.
function sliceOf({ nodes, edges }, p) {
  const live = new Map(nodes.map((n) => [n.key, n]))
  const out = (n) => (n ? { key: n.key, label: n.label, props: n.props } : null)
  const from = (src, kind) => edges.filter((e) => e.src === src && e.kind === kind)
  const vendor = p.vendorTaxCode ? nodes.find((n) => n.kind === 'Vendor' && n.props.taxCodes?.includes(p.vendorTaxCode)) ?? null : null
  return {
    budget: out(live.get(KEY.budget(p.unit, p.year))),
    nextBudget: out(live.get(KEY.budget(p.unit, p.year + 1))),
    unit: out(live.get(KEY.unit(p.unit))),
    submitter: out(nodes.find((n) => n.kind === 'Person' && n.props.username === p.submitter)),
    vendor: out(vendor),
    category: out(live.get(KEY.category(p.category))),
    peers: nodes.filter((n) => n.kind === 'Request' && n.key !== p.exclude && n.props.year >= p.year - 2 && (n.props.unit === p.unit
      || (vendor && n.props.vendor === vendor.key) || (p.category ? n.props.category === p.category : n.props.process === p.process))).map(out),
    vendorRecords: vendor ? edges.filter((e) => e.kind === 'sameAs' && e.dst === vendor.key && live.get(e.src).scope !== 'restricted').map((e) => {
      const ds = live.get(from(e.src, 'fromSource')[0].dst)
      return { ...out(live.get(e.src)), source: { view: ds.props.view, label: ds.label, department: ds.props.department } }
    }) : [],
    contacts: vendor ? from(vendor.key, 'sharesContact').map((e) => {
      const rec = live.get(e.dst)
      const person = from(rec.key, 'sameAs').map((s) => live.get(s.dst)).find((n) => n?.kind === 'Person')
      return { via: e.props.via, tail: e.props.tail, record: { key: rec.key, label: rec.label },
        person: person ? { ...out(person), unitLabel: live.get(KEY.unit(person.props.unit))?.label ?? null } : null }
    }) : [],
    state: { version: 1, syncedAt: `${NOW}T01:00:00.000Z`, error: null, errorAt: null },
  }
}

const request = { key: KEY.request('staged'), label: STAGED.title, amount: STAGED.amount, unit: STAGED.unit, year: Number(NOW.slice(0, 4)),
  submitter: STAGED.submitter, process: STAGED.process, category: STAGED.category, vendorTaxCode: STAGED.vendorTaxCode, submittedAt: NOW }
const slice = sliceOf(graph, { exclude: request.key, unit: request.unit, year: request.year, vendorTaxCode: request.vendorTaxCode,
  category: request.category, process: request.process, submitter: request.submitter })
const seen = (viewer) => impactOf({ request, slice, viewer: { username: viewer }, today: NOW })

test('the staged request is Cao for the head of Marketing, for the reasons the demo script reads out', () => {
  const impact = seen(STAGED.reviewer)
  assert.equal(impact.level, 'cao')
  assert.deepEqual(impact.factors.map((f) => [f.code, f.level]), [
    ['budget.usage', 'cao'], ['budget.runOut', 'cao'], ['anomaly.sharedContact', 'cao'],
    ['budget.nearThreshold', 'trung-binh'], ['knockon.recurring', 'trung-binh'], ['precedent.insufficient', null],
  ])
  const text = (code) => impact.factors.find((f) => f.code === code).text
  assert.match(text('budget.usage'), /đã dùng 92% \(555\.000\.000 đ trên 600\.000\.000 đ/)
  assert.match(text('budget.runOut'), /hết vào khoảng 16\/11\/2026, trước cuối năm 45 ngày/)
  assert.match(text('anomaly.sharedContact'), /^Công ty TNHH Phần mềm Vân Khê \(mẫu\) có cùng số điện thoại \(…456\) với nhân viên Trần Thị Thu \(Phòng Kinh doanh\)\./)
  assert.match(text('knockon.recurring'), /^3\/3 khoản chi .* bằng 120% khoản trước: dự kiến khoảng 54\.000\.000 đ vào khoảng 08\/2027/)
})

test('the vendor is one entity from two departments, and no contact value is in the answer', () => {
  assert.deepEqual(slice.vendorRecords.map((r) => [r.key, r.source.department]),
    [['Record:kt_doi_tuong:DT-001', 'Phòng Kế toán'], ['Record:mh_ncc:NCC-01', 'Phòng Mua hàng']])
  const all = JSON.stringify(seen(STAGED.reviewer))
  for (const value of ['0908123456', '0908 123 456', '908 123 456', 'thu.tran@', '071100001003', '0711 0000 1003']) assert.equal(all.includes(value), false, value)
})

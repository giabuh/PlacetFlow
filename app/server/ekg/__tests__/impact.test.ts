// SPDX-License-Identifier: Apache-2.0
// Each dimension of "what if I approve this", at its edges: the usage bands, run-out, the head's threshold, too few
// precedents, splitting, shared contacts, self-review, a first vendor, recurring cost, the requests left waiting.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { impactOf } from '../impact.ts'
import { goiYOf } from '../../tro-ly/goi-y.ts'
import type { ImpactComputed, ImpactFactor, ImpactSlice, RequestFacts, SliceBudget, SliceConflict, SlicePeer } from '../types.ts'

const V = 'Vendor:mst:9900100001'
const B = { key: 'Budget:mkt:2026', label: 'Ngân sách Phòng Marketing 2026', props: { unit: 'mkt', year: 2026, limit: 600_000_000, headThreshold: 50_000_000 } }
const NEXT = { key: 'Budget:mkt:2027', label: 'Ngân sách Phòng Marketing 2027', props: { unit: 'mkt', year: 2027, limit: 650_000_000, headThreshold: 50_000_000 } }
const REQUEST: RequestFacts = { key: 'Request:pi:p1', label: 'Mua bản quyền', amount: 45_000_000, unit: 'mkt', year: 2026, submitter: 'nv.mkt', process: 'mua-sam',
  category: 'phan-mem', vendorTaxCode: '9900100001', submittedAt: '2026-11-01' }
let n = 0
const peer = (props: Partial<SlicePeer['props']>): SlicePeer => ({ key: `Request:import:T-${String(++n).padStart(3, '0')}`, label: `Khoản ${n}`, props: {
  unit: 'mkt', year: Number((props.submittedAt ?? '2026-06-01').slice(0, 4)), process: 'mua-sam', category: 'quang-cao', vendor: null, submitter: 'nv.mkt',
  status: 'approved', sentBack: false, reasons: [], amount: 1_000_000, submittedAt: '2026-06-01', ...props,
  decidedAt: props.decidedAt ?? props.submittedAt ?? '2026-06-01' } })
const slice = (over: Partial<ImpactSlice> = {}): ImpactSlice => ({ budget: B, nextBudget: NEXT, unit: { key: 'Unit:mkt', label: 'Phòng Marketing', props: {} }, submitter: null,
  vendor: { key: V, label: 'Vân Khê (mẫu)', props: { taxCodes: ['9900100001'], bankAccounts: [] } },
  category: { key: 'Category:phan-mem', label: 'Phần mềm, bản quyền', props: {} }, peers: [], vendorRecords: [], contacts: [], state: { version: 1 }, ...over })
const run = (over: Partial<ImpactSlice> = {}, r: Partial<RequestFacts> = {}, viewer = 'tp.mkt'): ImpactComputed => impactOf({ request: { ...REQUEST, ...r }, slice: slice(over), viewer: { username: viewer }, today: '2026-11-01' })
const factor = (i: ImpactComputed, code: string): ImpactFactor | undefined => i.factors.find((f) => f.code === code)
// The design-software renewals of the demo: three, each followed 9-10 months later by one 20% higher.
const RENEWALS = ([['2025-11-25', 40e6], ['2025-12-15', 12e6], ['2026-01-12', 8e6], ['2026-09-14', 48e6], ['2026-10-03', 14.4e6], ['2026-10-12', 9.6e6]] as Array<[string, number]>)
  .map(([submittedAt, amount]) => peer({ submittedAt, amount, vendor: V, category: 'phan-mem' }))

test('budget used after approval: < 70% thấp, < 90% trung bình, up to 100% cao, over it nghiêm trọng', () => {
  for (const [approved, level] of [[369e6, 'thap'], [375e6, 'trung-binh'], [495e6, 'cao'], [555e6, 'cao'], [561e6, 'nghiem-trong']] as Array<[number, string]>) {
    assert.equal(factor(run({ peers: [peer({ amount: approved, submittedAt: '2026-03-01' })] }), 'budget.usage')!.level, level, `${approved}`)
  }
  const i = run({ peers: [peer({ amount: 300e6, submittedAt: '2026-03-01' }), peer({ amount: 100e6, status: 'pending', submittedAt: '2026-10-30' })] })
  assert.deepEqual(i.budget, { limit: 600e6, approved: 300e6, pending: 100e6, amount: 45e6, remaining: 255e6, runOut: null, yearEnd: '2026-12-31' })
  assert.match(factor(i, 'budget.usage')!.text, /^Ngân sách Phòng Marketing 2026 sẽ dùng 57% nếu duyệt \(345\.000\.000 đ trên 600\.000\.000 đ\)\.$/)
  assert.deepEqual(factor(i, 'budget.usage')!.path.at(-1), { fact: 'đã duyệt 300.000.000 đ, khoản này 45.000.000 đ, hạn mức 600.000.000 đ' }, 'the basis says from what, not the share again')
})

test('a request whose figures a step may not read counts in the budget and is named, priced and compared nowhere', () => {
  const secret = { hidden: true, category: null, vendor: null }
  const hidden = [peer({ ...secret, amount: 123_456_789, submittedAt: '2026-10-30', status: 'pending' }), peer({ ...secret, amount: 400e6, submittedAt: '2026-10-29' })]
  const i = run({ peers: [...hidden, ...RENEWALS] }, { category: null })
  assert.deepEqual([i.budget!.pending, i.budget!.approved], [123_456_789, 480e6])
  assert.ok(factor(i, 'budget.crowded'), 'the waiting ones are still told')
  const told = JSON.stringify([i.price, i.graph, i.factors.filter((f) => f.dimension !== 'budget' && f.code !== 'knockon.pendingShortfall'), i.factors.map((f) => f.related)])
  for (const p of hidden) assert.ok(!told.includes(p.key) && !told.includes(p.label + '"') && !told.includes(String(p.props.amount)))
  assert.deepEqual(factor(i, 'precedent.similar'), factor(run({ peers: RENEWALS }, { category: null }), 'precedent.similar'))
})

test('a huge waiting request does not make a small one serious: the crowded budget is a factor of its own', () => {
  const spent = peer({ amount: 100e6, submittedAt: '2026-03-01' })
  const huge = peer({ amount: 900e6, status: 'pending', submittedAt: '2026-10-30' })
  const i = run({ peers: [spent, huge] }, { amount: 5e6 })
  assert.equal(factor(i, 'budget.usage')!.level, 'thap')
  assert.equal(i.level, 'trung-binh')
  assert.equal(factor(i, 'budget.crowded')!.level, 'trung-binh')
  assert.match(factor(i, 'budget.crowded')!.text, /1 đề nghị khác đang chờ \(900\.000\.000 đ\).*còn lại \(500\.000\.000 đ\), dù có duyệt khoản này hay không/)
  assert.equal(factor(i, 'knockon.pendingShortfall'), undefined)
  // This one takes what the waiting ones would have fitted into: that is its own doing.
  const own = run({ peers: [spent, peer({ amount: 480e6, status: 'pending', submittedAt: '2026-10-30' })] })
  assert.equal(factor(own, 'budget.crowded'), undefined)
  assert.match(factor(own, 'knockon.pendingShortfall')!.text, /còn 455\.000\.000 đ, không đủ cho 1 đề nghị/)
  assert.equal(run({ peers: [spent, huge] }, { amount: 501e6 }).level, 'nghiem-trong', 'the huge one itself still is')
})

test('no budget for the unit and year: the dimension says so and has no level', () => {
  const i = run({ budget: null, vendor: null }, { vendorTaxCode: null })
  assert.equal(factor(i, 'budget.none')!.level, null)
  assert.equal(i.budget, null)
  assert.equal(i.level, null, 'nothing else has a level here')
})

test('run-out: at the speed of the last 90 days, more than 30 days before year end is cao; no spending, no projection', () => {
  const fast = ['2026-08-10', '2026-08-25', '2026-09-10', '2026-09-25', '2026-10-10', '2026-10-25'].map((d) => peer({ amount: 80e6, submittedAt: d }))
  const i = run({ peers: fast })
  assert.equal(i.budget!.runOut, '2026-11-15')
  assert.equal(factor(i, 'budget.runOut')!.level, 'cao')
  assert.match(factor(i, 'budget.runOut')!.text, /15\/11\/2026, trước cuối năm 46 ngày/)
  const slow = run({ peers: [peer({ amount: 480e6, submittedAt: '2026-03-01' })] })
  assert.equal(slow.budget!.runOut, null)
  assert.equal(factor(slow, 'budget.runOut'), undefined)
})

test('budget year: approved spending counts by the year it was decided, pending by the year it was sent', () => {
  const dec = peer({ amount: 100e6, submittedAt: '2025-12-29', decidedAt: '2026-01-05' })
  const old = peer({ amount: 70e6, submittedAt: '2025-12-20', decidedAt: '2025-12-28' })
  const pend = peer({ amount: 30e6, submittedAt: '2026-10-01', status: 'pending' })
  const i = run({ peers: [dec, old, pend] })
  assert.equal(i.budget!.approved, 100e6, 'sent in 2025, decided in 2026: counts; decided in 2025: does not')
  assert.equal(i.budget!.pending, 30e6)
})

test('within 90% of the head\'s threshold, below it: trung bình', () => {
  assert.equal(factor(run({}, { amount: 45e6 }), 'budget.nearThreshold')!.level, 'trung-binh')
  assert.equal(factor(run({}, { amount: 44.9e6 }), 'budget.nearThreshold'), undefined)
  assert.equal(factor(run({}, { amount: 50e6 }), 'budget.nearThreshold')!.level, 'trung-binh', 'the rules send up only what is above it: the head still decides here')
  assert.equal(factor(run({}, { amount: 50_000_001 }), 'budget.nearThreshold'), undefined, 'above it goes up a level by rule, not here')
})

test('precedents: fewer than 3 is not enough; half of them refused or sent back is cao, with the reasons', () => {
  const similar = (status: string, reasons: string[] = []) => peer({ category: 'phan-mem', amount: 40e6, submittedAt: '2026-05-01', status, reasons })
  assert.equal(factor(run({ peers: [similar('approved'), similar('approved')] }), 'precedent.insufficient')!.level, null)
  const bad = run({ peers: [similar('rejected', ['Thiếu báo giá']), similar('returned', ['Thiếu báo giá']), similar('approved')] })
  assert.equal(factor(bad, 'precedent.similar')!.level, 'cao')
  assert.match(factor(bad, 'precedent.similar')!.text, /2\/3 đề nghị tương tự .*"Thiếu báo giá"/)
  assert.equal(factor(bad, 'precedent.similar')!.related.length, 3)
  assert.equal(factor(run({ peers: [similar('approved'), similar('approved'), similar('approved')] }), 'precedent.similar')!.level, 'thap')
  const old = peer({ category: 'phan-mem', amount: 40e6, submittedAt: '2025-10-31' })
  assert.equal(factor(run({ peers: [similar('approved'), similar('approved'), old] }), 'precedent.insufficient')!.facts.similar, 2, 'older than 12 months')
})

test('an amount above 90% of the same kind approved in the unit (at least 5): trung bình', () => {
  const peers = [1, 2, 3, 4, 5].map((m) => peer({ category: 'phan-mem', amount: m * 1e6, submittedAt: `2026-0${m}-10` }))
  assert.equal(factor(run({ peers }, { amount: 6e6 }), 'precedent.highAmount')!.level, 'trung-binh')
  assert.equal(factor(run({ peers: peers.slice(1) }, { amount: 6e6 }), 'precedent.highAmount'), undefined, 'four are not enough')
})

test('split: requests to the same vendor in the 14 days before, each under the threshold, together over it', () => {
  const i = run({ peers: [peer({ vendor: V, amount: 20e6, submittedAt: '2026-10-25' }), peer({ vendor: V, amount: 15e6, submittedAt: '2026-10-18', status: 'pending' })] }, { amount: 20e6 })
  assert.equal(factor(i, 'anomaly.split')!.level, 'cao')
  assert.match(factor(i, 'anomaly.split')!.text, /cộng với 2 đề nghị khác trong 14 ngày là 55\.000\.000 đ, vượt mức trưởng phòng được tự duyệt \(50\.000\.000 đ\)/)
  assert.equal(factor(run({ peers: [peer({ vendor: V, amount: 20e6, submittedAt: '2026-10-25' }), peer({ vendor: V, amount: 15e6, submittedAt: '2026-10-17' })] }, { amount: 20e6 }), 'anomaly.split'),
    undefined, '15 days before is outside the window')
  assert.equal(factor(run({ peers: [peer({ vendor: V, amount: 20e6, submittedAt: '2026-10-25' }), peer({ vendor: V, amount: 15e6, submittedAt: '2026-10-18', status: 'rejected' })] }, { amount: 20e6 }), 'anomaly.split'),
    undefined, 'a rejected request is no part of a split')
})

test('split: exactly the threshold is not over it, and a part of exactly the threshold is one the head decides', () => {
  const split = (amount: number, mine = 20e6) => factor(run({ peers: [peer({ vendor: V, amount, submittedAt: '2026-10-25' })] }, { amount: mine }), 'anomaly.split')
  assert.equal(split(30e6), undefined, 'together 50.000.000 of 50.000.000')
  assert.equal(split(30_000_001)!.facts.total, 50_000_001)
  assert.ok(split(50e6) && split(20e6, 50e6))
  assert.equal(split(20e6, 50_000_001), undefined, 'the directors decide this one anyway')
})

test('a split is of one department: what others buy from the same supplier, or the rest of the same process, is none of it', () => {
  const near = { submittedAt: '2026-10-25', submitter: 'nv.kho', unit: 'kho' }
  const split = (peers: SlicePeer[], r: Partial<RequestFacts> = {}) => factor(run({ peers }, { amount: 20e6, ...r }), 'anomaly.split')
  assert.equal(split([peer({ ...near, vendor: V, amount: 35e6 }), peer({ ...near, category: 'phan-mem', amount: 35e6 })]), undefined, 'another department')
  assert.equal(split([peer({ ...near, unit: 'mkt', category: 'phan-mem', amount: 35e6 })])!.facts.count, 1, 'a colleague, the same kind of cost')
  assert.equal(split([peer({ ...near, submitter: 'nv.mkt', vendor: V, amount: 35e6 })])!.facts.count, 1, 'the same sender, charged to another unit')
  assert.equal(split([peer({ ...near, unit: 'mkt', amount: 35e6 })]), undefined, 'the same department, another supplier and kind')
  assert.equal(split([peer({ ...near, unit: 'mkt', category: null, amount: 35e6 })], { category: null }), undefined, 'a process is no kind of cost for a whole department')
  assert.equal(split([peer({ submittedAt: '2026-10-25', category: null, amount: 35e6 })], { category: null })!.facts.count, 1, 'but for one sender it is all there is to go by')
})

test('a shared contact: cao with an employee, nghiêm trọng with the submitter or the reviewer; the value stays masked', () => {
  const contact = (username: string | null) => [{ via: 'phone', tail: '456', record: { key: 'Record:ns_lien_he:NV-KD-03', label: 'Liên hệ cá nhân: NV-KD-03' },
    person: { key: 'Person:cb:NV-KD-03', label: 'Trần Thị Thu', props: { username }, unitLabel: 'Phòng Kinh doanh' } }]
  const other = factor(run({ contacts: contact(null) }), 'anomaly.sharedContact')!
  assert.equal(other.level, 'cao')
  assert.match(other.text, /Vân Khê \(mẫu\) có cùng số điện thoại \(…456\) với nhân viên Trần Thị Thu \(Phòng Kinh doanh\)\. Cần kiểm tra, chưa phải kết luận sai phạm\./)
  assert.ok(!/0908|123/.test(JSON.stringify(other)), 'only the last three characters')
  assert.equal(factor(run({ contacts: contact('nv.mkt') }), 'anomaly.sharedContact')!.level, 'nghiem-trong')
  const me = factor(run({ contacts: contact('tp.mkt') }), 'anomaly.sharedContact')!
  assert.equal(me.level, 'nghiem-trong')
  assert.match(me.text, /với chính bạn/)
})

test('the reviewer is the submitter: nghiêm trọng', () => {
  assert.equal(factor(run({}, {}, 'nv.mkt'), 'anomaly.selfReview')!.level, 'nghiem-trong')
  assert.equal(factor(run(), 'anomaly.selfReview'), undefined)
})

test('a first payment to a vendor of at least half the threshold: trung bình', () => {
  assert.equal(factor(run({}, { amount: 25e6 }), 'anomaly.newVendor')!.level, 'trung-binh')
  assert.equal(factor(run({ peers: [peer({ vendor: V, submittedAt: '2026-02-01' })] }, { amount: 25e6 }), 'anomaly.newVendor'), undefined)
  assert.equal(factor(run({}, { amount: 24e6 }), 'anomaly.newVendor'), undefined)
})

test('recurring cost: past renewals predict the next one, measured against next year\'s budget', () => {
  const i = run({ peers: RENEWALS })
  const f = factor(i, 'knockon.recurring')!
  assert.equal(f.level, 'trung-binh')
  assert.deepEqual([f.facts.past, f.facts.followed, f.facts.expected, f.facts.when], [3, 3, 54_000_000, '2027-08-20'])
  assert.match(f.text, /^Khoảng 10 tháng sau thường có khoản tiếp theo, chừng 54\.000\.000 đ \(8% Ngân sách Phòng Marketing 2027\)\.$/)
  assert.equal(factor(i, 'anomaly.split'), undefined, 'the last renewal is 20 days before: not a split')
  assert.equal(factor(i, 'precedent.insufficient')!.facts.similar, 2)
  assert.equal(factor(run({ peers: RENEWALS.slice(1) }), 'knockon.recurring'), undefined, 'two past renewals are not a pattern')
})

test('requests left waiting: what remains after approval does not cover them', () => {
  const i = run({ peers: [peer({ amount: 500e6, submittedAt: '2026-03-01' }), peer({ amount: 80e6, status: 'pending', submittedAt: '2026-10-28' })] })
  assert.equal(factor(i, 'knockon.pendingShortfall')!.level, 'cao')
  assert.match(factor(i, 'knockon.pendingShortfall')!.text, /còn 55\.000\.000 đ, không đủ cho 1 đề nghị đang chờ \(80\.000\.000 đ\)/)
})

test('the requests that wait beside this one are named with their amounts; one whose figures may not be read is only counted', () => {
  const waiting = (props: Partial<SlicePeer['props']>, label: string) => ({ ...peer({ status: 'pending', submittedAt: '2026-10-28', ...props }), label })
  const i = run({ peers: [peer({ amount: 500e6, submittedAt: '2026-03-01' }), waiting({ amount: 30e6 }, 'Thuê gian hàng'), waiting({ amount: 40e6 }, 'In tờ rơi'), waiting({ amount: 20e6, hidden: true, category: null, vendor: null }, 'SECRET')] })
  const { path } = factor(i, 'knockon.pendingShortfall')!
  assert.deepEqual(path.at(-1), { fact: 'đang chờ: In tờ rơi (40.000.000 đ), Thuê gian hàng (30.000.000 đ), 1 đề nghị khác' })
  assert.ok(!JSON.stringify(i).includes('SECRET'))
})

test('a waiting request that the reader cannot open is named in the warning with who has it; one of their own work is not', () => {
  const waiting = (key: string, label: string, amount: number, hidden = false) => ({ ...peer({ status: 'pending', submittedAt: '2026-10-28', amount, ...(hidden && { hidden: true, category: null, vendor: null }) }), key, label })
  const peers = [peer({ amount: 500e6, submittedAt: '2026-03-01' }), waiting('Request:pi:a', 'Mua 6 máy tính', 96e6), waiting('Request:pi:b', 'In tờ rơi', 9e6), waiting('Request:pi:c', 'SECRET', 5e6, true)]
  const impactWith = (held?: Map<string, { who: string | null; opens: boolean }>) => impactOf({ request: { ...REQUEST, amount: 20e6 }, slice: slice({ peers }), viewer: { username: 'tp.mkt' }, today: '2026-11-01', held })
  const held = new Map([['Request:pi:a', { who: 'Ban Giám đốc đang xem', opens: false }], ['Request:pi:b', { who: 'Trưởng phòng Marketing đang xem', opens: true }], ['Request:pi:c', { who: 'Phòng Kho đang xem', opens: false }]])
  const told = factor(impactWith(held), 'budget.crowded')!
  assert.match(told.text, /hay không\. “Mua 6 máy tính”: Ban Giám đốc đang xem, bạn không mở được\.$/)
  assert.deepEqual(told.path.at(-1), { fact: 'đang chờ: Mua 6 máy tính (96.000.000 đ), In tờ rơi (9.000.000 đ), 1 đề nghị khác' })
  assert.doesNotMatch(JSON.stringify(impactWith(held)), /SECRET|Phòng Kho/)
  assert.match(factor(impactWith(new Map([['Request:pi:a', { who: null, opens: false }]])), 'budget.crowded')!.text, /“Mua 6 máy tính”: bạn không mở được\.$/)
  assert.doesNotMatch(factor(impactWith(), 'budget.crowded')!.text, /mở được/, 'nothing is said that was not read')
})

test('of factors as grave as each other, a split purchase and a supplier\'s two bank accounts come before the budget and the precedents', () => {
  const refused = [1, 2, 3].map((m) => peer({ category: 'phan-mem', amount: 20e6, submittedAt: `2026-0${m}-10`, status: 'rejected' }))
  const i = run({ peers: [peer({ amount: 540e6, submittedAt: '2026-03-01' }), peer({ vendor: V, amount: 40e6, submittedAt: '2026-10-25', status: 'pending' }), ...refused],
    conflicts: [{ concept: 'bankAccount', master: 'Phòng Mua hàng', deviating: 'Phòng Kế toán', state: 'mo' }] }, { amount: 20e6 })
  assert.deepEqual(i.factors.filter((f) => f.level === 'cao').slice(0, 4).map((f) => f.code), ['anomaly.split', 'anomaly.dataConflict', 'budget.usage', 'precedent.similar'])
  assert.equal(goiYOf(i).ketLuan, 'Cần xem kỹ: có thể chia nhỏ, cộng lại 60 tr')
})

test('an earlier request is called approved only when a review step is known to have decided', () => {
  const words = (reviewed?: boolean) => run({ peers: [1, 2, 3, 4, 5].map((m) => peer({ category: 'phan-mem', amount: m * 1e6, submittedAt: `2026-0${m}-10`, ...(reviewed !== undefined && { reviewed }) })) }, { amount: 6e6 })
    .graph.nodes.filter((x) => x.id.startsWith('Request:import:')).map((x) => x.facts!.split(' · ').at(-1))
  assert.deepEqual([...new Set(words(true))], ['đã duyệt'])
  for (const unknown of [false, undefined]) assert.deepEqual([...new Set(words(unknown))], ['hoàn thành'])
})

test('the level is the highest factor, which comes first; the graph is small, sourced and holds no props', () => {
  const contacts = [{ via: 'phone', tail: '456', record: { key: 'Record:ns_lien_he:NV-KD-03', label: 'Liên hệ cá nhân: NV-KD-03' },
    person: { key: 'Person:cb:NV-KD-03', label: 'Trần Thị Thu', props: { username: null }, unitLabel: 'Phòng Kinh doanh' } }]
  const vendorRecords = Array.from({ length: 30 }, (_, k) => ({ key: `Record:mh_ncc:N${k}`, label: `Nhà cung cấp: N${k}`, props: { view: 'mh_ncc', id: `N${k}` },
    source: { view: 'mh_ncc', label: 'Nhà cung cấp', department: 'Mua hàng' } }))
  const i = run({ peers: RENEWALS, contacts, vendorRecords })
  assert.equal(i.level, 'cao')
  assert.equal(i.factors[0].level, 'cao')
  assert.ok(i.graph.nodes.length <= 25)
  assert.deepEqual(i.graph.nodes[0], { id: 'Request:pi:p1', label: 'Mua bản quyền', kind: 'Request', ring: 0, from: 'Hồ sơ đang duyệt', facts: '45.000.000 đ · 01/11/2026' })
  assert.ok(i.graph.nodes.every((x) => !('props' in x) && x.from))
  const ids = new Set(i.graph.nodes.map((x) => x.id))
  assert.ok(i.graph.edges.every((e) => ids.has(e.source) && ids.has(e.target)))
  assert.equal(i.graph.nodes.find((x) => x.id === 'Record:mh_ncc:N0')!.from, 'Mua hàng · mh_ncc · N0')
})

test('spec 2: an asset another department holds from this vendor — renewal soon, duplicate later, nothing once expired or unrelated', () => {
  const asset = (expiresAt: string, name = 'Bản quyền phần mềm thiết kế (12 tháng)') => ({ key: 'Record:kho_tai_san:TS-003', label: 'Tài sản: TS-003',
    props: { view: 'kho_tai_san', id: 'TS-003', name, purchasedAt: '2025-11-25', expiresAt }, source: { view: 'kho_tai_san', label: 'Tài sản', department: 'Kho vận' } })
  const r = { label: 'Mua bản quyền phần mềm thiết kế' }
  const soon = factor(run({ assets: [asset('2026-11-25')] }, r), 'anomaly.assetHeld')!
  assert.equal(soon.level, 'thap')
  assert.equal(soon.text, 'Kho vận đang giữ tài sản “Bản quyền phần mềm thiết kế (12 tháng)” của nhà cung cấp này, còn hạn đến 25/11/2026 (TS-003): sắp hết hạn, nhiều khả năng đây là gia hạn.')
  assert.deepEqual(soon.related, ['Record:kho_tai_san:TS-003'])
  assert.deepEqual(soon.path.map((s) => (s as { node?: string }).node ?? (s as { edge?: string }).edge ?? (s as { fact?: string }).fact), ['Request:pi:p1', 'pays', V, 'suppliedBy', 'Record:kho_tai_san:TS-003', 'Kho vận'])
  const later = factor(run({ assets: [asset('2027-06-01')] }, r), 'anomaly.assetHeld')!
  assert.equal(later.level, 'trung-binh')
  assert.match(later.text, /còn hạn đến 01\/06\/2027 \(TS-003\): kiểm tra có mua trùng không\.$/)
  assert.equal(factor(run({ assets: [asset('2026-10-31')] }, r), 'anomaly.assetHeld'), undefined, 'expired the day before')
  assert.equal(factor(run({ assets: [asset('2026-11-25', 'Máy in màu A3')] }, r), 'anomaly.assetHeld'), undefined, 'another thing')
  const g = run({ assets: [asset('2026-11-25')] }, r).graph
  assert.ok(g.nodes.some((n) => n.id === 'Record:kho_tai_san:TS-003' && n.from === 'Kho vận · kho_tai_san · TS-003'))
  assert.ok(g.edges.some((e) => e.source === 'Record:kho_tai_san:TS-003' && e.target === V && e.kind === 'suppliedBy'))
})

test('spec 2: a key value the departments record differently — assigned, reported fixed, and with no master to ask', () => {
  const c = (over?: Partial<SliceConflict>): SliceConflict => ({ concept: 'bankAccount', master: 'Phòng Mua hàng', deviating: 'Phòng Kế toán', state: 'mo', ...over })
  const open = factor(run({ conflicts: [c()] }), 'anomaly.dataConflict')!
  assert.equal(open.level, 'cao')
  assert.equal(open.text, 'Phòng Mua hàng và Phòng Kế toán ghi hai số tài khoản khác nhau cho Vân Khê (mẫu). Phòng Kế toán đang được giao xử lý. Chưa chắc thì yêu cầu bổ sung, hoặc hỏi Phòng Kế toán trước khi duyệt.')
  assert.match(factor(run({ conflicts: [c({ state: 'cho-kiem-tra' })] }), 'anomaly.dataConflict')!.text, /\. Phòng Kế toán đã báo sửa, đang chờ kiểm tra lại\. Chưa chắc thì/)
  assert.equal(factor(run({ conflicts: [c({ concept: 'taxCode', master: null, deviating: null })] }), 'anomaly.dataConflict')!.text,
    'Các phòng ghi mã số thuế của Vân Khê (mẫu) khác nhau, chưa rõ bên nào đúng. Chưa chắc thì yêu cầu bổ sung trước khi duyệt.')
  assert.equal(factor(run({ conflicts: [c({ master: 'Phòng Mua hàng', deviating: 'Phòng Mua hàng', masterSource: 'Nhà cung cấp', deviatingSource: 'Nhà cung cấp (phần mềm Mua hàng)' })] }), 'anomaly.dataConflict')!.text,
    'Hai nguồn của Phòng Mua hàng (“Nhà cung cấp” và “Nhà cung cấp (phần mềm Mua hàng)”) ghi hai số tài khoản khác nhau cho Vân Khê (mẫu). Phòng Mua hàng đang được giao xử lý. Chưa chắc thì yêu cầu bổ sung, hoặc hỏi Phòng Mua hàng trước khi duyệt.')
  assert.equal(factor(run({ conflicts: [c({ master: 'Phòng Mua hàng', deviating: 'Phòng Mua hàng' })] }), 'anomaly.dataConflict')!.text,
    'Hai nguồn của Phòng Mua hàng ghi hai số tài khoản khác nhau cho Vân Khê (mẫu). Phòng Mua hàng đang được giao xử lý. Chưa chắc thì yêu cầu bổ sung, hoặc hỏi Phòng Mua hàng trước khi duyệt.')
  assert.equal(run({ conflicts: [c()] }).level, 'cao', 'it alone raises the level')
  assert.equal(run().factors.some((f) => f.code === 'anomaly.dataConflict' || f.code === 'anomaly.assetHeld'), false, 'a spec 1 slice has neither')
})

test('a budget with a limit of 0 is no budget: no usage share, no recurring share, never "Infinity"', () => {
  const zero = (x: SliceBudget): SliceBudget => ({ ...x, props: { ...x.props, limit: 0 } })
  const i = run({ budget: zero(B), nextBudget: zero(NEXT), peers: RENEWALS })
  assert.equal(factor(i, 'budget.usage'), undefined)
  assert.equal(factor(i, 'budget.none')!.level, null)
  assert.equal(i.budget, null)
  assert.equal(factor(i, 'knockon.recurring')!.level, null)
  assert.equal(i.factors.some((f) => /Infinity/.test(f.text)), false)
  assert.match(factor(run({ nextBudget: zero(NEXT), peers: RENEWALS }), 'knockon.recurring')!.text, /\(\d+% Ngân sách Phòng Marketing 2026\)\./, 'a 0 limit next year falls back to this year')
})

test('a contact record keyed by its phone number is named by its source: the number is in no text, label or node id', () => {
  const contacts = [{ via: 'email', tail: 'n', record: { key: 'Record:ns_lien_he:0908123456', label: 'Liên hệ cá nhân: 0908123456' }, person: null }]
  const i = run({ contacts })
  const f = factor(i, 'anomaly.sharedContact')!
  assert.match(f.text, /với một hồ sơ liên hệ của Phòng Nhân sự \(Liên hệ cá nhân\)\./)
  assert.equal(JSON.stringify(i).includes('0908123456'), false, 'nor in the path or the graph')
  const node = i.graph.nodes.find((n) => n.kind === 'Record')!
  assert.deepEqual([node.label, i.graph.edges.some((e) => e.target === node.id && e.kind === 'sharesContact')], ['Liên hệ cá nhân', true])
  assert.equal(f.path.some((s) => (s as { node?: string }).node === node.id), true, 'the factor path and the graph name the same node')
})

test('a limit of 0 keeps the head\'s threshold: split, first vendor and near-threshold still fire; the budget node agrees with the factors', () => {
  const zero = { ...B, props: { ...B.props, limit: 0 } }
  const split = run({ budget: zero, peers: [peer({ vendor: V, amount: 20e6, submittedAt: '2026-10-25' }), peer({ vendor: V, amount: 15e6, submittedAt: '2026-10-18', status: 'pending' })] }, { amount: 20e6 })
  assert.equal(factor(split, 'anomaly.split')!.level, 'cao')
  assert.equal(factor(run({ budget: zero }, { amount: 25e6 }), 'anomaly.newVendor')!.level, 'trung-binh')
  assert.equal(factor(split, 'budget.usage'), undefined)
  assert.equal(factor(split, 'knockon.pendingShortfall'), undefined, 'no shortfall against a limit that is not set')
  assert.equal(split.graph.nodes.some((n) => n.id === B.key), false, 'no budget node when no factor points at it')
  const near = run({ budget: zero }, { amount: 45e6 })
  assert.equal(factor(near, 'budget.nearThreshold')!.level, 'trung-binh')
  const node = near.graph.nodes.find((n) => n.id === B.key)!
  assert.equal(node.facts, 'Mức trưởng phòng được duyệt 50.000.000 đ', 'the node the threshold factor points at says no limit')
  for (const i of [split, near]) assert.equal(JSON.stringify(i).includes('Infinity') || JSON.stringify(i).includes('Hạn mức 0'), false)
  // Precedents of the same unit and year, with no vendor: drawn against the category, not the budget node left out.
  const precedents = run({ budget: zero, peers: [1, 2, 3].map((m) => peer({ amount: 30e6, category: 'phan-mem', submittedAt: `2026-0${m}-01` })) }, { amount: 30e6 })
  assert.equal(factor(precedents, 'precedent.similar')!.level, 'thap')
  for (const i of [split, near, precedents]) {
    const linked = new Set(i.graph.edges.flatMap((e) => [e.source, e.target]))
    assert.deepEqual(i.graph.nodes.filter((n) => n.id !== REQUEST.key && !linked.has(n.id)).map((n) => n.id), [], 'every node has an edge')
  }
})

test('price: the median of the same kind approved for the unit in 12 months, and how far this amount is from it', () => {
  const past = ([['2026-02-01', 38e6], ['2026-05-01', 40e6], ['2026-08-01', 42e6]] as Array<[string, number]>)
    .map(([submittedAt, amount]) => peer({ submittedAt, amount, category: 'phan-mem' }))
  const i = run({ peers: [...past, peer({ submittedAt: '2026-09-01', amount: 99e6, category: 'quang-cao' }),
    peer({ submittedAt: '2026-09-02', amount: 41e6, category: 'phan-mem', status: 'rejected' })] })
  assert.deepEqual(i.price, { amounts: [38e6, 40e6, 42e6], median: 40e6, amount: 45e6, diff: 0.125 })
  assert.equal(run({ peers: past.slice(0, 2) }).price, null, 'fewer than 3 approved: no price signal')
})

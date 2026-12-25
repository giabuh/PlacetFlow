// SPDX-License-Identifier: Apache-2.0
// What happens if this request is approved (spec B6): factors in four dimensions, each with its numbers and the graph path
// that proves it. The level is the highest factor (no weighted sum, so "why Cao?" always points at one factor). Pure: the
// request's facts, the graph slice around it, who is looking and today's date in, the same answer out. Spec 2 adds an asset another department holds from the vendor and a key value the departments record differently.
import { T } from './thresholds.ts'
import { CONCEPT_LABEL, foldName } from './concepts.ts'
import { highest, vnd, pct, day, month, statusWord } from './format.ts'
import { daysBetween, addDays } from './dates.ts'
import type {
  ConflictSideInput,
  ConflictSides,
  ImpactBudget,
  ImpactComputed,
  ImpactDimension,
  ImpactFactor,
  ImpactGraph,
  ImpactGraphEdge,
  ImpactGraphNode,
  ImpactLevel,
  ImpactPathStep,
  ImpactSlice,
  RequestFacts,
  SliceContact,
  SlicePeer,
} from './types.ts'

const DIMENSIONS: ImpactDimension[] = ['budget', 'precedent', 'anomaly', 'knockon']
// Of factors as grave as each other, these are told first: they may mean that somebody is hiding something.
const FIRST = ['anomaly.selfReview', 'anomaly.split', 'anomaly.dataConflict', 'anomaly.sharedContact']
const place = (code: string): number => (FIRST.includes(code) ? FIRST.indexOf(code) : FIRST.length)
const RANK: Record<ImpactLevel, number> = { thap: 0, 'trung-binh': 1, cao: 2, 'nghiem-trong': 3 }
export const VIA: Record<string, string> = { phone: 'số điện thoại', email: 'email', bankAccount: 'số tài khoản' }

export function conflictSides(c: ConflictSideInput): ConflictSides {
  const same = Boolean(c.master && c.master === c.deviating)
  const named = Boolean(c.masterSource && c.deviatingSource && c.masterSource !== c.deviatingSource)
  if (!same) return { same: false, between: `${c.master} và ${c.deviating}`, fact: `${c.master} ≠ ${c.deviating}` }
  const pair = named ? ` (“${c.masterSource}” và “${c.deviatingSource}”)` : ''
  return { same: true, between: `hai nguồn của ${c.master}${pair}`, fact: named ? `${c.masterSource} ≠ ${c.deviatingSource}` : `hai nguồn của ${c.master}` }
}
// What the departments' data say about a supplier, outside a request: what is noticed and who has it, never a number, nor the person whose
// contact is the same. Judging a request to them names more (impactOf).
const SHARED: Record<string, string> = { phone: 'Số điện thoại', email: 'Email', bankAccount: 'Số tài khoản' }
export function vendorPoints({ contacts, conflicts }: { contacts: ReadonlyArray<{ via: string }>; conflicts: ReadonlyArray<ConflictSideInput & { concept: string; state?: string | null }> }): string[] {
  return [...new Set([
    ...conflicts.map((c) => {
      const what = lower(CONCEPT_LABEL[c.concept] ?? c.concept)
      if (!c.master || !c.deviating) return `Các phòng ghi ${what} khác nhau, chưa rõ bên nào đúng.`
      const { between } = conflictSides(c)
      return `${between.charAt(0).toUpperCase()}${between.slice(1)} ghi hai ${what} khác nhau. ${c.deviating} ${c.state === 'cho-kiem-tra' ? 'đã báo sửa, đang chờ kiểm tra lại' : 'đang được giao xử lý'}.`
    }),
    ...contacts.map((c) => `${SHARED[c.via] ?? c.via} trùng với một nhân viên trong tổ chức.`),
  ])]
}
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1)
// Requests by name and amount, the largest first; count includes those whose figures may not be read.
const NAMED = 5
const CLOSED = 2 // of those the reader cannot open, so many are named in the sentence itself
function named(list: SlicePeer[], count: number): string {
  const some = [...list].sort((a, b) => b.props.amount - a.props.amount).slice(0, NAMED).map((p) => `${p.label || 'không tên'} (${vnd(p.props.amount)})`)
  return [...some, ...(count > some.length ? [`${count - some.length} đề nghị khác`] : [])].join(', ')
}
const sum = (list: SlicePeer[]): number => list.reduce((s, p) => s + p.props.amount, 0)
const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
// Nearest rank: the smallest value with at least q of the values at or below it.
const percentile = (xs: number[], q: number): number => [...xs].sort((a, b) => a - b)[Math.ceil(q * xs.length) - 1]
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
// date falls in the `days` days that end on (and include) `end`
const within = (date: string | null | undefined, end: string, days: number): boolean => Boolean(date) && daysBetween(date!, end) >= 0 && daysBetween(date!, end) < days
const close = (a: number, b: number): boolean => a / b >= T.ratioLow && a / b <= T.ratioHigh
const kindOf = (key: string): string => key.split(':')[0]
// A record's key and label carry its key column's value (a phone number when that column is left unmapped): a contact record
// leaves the server named by its source (the "nhan" before ": <id>" in its label) and keyed by its view and place only.
const maskedContacts = (contacts: SliceContact[]): Array<SliceContact & { record: { key: string; label: string } }> => contacts.map((c, i) => {
  const [, view] = c.record.key.split(':')
  const id = c.record.key.slice(`Record:${view}:`.length)
  const source = c.record.label?.endsWith(`: ${id}`) ? c.record.label.slice(0, -id.length - 2) : view
  return { ...c, record: { key: `Record:${view}:lien-he-${i + 1}`, label: source } }
})

function topReasons(requests: SlicePeer[]): string[] {
  const count = new Map<string, number>()
  for (const p of requests) for (const r of p.props.reasons ?? []) count.set(r, (count.get(r) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0])).slice(0, 2).map(([r]) => r)
}

// held: who has each request that waits beside this one, and whether this reader may open it (requests/waiting.ts).
export type Held = ReadonlyMap<string, { who: string | null; opens: boolean }>
export function impactOf({ request: r, slice, viewer, today, held }: {
  request: RequestFacts
  slice: ImpactSlice
  viewer: { username?: string | null }
  today: string
  held?: Held
}): ImpactComputed {
  // A request whose figures some step may not read weighs in the budget and is compared, named and drawn nowhere.
  const all = slice.peers ?? []
  const peers = all.filter((p) => !p.props.hidden)
  const contacts = maskedContacts(slice.contacts ?? [])
  const factors: ImpactFactor[] = []
  const add = (code: string, dimension: ImpactDimension, level: ImpactLevel | null, text: string, facts: Record<string, unknown>, path: ImpactPathStep[], related: string[] = []): number => factors.push({ code, dimension, level, text, facts, path, related })
  const here: ImpactPathStep = { node: r.key, label: 'Hồ sơ này' }
  // A limit of 0 is no budget: a share of it would read "Infinity%". The head's threshold on it still holds.
  const b = slice.budget?.props.limit! > 0 ? slice.budget : null
  const head = slice.budget?.props.headThreshold! > 0 ? slice.budget!.props.headThreshold : null
  const vendorKey = slice.vendor?.key ?? (r.vendorTaxCode ? `Vendor:mst:${r.vendorTaxCode}` : null)
  const vendorName = slice.vendor?.label ?? (r.vendorTaxCode ? `nhà cung cấp mã số thuế ${r.vendorTaxCode}` : null)
  const atVendor: ImpactPathStep[] = vendorKey ? [{ edge: 'pays' }, { node: vendorKey, label: vendorName! }] : []
  const unitName = slice.unit?.label ?? r.unit
  // Same kind of spending: the same category, or the same process when the process has no category field.
  const sameKind = (p: SlicePeer): boolean => (r.category ? p.props.category === r.category : p.props.process === r.process)

  // Budget: this request is judged by its own share on top of what is approved. What waits beside it is said as a factor of its own.
  let budget: ImpactBudget | null = null
  if (!b) {
    add('budget.none', 'budget', null, `${unitName} chưa có ngân sách năm ${r.year} trong dữ liệu, nên chưa biết còn lại bao nhiêu.`, { unit: r.unit, year: r.year },
      [here, { fact: 'chưa có ngân sách' }])
  } else {
    // Budget year of spending: approved by the year it was decided (as api.dinh_muc_con_lai), pending by the year it was sent.
    const ofUnit = all.filter((p) => p.props.unit === r.unit)
    const pendingList = ofUnit.filter((p) => p.props.status === 'pending' && p.props.year === r.year)
    const approved = sum(ofUnit.filter((p) => p.props.status === 'approved' && String(p.props.decidedAt ?? '').startsWith(`${r.year}-`)))
    const pending = sum(pendingList)
    const limit = b.props.limit
    const after = approved + r.amount
    const used = after / limit
    const remaining = limit - after
    const burn = sum(all.filter((p) => p.props.unit === r.unit && p.props.status === 'approved' && within(p.props.decidedAt, today, T.burnDays)))
    const yearEnd = `${r.year}-12-31`
    const runOut = remaining <= 0 ? today : burn > 0 ? addDays(today, Math.floor(remaining / (burn / T.burnDays))) : null
    budget = { limit, approved, pending, amount: r.amount, remaining, runOut, yearEnd }
    const atBudget: ImpactPathStep[] = [here, { edge: 'chargedTo' }, { node: b.key, label: b.label }]
    const usage: ImpactLevel = used < T.usage.medium ? 'thap' : used < T.usage.high ? 'trung-binh' : used <= T.usage.over ? 'cao' : 'nghiem-trong'
    add('budget.usage', 'budget', usage, `${b.label} sẽ dùng ${pct(used)} nếu duyệt (${vnd(after)} trên ${vnd(limit)}).`,
      { approved, pending, amount: r.amount, limit, used: Math.floor(used * 100 + 1e-9) }, [...atBudget, { fact: `đã duyệt ${vnd(approved)}, khoản này ${vnd(r.amount)}, hạn mức ${vnd(limit)}` }])
    if (remaining > 0 && runOut && runOut < yearEnd && daysBetween(runOut, yearEnd) > T.runOutMarginDays) {
      add('budget.runOut', 'budget', 'cao', `Cứ chi như 90 ngày qua (${vnd(burn / 3)} mỗi tháng), ngân sách còn lại hết khoảng ${day(runOut)}, trước cuối năm ${daysBetween(runOut, yearEnd)} ngày.`,
        { burnPerMonth: Math.round(burn / 3), runOut, yearEnd }, [...atBudget, { fact: `hết vào khoảng ${day(runOut)}` }])
    }
    const room = limit - approved
    const shown = pendingList.filter((p) => !p.props.hidden)
    const waiting = shown.map((p) => p.key)
    const who = { fact: `đang chờ: ${named(shown, pendingList.length)}` }
    const closed = shown.filter((p) => held?.get(p.key)?.opens === false).sort((x, y) => y.props.amount - x.props.amount).slice(0, CLOSED)
      .map((p) => ` “${p.label || 'không tên'}”: ${[held!.get(p.key)!.who, 'bạn không mở được'].filter(Boolean).join(', ')}.`).join('')
    if (room > 0 && pending > room) {
      // Too much is waiting whether or not this one is approved, so it is no consequence of this one.
      add('budget.crowded', 'budget', 'trung-binh', `Riêng ${pendingList.length} đề nghị khác đang chờ (${vnd(pending)}) đã nhiều hơn phần ngân sách còn lại (${vnd(room)}), dù có duyệt khoản này hay không.${closed}`,
        { room, pending, count: pendingList.length }, [...atBudget, who], waiting)
    } else if (pendingList.length && remaining < pending) {
      add('knockon.pendingShortfall', 'knockon', 'cao', `Sau khi duyệt còn ${vnd(remaining)}, không đủ cho ${pendingList.length} đề nghị đang chờ (${vnd(pending)}).${closed}`,
        { left: remaining, pending, count: pendingList.length }, [...atBudget, who], waiting)
    }
  }

  if (head && r.amount >= T.nearThreshold * head && r.amount <= head) {
    add('budget.nearThreshold', 'budget', 'trung-binh', `Số tiền ${vnd(r.amount)} sát mức trưởng phòng được tự duyệt (${vnd(head)}).`,
      { amount: r.amount, headThreshold: head }, [here, { edge: 'chargedTo' }, { node: slice.budget!.key, label: slice.budget!.label }, { fact: `mức trưởng phòng được duyệt ${vnd(head)}` }])
  }

  // Precedent: the same kind, the same unit or vendor, a close amount, decided in the 12 months before.
  const decided = peers.filter((p) => p.props.status !== 'pending' && sameKind(p) && within(p.props.submittedAt, r.submittedAt, T.precedentDays))
  const similar = decided.filter((p) => (p.props.unit === r.unit || (vendorKey && p.props.vendor === vendorKey)) && close(p.props.amount, r.amount))
    .map((p) => ({ p, shared: ((p.props.unit === r.unit) as unknown as number) + ((Boolean(vendorKey) && p.props.vendor === vendorKey) as unknown as number) + ((p.props.process === r.process) as unknown as number),
      gap: Math.abs(Math.log(p.props.amount / r.amount)) }))
    .sort((a, c) => c.shared - a.shared || a.gap - c.gap || cmp(c.p.props.submittedAt, a.p.props.submittedAt) || cmp(a.p.key, c.p.key))
    .map((x) => x.p)
  const top = similar.slice(0, T.topSimilar).map((p) => p.key)
  const kindNode: ImpactPathStep = r.category ? { node: `Category:${r.category}`, label: slice.category?.label ?? r.category } : { node: `Process:${r.process}`, label: r.process }
  const atKind = (fact: string): ImpactPathStep[] => [here, { edge: r.category ? 'inCategory' : 'ofProcess' }, kindNode, { fact }]
  if (similar.length < T.minSimilar) {
    add('precedent.insufficient', 'precedent', null, `Chỉ có ${similar.length} đề nghị tương tự trong 12 tháng: chưa đủ tiền lệ.`, { similar: similar.length },
      atKind(`${similar.length} đề nghị tương tự`), top)
  } else {
    const bad = similar.filter((p) => p.props.status === 'rejected' || p.props.status === 'returned' || p.props.sentBack)
    if (bad.length / similar.length >= T.badShare) {
      const reasons = topReasons(bad)
      add('precedent.similar', 'precedent', 'cao', `${bad.length}/${similar.length} đề nghị tương tự trong 12 tháng bị từ chối hoặc phải bổ sung${reasons.length ? `, lý do hay gặp: ${reasons.map((x) => `"${x}"`).join(', ')}` : ''}.`,
        { similar: similar.length, bad: bad.length, reasons }, atKind(`${bad.length}/${similar.length} không được duyệt ngay`), top)
    } else {
      add('precedent.similar', 'precedent', 'thap', `${similar.length} đề nghị tương tự trong 12 tháng, ${similar.length - bad.length} được duyệt ngay.`,
        { similar: similar.length, bad: bad.length }, atKind(`${similar.length} đề nghị tương tự`), top)
    }
  }
  const approvedSame = decided.filter((p) => p.props.unit === r.unit && p.props.status === 'approved')
  if (approvedSame.length >= T.p90Min) {
    const p90 = percentile(approvedSame.map((p) => p.props.amount), 0.9)
    if (r.amount > p90) {
      add('precedent.highAmount', 'precedent', 'trung-binh', `Số tiền cao hơn hầu hết khoản cùng loại của ${unitName} trong 12 tháng qua: 9 trên 10 khoản không quá ${vnd(p90)}.`,
        { p90, count: approvedSame.length }, atKind(`cao hơn ${vnd(p90)}`))
    }
  }
  // The price signal of the reviewer's suggestion (tro-ly/goi-y.ts): the same approved amounts, oldest first, and the median.
  const sameAmounts = [...approvedSame].sort((a, c) => cmp(a.props.submittedAt, c.props.submittedAt)).map((p) => p.props.amount)
  const mid = sameAmounts.length >= T.minSimilar ? median(sameAmounts) : null
  const price = mid ? { amounts: sameAmounts.slice(-12), median: mid, amount: r.amount, diff: Math.round(((r.amount - mid) / mid) * 1000) / 1000 } : null

  // Anomaly: a split purchase, a shared contact, self-review, a first vendor.
  // The rules send up only what is above the threshold, so exactly the threshold is still the head's to decide.
  if (head && r.amount <= head) {
    const group = peers.filter((p) => {
      const d = daysBetween(p.props.submittedAt, r.submittedAt)
      // A rejected request spent nothing and passed no approval, so it is no part of a split. Neither is what another department buys, nor what
      // this one buys elsewhere for something else: without a kind of cost, only the sender's own requests of the same process are alike.
      const own = p.props.submitter === r.submitter
      return d >= 0 && d <= T.splitDays && p.props.amount <= head && p.props.status !== 'rejected'
        && (own || p.props.unit === r.unit) && ((vendorKey && p.props.vendor === vendorKey) || (sameKind(p) && (own || Boolean(r.category))))
    })
    const total = sum(group) + r.amount
    if (group.length && total > head) {
      add('anomaly.split', 'anomaly', 'cao', `Có thể là một khoản bị chia nhỏ: cộng với ${group.length} đề nghị khác trong 14 ngày là ${vnd(total)}, vượt mức trưởng phòng được tự duyệt (${vnd(head)}).`,
        { count: group.length, total, headThreshold: head }, [here, ...atVendor, { fact: `cùng với: ${named(group, group.length)}` }], group.map((p) => p.key))
    }
  }
  for (const c of contacts) {
    const who = c.person?.props?.username ?? null
    const personal = who !== null && (who === viewer.username || who === r.submitter)
    const whom = who !== null && who === viewer.username ? 'chính bạn'
      : who !== null && who === r.submitter ? `người gửi ${c.person!.label}`
      : c.person ? `nhân viên ${c.person.label}${c.person.unitLabel ? ` (${c.person.unitLabel})` : ''}` : `một hồ sơ liên hệ của Phòng Nhân sự (${c.record.label})`
    add('anomaly.sharedContact', 'anomaly', personal ? 'nghiem-trong' : 'cao', `${vendorName} có cùng ${VIA[c.via] ?? c.via} (…${c.tail}) với ${whom}. Cần kiểm tra, chưa phải kết luận sai phạm.`,
      { via: c.via, tail: c.tail }, [here, ...atVendor, { edge: 'sharesContact' }, { node: c.record.key, label: c.record.label },
        ...(c.person ? [{ edge: 'sameAs' }, { node: c.person.key, label: c.person.label }] : [])])
  }
  if (viewer.username && viewer.username === r.submitter) {
    add('anomaly.selfReview', 'anomaly', 'nghiem-trong', 'Bạn đang duyệt đề nghị do chính mình gửi.', {}, [here, { edge: 'submittedBy' }, { fact: 'người gửi là bạn' }])
  }
  if (vendorKey && head && r.amount >= T.newVendorShare * head && !peers.some((p) => p.props.vendor === vendorKey && p.props.status === 'approved')) {
    add('anomaly.newVendor', 'anomaly', 'trung-binh', `Lần đầu chi cho ${vendorName}, chưa có khoản nào trước đây để so.`,
      { amount: r.amount, headThreshold: head }, [here, ...atVendor, { fact: 'chưa từng được duyệt chi' }])
  }

  // Spec 2: an asset another department holds from this vendor, still valid, whose name has the request title's words.
  const titleWords = [...new Set(foldName(r.label))]
  for (const a of slice.assets ?? []) {
    const until = a.props.expiresAt
    if (!until || until < today || !titleWords.length) continue
    const words = new Set(foldName(a.props.name))
    if (titleWords.filter((w) => words.has(w)).length / titleWords.length < T.assetTitleShare) continue
    const days = daysBetween(today, until)
    const soon = days <= T.assetSoonDays
    add('anomaly.assetHeld', 'anomaly', soon ? 'thap' : 'trung-binh',
      `${a.source.department} đang giữ tài sản “${a.props.name}” của nhà cung cấp này, còn hạn đến ${day(until)} (${a.props.id}): ${soon ? 'sắp hết hạn, nhiều khả năng đây là gia hạn' : 'kiểm tra có mua trùng không'}.`,
      { asset: a.props.id, until, days }, [here, ...atVendor, { edge: 'suppliedBy' }, { node: a.key, label: a.label }, { fact: a.source.department }], [a.key])
  }
  // Spec 2: a key value the vendor's records disagree on across departments; the values never leave the server.
  for (const c of slice.conflicts ?? []) {
    const what = (CONCEPT_LABEL as Record<string, string>)[c.concept] ?? c.concept
    const sides = c.master && c.deviating ? conflictSides(c) : null
    const text = sides
      ? `${sides.same ? sides.between[0]!.toUpperCase() + sides.between.slice(1) : sides.between} ghi hai ${lower(what)} khác nhau cho ${vendorName}. ${c.deviating} ${c.state === 'cho-kiem-tra' ? 'đã báo sửa, đang chờ kiểm tra lại' : 'đang được giao xử lý'}. Chưa chắc thì yêu cầu bổ sung, hoặc hỏi ${c.deviating} trước khi duyệt.`
      : `Các phòng ghi ${lower(what)} của ${vendorName} khác nhau, chưa rõ bên nào đúng. Chưa chắc thì yêu cầu bổ sung trước khi duyệt.`
    add('anomaly.dataConflict', 'anomaly', 'cao', text, { concept: c.concept, state: c.state },
      [here, ...atVendor, { fact: sides ? `${sides.between} ghi khác nhau` : 'chưa rõ bên nào đúng' }])
  }

  // Knock-on: a recurring cost. Each approved past payment of this kind to this vendor, old enough to have had its follow-up,
  // is paired with the first approved one 9-15 months later of a close amount; enough pairs make a pattern.
  if (vendorKey) {
    const R = T.recurring
    const same = peers.filter((p) => p.props.vendor === vendorKey && sameKind(p) && p.props.status === 'approved')
    const past = same.filter((p) => daysBetween(p.props.submittedAt, r.submittedAt) >= R.minAgeDays)
    const pairs = past.map((p) => {
      const next = same.filter((q) => q !== p && close(q.props.amount, p.props.amount)
        && daysBetween(p.props.submittedAt, q.props.submittedAt) >= R.gapMin && daysBetween(p.props.submittedAt, q.props.submittedAt) <= R.gapMax)
        .sort((a, c) => cmp(a.props.submittedAt, c.props.submittedAt) || cmp(a.key, c.key))[0]
      return next ? { p, q: next, ratio: next.props.amount / p.props.amount, gap: daysBetween(p.props.submittedAt, next.props.submittedAt) } : null
    }).filter(Boolean) as Array<{ p: SlicePeer; q: SlicePeer; ratio: number; gap: number }>
    if (past.length >= R.minPast && pairs.length / past.length >= R.minShare) {
      const ratio = median(pairs.map((x) => x.ratio))
      const gap = Math.round(median(pairs.map((x) => x.gap)))
      const expected = Math.round(ratio * r.amount)
      const when = addDays(r.submittedAt, gap)
      const against = (slice.nextBudget?.props.limit! > 0 ? slice.nextBudget : null) ?? b
      const share = against ? expected / against.props.limit : null
      const level: ImpactLevel | null = share === null ? null : share < R.low ? 'thap' : share < R.high ? 'trung-binh' : 'cao'
      add('knockon.recurring', 'knockon', level, `Khoảng ${Math.round(gap / 30)} tháng sau thường có khoản tiếp theo, chừng ${vnd(Math.round(expected / 1e5) * 1e5)}${against ? ` (${pct(share!)} ${against.label})` : ''}.`,
        { past: past.length, followed: pairs.length, ratio, expected, when, share }, [here, ...atVendor, { fact: `${pairs.length}/${past.length} khoản cùng loại trước đây có khoản tiếp theo; lần này vào khoảng ${month(when)}` }],
        pairs.flatMap((x) => [x.p.key, x.q.key]))
    }
  }

  factors.sort((a, c) => (RANK[c.level!] ?? -1) - (RANK[a.level!] ?? -1) || place(a.code) - place(c.code) || DIMENSIONS.indexOf(a.dimension) - DIMENSIONS.indexOf(c.dimension))
  return { level: highest(factors.map((f) => f.level)) as ImpactLevel | null, factors, budget, price, graph: graphOf(r, { ...slice, contacts }, factors, vendorKey, vendorName) }
}

// The panel's small graph: the request in the middle, what it touches around it, then the records and precedents behind
// those; at most T.graphNodes nodes. Every node says where it comes from; node props never leave the server.
function graphOf(r: RequestFacts, slice: ImpactSlice, factors: ImpactFactor[], vendorKey: string | null, vendorName: string | null): ImpactGraph {
  const nodes = new Map<string, ImpactGraphNode>()
  const edges: ImpactGraphEdge[] = []
  const put = (key: string | null | undefined, label: string, ring: number, from: string, facts = ''): void => {
    if (key && !nodes.has(key) && nodes.size < T.graphNodes) nodes.set(key, { id: key, label, kind: kindOf(key), ring, from, facts })
  }
  const link = (source: string | null | undefined, target: string | null | undefined, kind: string): void => {
    if (nodes.has(source!) && nodes.has(target!) && !edges.some((e) => e.source === source && e.target === target && e.kind === kind)) edges.push({ source, target, kind } as ImpactGraphEdge)
  }
  put(r.key, r.label || 'Hồ sơ này', 0, 'Hồ sơ đang duyệt', `${vnd(r.amount)} · ${day(r.submittedAt)}`)
  // A budget with a limit of 0 is drawn only when a factor points at it (the head's threshold), and then without a limit.
  const limit = slice.budget?.props.limit
  if (slice.budget && (limit! > 0 || factors.some((f) => f.path.some((s) => (s as { node?: string }).node === slice.budget!.key)))) {
    put(slice.budget.key, slice.budget.label, 1, 'Tài chính · tc_dinh_muc', limit! > 0 ? `Hạn mức ${vnd(limit!)}` : `Mức trưởng phòng được duyệt ${vnd(slice.budget.props.headThreshold)}`)
    link(r.key, slice.budget.key, 'chargedTo')
  }
  // The unit hangs off the budget node: without that node it would float unlinked.
  if (slice.unit && nodes.has(slice.budget?.key!)) { put(slice.unit.key, slice.unit.label, 1, 'Nhân sự · ns_don_vi'); link(slice.budget!.key, slice.unit.key, 'ofUnit') }
  if (slice.submitter) { put(slice.submitter.key, slice.submitter.label, 1, 'Nhân sự · ns_can_bo'); link(r.key, slice.submitter.key, 'submittedBy') }
  if (slice.category) { put(slice.category.key, slice.category.label, 1, 'Kế toán · danh mục loại chi'); link(r.key, slice.category.key, 'inCategory') }
  if (vendorKey) {
    put(vendorKey, vendorName!, 1, slice.vendor ? `Hợp nhất từ ${(slice.vendorRecords ?? []).length} hồ sơ của các phòng ban` : 'Chưa có trong hồ sơ nhà cung cấp')
    link(r.key, vendorKey, 'pays')
  }
  for (const c of slice.contacts ?? []) {
    put(c.record.key, c.record.label!, 2, `Nhân sự · liên hệ cá nhân (…${c.tail})`)
    link(vendorKey, c.record.key, 'sharesContact')
    if (c.person) { put(c.person.key, c.person.label, 2, 'Nhân sự · ns_can_bo', c.person.unitLabel ?? ''); link(c.record.key, c.person.key, 'sameAs') }
  }
  const held = new Set(factors.filter((f) => f.code === 'anomaly.assetHeld').flatMap((f) => f.related))
  for (const a of slice.assets ?? []) {
    if (!held.has(a.key)) continue
    put(a.key, a.label, 2, `${a.source.department} · ${a.source.view} · ${a.props.id}`)
    link(a.key, vendorKey, 'suppliedBy')
  }
  const peerOf = new Map((slice.peers ?? []).map((p) => [p.key, p]))
  for (const key of factors.flatMap((f) => f.related)) {
    const p = peerOf.get(key)
    if (!p) continue
    put(p.key, p.label, 2, p.key.startsWith('Request:import:') ? `Tài chính · sổ chi cũ · ${p.key.slice('Request:import:'.length)}` : 'Quy trình',
      `${vnd(p.props.amount)} · ${day(p.props.submittedAt)} · ${statusWord(p.props)?.toLowerCase() ?? ''}`)
    if (vendorKey && p.props.vendor === vendorKey) link(p.key, vendorKey, 'pays')
    else if (nodes.has(slice.budget?.key!) && p.props.unit === r.unit && p.props.year === r.year) link(p.key, slice.budget!.key, 'chargedTo')
    else if (slice.category && p.props.category === r.category) link(p.key, slice.category.key, 'inCategory')
  }
  for (const rec of slice.vendorRecords ?? []) {
    put(rec.key, rec.label, 2, `${rec.source.department} · ${rec.source.view} · ${rec.props.id}`)
    link(rec.key, vendorKey, 'sameAs')
  }
  return { nodes: [...nodes.values()], edges }
}

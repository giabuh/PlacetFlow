// SPDX-License-Identifier: Apache-2.0
// Overview figures per role (spec §5.3, §9.3). Pure: the BFF reads process history, open tasks and the document
// register for the user's scope and passes them in. Every figure is a count of what was passed; when there is nothing
// to divide by the figure is null, so the output never holds NaN or Infinity and nothing is estimated.
import { codeLabel } from '../sources/linked.js'
import { outcomeOf } from '../workflow/progress.js'
import { DEFAULT_TERMS, t, T } from '../org/terms.js'

export const DAYS = [7, 30, 90]

const HOUR = 3600 * 1000
const DAY = 24 * HOUR
// One threshold for "waiting too long" everywhere: these cards, the operations board and the chat reminder.
export const STALE_HOURS = 72
const STALE_AFTER = STALE_HOURS * HOUR
const ACTIVITY_LIMIT = 8
const AI_WARNING = new Set(['can-luu-y', 'khong-du-dieu-kien'])
const VERBS = { duyet: 'đã duyệt', 'tu-choi': 'đã từ chối', 'bo-sung': 'yêu cầu bổ sung' }
const VN_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })

// One approval-trail row as people read it, shared by the timeline (index.js), the activity below and the mock
// (web/dev/fixtures.js): "<step>: <name> <verb>". The name falls back to the username, the verb to the decision code
// (own keys only, so "constructor" is not read through the prototype).
export const decisionVerb = (decision) => (Object.hasOwn(VERBS, String(decision)) ? VERBS[decision] : decision)
export const trailLine = (r) => `${r.step ? `${r.step}: ` : ''}${r.byName || r.by} ${decisionVerb(r.decision)}`

// Admin first, then leader, then reviewer; a person with several roles sees the highest view.
export function chooseView(roles, reviewerProcessCount) {
  const has = (role) => Array.isArray(roles) && roles.includes(role)
  if (has('quan-tri-quy-trinh')) return 'admin'
  if (has('ban-giam-doc')) return 'leader'
  return reviewerProcessCount > 0 ? 'reviewer' : 'requester'
}

export function periodBounds(now, days) {
  const to = now.getTime()
  return { from: new Date(to - days * DAY), prevFrom: new Date(to - 2 * days * DAY), to: new Date(to) }
}

// Milliseconds of an ISO string or Date; NaN for anything else, which fails every comparison below.
const msOf = (value) => {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'string' && value) return Date.parse(value)
  return NaN
}

// Calendar day in Vietnam (UTC+7): 23:30 UTC is already the next day. null when the value is not a time.
export function vnDay(value) {
  const t = msOf(value)
  if (!Number.isFinite(t)) return null
  const part = Object.fromEntries(VN_DAY.formatToParts(t).map(({ type, value: v }) => [type, v]))
  return `${part.year}-${part.month}-${part.day}`
}

// `days` consecutive Vietnam days ending today. Vietnam has no daylight saving, so whole UTC days step through it.
function dayLabels(now, days) {
  const [y, m, d] = vnDay(now).split('-').map(Number)
  const last = Date.UTC(y, m - 1, d)
  return Array.from({ length: days }, (_, i) => new Date(last - (days - 1 - i) * DAY).toISOString().slice(0, 10))
}

const count = (list, keep) => list.reduce((n, x) => n + (keep(x) ? 1 : 0), 0)
const card = (id, label, value, { note = null, trend = null } = {}) => ({ id, label, value, note, trend })

export function summarize(input) {
  const { view, username, days, now } = input
  const terms = input.terms ?? DEFAULT_TERMS
  const roles = input.roles ?? []
  const limited = Boolean(input.limited)
  const processes = input.processes ?? []
  const keys = new Set(processes.map((p) => p.key))
  const names = new Map(processes.map((p) => [p.key, p.name]))

  const bounds = periodBounds(now, days)
  const [from, prevFrom, to] = [bounds.from.getTime(), bounds.prevFrom.getTime(), bounds.to.getTime()]
  const inPeriod = (value) => { const t = msOf(value); return from < t && t <= to }
  const inPrevious = (value) => { const t = msOf(value); return prevFrom < t && t <= from }
  const trend = (list, timeOf) => {
    if (limited) return null
    const cur = count(list, (x) => inPeriod(timeOf(x)))
    const prev = count(list, (x) => inPrevious(timeOf(x)))
    return { prev, pct: prev > 0 ? Math.round(((cur - prev) / prev) * 100) || 0 : null }
  }
  const periodCard = (id, label, list, timeOf) => card(id, label, count(list, (x) => inPeriod(timeOf(x))), { trend: trend(list, timeOf) })

  // Defence in depth: outside the requester view only the processes in scope count, whatever else was passed.
  const scoped = (list) => (view === 'requester' ? list : list.filter((x) => keys.has(x.processKey)))
  const instances = scoped(input.instances ?? [])
  const tasks = scoped(input.tasks ?? [])
  const documents = input.documents ?? []
  const running = (i) => !i.endTime
  const reviews = tasks.filter((t) => t.review)
  const stale = count(reviews, (t) => msOf(t.createTime) < now.getTime() - STALE_AFTER)
  const ownRows = instances.flatMap((i) => (i.trail ?? []).filter((r) => r.by === username))
  const endTime = (i) => i.endTime
  const issuedAt = (d) => d.issued_at
  const rowAt = (r) => r.at

  let cards, scopeDocuments
  if (view === 'requester') {
    scopeDocuments = documents
    cards = [
      card('running', `${T(terms, 'deNghi')} đang xử lý`, count(instances, running)),
      card('supplement', 'Cần tôi bổ sung', count(tasks, (t) => !t.review)),
      card('validDocs', `${T(terms, 'vanBan')} còn hiệu lực`, count(documents, (d) => d.holder_id === username && d.status === 'hop-le')),
      periodCard('finished', `${T(terms, 'deNghi')} kết thúc trong kỳ`, instances, endTime),
    ]
  } else if (view === 'reviewer') {
    scopeDocuments = documents.filter((d) => roles.includes(d.issuer_group))
    cards = [
      card('waiting', 'Việc đang chờ tôi', reviews.length, { note: stale > 0 ? `${stale} việc quá 3 ngày` : null }),
      card('quick', 'AI đánh giá "Hợp lệ", duyệt nhanh được', count(reviews, (t) => t.aiVerdict === 'hop-le')),
      periodCard('handled', 'Tôi đã xử lý trong kỳ', ownRows, rowAt),
      periodCard('issued', `${T(terms, 'vanBan')} nhóm tôi cấp trong kỳ`, scopeDocuments, issuedAt),
    ]
  } else if (view === 'leader' || view === 'admin') {
    scopeDocuments = documents.filter((d) => keys.has(d.process_key))
    cards = [
      card('running', `${T(terms, 'hoSo')} đang chạy`, count(instances, running)),
      card('stale', `${T(terms, 'hoSo')} chờ quá 3 ngày`, stale),
      periodCard('finished', `${T(terms, 'hoSo')} kết thúc trong kỳ`, instances, endTime),
      periodCard('issued', `${T(terms, 'vanBan')} đã cấp trong kỳ`, scopeDocuments, issuedAt),
    ]
  } else {
    throw new Error(`Unknown overview view: ${view}`)
  }

  // Approved and rejected count by end time (spec §9.3); running is the current number.
  const perProcess = processes.map((p) => {
    const own = instances.filter((i) => i.processKey === p.key)
    const ended = own.filter((i) => inPeriod(i.endTime))
    const started = own.filter((i) => inPeriod(i.startTime))
    // A negative duration (an end before its start: clock skew, an imported row) is no duration at all.
    const hours = ended.map((i) => (msOf(i.endTime) - msOf(i.startTime)) / HOUR).filter((h) => Number.isFinite(h) && h >= 0)
    return {
      key: p.key, name: p.name,
      running: count(own, running),
      approved: count(ended, (i) => outcomeOf(i.endActivityId) === 'approved'),
      rejected: count(ended, (i) => outcomeOf(i.endActivityId) === 'rejected'),
      avgHours: hours.length ? Math.round((hours.reduce((a, b) => a + b, 0) / hours.length) * 10) / 10 : null,
      aiWarnRate: started.length ? Math.round((100 * count(started, (i) => AI_WARNING.has(i.aiVerdict))) / started.length) : null,
    }
  })

  let chart = null
  if (view === 'reviewer') {
    const labels = dayLabels(now, days)
    const index = new Map(labels.map((day, i) => [day, i]))
    const perDay = (times) => {
      const values = labels.map(() => 0)
      for (const t of times) {
        const i = index.get(vnDay(t))
        if (i !== undefined) values[i] += 1
      }
      return values
    }
    chart = {
      kind: 'lines', labels,
      series: [
        { id: 'incoming', label: `${T(terms, 'hoSo')} đến`, values: perDay(instances.map((i) => i.startTime)) },
        { id: 'handled', label: 'Đã xử lý', values: perDay(ownRows.map(rowAt)) },
      ],
    }
  } else if (view !== 'requester') {
    const total = (r) => r.approved + r.rejected + r.running
    chart = {
      kind: 'bars',
      rows: [...perProcess].sort((a, b) => total(b) - total(a))
        .map((r) => ({ key: r.key, name: r.name, approved: r.approved, rejected: r.rejected, running: r.running })),
    }
  }

  // unitLabels: the registry's labels of the quota view's don_vi codes; a unit without one shows its code.
  return {
    view, days, limited, cards, chart,
    progress: view === 'requester' ? input.progress ?? null : null,
    table: view === 'requester' ? null : perProcess,
    quotas: view === 'leader' && Array.isArray(input.quotas)
      ? input.quotas.map((q) => ({ unit: codeLabel(q.don_vi, input.unitLabels), used: q.da_duyet, limit: q.han_muc, left: q.con_lai }))
      : null,
    activity: activityOf(view, instances, scopeDocuments, input.docEvents ?? [], names, terms),
  }
}

// The newest milestones first. Requesters read their own requests; everyone else reads the decisions on the requests
// in scope. Every view also reads the issuing or revoking of its documents (for requesters, the documents passed in).
function activityOf(view, instances, documents, docEvents, names, terms) {
  const items = []
  const add = (at, text) => {
    const t = msOf(at)
    if (Number.isFinite(t)) items.push({ t, text })
  }
  const person = (r) => r.byName || r.by
  const titleOf = (i) => i.title || names.get(i.processKey) || i.processKey || ''

  for (const i of instances) {
    const title = titleOf(i)
    if (view === 'requester') {
      add(i.startTime, `Bạn gửi "${title}"`)
      for (const r of i.trail ?? []) add(r.at, trailLine(r))
      for (const r of i.revisions ?? []) add(r?.at, `Bạn bổ sung "${title}"`)
      if (i.endTime) add(i.endTime, `"${title}" đã kết thúc`)
    } else {
      for (const r of i.trail ?? []) add(r.at, `${person(r)} ${decisionVerb(r.decision)} "${title}"`)
    }
  }
  // doc_type_label is a purpose or a process name, not a document noun: quote it after "văn bản", as the titles above.
  const labels = new Map(documents.map((d) => [d.id, d.doc_type_label ? ` "${d.doc_type_label}"` : '']))
  for (const e of docEvents) {
    const label = labels.get(e.document_id)
    if (label === undefined) continue
    if (e.kind === 'cap') add(e.at, `Đã cấp ${t(terms, 'vanBan')}${label}`)
    else if (e.kind === 'thu-hoi') add(e.at, `Đã thu hồi ${t(terms, 'vanBan')}${label}`)
  }
  return items.sort((a, b) => b.t - a.t).slice(0, ACTIVITY_LIMIT).map(({ t, text }) => ({ at: new Date(t).toISOString(), text }))
}

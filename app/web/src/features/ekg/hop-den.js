// SPDX-License-Identifier: Apache-2.0
// What the decision black box and the organization-by-date screens show, as plain functions of the BFF answers
// (GET /api/hop-den, /api/hop-den/:seq, /api/theo-ngay, and `seals` of a request's timeline).
import { money } from '../../core/format.js'

const DECISION = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
export const decisionLabel = (d) => DECISION[d] ?? String(d ?? '')

// The three lines of a record's check, in the order the screen lists them.
export const checkLines = (check) => [
  { text: 'Nội dung khớp mã băm', ok: check?.bamKhop === true },
  { text: 'Khớp sổ ghi', ok: check?.soKhop === true },
  { text: 'Chuỗi sổ ghi nguyên vẹn', ok: check?.chuoiKhop === true },
]
export const checkOk = (check) => checkLines(check).every((l) => l.ok)
// The anchor a person can write down: the ledger line and the start of its hash.
export const anchor = (check) => `dòng ${check?.dauSo?.seq} · ${String(check?.dauSo?.hash ?? '').slice(0, 8)}…`

export const sealBadge = (seal) => (seal.ok ? { text: 'Đã niêm phong', tone: 'good' } : { text: 'Niêm phong không khớp', tone: 'bad' })

// A seal is written right after the decision it seals, so a done step takes the first unused seal with the same
// decision written within a minute of it; the timeline carries no other link. Aligned with `steps`: a seal or null.
const WINDOW_MS = 60_000
export function sealsByStep(steps, seals = []) {
  const used = new Set()
  return steps.map((s) => {
    if (s.state !== 'done' || !s.decision || !s.at) return null
    const hit = seals.find((x) => !used.has(x.seq) && x.decision === s.decision && Math.abs(Date.parse(x.at) - Date.parse(s.at)) <= WINDOW_MS)
    if (hit) used.add(hit.seq)
    return hit ?? null
  })
}

// yyyy-mm-dd (or an ISO time) → dd/mm/yyyy without a time zone shift: the text is already a Vietnam date.
const dmy = (s) => String(s ?? '').slice(0, 10).split('-').reverse().join('/')
const figures = (u) => (u ? { hanMuc: u.han_muc, daDuyet: u.da_duyet, dangCho: u.dang_cho, soDeNghi: u.so_de_nghi } : null)

// Units of both days joined by `unit`: the chosen day's order first, units that exist only today after them.
export function unitRows(ngay, homNay) {
  const now = new Map((homNay?.don_vi ?? []).map((u) => [u.unit, u]))
  const then = ngay?.don_vi ?? []
  const row = (a, b) => ({
    unit: (a ?? b).unit, label: (a ?? b).label, head: a?.head_label ?? a?.head ?? null,
    then: figures(a), now: figures(b),
    note: a?.tu_ngay && String(a.tu_ngay).slice(0, 10) > String(ngay.ngay) ? `chưa ghi nhận trước ${dmy(a.tu_ngay)}` : '',
  })
  const known = new Set(then.map((u) => u.unit))
  return [...then.map((u) => row(u, now.get(u.unit))), ...[...now.values()].filter((u) => !known.has(u.unit)).map((u) => row(null, u))]
}

// A change of the organization since the chosen day, in one line. truoc/sau are the field itself or an object holding it.
const field = (v, name) => (v !== null && typeof v === 'object' ? v[name] : v)
export function changeText(c) {
  const [a, b] = [c.truoc, c.sau]
  if (c.kind === 'Budget') return `Hạn mức: ${money(Number(field(a, 'limit')))} → ${money(Number(field(b, 'limit')))}`
  if (c.kind === 'Unit') return `Trưởng: ${field(a, 'head') ?? '—'} → ${field(b, 'head') ?? '—'}`
  if (c.kind === 'Process') return `Phiên bản ${field(a, 'version')} → ${field(b, 'version')}`
  return `${field(a, 'label') ?? '—'} → ${field(b, 'label') ?? '—'}`
}

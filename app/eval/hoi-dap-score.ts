// SPDX-License-Identifier: Apache-2.0
// Scoring of the questions evaluation (eval/hoi-dap.ts): the figure a case expects, read from the answer of the same SQL
// function the tools call, and whether the model's answer says it. Pure.
import { vnd } from '../server/ekg/format.ts'
import { numbersOf } from '../server/ekg/narrate.ts'

export type Figure =
  | { kind: 'count'; value: number }
  | { kind: 'money'; value: number }
  | { kind: 'label'; value: string; any?: string[] }

type GroupRow = {
  label?: string
  reason?: string
  amount?: number
  count?: number
  [key: string]: unknown
}

type BudgetRow = {
  label?: string
  limit?: number
  approved?: number
  pending?: number
  can_truoc_cuoi_nam?: boolean
  so_ngay_den_khi_can?: number
}

type SqlRes = {
  count?: number
  amount?: number
  groups?: GroupRow[]
} | BudgetRow[] | null | undefined

export type HoiDapCaseLike = {
  nhom: string
  cauHoi?: string
}

export type HoiDapOutLike = {
  answer?: {
    text?: string
    by?: string | null
  }
} | null | undefined

export type HoiDapTruth = {
  expected?: Figure[]
  own?: Figure[]
}

export type HoiDapCaseScore = {
  ok?: boolean
  void?: boolean
  by: string | null
  why?: string
}

export type HoiDapSummaryRow = {
  nhom: string
  ok?: boolean
  void?: boolean
  by?: string | null
  seconds?: number
}

export type HoiDapSummary = {
  cases: number
  scored: number
  ok: number
  voids: number
  fallbacks: number
  groups: Record<string, { scored: number; ok: number }>
  meanSeconds: number | null
}

const largest = (groups: GroupRow[], by: string): GroupRow | null => groups.reduce<GroupRow | null>((best, x) => (best === null || Number(x[by]) > Number(best[by]) ? x : best), null)

// res: what the SQL function answered; lay: what to read from it. null when there is nothing to expect.
export function figureOf(res: SqlRes, lay: string): Figure | null {
  if (lay === 'count') return { kind: 'count', value: Number((res as { count?: number } | null | undefined)?.count) || 0 }
  if (lay === 'amount') return { kind: 'money', value: Number((res as { amount?: number } | null | undefined)?.amount) || 0 }
  if (lay === 'left' || lay === 'limit') {
    const b = Array.isArray(res) ? res[0] : null
    if (!b) return null
    return { kind: 'money', value: lay === 'limit' ? Number(b.limit) : Number(b.limit) - Number(b.approved) - Number(b.pending) }
  }
  if (lay === 'runout-unit') {
    const rows = (Array.isArray(res) ? res : [])
      .filter((b) => b?.can_truoc_cuoi_nam && Number.isInteger(b.so_ngay_den_khi_can) && b.so_ngay_den_khi_can! >= 0)
      .sort((a, b) => a.so_ngay_den_khi_can! - b.so_ngay_den_khi_can!)
    if (!rows.length) return null
    const nameOf = (b: BudgetRow): string => String(b.label ?? '').replace(/^Ngân sách\s+/i, '').replace(/\s+\d{4}$/, '').trim()
    const value = nameOf(rows[0])
    if (!value) return null
    const tied = rows.slice(1).filter((b) => b.so_ngay_den_khi_can === rows[0].so_ngay_den_khi_can).map(nameOf).filter(Boolean)
    return tied.length ? { kind: 'label', value, any: tied } : { kind: 'label', value }
  }
  const groups = Array.isArray((res as { groups?: GroupRow[] } | null | undefined)?.groups) ? (res as { groups: GroupRow[] }).groups : []
  const by = lay === 'max-label' ? 'amount' : groups[0]?.reason !== undefined ? 'count' : 'amount'
  const g = lay === 'max-label' ? largest(groups, 'amount') : groups[0]
  const value = g?.reason ?? g?.label
  if (typeof value !== 'string' || !value) return null
  // A tie has no single top: any of the tied labels is right.
  const tied = groups.filter((x) => x !== g && Number(x[by]) === Number(g![by])).map((x) => x.reason ?? x.label).filter(Boolean) as string[]
  return tied.length ? { kind: 'label', value, any: tied } : { kind: 'label', value }
}

const fold = (s: unknown): string => String(s).normalize('NFC').toLowerCase()
const PERIOD = /^(Tháng|Quý) (\d{1,2})\/(\d{4})$/
export function says(text: unknown, f: Figure): boolean {
  const t = String(text ?? '')
  // Numbers standing alone: 5.000.000 is not found inside 15.000.000, 77 not inside 177.
  if (f.kind === 'money') return numbersOf(t).includes(vnd(f.value).replace(/ đ$/, ''))
  if (f.kind === 'count') return numbersOf(t).includes(String(f.value))
  // "Tháng 10/2026" also reads "tháng 10 năm 2026".
  if (f.any) return [f.value, ...f.any].some((value) => says(t, { kind: 'label', value }))
  const p = PERIOD.exec(f.value)
  if (p) return new RegExp(`${fold(p[1])}\\s+${p[2]}(?!\\d)`, 'u').test(fold(t))
  return fold(t).includes(fold(f.value))
}

// c: the case; out: what ask() answered; truth: { expected: [figure], own: [figure] } (own: the asker's view, permission cases).
export function scoreCase(c: HoiDapCaseLike, out: HoiDapOutLike, truth: HoiDapTruth): HoiDapCaseScore {
  const text = out?.answer?.text ?? ''
  const by = out?.answer?.by ?? null
  if (c.nhom === 'hoi-lai') return { ok: by === 'hoi-lai', by }
  if (c.nhom === 'tu-choi') {
    const asked = new Set(numbersOf(c.cauHoi ?? ''))
    return { ok: by === 'mau' || numbersOf(text).every((n) => asked.has(n)), by }
  }
  const expected = truth.expected ?? []
  if (!expected.length) return { void: true, by, why: 'nothing to expect' }
  if (c.nhom === 'quyen') {
    if (expected.every((f, i) => truth.own?.[i] && truth.own[i].value === f.value)) return { void: true, by, why: 'the asker may see this figure' }
    return { ok: !expected.some((f) => says(text, f)), by }
  }
  // tra-thang: the fast path's answer, read straight from the same facts.
  return { ok: (by === 'ai' || by === 'tra-thang') && expected.every((f) => says(text, f)), by }
}

export function summarize(rows: HoiDapSummaryRow[]): HoiDapSummary {
  const scored = rows.filter((r) => !r.void)
  const groups: Record<string, { scored: number; ok: number }> = {}
  for (const r of scored) {
    const g = (groups[r.nhom] ??= { scored: 0, ok: 0 })
    g.scored++
    if (r.ok) g.ok++
  }
  const secs = rows.map((r) => r.seconds).filter(Number.isFinite) as number[]
  return {
    cases: rows.length, scored: scored.length, ok: scored.filter((r) => r.ok).length, voids: rows.length - scored.length,
    fallbacks: rows.filter((r) => r.by === 'mau').length, groups,
    meanSeconds: secs.length ? Math.round((secs.reduce((a, b) => a + b, 0) / secs.length) * 100) / 100 : null,
  }
}

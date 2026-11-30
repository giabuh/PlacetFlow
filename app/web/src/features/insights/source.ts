// SPDX-License-Identifier: Apache-2.0
// Pure helpers of the "Nguồn" dialog on the overview: the request path and the lines of text for one figure's lineage.
import type { LineageResponse, LineageUnit } from '../../../../server/insights/types.ts'
import { date, dateTime, hours, money, number, shortDateTime } from '../../core/format.ts'

export type SourceParams = {
  so?: string
  quyTrinh?: string
  donVi?: string
}

export type SourceInput = Pick<LineageResponse, 'unit' | 'value' | 'period' | 'previous' | 'ratio' | 'limited' | 'computedAt' | 'more' | 'check'>

export type SourceText = {
  value: string
  period: string | null
  previous: string | null
  ratio: string | null
  computed: string
  limited: string | null
  more: string | null
  check: string | null
}

// Path of /api/overview/nguon-goc for one figure; keys with no value are left out.
export function sourceQuery({ so, quyTrinh, donVi }: SourceParams, days: number): string {
  const q = Object.entries({ days, so, quyTrinh, donVi }).filter(([, v]) => v !== undefined && v !== null && v !== '') as [string, string | number][]
  return `/overview/nguon-goc?${q.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`
}

// When one lineage item happened: an old-ledger row carries a date only, so it shows no (made-up) clock time.
export const itemTime = (at: string | null | undefined): string => (/^\d{4}-\d{2}-\d{2}$/.test(at ?? '') ? date(at) : shortDateTime(at))

const FORMAT: Record<LineageUnit, (n: number) => string> = {
  count: (n) => number(n),
  hours,
  percent: (n) => `${number(n)}%`,
  vnd: money,
}
const fmt = (unit: LineageUnit, n: number | null | undefined): string => (Number.isFinite(n) ? (FORMAT[unit] ?? number)(n as number) : '—')

export function sourceText(a: SourceInput): SourceText {
  const f = (n: number | null | undefined): string => fmt(a.unit, n)
  const check = a.check
    ? a.check.matches
      ? `Tổng các dòng: ${f(a.check.sum)}, khớp với số trên thẻ`
      : `Tổng các dòng: ${f(a.check.sum)}, không khớp với số trên thẻ (${f(a.value)})`
    : null
  return {
    value: f(a.value),
    period: a.period ? `Kỳ: ${date(a.period.from)} – ${date(a.period.to)}` : null,
    previous: a.previous ? `Kỳ trước: ${f(a.previous.value)}` : null,
    ratio: a.ratio ? `${number(a.ratio.counted)} trên ${number(a.ratio.of)}` : null,
    computed: `Tính lúc ${dateTime(a.computedAt)}`,
    limited: a.limited ? 'Chỉ tính trên 1000 bản ghi gần nhất của mỗi lần đọc' : null,
    more: a.more > 0 ? `và ${number(a.more)} mục khác` : null,
    check,
  }
}

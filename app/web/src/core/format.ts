// SPDX-License-Identifier: Apache-2.0
// How every screen writes times and numbers: Vietnam time, vi-VN grouping. Pure functions; '' (or '—' for a missing
// figure) when the input is not a usable value, so a template never shows "Invalid Date" or "NaN".

export type DateInput = Date | string | number | null | undefined

export type PersonClaims = {
  family_name?: string
  given_name?: string
  name?: string
  preferred_username?: string
} | null | undefined

const ZONE = 'Asia/Ho_Chi_Minh'
const DAY: Intl.DateTimeFormatOptions = { timeZone: ZONE, day: '2-digit', month: '2-digit', year: 'numeric' }
const CLOCK: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
const DATE = new Intl.DateTimeFormat('en-GB', DAY)
const DATE_TIME = new Intl.DateTimeFormat('en-GB', { ...DAY, ...CLOCK })
const SHORT = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, day: '2-digit', month: '2-digit', ...CLOCK })

const toDate = (at: DateInput): Date | null => {
  if (at === null || at === undefined || at === '') return null
  const d = at instanceof Date ? at : new Date(at)
  return Number.isNaN(d.getTime()) ? null : d
}
const parts = (format: Intl.DateTimeFormat, d: Date): Record<string, string> => Object.fromEntries(format.formatToParts(d).map((p) => [p.type, p.value]))

// dd/mm/yyyy HH:MM in Vietnam time.
export function dateTime(at: DateInput): string {
  const d = toDate(at)
  if (!d) return ''
  const p = parts(DATE_TIME, d)
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`
}

// dd/mm HH:MM in Vietnam time, for compact lines (the steps of a request).
export function shortDateTime(at: DateInput): string {
  const d = toDate(at)
  if (!d) return ''
  const p = parts(SHORT, d)
  return `${p.day}/${p.month} ${p.hour}:${p.minute}`
}

// dd/mm/yyyy in Vietnam time.
export function date(at: DateInput): string {
  const d = toDate(at)
  if (!d) return ''
  const p = parts(DATE, d)
  return `${p.day}/${p.month}/${p.year}`
}

const HOUR = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', hourCycle: 'h23' })
// The hour (0-23) in Vietnam, whatever the machine's own time zone; NaN for an unusable time.
export function vietnamHour(at: DateInput = new Date()): number {
  const d = toDate(at)
  return d ? Number(parts(HOUR, d).hour) : NaN
}

const RELATIVE = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' })
// [unit, seconds per unit, units before the next one]. The first unit whose rounded amount stays below its limit is
// used, so 59.6 seconds reads "1 phút trước", not "60 giây trước"; beyond months it is years.
const UNITS: [Intl.RelativeTimeFormatUnit, number, number][] = [['second', 1, 60], ['minute', 60, 60], ['hour', 3600, 24], ['day', 86400, 30], ['month', 2592000, 12]]
export function ago(at: DateInput, now = Date.now()): string {
  const d = toDate(at)
  if (!d) return ''
  const s = (d.getTime() - now) / 1000
  for (const [unit, size, limit] of UNITS) {
    const n = Math.round(s / size)
    if (Math.abs(n) < limit) return RELATIVE.format(n, unit)
  }
  return RELATIVE.format(Math.round(s / 31536000), 'year')
}

// vi-VN grouping (1.234; 20,5), at most `digits` decimals. A value that is not a finite number is returned as it is.
export function number(n: number, digits?: number): string
export function number<T>(n: T, digits?: number): string | T
export function number(n: unknown, digits = 1): unknown {
  return Number.isFinite(n) ? (n as number).toLocaleString('vi-VN', { maximumFractionDigits: digits }) : n
}

// An amount in đồng: "50.000.000 đ"; '—' when there is none.
export const money = (n: unknown): string => (Number.isFinite(n) ? `${number(n as number, 0)} đ` : '—')

// A duration in hours: "20,5 giờ"; '—' when there is none.
// Under an hour reads in minutes. The overview rounds its average to 0.1 h, so 0 means under 3 minutes, not "0 giờ".
export const hours = (n: unknown): string => (!Number.isFinite(n) ? '—' : (n as number) >= 1 ? `${number(n as number)} giờ` : (n as number) > 0 ? `${Math.round((n as number) * 60)} phút` : 'dưới 3 phút')

// A person's name from the token, family name first as Vietnamese is written. Keycloak's own `name` claim is
// "given family", which reads "Văn An Nguyễn"; it is only the fallback for an account without the two parts.
export const personName = (claims: PersonClaims): string => [claims?.family_name, claims?.given_name].filter(Boolean).join(' ') || claims?.name || claims?.preferred_username || ''

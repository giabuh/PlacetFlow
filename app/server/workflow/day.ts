// SPDX-License-Identifier: Apache-2.0
// The value of a date field: YYYY-MM-DD. No import, so the web app reads it too.

// A day that exists. A year below 1000 is one still being typed.
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(v)
  && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v
// As a person reads it; anything that is not such a day stays as it is.
export const showDay = (v: unknown): unknown => (isDay(v) ? v.split('-').reverse().join('/') : v)
export const BAD_DAY = 'phải là một ngày có thật, dạng năm-tháng-ngày (ví dụ 2026-12-31)'
// A day in a person's own words: the one full date in the text (2026-12-31, 31/12/2026, 5-1-2027), null when there is none or more.
export function readDay(text: unknown): string | null {
  const found = String(text ?? '').match(/(?<!\d)(\d{4}-\d\d-\d\d|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})(?!\d)/g) ?? []
  if (found.length !== 1) return null
  const day = /^\d{4}-/.test(found[0]) ? found[0] : found[0].split(/[/.-]/).reverse().map((p) => p.padStart(2, '0')).join('-')
  return isDay(day) ? day : null
}
// The same for a cell that holds nothing but the date.
export const typedDay = (text: string): string | null => (/^\d+([-/.])\d+\1\d+$/.test(text) ? readDay(text) : null)
// Today in Vietnam (UTC+7, no summer time).
export const today = (now: number = Date.now()): string => new Date(now + 7 * 3600_000).toISOString().slice(0, 10)
export const PAST_DAY = 'phải từ hôm nay trở đi'
// With its weekday, where that helps to choose the day.
export const dayWords = (v: unknown): string => (isDay(v) ? `${['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'][new Date(v).getUTCDay()]}, ${showDay(v)}` : '')
// Days counted from two dates, both of them included, weekends too. null unless both are days in this order.
export type DayCount = { from: string; to: string }
export const COUNT_RULE = 'Tính cả ngày đầu, ngày cuối, thứ Bảy và Chủ nhật.'
export const daysCounted = (from: unknown, to: unknown): number | null => (isDay(from) && isDay(to) && from <= to ? (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 : null)
export const wrongOrder = (from: unknown, to: unknown): boolean => isDay(from) && isDay(to) && from > to

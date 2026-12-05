// SPDX-License-Identifier: Apache-2.0
// Dates of the graph are Vietnam calendar dates (YYYY-MM-DD). Vietnam has no daylight saving time, so a date there is the UTC
// date of the instant seven hours later; day arithmetic runs on UTC midnights, where every day is 24 hours.
const DAY = 86_400_000
export const vnDate = (instant: Date | string | number): string => new Date(new Date(instant).getTime() + 7 * 3_600_000).toISOString().slice(0, 10)
export const vnToday = (now: Date | string | number = new Date()): string => vnDate(now)
// What a person reads: dd/mm/yyyy hh:mm in Vietnam.
export const vnDateTime = (instant: Date | string | number): string => {
  const s = new Date(new Date(instant).getTime() + 7 * 3_600_000).toISOString()
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}`
}
// Flowable 7.1 answers 400 to a date with fractions of a second ("…00.000Z"): the form its date filters accept.
export const flowableDate = (instant: Date | string | number): string => new Date(instant).toISOString().replace(/\.\d{3}Z$/, 'Z')
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / DAY)
export const addDays = (date: string, n: number): string => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10)

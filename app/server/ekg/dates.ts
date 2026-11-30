// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Dates of the graph are Vietnam calendar dates (YYYY-MM-DD). Vietnam has no daylight saving time, so a date there is the UTC
// date of the instant seven hours later; day arithmetic runs on UTC midnights, where every day is 24 hours.
const DAY = 86_400_000
export const vnDate = (instant) => new Date(new Date(instant).getTime() + 7 * 3_600_000).toISOString().slice(0, 10)
export const vnToday = (now = new Date()) => vnDate(now)
// What a person reads: dd/mm/yyyy hh:mm in Vietnam.
export const vnDateTime = (instant) => {
  const s = new Date(new Date(instant).getTime() + 7 * 3_600_000).toISOString()
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}`
}
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)
export const addDays = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10)

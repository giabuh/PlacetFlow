// SPDX-License-Identifier: Apache-2.0
// Pure: full years of age as of today (Vietnam time); 'now' is injectable.
const DAY = 86400000
type CalDate = { y: number; m: number; d: number; n: number }
type Job = { config?: Record<string, unknown>; inputs?: Record<string, unknown> }
// Accepts a safe integer, or a digit string (config values may arrive as text).
const toLong = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) ? v : typeof v === 'string' && /^-?\d{1,15}$/.test(v.trim()) ? Number(v.trim()) : null)
// Real calendar date YYYY-MM-DD -> { y, m, d, n } (n = days since 1970-01-01), or null (rejects 2026-02-30).
export function parseDate(s: unknown): CalDate | null {
  const k = typeof s === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim())
  if (!k) return null
  const y = +k[1], m = +k[2], d = +k[3], t = Date.UTC(y, m - 1, d), x = new Date(t)
  return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? { y, m, d, n: t / DAY } : null
}
const fmt = (n: number): string => new Date(n * DAY).toISOString().slice(0, 10)
// Today in Asia/Ho_Chi_Minh (UTC+7, no DST).
export const today = (now: Date): CalDate => parseDate(new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10))!
const BAD = { port: 'khongHopLe', writes: { tuoi: 0 } }

export function handle(job: Job, now = new Date()) {
  const sinh = parseDate(job.inputs?.ngaySinh), toiThieu = toLong(job.config?.tuoiToiThieu), t = today(now)
  if (!sinh || toiThieu === null || toiThieu < 0 || sinh.n > t.n) return BAD
  // A 29 Feb birthday is not reached on 28 Feb of a non-leap year, so (month, day) comparison already counts it from 1 Mar.
  const tuoi = t.y - sinh.y - ((t.m < sinh.m || (t.m === sinh.m && t.d < sinh.d)) ? 1 : 0)
  return { port: tuoi >= toiThieu ? 'duTuoi' : 'chuaDuTuoi', writes: { tuoi } }
}

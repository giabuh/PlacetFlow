// SPDX-License-Identifier: Apache-2.0
// Pure: annual leave per Labour Code 2019 art. 113-114. 'now' is injectable.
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
const BAD = { port: 'khongHopLe', writes: { thamNienNam: 0, soThangLamViec: 0, soNgayPhep: 0 } }

export function handle(job: Job, now = new Date()) {
  const vao = parseDate(job.inputs?.ngayVaoLam), t = today(now), base = toLong(job.config?.soNgayCoBan)
  if (!vao || vao.n > t.n || ![12, 14, 16].includes(base!)) return BAD
  // A month is full once the same day-of-month is reached (31 Jan completes one month on 31 Mar, the strict reading).
  const thang = (t.y - vao.y) * 12 + (t.m - vao.m) - (t.d < vao.d ? 1 : 0)
  const nam = Math.floor(thang / 12)
  const phep = thang >= 12 ? base! + Math.floor(nam / 5) : Math.floor((thang * base!) / 12)
  return { port: 'xong', writes: { thamNienNam: nam, soThangLamViec: thang, soNgayPhep: phep } }
}

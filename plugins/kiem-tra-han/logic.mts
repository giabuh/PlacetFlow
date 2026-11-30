// SPDX-License-Identifier: Apache-2.0
// Pure: days from today (Vietnam time) to a deadline. 'now' is injectable so tests are deterministic.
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
const BAD = { port: 'khongHopLe', writes: { soNgayConLai: 0 } }

export function handle(job: Job, now = new Date()) {
  const han = parseDate(job.inputs?.hanChot), canhBao = toLong(job.config?.soNgayCanhBao)
  if (!han || canhBao === null || canhBao < 0) return BAD
  const conLai = han.n - today(now).n
  const port = conLai < 0 ? 'quaHan' : conLai <= canhBao ? 'sapDenHan' : 'conHan'
  return { port, writes: { soNgayConLai: conLai } }
}

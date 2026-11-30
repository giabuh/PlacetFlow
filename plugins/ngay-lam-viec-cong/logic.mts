// SPDX-License-Identifier: Apache-2.0
// Pure: adds N working days to a date. Holidays that move each year (Tết, Giỗ Tổ) come from config, never hardcoded.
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
const FIXED = new Set(['01-01', '04-30', '05-01', '09-02'])
const BAD = { port: 'khongHopLe', writes: { ngayDenHan: '' } }

export function handle(job: Job) {
  const cfg = job.config ?? {}, inp = job.inputs ?? {}
  const start = parseDate(inp.ngayBatDau), soNgay = toLong(inp.soNgay)
  if (!start || soNgay === null || soNgay < 1 || soNgay > 366) return BAD
  if (cfg.nghiThuBay !== 'co' && cfg.nghiThuBay !== 'khong') return BAD
  const extra = new Set<string>()
  for (const raw of String(cfg.ngayNghiThem ?? '').split(',')) {
    if (!raw.trim()) continue
    const d = parseDate(raw)
    if (!d) return BAD
    extra.add(fmt(d.n))
  }
  let n = start.n, left = soNgay
  while (left > 0) {
    n++
    const s = fmt(n), dow = new Date(n * DAY).getUTCDay() // 0 = Sunday
    if (dow === 0 || (dow === 6 && cfg.nghiThuBay === 'co') || FIXED.has(s.slice(5)) || extra.has(s)) continue
    left--
  }
  return { port: 'xong', writes: { ngayDenHan: fmt(n) } }
}

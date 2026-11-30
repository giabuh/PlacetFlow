// SPDX-License-Identifier: Apache-2.0
// Pure: straight-line depreciation by calendar month. 'now' is injectable (used when ngayTinh is empty).
const DAY = 86400000
type CalDate = { y: number; m: number; d: number; n: number }
type Job = { inputs?: Record<string, unknown> }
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
const BAD = { port: 'khongHopLe', writes: { khauHaoThang: 0, soThangDaKhauHao: 0, luyKe: 0, conLai: 0 } }

export function handle(job: Job, now = new Date()) {
  const inp = job.inputs ?? {}
  const gia = toLong(inp.nguyenGia), soThang = toLong(inp.soThang), bd = parseDate(inp.ngayBatDau)
  const blank = inp.ngayTinh == null || String(inp.ngayTinh).trim() === ''
  const tinh = blank ? today(now) : parseDate(inp.ngayTinh)
  if (gia === null || gia <= 0 || soThang === null || soThang < 1 || soThang > 600 || !bd || !tinh) return BAD
  const used = Math.min(soThang, Math.max(0, (tinh.y - bd.y) * 12 + (tinh.m - bd.m) + 1))
  const moi = Math.floor(gia / soThang)
  const luyKe = used === soThang ? gia : moi * used // the last month absorbs the remainder
  return { port: used === soThang ? 'daHet' : 'dangKhauHao', writes: { khauHaoThang: moi, soThangDaKhauHao: used, luyKe, conLai: gia - luyKe } }
}

// SPDX-License-Identifier: Apache-2.0
// Converts whole foreign-currency units to VND at the rate the admin typed in; no live rate.
// Accepts a safe integer or an integer string (config values may arrive as strings); anything else -> null.
type Job = { config?: Record<string, unknown>; inputs?: Record<string, unknown> }

const toLong = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isSafeInteger(v) ? v : null
  if (typeof v === 'string' && /^\s*-?\d+\s*$/.test(v)) { const n = Number(v); return Number.isSafeInteger(n) ? n : null }
  return null
}

const CODES = ["USD","EUR","JPY","CNY","KRW","SGD","THB","AUD","GBP"]
const dot = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

export function handle(job: Job) {
  const so = toLong(job.inputs?.soTien), rate = toLong(job.config?.tyGia), ma = job.config?.maTienTe
  const vnd = so !== null && rate !== null ? so * rate : NaN
  if (!CODES.includes(ma as string) || so! < 0 || rate! <= 0 || !Number.isSafeInteger(vnd)) return { port: 'khongHopLe', writes: { soTienVnd: 0, dienGiai: '' } }
  return { port: 'xong', writes: { soTienVnd: vnd, dienGiai: `${dot(so!)} ${ma as string} × ${dot(rate!)} đ = ${dot(vnd)} đ` } }
}

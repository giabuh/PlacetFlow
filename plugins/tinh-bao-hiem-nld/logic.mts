// SPDX-License-Identifier: Apache-2.0
// Employee-side insurance deductions; every rate and cap comes from the admin config, none is built in.
// Accepts a safe integer or an integer string (config values may arrive as strings); anything else -> null.
type Job = { config?: Record<string, unknown>; inputs?: Record<string, unknown> }

const toLong = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isSafeInteger(v) ? v : null
  if (typeof v === 'string' && /^\s*-?\d+\s*$/.test(v)) { const n = Number(v); return Number.isSafeInteger(n) ? n : null }
  return null
}

const BAD = { port: 'khongHopLe', writes: { bhxh: 0, bhyt: 0, bhtn: 0, tongTru: 0 } }
// round(base * bp / 10000), half up, integer-exact
const part = (base: number, bp: number): number => Math.floor((base * bp * 2 + 10000) / 20000)

export function handle(job: Job) {
  const luong = toLong(job.inputs?.luongDongBh)
  const [xh, yt, tn] = ['tyLeBhxh', 'tyLeBhyt', 'tyLeBhtn'].map((k) => toLong(job.config?.[k]))
  const [tranXhYt, tranTn] = ['mucTranBhxhBhyt', 'mucTranBhtn'].map((k) => toLong(job.config?.[k]))
  if (luong === null || luong < 0 || [xh, yt, tn].some((r) => r === null || r < 0 || r > 10000) || [tranXhYt, tranTn].some((c) => c === null || c <= 0)) return BAD
  const b1 = Math.min(luong, tranXhYt!), b2 = Math.min(luong, tranTn!)
  if (![b1 * xh!, b1 * yt!, b2 * tn!].every((v) => Number.isSafeInteger(v * 2 + 10000))) return BAD
  const bhxh = part(b1, xh!), bhyt = part(b1, yt!), bhtn = part(b2, tn!)
  return { port: 'xong', writes: { bhxh, bhyt, bhtn, tongTru: bhxh + bhyt + bhtn } }
}

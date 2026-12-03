// SPDX-License-Identifier: Apache-2.0
// Compares a requested amount with the remaining budget.
// Accepts a safe integer or an integer string (config values may arrive as strings); anything else -> null.
type Job = { inputs?: Record<string, unknown> }

const toLong = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isSafeInteger(v) ? v : null
  if (typeof v === 'string' && /^\s*-?\d+\s*$/.test(v)) { const n = Number(v); return Number.isSafeInteger(n) ? n : null }
  return null
}

export function handle(job: Job) {
  const de = toLong(job.inputs?.soTienDeNghi), han = toLong(job.inputs?.hanMucConLai)
  if (de === null || han === null || de <= 0 || han < 0) return { port: 'khongHopLe', writes: { conLaiSauChi: 0, soTienVuot: 0 } }
  const con = han - de
  return { port: con >= 0 ? 'trongHanMuc' : 'vuotHanMuc', writes: { conLaiSauChi: con, soTienVuot: Math.max(0, -con) } }
}

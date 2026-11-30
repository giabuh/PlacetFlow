// SPDX-License-Identifier: Apache-2.0
// Routes an approval by amount against two admin-set thresholds.
// Accepts a safe integer or an integer string (config values may arrive as strings); anything else -> null.
const toLong = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isSafeInteger(v) ? v : null
  if (typeof v === 'string' && /^\s*-?\d+\s*$/.test(v)) { const n = Number(v); return Number.isSafeInteger(n) ? n : null }
  return null
}

const CAP = { capTruongPhong: 'Trưởng phòng', capGiamDoc: 'Giám đốc', capHoiDong: 'Hội đồng' }
type Job = { config?: Record<string, unknown>; inputs?: Record<string, unknown> }

export function handle(job: Job) {
  const so = toLong(job.inputs?.soTien), n1 = toLong(job.config?.nguong1), n2 = toLong(job.config?.nguong2)
  if (so === null || so < 0 || n1 === null || n2 === null || n1 <= 0 || n1 >= n2) return { port: 'khongHopLe', writes: { capDuyet: '' } }
  const port = so <= n1 ? 'capTruongPhong' : so <= n2 ? 'capGiamDoc' : 'capHoiDong'
  return { port, writes: { capDuyet: CAP[port] } }
}

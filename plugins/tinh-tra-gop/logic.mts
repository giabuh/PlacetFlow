// SPDX-License-Identifier: Apache-2.0
// Pure: loan schedule totals. Rounded to the nearest dong only at the end, so the totals do not drift.
type Job = { config?: Record<string, unknown>; inputs?: Record<string, unknown> }
const toLong = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) ? v : typeof v === 'string' && /^-?\d{1,15}$/.test(v.trim()) ? Number(v.trim()) : null)
const BAD = { port: 'khongHopLe', writes: { traThangDau: 0, tongLai: 0, tongPhaiTra: 0 } }

export function handle(job: Job) {
  const inp = job.inputs ?? {}, cach = job.config?.cachTinh
  const P = toLong(inp.soTienVay), bps = toLong(inp.laiSuatNam), n = toLong(inp.soThang)
  if (P === null || P <= 0 || bps === null || bps < 0 || bps > 10000 || n === null || n < 1 || n > 600) return BAD
  if (cach !== 'goc-deu' && cach !== 'tra-deu') return BAD
  const r = bps / 120000 // monthly rate: bps / 10000 / 12
  let dau: number, lai: number
  if (cach === 'goc-deu') {
    dau = P / n + P * r
    lai = (r * P * (n + 1)) / 2 // sum of r * balance over the months
  } else {
    dau = r === 0 ? P / n : (P * r) / (1 - (1 + r) ** -n)
    lai = dau * n - P
  }
  const tongLai = Math.round(lai)
  return { port: 'xong', writes: { traThangDau: Math.round(dau), tongLai, tongPhaiTra: P + tongLai } }
}

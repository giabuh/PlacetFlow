// SPDX-License-Identifier: Apache-2.0
// Picks the cheapest of up to 3 quotes; ties go to the lower index.
// Accepts a safe integer or an integer string (config values may arrive as strings); anything else -> null.
const toLong = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isSafeInteger(v) ? v : null
  if (typeof v === 'string' && /^\s*-?\d+\s*$/.test(v)) { const n = Number(v); return Number.isSafeInteger(n) ? n : null }
  return null
}

const EMPTY = { nhaCungCapChon: '', giaChon: 0, chenhLechPhanTram: 0 }
const bad = { port: 'khongHopLe', writes: EMPTY }
type Job = { config?: Record<string, unknown>; inputs?: Record<string, unknown> }

export function handle(job: Job) {
  const min = toLong(job.config?.soBaoGiaToiThieu), toiDa = toLong(job.config?.chenhLechToiDa)
  if (![1, 2, 3].includes(min!) || toiDa === null || toiDa < 0) return bad
  const quotes: { ten: string; gia: number }[] = []
  for (const i of [1, 2, 3]) {
    const raw = job.inputs?.['gia' + i]
    const gia = raw === null || raw === undefined || raw === '' ? 0 : toLong(raw)
    if (gia === null || gia < 0) return bad
    const ten = String(job.inputs?.['nhaCungCap' + i] ?? '').trim()
    if (ten && gia > 0) quotes.push({ ten, gia })
  }
  if (!quotes.length) return { port: 'thieuBaoGia', writes: EMPTY }
  const lo = quotes.reduce((a, q) => (q.gia < a.gia ? q : a)) // strict < keeps the lower index on ties
  const hi = Math.max(...quotes.map((q) => q.gia))
  const pct = Math.floor(((hi - lo.gia) * 200 + lo.gia) / (2 * lo.gia)) // round half up, integer-exact
  const writes = { nhaCungCapChon: lo.ten, giaChon: lo.gia, chenhLechPhanTram: pct }
  return { port: quotes.length < min! ? 'thieuBaoGia' : pct > toiDa ? 'chenhLechLon' : 'chon', writes }
}

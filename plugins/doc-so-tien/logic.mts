// SPDX-License-Identifier: Apache-2.0
const D = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín']
const MAX = 999999999999999

type Job = { config?: Record<string, unknown>; inputs?: Record<string, unknown> }

// One 3-digit group; full = also say "không trăm" for a zero hundreds digit (not the leading group).
function group(n: number, full: boolean, linh: string): string {
  const h = Math.floor(n / 100), t = Math.floor(n / 10) % 10, u = n % 10
  const out: string[] = []
  if (h || full) out.push(D[h] + ' trăm')
  if (t === 1) out.push('mười')
  else if (t > 1) out.push(D[t] + ' mươi')
  else if (u && (h || full)) out.push(linh)
  if (u) out.push(t > 1 && u === 1 ? 'mốt' : t > 0 && u === 5 ? 'lăm' : D[u])
  return out.join(' ')
}

// Reads 1..999,999,999; hasHigher = a larger part was already spoken, so inner zero groups need "không trăm".
function below1e9(n: number, hasHigher: boolean, linh: string): string {
  const parts: string[] = []
  let seen = hasHigher
  for (const [size, name] of [[1e6, ' triệu'], [1e3, ' nghìn'], [1, '']] as [number, string][]) {
    const g = Math.floor(n / size) % 1000
    if (!g) continue
    parts.push(group(g, seen, linh) + name)
    seen = true
  }
  return parts.join(' ')
}

export function handle(job: Job) {
  const n = job.inputs?.soTien, mode = job.config?.cachDocLinh
  if (!Number.isSafeInteger(n) || (n as number) < 0 || (n as number) > MAX || (mode !== 'linh' && mode !== 'le')) return { port: 'khongHopLe', writes: { bangChu: '' } }
  const linh = mode === 'le' ? 'lẻ' : 'linh'
  const ty = Math.floor((n as number) / 1e9), rest = (n as number) % 1e9
  const words = n === 0 ? 'không' : [ty && below1e9(ty, false, linh) + ' tỷ', rest && below1e9(rest, ty > 0, linh)].filter(Boolean).join(' ')
  return { port: 'xong', writes: { bangChu: words[0].toUpperCase() + words.slice(1) + ' đồng' } }
}

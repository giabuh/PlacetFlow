// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
const RATES = ['0', '5', '8', '10']
const BAD = { port: 'khongHopLe', writes: { giaChuaThue: 0, tienThue: 0, tongCong: 0 } }

// Round-half-up integer division on BigInt (exact, no float drift).
const div = (a, b) => (2n * a + b) / (2n * b)

export function handle(job) {
  const n = job.inputs?.soTien, { cachTinh, thueSuat } = job.config ?? {}
  if (!Number.isSafeInteger(n) || n < 0 || !RATES.includes(thueSuat) || (cachTinh !== 'chuaThue' && cachTinh !== 'daGomThue')) return BAD
  const a = BigInt(n), r = BigInt(thueSuat)
  let gia, tong
  if (cachTinh === 'chuaThue') { gia = a; tong = a + div(a * r, 100n) } else { tong = a; gia = div(a * 100n, 100n + r) }
  const thue = tong - gia
  if (tong > BigInt(Number.MAX_SAFE_INTEGER)) return BAD // sum would not fit a long
  return { port: 'xong', writes: { giaChuaThue: Number(gia), tienThue: Number(thue), tongCong: Number(tong) } }
}

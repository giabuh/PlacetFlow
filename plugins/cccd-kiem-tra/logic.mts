// SPDX-License-Identifier: Apache-2.0
// Format check only (not a lookup): 12 digits, province 001..096, century/gender digit, birth-year digits.
const BASE: Record<number, number> = { 0: 1900, 1: 1900, 2: 2000, 3: 2000, 4: 2100, 5: 2100, 6: 2200, 7: 2200, 8: 1800, 9: 1800 }
const BAD = { port: 'khongHopLe', writes: { soChuan: '', gioiTinh: '', namSinh: 0 } }
type Job = { inputs?: Record<string, unknown> }

export function handle(job: Job) {
  const s = String(job.inputs?.soCccd ?? '').replace(/[\s.]/g, '')
  if (!/^\d{12}$/.test(s)) return BAD
  const tinh = Number(s.slice(0, 3)), c = Number(s[3])
  if (tinh < 1 || tinh > 96) return BAD
  return { port: 'hopLe', writes: { soChuan: s, gioiTinh: c % 2 ? 'Nữ' : 'Nam', namSinh: BASE[c] + Number(s.slice(4, 6)) } }
}

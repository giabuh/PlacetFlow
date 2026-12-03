// SPDX-License-Identifier: Apache-2.0
// Short money for the reviewer's suggestion (9,9 tr · 1,1 tỷ · 850 nghìn); matches server/tro-ly/goi-y.ts.
const one = (x: number): string => String(Math.round(x * 10) / 10).replace('.', ',')

export function gon(n: number): string {
  const a = Math.abs(n)
  const s = n < 0 ? '-' : ''
  return a >= 1e9 ? `${s}${one(a / 1e9)} tỷ` : a >= 1e6 ? `${s}${one(a / 1e6)} tr` : `${s}${Math.round(a / 1e3)} nghìn`
}

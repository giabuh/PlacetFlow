// SPDX-License-Identifier: Apache-2.0
// A number in a person's own words. No import, so the web app reads it too.

// A dot before exactly three digits groups thousands and a comma is the decimal sign: 1.200 is one thousand two hundred.
// 1.5 can only be a decimal. Anything that could mean two things (0.125, 1200.500, 1,200.5) is null, never a guess.
export function readNumber(text: string): number | null {
  const s = text.replace(/\s/g, '')
  const n = /^-?([1-9]\d{0,2}(\.\d{3})+|\d+)(,\d+)?$/.test(s) ? Number(s.replaceAll('.', '').replace(',', '.'))
    : /^-?\d+\.(\d{1,2}|\d{4,})$/.test(s) ? Number(s) : NaN
  return Math.abs(n) <= Number.MAX_SAFE_INTEGER ? n : null
}
// A whole number from a form or a program. One that is already a number is not text: 12.125 is no twelve thousand.
export function readWhole(raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? readNumber(raw) : null
  return Number.isSafeInteger(n) ? n : null
}
export const BAD_NUMBER = 'phải là số, ví dụ 1.200.000 hoặc 1,5'
// Every digit, so that what is shown is read back as the same number.
export const showNumber = (n: number): string => n.toLocaleString('vi-VN', { maximumFractionDigits: 20 })

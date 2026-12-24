// SPDX-License-Identifier: Apache-2.0
// A whole number as people write one, with or without đồng: "12.500.000", "12.500.000 đ", "12500000". The check of a form and what it
// sends read it here, so whatever passes the one is taken by the other.
import { readNumber } from '../../../../server/workflow/number.ts'
import { cacSoTien, fold } from '../../../../server/tro-ly/so-tien.ts'

export function readAmount(text: string): number | null {
  const n = readNumber(text.trim().replace(/\s*(?:đ|₫|vnđ|vnd|đồng)$/i, ''))
  return Number.isInteger(n) ? n : null
}

// An amount of money, also as people say it: "80 triệu", "1,2 tỷ", "1 tỷ 200 triệu". Null unless every word of it is part of the amount.
const SPOKEN = /^\s*(?:\d+(?:[.,]\d+)*\s*(?:ty|trieu|tr|nghin|ngan|k)\s*)+(?:d|dong|vnd)?\s*$/
export function readMoney(text: string): number | null {
  const plain = readAmount(text)
  if (plain !== null || !SPOKEN.test(fold(text))) return plain
  const parts = cacSoTien(text)
  return parts.length && parts.every((n, i) => !i || n < parts[i - 1]!) ? parts.reduce((sum, n) => sum + n) : null
}

export const NO_AMOUNT = 'Chưa đọc được số tiền này. Hãy gõ bằng số, ví dụ 12.500.000.'

// Whether a whole number of a form is an amount of money: only its name says so.
export const isMoney = (f: { type: string; name: string }): boolean =>
  f.type === 'long' && /(?<!\p{L})(?:tiền(?!\s+(?:lệ|sử|đề|án))|đơn giá|(?<!miễn )phí|ngân sách)(?!\p{L})|\(\s*(?:đồng|đ|vnđ|vnd)\s*\)/iu.test(f.name)

const group = (digits: string): string => digits.replace(/^0+(?=\d)/, '').replace(/\B(?=(?:\d{3})+$)/g, '.')
// An amount in its box, with its thousands apart: 12.500.000. What cannot be read stays as it is, for the check to name it.
export const grouped = (text: string): string => { const n = readAmount(text); return n === null ? text : (n < 0 ? '-' : '') + group(String(Math.abs(n))) }
// The box after one more change, from before to now. A key pressed keeps the digits and moves the dots; a text put in at once is only
// arranged when it can mean one number.
export function typedAmount(before: string, now: string): string {
  // The space before a word: "80 triệu".
  if (now === before + ' ') return now
  if (!/^[\d.\s]*$/.test(now)) return now
  let head = 0, tail = 0
  const most = Math.min(before.length, now.length)
  while (head < most && before[head] === now[head]) head++
  while (tail < most - head && before[before.length - 1 - tail] === now[now.length - 1 - tail]) tail++
  return now.length - head - tail <= 1 ? group(now.replace(/\D/g, '')) : grouped(now)
}
// The same amount to read aloud: 12 triệu 500 nghìn đồng.
export function amountWords(n: number): string {
  const parts = ([[1e9, 'tỷ'], [1e6, 'triệu'], [1e3, 'nghìn'], [1, '']] as const).map(([size, word], i) => {
    const count = Math.floor(n / size) % (i ? 1000 : Infinity)
    return count ? `${count.toLocaleString('vi-VN')} ${word}`.trim() : ''
  }).filter(Boolean)
  return `${parts.join(' ') || '0'} đồng`
}

// What the server gets of a form: only the fields it shows (a draft may hold one that another page left out), numbers as digits.
export function wireValues(fields: { id: string; type: string; name?: string | null }[] | undefined, values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries((fields ?? []).filter((f) => Object.hasOwn(values, f.id)).map((f) => {
    const value = values[f.id], n = f.type === 'long' && typeof value === 'string' ? (isMoney({ type: f.type, name: f.name ?? '' }) ? readMoney : readAmount)(value) : null
    return [f.id, n === null ? value : String(n)]
  }))
}

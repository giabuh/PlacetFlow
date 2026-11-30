// SPDX-License-Identifier: Apache-2.0
// Money in a sentence as people type it: "45tr", "1,5 tỷ", "500k", "25.000.000 đ", with or without diacritics. A bare number
// is money only when written with thousand dots (25.000.000): "5 laptop", "năm 2026" are not.
import type { MoneyRange } from './types.ts'

const MULT: Record<string, number> = { ty: 1e9, trieu: 1e6, tr: 1e6, nghin: 1e3, ngan: 1e3, k: 1e3, dong: 1, d: 1, vnd: 1 }
const AMOUNT = /(\d{1,3}(?:\.\d{3})+|\d+(?:[.,]\d+)?)\s*(ty|trieu|tr|nghin|ngan|k|dong|vnd|d)?(?![a-z\d])/g

// Diacritics off, đ → d, lower case; one character per character of the NFC text, so positions still line up.
export const fold = (text: unknown): string => String(text ?? '').normalize('NFC').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()

function valueOf(num: string, unit: string | undefined): number | null {
  const grouped = /^\d{1,3}(\.\d{3})+$/.test(num)
  if (!unit) return grouped ? Number(num.replace(/\./g, '')) : null
  const n = grouped ? Number(num.replace(/\./g, '')) : Number(num.replace(',', '.'))
  return Number.isFinite(n) ? Math.round(n * MULT[unit]) : null
}

type AmountMatch = { v: number; at: number; end: number }

function amounts(t: string): AmountMatch[] {
  const out: AmountMatch[] = []
  for (const m of t.matchAll(AMOUNT)) {
    const v = valueOf(m[1], m[2])
    if (v !== null && v > 0) out.push({ v, at: m.index, end: m.index + m[0].length })
  }
  return out
}

export const cacSoTien = (text: unknown): number[] => amounts(fold(text)).map((a) => a.v)
export const soTien = (text: unknown): number | null => cacSoTien(text)[0] ?? null

// "dưới X", "không quá X", "X trở xuống", "trên X", "X trở lên", "từ X đến Y". No such word: no range.
export function khoangTien(text: unknown): MoneyRange {
  const t = fold(text)
  const a = amounts(t)
  if (!a.length) return {}
  const before = (x: AmountMatch): string => t.slice(Math.max(0, x.at - 14), x.at)
  const after = (x: AmountMatch): string => t.slice(x.end, x.end + 14)
  if (a.length >= 2 && /\btu\s*$/.test(before(a[0])) && /^\s*(den|toi|-)/.test(after(a[0]))) return { tren: a[0].v, duoi: a[1].v }
  const x = a[0]
  if (/\b(duoi|nho hon|khong qua|toi da)\s*$/.test(before(x)) || /^\s*tro xuong/.test(after(x))) return { duoi: x.v }
  if (/\b(tren|lon hon|tu)\s*$/.test(before(x)) || /^\s*tro len/.test(after(x))) return { tren: x.v }
  return {}
}

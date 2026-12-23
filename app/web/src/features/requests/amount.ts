// SPDX-License-Identifier: Apache-2.0
// A whole number as people write one, with or without đồng: "12.500.000", "12.500.000 đ", "12500000". The check of a form and what it
// sends read it here, so whatever passes the one is taken by the other.
import { readNumber } from '../../../../server/workflow/number.ts'

export function readAmount(text: string): number | null {
  const n = readNumber(text.trim().replace(/\s*(?:đ|₫|vnđ|vnd|đồng)$/i, ''))
  return Number.isInteger(n) ? n : null
}

// What the server gets of a form: only the fields it shows (a draft may hold one that another page left out), numbers as digits.
export function wireValues(fields: { id: string; type: string }[] | undefined, values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries((fields ?? []).filter((f) => Object.hasOwn(values, f.id)).map((f) => {
    const value = values[f.id], n = f.type === 'long' && typeof value === 'string' ? readAmount(value) : null
    return [f.id, n === null ? value : String(n)]
  }))
}

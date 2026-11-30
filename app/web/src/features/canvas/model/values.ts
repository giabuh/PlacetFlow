// SPDX-License-Identifier: Apache-2.0
// How a typed condition or dry-run value is read. Shared by the form and the canvas.
// "50.000.000" is how a person here writes a number. What is not a whole number, or is too large to hold exactly, stays as
// typed: the schema then names the problem on this condition, instead of the form dropping what was typed.
export function parseValue(kind: string, raw: unknown): unknown {
  if (kind !== 'number' || typeof raw !== 'string') return raw
  const text = raw.replace(/\s/g, '')
  const plain = /^-?\d{1,3}([.,]\d{3})+$/.test(text) ? text.replace(/[.,]/g, '') : text
  return /^-?\d+$/.test(plain) && Number.isSafeInteger(Number(plain)) ? Number(plain) : raw
}

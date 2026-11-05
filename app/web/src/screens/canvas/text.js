// SPDX-License-Identifier: Apache-2.0
// Free text typed on the canvas, made into what the shape check accepts: NFC, and no control character. Every op list leaves through cleanOps.
export const CONTROL = /[\p{Cc}￾￿]/gu
export const cleanText = (s) => s.normalize('NFC').replace(CONTROL, ' ')
const deep = (v) => (typeof v === 'string' ? cleanText(v) : Array.isArray(v) ? v.map(deep) : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)])) : v)
export const cleanOps = (ops) => ops.map((o) => (Object.hasOwn(o, 'value') ? { ...o, value: deep(o.value) } : o))

// SPDX-License-Identifier: Apache-2.0
// Free text typed on the canvas, made into what the shape check accepts: NFC, and no control character. Every op list leaves through cleanOps.
export const CONTROL = /[\p{Cc}￾￿]/u
// "${" and "#{" open an expression the engine would evaluate (the shape check refuses them), so the brace is split off.
import type { GraphOp } from './types.ts'

export const cleanText = (s: string): string => s.toWellFormed().normalize('NFC').replace(new RegExp(CONTROL, 'gu'), ' ').replace(/([$#])\{/g, '$1 {')
const deep = (v: unknown): unknown => (typeof v === 'string' ? cleanText(v) : Array.isArray(v) ? v.map(deep) : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)])) : v)
export const cleanOps = <T extends GraphOp>(ops: T[]): T[] => ops.map((o) => (Object.hasOwn(o, 'value') ? { ...o, value: deep((o as { value: unknown }).value) } : o))

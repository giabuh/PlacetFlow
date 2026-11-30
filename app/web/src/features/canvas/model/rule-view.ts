// SPDX-License-Identifier: Apache-2.0
// How a rule table reads: shared by the popup's overview table and the side panel's rule cards.
import { rulesOf } from './sentences.ts'
import { OUTPUT_WORDS, UNNAMED_OUTPUT } from './labels.ts'
import { valueOfCell } from './output-values.ts'
import type { CanvasOutputValue, CanvasTable, PlainRule } from './types.ts'

export type RuleViewOutput = {
  name: string
  label?: string
  type?: string
  values?: CanvasOutputValue[]
}

export const isReasons = (table: CanvasTable): boolean => table.role === 'reasons'
// What each rule gives: the table's outputs, or one "Lý do" for a reasons table.
export const outputsOf = (table: CanvasTable): RuleViewOutput[] => (isReasons(table) ? [{ name: 'reason', label: 'Lý do' }] : table.outputs)
export const outLabel = (o: { name: string; label?: string }): string => (o.label?.trim() ? o.label : OUTPUT_WORDS[o.name] ?? UNNAMED_OUTPUT)
// The last rule of a first-match value table with no condition reads "Còn lại"; -1 when there is none.
export function restIndex(table: CanvasTable, rules: PlainRule[] = rulesOf(table)): number {
  return !isReasons(table) && table.hit === 'FIRST' && rules.length && !rules.at(-1)!.when.length ? rules.length - 1 : -1
}
// A result reads by its name, or its data's label, never the stored code.
export function resultOf(rule: PlainRule, o: { name: string; values?: CanvasOutputValue[] }, labelOf: (name: string) => string, nameOf?: (name: string, raw: unknown) => string): string {
  const v = rule.then[o.name]
  if (typeof v === 'string') return nameOf ? nameOf(o.name, v) : v
  const d = (v as { raw?: string } | undefined)?.raw !== undefined ? valueOfCell(o, (v as { raw: string }).raw) : null
  return d?.from === 'data' ? labelOf(d.var) : (v as { raw?: string } | undefined)?.raw ?? v as unknown as string ?? ''
}

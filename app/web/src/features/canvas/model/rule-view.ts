// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// How a rule table reads: shared by the popup's overview table and the side panel's rule cards.
import { rulesOf } from './sentences.ts'
import { OUTPUT_WORDS, UNNAMED_OUTPUT } from './labels.ts'
import { valueOfCell } from './output-values.ts'

export const isReasons = (table) => table.role === 'reasons'
// What each rule gives: the table's outputs, or one "Lý do" for a reasons table.
export const outputsOf = (table) => (isReasons(table) ? [{ name: 'reason', label: 'Lý do' }] : table.outputs)
export const outLabel = (o) => (o.label?.trim() ? o.label : OUTPUT_WORDS[o.name] ?? UNNAMED_OUTPUT)
// The last rule of a first-match value table with no condition reads "Còn lại"; -1 when there is none.
export function restIndex(table, rules = rulesOf(table)) {
  return !isReasons(table) && table.hit === 'FIRST' && rules.length && !rules.at(-1).when.length ? rules.length - 1 : -1
}
// A result reads by its name, or its data's label, never the stored code.
export function resultOf(rule, o, labelOf, nameOf) {
  const v = rule.then[o.name]
  if (typeof v === 'string') return nameOf ? nameOf(o.name, v) : v
  const d = v?.raw !== undefined ? valueOfCell(o, v.raw) : null
  return d?.from === 'data' ? labelOf(d.var) : v?.raw ?? v ?? ''
}

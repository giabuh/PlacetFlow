// SPDX-License-Identifier: Apache-2.0
// Which requests go to a higher level, in the words of the process: its spec holds each reason with what it compares. Pure. A process drawn on
// the canvas has no spec, and then nothing is said.
import { vnd } from '../ekg/format.ts'
import type { ProcessSpec, SpecRoutingCase } from '../builder/types.ts'
import { byTag, NS } from '../workflow/bpmn.ts'

const specOf = (doc: Document): Partial<ProcessSpec> => { try { return JSON.parse(byTag(doc, NS.spec, 'spec')[0]?.textContent ?? '{}') as Partial<ProcessSpec> } catch { return {} } }

// Up to which amount the head of a unit decides: the column every budget list has. What is left of a budget is compared the same way, and its
// figure is not told to the sender.
const HEAD_LIMIT = /_nguong_truong_phong$/
type Spec = Partial<ProcessSpec>
// Nobody outside the office of accounts calls it by the word of the rule.
const BUDGET = 'Vượt phần ngân sách còn lại của đơn vị'
const isBudget = ({ lookups = [] }: Spec, c: SpecRoutingCase): boolean =>
  c.when.some((w) => w.ref && !HEAD_LIMIT.test(w.var) && lookups.some((l) => l.view === 'dinh_muc_con_lai' && w.var.startsWith(`${l.name}_`)))
const withLimit = (spec: Spec, c: SpecRoutingCase, vars: Record<string, unknown>): string => {
  if (isBudget(spec, c)) return BUDGET
  const limit = Number(vars[c.when.find((w) => w.ref && HEAD_LIMIT.test(w.var))?.var ?? ''])
  return limit > 0 ? `${c.reason} (${vnd(limit)})` : c.reason
}

// The reason a case went past a level, with the limit it is about.
export function reasonWithLimit(doc: Document, reason: string, vars: Record<string, unknown>): string {
  const spec = specOf(doc), found = spec.routing?.cases?.find((c) => c.reason === reason)
  return found ? withLimit(spec, found, vars) : reason
}

// When a review that only some requests reach is asked: "khi vượt ngưỡng … hoặc vượt định mức …". Only what depends on the request; a row about
// missing data is no news for its sender.
export function whenAsked(doc: Document, step: string, vars: Record<string, unknown>): string | undefined {
  const spec = specOf(doc), { approvals = [], routing } = spec, at = approvals.findIndex((a) => a.id === step)
  const level = approvals[at]?.onlyIf ?? approvals[at - 1]?.escalateIf
  const reasons = (routing?.cases ?? []).filter((c) => c.value === level?.value && c.when.some((w) => w.ref)).map((c) => withLimit(spec, c, vars))
  return reasons.length ? `khi ${reasons.map((r) => r.charAt(0).toLowerCase() + r.slice(1)).join(' hoặc ')}` : undefined
}

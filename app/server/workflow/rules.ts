// SPDX-License-Identifier: Apache-2.0
// DMN results. In the BPMN a COLLECT table leaves a list of {reason} under its (pinned) key; preflight and eval run
// the same table through Flowable's DMN API.
import { NS, byTag, parseXml } from './bpmn.ts'
import type { FlowableVariable, GwCall } from './types.ts'

export const reasonsOf = (value: unknown): string[] => (Array.isArray(value) ? value : [])
  .map((row) => (row as { reason?: unknown } | null | undefined)?.reason).filter((r) => typeof r === 'string' && r) as string[]

// A DMN input variable missing from REST execute yields no match rather than an error, so callers must pass every
// input (runLookups sets every registered column for this reason).
export async function executeDecision(gw: GwCall, svc: string, key: string, variables: FlowableVariable[]): Promise<Record<string, unknown>[]> {
  const res = await gw(svc, '/workflow-dmn/dmn-rule/execute', { method: 'POST', body: { decisionKey: key, inputVariables: variables } }) as { resultVariables?: FlowableVariable[][] }
  return (res.resultVariables ?? []).map((row) => Object.fromEntries(row.map((v) => [v.name, v.value])))
}

// Which form field a reason of the table is about: the first one its row reads, itself or as the key of a look-up. lookups: name -> the
// variable it is looked up by, which may be a column of an earlier look-up. A reason about other data (the sender's own unit) has none.
export function reasonFields(dmn: string, lookups: ReadonlyArray<{ name: string; from: string }>, fields: readonly string[]): Record<string, string> {
  const about: Record<string, string> = {}
  const fieldOf = (variable: string, left = lookups.length): string | undefined => {
    if (fields.includes(variable)) return variable
    const l = lookups.find((x) => variable.startsWith(`${x.name}_`))
    return l && left > 0 ? fieldOf(l.from, left - 1) : undefined
  }
  const doc = parseXml(dmn)
  const inputs = byTag(doc, NS.dmn, 'inputExpression').map((e) => e.textContent ?? '')
  for (const rule of byTag(doc, NS.dmn, 'rule')) {
    const reason = /^\s*"([^]*)"\s*$/.exec(byTag(rule, NS.dmn, 'outputEntry')[0]?.textContent ?? '')?.[1]
    const read = byTag(rule, NS.dmn, 'inputEntry').flatMap((e, i) => { const test = (e.textContent ?? '').trim(); return !test || test === '-' ? [] : [inputs[i] ?? '', test.replace(/"[^"]*"/g, '')] })
    const field = read.flatMap((text) => text.match(/[A-Za-z_]\w*/g) ?? []).map((v) => fieldOf(v)).find(Boolean)
    if (reason && field) about[reason] ??= field
  }
  return about
}

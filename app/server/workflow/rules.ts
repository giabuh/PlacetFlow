// SPDX-License-Identifier: Apache-2.0
// DMN results. In the BPMN a COLLECT table leaves a list of {reason} under its (pinned) key; preflight and eval run
// the same table through Flowable's DMN API.
import type { FlowableVariable, GwCall } from './types.ts'

export const reasonsOf = (value: unknown): string[] => (Array.isArray(value) ? value : [])
  .map((row) => (row as { reason?: unknown } | null | undefined)?.reason).filter((r) => typeof r === 'string' && r) as string[]

// A DMN input variable missing from REST execute yields no match rather than an error, so callers must pass every
// input (runLookups sets every registered column for this reason).
export async function executeDecision(gw: GwCall, svc: string, key: string, variables: FlowableVariable[]): Promise<Record<string, unknown>[]> {
  const res = await gw(svc, '/workflow-dmn/dmn-rule/execute', { method: 'POST', body: { decisionKey: key, inputVariables: variables } }) as { resultVariables?: FlowableVariable[][] }
  return (res.resultVariables ?? []).map((row) => Object.fromEntries(row.map((v) => [v.name, v.value])))
}

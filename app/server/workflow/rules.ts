// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// DMN results. In the BPMN a COLLECT table leaves a list of {reason} under its (pinned) key; preflight and eval run
// the same table through Flowable's DMN API.
export const reasonsOf = (value) => (Array.isArray(value) ? value : [])
  .map((row) => row?.reason).filter((r) => typeof r === 'string' && r)

// A DMN input variable missing from REST execute yields no match rather than an error, so callers must pass every
// input (runLookups sets every registered column for this reason).
export async function executeDecision(gw, svc, key, variables) {
  const res = await gw(svc, '/workflow-dmn/dmn-rule/execute', { method: 'POST', body: { decisionKey: key, inputVariables: variables } })
  return (res.resultVariables ?? []).map((row) => Object.fromEntries(row.map((v) => [v.name, v.value])))
}

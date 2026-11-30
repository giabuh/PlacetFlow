// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Value-table outputs that can name the approvers at a block: available there and eligible (spec 2026-11-09-output-values).
import { availableVars } from '../model/sentences.ts'
import { approverEligible } from '../model/output-values.ts'

export function eligibleOutputs(graph, catalog, dataMap, nodeId) {
  const out = []
  for (const v of availableVars(graph, catalog, dataMap, nodeId, { withDataOnly: true })) {
    const table = graph.tables.find((t) => t.role === 'value' && t.outputs.some((o) => o.name === v.id))
    const output = table?.outputs.find((o) => o.name === v.id)
    if (output && approverEligible(table, output)) out.push({ name: v.id, label: `${v.label} · ${table.name}`, output })
  }
  return out
}

// The value-table output a block's groupFrom names, or undefined.
export const resultOutput = (graph, name) => graph.tables.filter((t) => t.role === 'value').flatMap((t) => t.outputs).find((o) => o.name === name)

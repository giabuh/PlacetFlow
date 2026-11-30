// SPDX-License-Identifier: Apache-2.0
// Value-table outputs that can name the approvers at a block: available there and eligible (spec 2026-11-09-output-values).
import type { CanvasCatalog, CanvasDataMap, CanvasGraph, CanvasTableOutput } from '../model/types.ts'
import { availableVars } from '../model/sentences.ts'
import { approverEligible } from '../model/output-values.ts'

export type EligibleOutput = {
  name: string
  label: string
  output: CanvasTableOutput
}

export function eligibleOutputs(graph: CanvasGraph, catalog: CanvasCatalog, dataMap: CanvasDataMap, nodeId: string): EligibleOutput[] {
  const out: EligibleOutput[] = []
  for (const v of availableVars(graph, catalog, dataMap, nodeId, { withDataOnly: true })) {
    const table = graph.tables.find((t) => t.role === 'value' && t.outputs.some((o) => o.name === v.id))
    const output = table?.outputs.find((o) => o.name === v.id)
    if (output && approverEligible(table!, output)) out.push({ name: v.id, label: `${v.label} · ${table!.name}`, output })
  }
  return out
}

// The value-table output a block's groupFrom names, or undefined.
export const resultOutput = (graph: CanvasGraph, name: string | null | undefined): CanvasTableOutput | undefined => graph.tables.filter((t) => t.role === 'value').flatMap((t) => t.outputs).find((o) => o.name === name)

// SPDX-License-Identifier: Apache-2.0
// Reads of the data map for the Inspector's Dữ liệu tab and the data-map picker.
import { labelOf as sharedLabelOf } from './labels.ts'
import { labelCtx } from './label-ctx.ts'
import type { CanvasCatalog, CanvasDataMap, CanvasGraph } from './types.ts'

const INTERNAL = new Set(['initiator', 'decision', 'comment', 'exceptionNote', 'lastApprover', 'lastApproverGroup', 'approvalTrail', 'approvers',
  'supplementBefore', 'supplementChanges', 'revisionHistory', 'ruleOk', 'ruleReasons', 'aiVerdict', 'aiReview', 'issued',
  'documentId', 'issueError', 'workerError'])
const internal = (name: string): boolean => INTERNAL.has(name) || name.endsWith('_by') || name.endsWith('_found')

export const variablesOf = (dataMap: CanvasDataMap | null | undefined): { name: string; personal: boolean }[] => Object.keys(dataMap ?? {}).sort().map((name) => ({ name, personal: dataMap![name].personal }))

export function blockData(dataMap: CanvasDataMap | null | undefined, nodeId: string): { produces: string[]; uses: string[] } {
  const of = (role: 'producers' | 'users'): string[] => variablesOf(dataMap).filter((v) => dataMap![v.name][role].includes(nodeId)).map((v) => v.name)
  return { produces: of('producers'), uses: of('users') }
}

// Variables some block before this one writes, sorted by name; only the chosen ones when the step is restricted.
export function reviewerSees(graph: CanvasGraph, dataMap: CanvasDataMap | null | undefined, nodeId: string): string[] {
  const before = new Set<string>()
  const stack = [nodeId]
  while (stack.length) {
    const at = stack.pop()!
    for (const e of graph.edges) if (e.target === at && !before.has(e.source)) { before.add(e.source); stack.push(e.source) }
  }
  const reads = (graph.nodes.find((n) => n.id === nodeId)?.props as { reads?: string[] } | undefined)?.reads
  return variablesOf(dataMap).filter((v) => !internal(v.name) && (!reads || reads.includes(v.name)) && dataMap![v.name].producers.some((p) => before.has(p))).map((v) => v.name)
}

// What the data panels show: the shared labels (model/labels.ts) with the current org's words.
export { isSystem } from './labels.ts'
export const labelOf = (graph: CanvasGraph, catalog: CanvasCatalog | null | undefined, name: string): string => sharedLabelOf(graph, labelCtx(catalog), name)

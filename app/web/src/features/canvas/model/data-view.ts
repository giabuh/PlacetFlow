// SPDX-License-Identifier: Apache-2.0
// Reads of the data map for the Inspector's Dữ liệu tab and the data-map picker.
import { isSystem, labelOf as sharedLabelOf } from './labels.ts'
import { labelCtx } from './label-ctx.ts'
import { routing } from '../../../../../server/sources/routing.ts'
import type { CanvasCatalog, CanvasDataMap, CanvasField, CanvasGraph } from './types.ts'

const INTERNAL = new Set(['initiator', 'decision', 'comment', 'exceptionNote', 'lastApprover', 'lastApproverGroup', 'approvalTrail', 'approvers',
  'supplementBefore', 'supplementChanges', 'revisionHistory', 'ruleOk', 'ruleReasons', 'aiVerdict', 'aiReview', 'issued',
  'documentId', 'issueError', 'workerError'])
const internal = (name: string): boolean => INTERNAL.has(name) || name.endsWith('_by') || name.endsWith('_found')

export const variablesOf = (dataMap: CanvasDataMap | null | undefined): { name: string; personal: boolean }[] => Object.keys(dataMap ?? {}).sort().map((name) => ({ name, personal: dataMap![name].personal }))

export function blockData(dataMap: CanvasDataMap | null | undefined, nodeId: string): { produces: string[]; uses: string[] } {
  const of = (role: 'producers' | 'users'): string[] => variablesOf(dataMap).filter((v) => dataMap![v.name][role].includes(nodeId)).map((v) => v.name)
  return { produces: of('producers'), uses: of('users') }
}

// What is known when a case reaches this step: every field filled in before it, in the order of the forms, then what was looked up or worked
// out. Values the system keeps for itself are left out, and without a choice of its own also the columns that only find the way
// (server/sources/routing.ts); a restricted step shows only the chosen ones.
export function reviewerSees(graph: CanvasGraph, dataMap: CanvasDataMap | null | undefined, nodeId: string, catalog?: CanvasCatalog | null): string[] {
  const before = new Set<string>()
  const stack = [nodeId]
  while (stack.length) {
    const at = stack.pop()!
    for (const e of graph.edges) if (e.target === at && !before.has(e.source)) { before.add(e.source); stack.push(e.source) }
  }
  const reads = (graph.nodes.find((n) => n.id === nodeId)?.props as { reads?: string[] } | undefined)?.reads
  const fields = graph.nodes.filter((n) => before.has(n.id) && (n.kind === 'start' || n.kind === 'staff')).flatMap((n) => (n.props as { fields: CanvasField[] }).fields.map((f) => f.id))
  const rest = variablesOf(dataMap).map((v) => v.name).filter((name) => !internal(name) && !isSystem(graph, name) && dataMap![name].producers.some((p) => before.has(p)))
  const lookups = [...graph.lookups].sort((a, b) => b.name.length - a.name.length)
  const hidden = (name: string): boolean => {
    const l = lookups.find((x) => name.startsWith(x.name + '_'))
    return !!l && routing(l, catalog?.sources?.find((s) => s.view === l.view), name.slice(l.name.length + 1))
  }
  return [...new Set([...fields, ...rest])].filter((name) => (reads ? reads.includes(name) : !hidden(name)))
}

// What the data panels show: the shared labels (model/labels.ts) with the current org's words.
export { isSystem } from './labels.ts'
export const labelOf = (graph: CanvasGraph, catalog: CanvasCatalog | null | undefined, name: string): string => sharedLabelOf(graph, labelCtx(catalog), name)

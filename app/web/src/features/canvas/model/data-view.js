// SPDX-License-Identifier: Apache-2.0
// Reads of the data map for the Inspector's Dữ liệu tab and the data-map picker.
import { columnsIn } from '../forms/lookup-columns.js'

const INTERNAL = new Set(['initiator', 'decision', 'comment', 'exceptionNote', 'lastApprover', 'lastApproverGroup', 'approvalTrail', 'approvers',
  'supplementBefore', 'supplementChanges', 'revisionHistory', 'ruleOk', 'ruleReasons', 'aiVerdict', 'aiReview', 'issued',
  'documentId', 'issueError', 'workerError'])
const internal = (name) => INTERNAL.has(name) || name.endsWith('_by') || name.endsWith('_found')

export const variablesOf = (dataMap) => Object.keys(dataMap ?? {}).sort().map((name) => ({ name, personal: dataMap[name].personal }))

export function blockData(dataMap, nodeId) {
  const of = (role) => variablesOf(dataMap).filter((v) => dataMap[v.name][role].includes(nodeId)).map((v) => v.name)
  return { produces: of('producers'), uses: of('users') }
}

// Variables some block before this one writes, sorted by name.
export function reviewerSees(graph, dataMap, nodeId) {
  const before = new Set()
  const stack = [nodeId]
  while (stack.length) {
    const at = stack.pop()
    for (const e of graph.edges) if (e.target === at && !before.has(e.source)) { before.add(e.source); stack.push(e.source) }
  }
  return variablesOf(dataMap).filter((v) => !internal(v.name) && dataMap[v.name].producers.some((p) => before.has(p))).map((v) => v.name)
}

export function labelOf(graph, catalog, name) {
  for (const n of graph.nodes) {
    if (n.kind !== 'start' && n.kind !== 'staff') continue
    const f = (n.props.fields ?? []).find((x) => x.id === name)
    if (f) return f.name || name
  }
  const sources = catalog?.sources ?? []
  // Longest lookup name first: only a guard for imported names that break the letters-only rule (`cb_dv` beside `cb`).
  for (const l of [...graph.lookups].sort((a, b) => b.name.length - a.name.length)) {
    if (!name.startsWith(`${l.name}_`)) continue
    const source = sources.find((s) => s.view === l.view)
    const col = columnsIn(source).find((c) => c.id === name.slice(l.name.length + 1))
    if (source && col) return `${source.nhan} · ${col.nhan || col.id}`
  }
  return name
}

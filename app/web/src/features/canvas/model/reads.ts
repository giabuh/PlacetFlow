// SPDX-License-Identifier: Apache-2.0
// What a human step may see (props.reads): what it can be offered, and how a restriction reads. The server keeps the same
// rule for what counts as earlier (server/canvas/flow.ts badReads); __tests__/reads.test.ts holds the two together.
import { columnLabel, fieldLabel, labelOf, nodeLabel, sourceLabel } from './labels.ts'
import { labelCtx } from './label-ctx.ts'
import { byOrder, columnsIn } from '../forms/lookup-columns.ts'
import type { ApprovalNode, ApprovalTaskNode, CanvasCatalog, CanvasGraph, StaffNode } from './types.ts'

export type ReadingNode = ApprovalNode | ApprovalTaskNode | StaffNode
export type ReadGroup = { id: string; name: string; fields: { id: string; name: string }[] }

function walk(graph: CanvasGraph, from: string, back: boolean): Set<string> {
  const seen = new Set<string>()
  const queue = [from]
  for (const at of queue) for (const e of graph.edges) {
    const [here, next] = back ? [e.target, e.source] : [e.source, e.target]
    if (here === at && !seen.has(next)) { seen.add(next); queue.push(next) }
  }
  return seen
}

// Everything the steps before `nodeId` entered or looked up, one group per step in the order a case meets them. Its own
// fields are left out: a step always sees what it fills in. Empty when the step is not wired to the start.
export function readableAt(graph: CanvasGraph, catalog: CanvasCatalog, nodeId: string): ReadGroup[] {
  const start = graph.nodes.find((n) => n.kind === 'start')
  const before = walk(graph, nodeId, true)
  if (!start || !before.has(start.id)) return []
  const ctx = labelCtx(catalog)
  const taken = new Set<string>()
  const groups: ReadGroup[] = []
  const add = (id: string, name: string, fields: { id: string; name: string }[]): void => {
    const fresh = fields.filter((f) => !taken.has(f.id))
    for (const f of fresh) taken.add(f.id)
    if (fresh.length) groups.push({ id, name, fields: fresh })
  }
  for (const id of [start.id, ...walk(graph, start.id, false)]) {
    const n = graph.nodes.find((x) => x.id === id)
    if (!n || id === nodeId || !before.has(id)) continue
    const name = nodeLabel(graph, ctx, id)
    if (n.kind === 'start' || n.kind === 'staff') add(id, name, n.props.fields.map((f) => ({ id: f.id, name: fieldLabel(graph, f.id)! })))
    else if (n.kind === 'lookup') for (const l of byOrder(graph.lookups)) {
      add(`${id}-${l.name}`, `Tra dữ liệu: ${sourceLabel(ctx, l.view)}`, columnsIn(ctx.sources[l.view]).map(({ id: c }) => ({ id: `${l.name}_${c}`, name: columnLabel(ctx, l.view, c) })))
    }
  }
  // One entry for all of them: the approval forms share their variables, so there is nothing to choose between.
  if (graph.nodes.some((n) => (n.kind === 'approval' || n.kind === 'approvalTask') && before.has(n.id))) {
    add('approvals', 'Các bước duyệt trước', [{ id: 'approvalTrail', name: labelOf(graph, ctx, 'approvalTrail') }])
  }
  return groups
}

// The restriction in words; '' when the step sees everything.
export const readsText = ({ props }: { props: { reads?: string[] } }): string => (!props.reads ? ''
  : props.reads.length ? `Chỉ xem ${props.reads.length} mục đã chọn` : 'Không xem thông tin đã nhập')

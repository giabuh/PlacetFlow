// SPDX-License-Identifier: Apache-2.0
// An approval is called after whoever approves ("Ban Giám đốc duyệt"): the sender reads the name, and two steps called "Duyệt" tell them
// nothing. A split is called after what it looks at ("Chia theo Số ngày nghỉ"). A name the person gave is never touched.
import { splitName, whoOf } from '../../../../../server/canvas/sentences.ts'
import { defaultName, titleOf } from './blocks.ts'
import { isHead } from './head.ts'
import { labelCtx } from './label-ctx.ts'
import { applyOps } from './ops.ts'
import type { ApprovalNode, BranchNode, CanvasCatalog, CanvasGraph, GraphOp } from './types.ts'

const MAX = 200 // server/canvas/shape.ts
// Who approves by a rule or by another column is not one group, so the step keeps the plain name.
function nameFor(graph: CanvasGraph, node: ApprovalNode | BranchNode, catalog: CanvasCatalog): string {
  const ctx = labelCtx(catalog)
  if (node.kind === 'branch') {
    const name = splitName(node.props.rows, graph, ctx)
    return name && name.length < MAX - 4 ? name : titleOf('branch')
  }
  const who = isHead(graph, node.props.groupFrom) ? `Trưởng ${ctx.words.t('donVi')}` : node.props.groupFrom ? '' : whoOf(node, graph, ctx)
  const name = `${who} duyệt`
  return who && name.length < MAX - 4 ? name : titleOf('approval')
}
const plainName = (name: string): string => name.trim().replace(/ \d+$/, '')

// The edits, and the new name of every approval that got somebody else to approve and of every split that now looks at something else.
export function withNames(graph: CanvasGraph, ops: GraphOp[], catalog: CanvasCatalog): GraphOp[] {
  if (!ops.some((o) => o.op === 'setProps' && ['props.groups', 'props.groupFrom', 'props.rows'].includes(o.path))) return ops
  const next = applyOps(graph, ops), out = [...ops]
  for (const was of graph.nodes) {
    const now = next.nodes.find((n) => n.id === was.id)
    if ((was.kind !== 'approval' && was.kind !== 'branch') || (now?.kind !== 'approval' && now?.kind !== 'branch') || now.name !== was.name) continue
    const before = nameFor(graph, was, catalog), after = nameFor(next, now, catalog)
    if (before === after || ![was.name, plainName(was.name)].some((x) => ['', titleOf(was.kind), before].includes(x))) continue
    now.name = '' // its own name is free
    now.name = defaultName(next, after)
    out.push({ op: 'setProps', id: now.id, path: 'name', value: now.name })
  }
  return out
}

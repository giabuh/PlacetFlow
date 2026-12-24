// SPDX-License-Identifier: Apache-2.0
import type { CanvasFinding, CanvasGraph } from './types.ts'

// What is missing around one approver is one remark on its step, not three: the risk with its repair says it, and the figures of today
// follow. Where another group already stands in for a sender without a unit, their number says nothing.
export function perStep(graph: CanvasGraph, findings: CanvasFinding[]): CanvasFinding[] {
  const at = (code: string, node: string | null | undefined) => (node ? findings.find((f) => f.code === code && f.node === node) : undefined)
  return findings.flatMap((f) => {
    if (f.code === 'group-may-be-empty') return [{ ...f, message: [f, at('org-user-no-unit', f.node), at('org-unit-no-head', f.node)].flatMap((x) => (x ? [x.message] : [])).join('. ') }]
    if (f.code !== 'org-unit-no-head' && f.code !== 'org-user-no-unit') return [f]
    if (at('group-may-be-empty', f.node)) return []
    const from = (graph.nodes.find((n) => n.id === f.node)!.props as { groupFrom?: string | null }).groupFrom ?? ''
    return f.code === 'org-user-no-unit' && graph.lookups.some((l) => from.startsWith(l.name + '_')) ? [] : [f]
  })
}

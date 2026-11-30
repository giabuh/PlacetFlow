// SPDX-License-Identifier: Apache-2.0
// What the issued document would say, with «» where a real request would put a value (layout: server/documents/documents.ts renderRecord).
import { t } from '../../../core/terms.ts'
import type { ApprovalNode, ApprovalTaskNode, CanvasCatalog, CanvasGraph, StartNode } from './types.ts'

export type DocPreview = {
  title: string | null
  process: string
  fields: { label: string; value: string }[]
  trail: { label: string; value: string }[]
}

// Blocks reachable from start, in flow order (revealOrder appends the orphans, which no request ever visits).
function reachable(graph: CanvasGraph): string[] {
  const seen = ['start']
  for (let i = 0; i < seen.length; i++) for (const e of graph.edges) if (e.source === seen[i] && !seen.includes(e.target)) seen.push(e.target)
  return seen
}

export function docPreviewOf(graph: CanvasGraph, catalog: CanvasCatalog): DocPreview {
  const code = graph.document?.template
  const entry = code ? catalog.templates?.find((x) => x.code === code) : null
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  return {
    title: entry ? (entry.title ?? entry.label) as string | null : null,
    process: graph.process.name,
    fields: ((byId.get('start') as StartNode | undefined)?.props.fields ?? []).filter((f) => f.name).map((f) => ({ label: f.name, value: `«${f.name}»` })),
    trail: reachable(graph).map((id) => byId.get(id)).filter((n): n is ApprovalNode | ApprovalTaskNode => n!.kind === 'approval' || n!.kind === 'approvalTask')
      .map((n) => ({ label: n.name, value: `Duyệt · «${t('nguoiDuyet')}»` })),
  }
}

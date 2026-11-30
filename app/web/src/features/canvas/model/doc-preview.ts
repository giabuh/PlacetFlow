// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// What the issued document would say, with «» where a real request would put a value (layout: server/documents/documents.ts renderRecord).
import { t } from '../../../core/terms.ts'

// Blocks reachable from start, in flow order (revealOrder appends the orphans, which no request ever visits).
function reachable(graph) {
  const seen = ['start']
  for (let i = 0; i < seen.length; i++) for (const e of graph.edges) if (e.source === seen[i] && !seen.includes(e.target)) seen.push(e.target)
  return seen
}

export function docPreviewOf(graph, catalog) {
  const code = graph.document?.template
  const entry = code ? catalog.templates?.find((x) => x.code === code) : null
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  return {
    title: entry ? (entry.title ?? entry.label) : null,
    process: graph.process.name,
    fields: (byId.get('start')?.props.fields ?? []).filter((f) => f.name).map((f) => ({ label: f.name, value: `«${f.name}»` })),
    trail: reachable(graph).map((id) => byId.get(id)).filter((n) => n.kind === 'approval' || n.kind === 'approvalTask')
      .map((n) => ({ label: n.name, value: `Duyệt · «${t('nguoiDuyet')}»` })),
  }
}

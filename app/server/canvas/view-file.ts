// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The board's view state (block groups, spec 2026-11-11 nhom-khoi §1) rides an exported zip as one JSON file beside the
// package. It is never part of what is deployed, so the BPMN/DMN stay byte for byte what deploy writes.
import { checkGraphShape } from './shape.ts'

export const VIEW_FILE = 'canvas-view.json'

// The zip entry for a graph that has a view to keep, or null.
export function viewFile(graph) {
  const groups = graph.groups ?? []
  const ungrouped = graph.ungrouped ?? []
  return groups.length || ungrouped.length ? { name: VIEW_FILE, data: JSON.stringify({ groups, ungrouped }) } : null
}

// The imported graph with the view file's groups put back: members the package no longer has are dropped first, then
// anything the shape gate refuses leaves the graph as it was. A view is never a reason to refuse an import.
export function withView(graph, content) {
  let view
  try { view = JSON.parse(content) } catch { return graph }
  if (view === null || typeof view !== 'object' || !Array.isArray(view.groups) || !Array.isArray(view.ungrouped)) return graph
  const ids = new Set(graph.nodes.map((n) => n.id))
  const groups = view.groups.map((g) => (g && Array.isArray(g.nodes) ? { ...g, nodes: g.nodes.filter((id) => ids.has(id)) } : g))
    .filter((g) => !Array.isArray(g?.nodes) || g.nodes.length >= 2)
  const next = { ...graph, groups, ungrouped: view.ungrouped }
  return checkGraphShape(next).ok ? next : graph
}

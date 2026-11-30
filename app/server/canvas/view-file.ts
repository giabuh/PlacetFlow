// SPDX-License-Identifier: Apache-2.0
// The board's view state (block groups, spec 2026-11-11 nhom-khoi §1) rides an exported zip as one JSON file beside the
// package. It is never part of what is deployed, so the BPMN/DMN stay byte for byte what deploy writes.
import { checkGraphShape } from './shape.ts'
import type { CanvasGraph, CanvasGroup } from './types.ts'

export const VIEW_FILE = 'canvas-view.json'

// The zip entry for a graph that has a view to keep, or null.
export function viewFile(graph: CanvasGraph): { name: string; data: string } | null {
  const groups = graph.groups ?? []
  const ungrouped = graph.ungrouped ?? []
  return groups.length || ungrouped.length ? { name: VIEW_FILE, data: JSON.stringify({ groups, ungrouped }) } : null
}

// The imported graph with the view file's groups put back: members the package no longer has are dropped first, then
// anything the shape gate refuses leaves the graph as it was. A view is never a reason to refuse an import.
export function withView(graph: CanvasGraph, content: string): CanvasGraph {
  let view: { groups?: unknown; ungrouped?: unknown } | null
  try { view = JSON.parse(content) as { groups?: unknown; ungrouped?: unknown } | null } catch { return graph }
  if (view === null || typeof view !== 'object' || !Array.isArray(view.groups) || !Array.isArray(view.ungrouped)) return graph
  const ids = new Set(graph.nodes.map((n) => n.id))
  const groups = view.groups.map((g: { nodes?: unknown; [key: string]: unknown } | null) => (g && Array.isArray(g.nodes) ? { ...g, nodes: g.nodes.filter((id: unknown) => ids.has(id as string)) } : g))
    .filter((g: { nodes?: unknown } | null) => !Array.isArray(g?.nodes) || g.nodes.length >= 2) as CanvasGroup[]
  const next = { ...graph, groups, ungrouped: view.ungrouped as string[] }
  return checkGraphShape(next).ok ? next : graph
}

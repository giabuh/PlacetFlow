// SPDX-License-Identifier: Apache-2.0
// Gives an application its key. A button that starts the same application names that key, so it moves along.
import type { CanvasGraph } from '../canvas/types.ts'
import type { Block } from './workspace.ts'

export function rekey(graph: CanvasGraph, key: string, keySource: CanvasGraph['process']['keySource']): CanvasGraph {
  const { key: old, workspace: w } = graph.process
  const move = (k: string) => (k === old ? key : k)
  const block = (b: Block): Block => ({ ...b, ...(b.action?.kind === 'start' && { action: { ...b.action, workflow: move(b.action.workflow) } }), ...(b.children && { children: b.children.map(block) }) })
  return { ...graph, process: { ...graph.process, key, keySource,
    ...(w && old && old !== key && { workspace: { ...w, workflows: [...new Set(w.workflows.map(move))], pages: w.pages.map((p) => ({ ...p, blocks: p.blocks.map(block) })) } }) } }
}

// SPDX-License-Identifier: Apache-2.0
// A small graph whose "Bị từ chối" end is reached by two approvals, so it is drawn as two copies (spec 2026-11-11 §2.4).
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import type { CanvasGraph } from '../model/types.ts'

export function splitGraph(): CanvasGraph {
  let g = newGraph({ managers: [] })
  for (const [x, y] of [[200, 0], [500, 40]]) g = applyOps(g, newBlockOps(g, 'approval', { x, y }).ops)
  const [a1, a2] = g.nodes.slice(3).map((n) => n.id)
  const edge = (id: string, source: string, port: string, target: string) => ({ id, source, port, target, label: '' })
  g.edges.push(edge('s', 'start', 'out', a1), edge('ok1', a1, 'duyet', a2), edge('no1', a1, 'tu-choi', 'end-rejected'),
    edge('ok2', a2, 'duyet', 'end-approved'), edge('no2', a2, 'tu-choi', 'end-rejected'))
  return g
}

// SPDX-License-Identifier: Apache-2.0
// Pure translation of Vue Flow change events and key presses into canvas graph ops. Never returns an empty op list.
import { connectOps, moveOps, removeOps } from './ops.js'

const STEP = 20
const ARROW = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }
const orNull = (ops) => (ops.length ? ops : null)

// A drag-end change carries no position in Vue Flow 1.48, so the final one comes from `nodes`, the board's own copy
// (already updated by the in-flight changes of the same drag).
export function opsFromNodeChanges(graph, changes, nodes = []) {
  const moved = {}
  const gone = []
  for (const c of changes) {
    const node = graph.nodes.find((n) => n.id === c.id)
    if (!node) continue
    if (c.type === 'remove') gone.push(c.id)
    else if (c.type === 'position' && c.dragging === false) {
      const at = c.position ?? nodes.find((n) => n.id === c.id)?.position
      if (!at) continue
      const p = { x: Math.round(at.x), y: Math.round(at.y) }
      if (p.x !== node.position.x || p.y !== node.position.y) moved[c.id] = p
    }
  }
  return orNull([...removeOps(graph, gone), ...moveOps(moved)])
}

export function opsFromEdgeChanges(graph, changes) {
  return orNull(removeOps(graph, changes.filter((c) => c.type === 'remove').map((c) => c.id)))
}

export function opsFromConnect(graph, { source, sourceHandle, target }) {
  const from = graph.nodes.find((n) => n.id === source)
  if (!from || source === target || !graph.nodes.some((n) => n.id === target)) return null
  if (!sourceHandle) return null
  return connectOps(graph, { source, port: sourceHandle, target })
}

export function opsFromKey(graph, selection, event) {
  const mod = event.ctrlKey || event.metaKey
  if (mod && event.key.toLowerCase() === 'z') return event.shiftKey ? 'redo' : 'undo'
  if (mod || !selection) return null
  if (event.key === 'Delete' || event.key === 'Backspace') return orNull(removeOps(graph, [selection]))
  const node = graph.nodes.find((n) => n.id === selection)
  const d = ARROW[event.key]
  return node && d ? moveOps({ [node.id]: { x: node.position.x + d[0], y: node.position.y + d[1] } }) : null
}

// SPDX-License-Identifier: Apache-2.0
// Maps a canvas graph and its findings to Vue Flow nodes and edges.
import { portsOf } from './contract.js'
import { KIND_TITLE, KIND_ICON, PORT_LABEL } from './blocks.js'

const errors = (findings) => (findings ?? []).filter((f) => f.severity === 'error')

export function toFlowNodes(graph, { findings, dataMap, selection } = {}) {
  findings ??= []
  dataMap ??= {}
  const selected = new Set(Array.isArray(selection) ? selection : [selection]) // the store holds one id or null
  return graph.nodes.map((node) => {
    const mine = findings.filter((f) => f.node === node.id)
    const bad = errors(mine)
    const labels = PORT_LABEL(node)
    const personal = Object.values(dataMap).some((v) => v.personal && (v.producers.includes(node.id) || v.users.includes(node.id)))
    const unresolved = (graph.imports?.unresolved ?? []).filter((u) => u.mappedTo === null && u.uses.some((use) => use.node === node.id)).length
    return {
      id: node.id, type: 'block', position: { x: node.position.x, y: node.position.y }, width: node.size.w, height: node.size.h,
      selected: selected.has(node.id),
      data: {
        kind: node.kind, name: node.name, title: KIND_TITLE[node.kind], icon: KIND_ICON[node.kind], hasInput: node.kind !== 'start',
        rows: portsOf(node).map((port) => ({ port, label: labels[port], error: bad.some((f) => f.port === port) })),
        errors: bad.length, warnings: mine.filter((f) => f.severity === 'warning').length,
        personal, unresolved,
      },
    }
  })
}

export function toFlowEdges(graph, { findings } = {}) {
  const bad = new Set(errors(findings).map((f) => f.edge).filter(Boolean))
  return graph.edges.map((e) => ({
    id: e.id, source: e.source, sourceHandle: e.port, target: e.target, targetHandle: 'in', label: e.label, type: 'smoothstep',
    data: { error: bad.has(e.id) },
  }))
}

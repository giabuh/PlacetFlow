// SPDX-License-Identifier: Apache-2.0
// Maps a canvas graph and its findings to Vue Flow nodes and edges.
import { portsOf } from './contract.js'
import { KIND_TITLE, KIND_ICON, PORT_LABEL } from './blocks.js'
import { linesOf, summaryOf } from './summary.js'

const errors = (findings) => (findings ?? []).filter((f) => f.severity === 'error')

const TONE = { duyet: 'ok', issued: 'ok', 'tu-choi': 'bad', failed: 'bad', 'bo-sung': 'warn', timer: 'warn' }
const toneOf = (port) => TONE[port] ?? 'neutral'
const NO_SUMMARY = { lines: [], more: 0 }

// Port labels; a branch row reads as its sentence, on the card and on its edge alike (from every row, not the capped summary).
function portLabels(node, graph, catalog) {
  const labels = PORT_LABEL(node)
  if (node.kind === 'branch' && catalog) {
    const lines = linesOf(node, graph, catalog)
    node.props.rows.forEach((r, i) => { const l = lines[i]; if (l && !l.muted) labels[r.id] = l.text })
  }
  return labels
}

const set = (x) => new Set(x ?? [])

// Breadth-first from Start along edges in edge order, then the unreached nodes in node order.
export function revealOrder(graph) {
  const seen = new Set()
  const out = []
  const visit = (id) => { if (!seen.has(id)) { seen.add(id); out.push(id) } }
  const queue = graph.nodes.filter((n) => n.kind === 'start').map((n) => n.id)
  queue.forEach(visit)
  for (let i = 0; i < queue.length; i++) {
    for (const e of graph.edges) if (e.source === queue[i] && !seen.has(e.target)) { visit(e.target); queue.push(e.target) }
  }
  graph.nodes.forEach((n) => visit(n.id))
  return out
}

// What an overlay says about one block: { role, tried, chip, current } (a key is left null/false when it does not apply).
function overlayOf(overlay, id, dataMap) {
  const out = { role: null, tried: null, chip: null, current: false, personal: null }
  if (overlay?.mode === 'data') {
    const v = dataMap[overlay.variable]
    out.role = v?.producers.includes(id) ? 'producer' : v?.users.includes(id) ? 'user' : 'dim'
    out.personal = out.role !== 'dim' && !!v?.personal
  } else if (overlay?.mode === 'try') {
    out.tried = set(overlay.visited).has(id) ? 'visited' : 'dim'
    out.chip = overlay.chips?.[id] ?? null
    out.current = overlay.current === id
  } else if (overlay?.mode === 'path') out.role = overlay.path.includes(id) ? 'path' : 'dim'
  return out
}

export function toFlowNodes(graph, { findings, dataMap, selection, overlay, assistantNotes, catalog } = {}) {
  findings ??= []
  dataMap ??= {}
  const selected = new Set(Array.isArray(selection) ? selection : [selection]) // the store holds one id or null
  const shown = overlay?.mode === 'reveal' ? set(overlay.shown) : null
  const blocks = graph.nodes.filter((n) => !shown || shown.has(n.id)).map((node) => {
    const mine = findings.filter((f) => f.node === node.id)
    const bad = errors(mine)
    const mark = overlayOf(overlay, node.id, dataMap)
    const personal = mark.personal ?? Object.values(dataMap).some((v) => v.personal && (v.producers.includes(node.id) || v.users.includes(node.id)))
    const open = (graph.imports?.unresolved ?? []).filter((u) => u.mappedTo === null && u.uses.some((use) => use.node === node.id))
    const summary = catalog ? summaryOf(node, graph, catalog) : NO_SUMMARY
    const labels = portLabels(node, graph, catalog)
    return {
      id: node.id, type: 'block', position: { x: node.position.x, y: node.position.y }, width: node.size.w, height: node.size.h,
      selected: selected.has(node.id),
      data: {
        kind: node.kind, name: node.name?.trim() ? node.name : KIND_TITLE[node.kind], title: KIND_TITLE[node.kind], icon: KIND_ICON[node.kind], hasInput: node.kind !== 'start',
        milestone: node.kind === 'start' || node.kind === 'end' ? node.kind : null, outcome: node.kind === 'end' ? node.props.outcome : null,
        unconnected: node.kind !== 'start' && !graph.edges.some((e) => e.target === node.id), summary,
        rows: portsOf(node).map((port) => ({ port, label: labels[port], tone: toneOf(port), free: !graph.edges.some((e) => e.source === node.id && e.port === port), error: bad.some((f) => f.port === port) })),
        errors: bad.length, warnings: mine.filter((f) => f.severity === 'warning').length,
        personal, unresolvedIds: open.map((u) => u.id),
        role: mark.role, tried: mark.tried, chip: mark.chip, current: mark.current, assistant: assistantNotes?.[node.id] ?? 0,
      },
    }
  })
  const notes = graph.notes.filter((n) => !shown || shown.has(n.id)).map((n) => ({
    id: n.id, type: 'note', position: { x: n.position.x, y: n.position.y }, width: n.size.w, height: n.size.h,
    selected: selected.has(n.id), data: { text: n.text, linked: n.attachedTo !== null },
  }))
  return [...blocks, ...notes]
}

export function toFlowEdges(graph, { findings, overlay, catalog } = {}) {
  const bad = new Set(errors(findings).map((f) => f.edge).filter(Boolean))
  const shown = overlay?.mode === 'reveal' ? set(overlay.shown) : null
  const seen = (id) => !shown || shown.has(id)
  const path = overlay?.mode === 'path' ? overlay.path : []
  const taken = overlay?.mode === 'try' ? set(overlay.edges) : null
  const flows = graph.edges.filter((e) => seen(e.source) && seen(e.target)).map((e) => {
    const from = graph.nodes.find((n) => n.id === e.source)
    const data = { error: bad.has(e.id), label: e.label || '', tone: toneOf(e.port), insert: !overlay }
    if (overlay?.mode === 'path') data.role = path.some((id, i) => id === e.source && path[i + 1] === e.target) ? 'path' : 'dim'
    if (taken) {
      data.tried = taken.has(e.id) ? 'visited' : 'dim'
      data.running = taken.has(e.id) && e.target === overlay.current
    }
    const nameOf = (n) => (n?.name?.trim() ? n.name : n ? KIND_TITLE[n.kind] : '')
    const to = graph.nodes.find((n) => n.id === e.target)
    const portLabel = e.label || (from ? portLabels(from, graph, catalog)[e.port] : '') || ''
    const ariaLabel = `Dây${from && portsOf(from).length > 1 && portLabel ? ` ${portLabel}` : ''} từ ${nameOf(from)} tới ${nameOf(to)}`
    return { id: e.id, source: e.source, sourceHandle: e.port, target: e.target, targetHandle: 'in', label: e.label, ariaLabel, type: 'flow', markerEnd: { type: 'arrowclosed', color: 'var(--color-steel)' }, data }
  })
  const links = graph.notes.filter((n) => n.attachedTo !== null && seen(n.id) && seen(n.attachedTo) && graph.nodes.some((x) => x.id === n.attachedTo)).map((n) => ({
    id: `note-link-${n.id}`, source: n.id, sourceHandle: 'link', target: n.attachedTo, targetHandle: 'note', type: 'default',
    selectable: false, deletable: false, focusable: false, style: { strokeDasharray: '2 4' }, data: { error: false },
  }))
  return [...flows, ...links]
}

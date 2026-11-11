// SPDX-License-Identifier: Apache-2.0
// Outcome copies (spec 2026-11-11 §2.4): an end reached by 2+ edges is drawn as a small copy beside each source port, while
// the graph keeps one end node. Copy ids are `end#edge`; this file is the one place that builds or reads them.
import { portsOf } from './contract.js'
import { bodySize, portOffset, portLabelReserve, COPY_D, COPY_GAP } from './geometry.js'
import { splitEnds, labelsOf as layoutLabels, NOTE_GAP } from './layout.js'

export const copyId = (endId, edgeId) => `${endId}#${edgeId}`
// Safe: imported BPMN ids are NCNames and generated ids are letters, digits and dashes, so no real id holds a '#'.
export const isCopy = (id) => typeof id === 'string' && id.includes('#')
export const baseOf = (id) => (isCopy(id) ? id.slice(0, id.indexOf('#')) : id)
export const edgeOfCopy = (id) => (isCopy(id) ? id.slice(id.indexOf('#') + 1) : null)

// The port-label reserve autoLayout gives each source, so a copy lands in the room it reserved.
export const reserveLabels = (graph) => (n) => layoutLabels(n, graph.edges.filter((e) => e.source === n.id))

// Derived on every rebuild, never stored: right of the source port's label room, centred on the port's y. Edge order, so
// the first copy of an end is the one of its first incoming edge.
export function copiesOf(graph, labelsOf = reserveLabels(graph)) {
  const ends = splitEnds(graph)
  const out = []
  for (const e of graph.edges) {
    if (!ends.has(e.target)) continue
    const src = graph.nodes.find((n) => n.id === e.source)
    if (!src) continue
    const py = portsOf(src).includes(e.port) ? portOffset(src, e.port).y : bodySize(src).h / 2 // portOffset is only right for real ports
    out.push({
      id: copyId(e.target, e.id), endId: e.target, edgeId: e.id,
      x: src.position.x + bodySize(src).w + portLabelReserve(src, labelsOf(src)) + COPY_GAP,
      y: Math.round(src.position.y + py - COPY_D / 2), w: COPY_D, h: COPY_D,
    })
  }
  return out
}

// What Delete removes: the clicked copy's edge while its end is the selection and the copy is still drawn, the end itself
// once it is one block again (the copy's own Delete took it to one edge), else the selection.
// While the end is still split but that copy is gone, Delete does nothing: an end is never removed through a copy.
export function deleteTarget(graph, selection, copy) {
  if (!copy || !selection || baseOf(copy) !== selection) return selection
  if (copiesOf(graph).some((c) => c.id === copy)) return edgeOfCopy(copy)
  return splitEnds(graph).has(selection) ? null : selection
}

// Where a note attached to a split end is drawn: stacked above that end's first copy, as layout stacks notes above a block.
export function notePlaces(graph, copies = copiesOf(graph)) {
  const top = {}
  const at = {}
  for (const note of graph.notes ?? []) {
    const c = copies.find((x) => x.endId === note.attachedTo)
    if (!c) continue
    top[c.id] = (top[c.id] ?? c.y) - NOTE_GAP - note.size.h
    at[note.id] = { x: c.x, y: top[c.id] }
  }
  return at
}

// Everything the board draws, in flow coordinates: blocks with split ends replaced by their copies, and notes where drawn.
export function shownBoxes(graph, copies = copiesOf(graph)) {
  const ends = splitEnds(graph)
  const at = notePlaces(graph, copies)
  return [
    ...graph.nodes.filter((n) => !ends.has(n.id)).map((n) => ({ id: n.id, kind: n.kind, x: n.position.x, y: n.position.y, w: n.size.w, h: n.size.h })),
    ...copies.map((c) => ({ id: c.id, kind: 'end', x: c.x, y: c.y, w: c.w, h: c.h })),
    ...(graph.notes ?? []).map((n) => ({ id: n.id, kind: 'note', ...(at[n.id] ?? n.position), w: n.size.w, h: n.size.h })),
  ]
}

// The drawn box of a block: a split end's first copy, else the block itself; null when there is no such block.
export function boxOf(graph, id) {
  const c = copiesOf(graph).find((x) => x.endId === id)
  if (c) return { id: c.id, x: c.x, y: c.y, w: c.w, h: c.h }
  const n = graph.nodes.find((x) => x.id === id)
  return n ? { id: n.id, x: n.position.x, y: n.position.y, w: n.size.w, h: n.size.h } : null
}

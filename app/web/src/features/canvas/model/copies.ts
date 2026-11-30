// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Outcome copies (spec 2026-11-11 §2.4): an end reached by 2+ edges is drawn as a small copy beside each source port, while
// the graph keeps one end node. Copy ids are `end#edge`; this file is the one place that builds or reads them.
import { portsOf } from './contract.ts'
import { bodySize, portOffset, portLabelReserve, COPY_D, COPY_GAP, LABEL_H } from './geometry.ts'
import { splitEnds, backEdges, outEdges, labelsOf as layoutLabels, NOTE_GAP } from './layout.ts'

export const copyId = (endId, edgeId) => `${endId}#${edgeId}`
// Safe: imported BPMN ids are NCNames and generated ids are letters, digits and dashes, so no real id holds a '#'.
export const isCopy = (id) => typeof id === 'string' && id.includes('#')
export const baseOf = (id) => (isCopy(id) ? id.slice(0, id.indexOf('#')) : id)
export const edgeOfCopy = (id) => (isCopy(id) ? id.slice(id.indexOf('#') + 1) : null)

// The port-label reserve autoLayout gives each source, so a copy lands in the room it reserved.
export const reserveLabels = (graph) => (n) => layoutLabels(n, graph.edges.filter((e) => e.source === n.id))

// Derived on every rebuild, never stored: right of the source port's label room, centred on the port's y, unless that puts
// it on the line of the source's lead edge (its first forward edge, the main path's on the main row): then it moves just
// past that line, away from it, kept inside the source's layout box (spec §7.1 point 2). Edge order, so the first copy
// of an end is the one of its first incoming edge.
export function copiesOf(graph, labelsOf = reserveLabels(graph)) {
  const ends = splitEnds(graph)
  const back = backEdges(graph)
  const out = outEdges(graph)
  const byId = Object.fromEntries(graph.nodes.map((n) => [n.id, n]))
  const portY = (n, port) => n.position.y + (portsOf(n).includes(port) ? portOffset(n, port).y : bodySize(n).h / 2) // portOffset is only right for real ports
  const r = COPY_D / 2
  const res = []
  for (const e of graph.edges) {
    if (!ends.has(e.target)) continue
    const src = byId[e.source]
    if (!src) continue
    let cy = portY(src, e.port)
    const lead = out[src.id].find((x) => !back.has(x.id) && !ends.has(x.target) && byId[x.target])
    const t = lead && byId[lead.target]
    if (t && t.position.x > src.position.x + bodySize(src).w) { // a lead drawn leftwards runs nowhere near the copy
      const a = portY(src, lead.port), b = t.position.y + portOffset(t, 'in').y
      const lo = Math.min(a, b) - r, hi = Math.max(a, b) + r // r clear of the line on each side
      const fits = (y) => y + r <= lo || y - r >= hi
      const clamp = (y) => Math.min(Math.max(y, src.position.y + r), src.position.y + bodySize(src).h + LABEL_H - r)
      const sides = cy >= (lo + hi) / 2 ? [hi + r, lo - r] : [lo - r, hi + r]
      if (!fits(cy)) cy = sides.map(clamp).find(fits) ?? clamp(sides[0])
    }
    res.push({
      id: copyId(e.target, e.id), endId: e.target, edgeId: e.id,
      x: src.position.x + bodySize(src).w + portLabelReserve(src, labelsOf(src)) + COPY_GAP,
      y: Math.round(cy - r), w: COPY_D, h: COPY_D,
    })
  }
  return res
}

// What Delete removes: the clicked copy's edge while its end is the selection and the copy is still drawn, the end itself
// once it is one block again (the copy's own Delete took it to one edge), else the selection.
// While the end is still split but that copy is gone, Delete does nothing: an end is never removed through a copy.
export function deleteTarget(graph, selection, copy) {
  if (!copy || !selection || baseOf(copy) !== selection) return selection
  if (copiesOf(graph).some((c) => c.id === copy)) return edgeOfCopy(copy)
  return splitEnds(graph).has(selection) ? null : selection
}

// Where a note attached to a split end is drawn: at its first copy's x, stacked above that copy's source (or the copy, if
// higher), as layout stacks notes above a block.
export function notePlaces(graph, copies = copiesOf(graph)) {
  const top = {}
  const at = {}
  for (const note of graph.notes ?? []) {
    const c = copies.find((x) => x.endId === note.attachedTo)
    if (!c) continue
    // from the source's top, the room layout reserved, so the stack stays clear of the edges leaving the source
    const src = graph.nodes.find((n) => n.id === graph.edges.find((e) => e.id === c.edgeId)?.source)
    top[c.id] = (top[c.id] ?? Math.min(c.y, src?.position.y ?? c.y)) - NOTE_GAP - note.size.h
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

// SPDX-License-Identifier: Apache-2.0
// Pure layout of a process graph ({ start, nodes, edges }, the wire shape of §7.2) for FlowDiagram.vue. Layers by longest
// path from the start, a slot per node in its layer. An edge that skips a layer takes a slot in each layer it passes, so it
// runs between the boxes and never through one; a back edge runs around everything on a rail of its own. Deterministic.
export const STEP = 160
export const SPREAD = 120
export const NODE_W = 112
export const NODE_H = 64
const MARGIN = 40
const RAIL_GAP = 16
const BAND = (k) => 8 + (k % 5) * 4

function classify({ start, nodes, edges }) {
  const out = new Map(nodes.map((n) => [n.id, []]))
  for (const e of edges) if (out.has(e.from) && out.has(e.to) && !out.get(e.from).includes(e.to)) out.get(e.from).push(e.to)
  const state = new Map()
  const post = []
  const back = new Set()
  const visit = (id) => {
    state.set(id, 'open')
    for (const to of out.get(id)) {
      if (state.get(to) === 'open') back.add(`${id}>${to}`)
      else if (!state.has(to)) visit(to)
    }
    state.set(id, 'done')
    post.push(id)
  }
  if (out.has(start)) visit(start)
  for (const n of nodes) if (!state.has(n.id)) visit(n.id)
  return { out, order: post.reverse(), back }
}

export function layoutGraph(graph, { direction = 'down' } = {}) {
  const down = direction === 'down'
  const halfAlong = (down ? NODE_H : NODE_W) / 2
  const halfCross = (down ? NODE_W : NODE_H) / 2
  const { out, order, back } = classify(graph)
  const layer = new Map(order.map((id) => [id, 0]))
  for (const id of order) for (const to of out.get(id)) if (!back.has(`${id}>${to}`)) layer.set(to, Math.max(layer.get(to), layer.get(id) + 1))

  // Slots per layer, in first-seen order; `~` cannot start a BPMN id, so a passing edge's slot never meets a node id.
  const layers = []
  const slotIn = (l) => (layers[l] ??= [])
  for (const id of order) slotIn(layer.get(id)).push(id)
  const forward = []
  const backward = []
  for (const id of order) {
    for (const to of out.get(id)) {
      if (back.has(`${id}>${to}`)) { backward.push({ from: id, to }); continue }
      const via = []
      for (let l = layer.get(id) + 1; l < layer.get(to); l++) {
        const slot = `~${id}>${to}@${l}`
        slotIn(l).push(slot)
        via.push(slot)
      }
      forward.push({ from: id, to, via })
    }
  }
  // One sweep from the start: each slot moves towards the slots leading to it, ties keep their order.
  const before = new Map()
  const link = (a, b) => { if (!before.has(b)) before.set(b, []); before.get(b).push(a) }
  for (const { from, to, via } of forward) [from, ...via, to].reduce((a, b) => { link(a, b); return b })
  const index = new Map()
  layers.forEach((slots, l) => {
    const pull = (slot, i) => {
      const seen = (before.get(slot) ?? []).map((p) => index.get(p)).filter((v) => v !== undefined)
      return seen.length ? seen.reduce((a, b) => a + b, 0) / seen.length : i
    }
    const sorted = slots.map((slot, i) => [pull(slot, i), i, slot]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2])
    layers[l] = sorted
    sorted.forEach((slot, i) => index.set(slot, i))
  })

  const widest = Math.max(1, ...layers.map((slots) => slots.length))
  const center = MARGIN + halfCross + ((widest - 1) * SPREAD) / 2
  const place = new Map()
  layers.forEach((slots, l) => slots.forEach((slot, i) => {
    place.set(slot, { along: MARGIN + halfAlong + l * STEP, cross: center + (i - (slots.length - 1) / 2) * SPREAD })
  }))
  const crossEnd = center + ((widest - 1) * SPREAD) / 2 + halfCross
  const toXY = ([along, cross]) => (down ? [cross, along] : [along, cross])

  const edges = forward.map(({ from, to, via }) => {
    const a = place.get(from)
    const b = place.get(to)
    const points = [[a.along + halfAlong, a.cross]]
    for (const slot of via) {
      const p = place.get(slot)
      points.push([p.along - halfAlong, p.cross], [p.along + halfAlong, p.cross])
    }
    points.push([b.along - halfAlong, b.cross])
    return { from, to, back: false, points: points.map(toXY) }
  })
  backward.forEach(({ from, to }, k) => {
    const a = place.get(from)
    const b = place.get(to)
    const rail = crossEnd + RAIL_GAP * (k + 1)
    const leave = a.along + halfAlong + BAND(k)
    const arrive = b.along - halfAlong - BAND(k)
    const points = [[a.along + halfAlong, a.cross], [leave, a.cross], [leave, rail], [arrive, rail], [arrive, b.cross], [b.along - halfAlong, b.cross]]
    edges.push({ from, to, back: true, points: points.map(toXY) })
  })

  const nodes = graph.nodes.map((n) => {
    const p = place.get(n.id)
    const [cx, cy] = toXY([p.along, p.cross])
    return { ...n, cx, cy, w: NODE_W, h: NODE_H }
  })
  const alongEnd = MARGIN + 2 * halfAlong + (layers.length - 1) * STEP + MARGIN
  const crossTotal = crossEnd + RAIL_GAP * (backward.length + 1)
  const [width, height] = toXY([alongEnd, crossTotal])
  return { width, height, nodes, edges }
}

// The label of a box in at most three lines; the full name stays in the <title> and in the text list.
export function wrapLabel(name, perLine = 17, lines = 3) {
  const out = ['']
  for (const word of String(name ?? '').trim().split(/\s+/).filter(Boolean)) {
    const last = out.at(-1)
    if (!last) out[out.length - 1] = word
    else if (`${last} ${word}`.length <= perLine) out[out.length - 1] = `${last} ${word}`
    else out.push(word)
  }
  const cut = out.map((line) => (line.length > perLine ? `${line.slice(0, perLine - 1)}…` : line))
  return cut.length > lines ? [...cut.slice(0, lines - 1), `${cut[lines - 1].slice(0, perLine - 1)}…`] : cut
}

// Where a frame must scroll to show a node in its middle. Not scrollIntoView: that also scrolls the page around the frame.
export function scrollFor(layout, id, frameWidth, frameHeight) {
  const node = layout.nodes.find((n) => n.id === id)
  if (!node) return null
  return { left: Math.max(0, node.cx - frameWidth / 2), top: Math.max(0, node.cy - frameHeight / 2) }
}

// What a box says: no id ever shows. A gateway is drawn unlabelled and never asks.
const FIXED = { startEvent: 'Bắt đầu', endEvent: 'Kết thúc' }
export const nodeLabel = (node) => (node.kind === 'boundaryEvent' ? 'Hết giờ' : node.name || FIXED[node.kind] || 'Bước tự động')

// The text form of the diagram for a screen reader, in layout order: each named step and the named steps after it, walking
// through gateways, which carry no meaning alone.
export function stepList(graph, layout) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const isPass = (n) => n.kind.endsWith('Gateway')
  const after = (id, seen = new Set()) => graph.edges.filter((e) => e.from === id).flatMap((e) => {
    if (seen.has(e.to)) return []
    seen.add(e.to)
    return isPass(byId.get(e.to)) ? after(e.to, seen) : [e.to]
  })
  const reading = [...layout.nodes].sort((a, b) => a.cy - b.cy || a.cx - b.cx)
  return reading.filter((n) => !isPass(n)).map((n) => ({ id: n.id, kind: n.kind, name: n.name, next: after(n.id).map((id) => byId.get(id)) }))
}

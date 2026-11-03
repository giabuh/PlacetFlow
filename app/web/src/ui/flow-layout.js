// SPDX-License-Identifier: Apache-2.0
// Pure layout of a process graph ({ start, nodes, edges }, the wire shape of §7.2) for FlowDiagram.vue, worked out in
// along/cross coordinates and transposed for `down`. The longest way from the start to an end is the spine, one row, a column
// per step. Below it: one small copy of each end per spine step that reaches it, then one lane per skipping edge, then the
// steps off the spine. Above it: one lane per loop target. Every segment is horizontal or vertical. Deterministic.
export const STEP = 160
export const SPREAD = 40
export const NODE_W = 112
export const NODE_H = 64
const MARGIN = 40
const GATE = 48
const COPY_W = 72
const COPY_H = 32
const CLEAR = 28
const LANE = 16
const PORT = 8
const SLOTS = [0, 8, -8, 16, -16]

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

// Drops repeated points and the middle of three in a straight run, so each corner is a real turn.
function tidy(points) {
  const out = []
  for (const p of points) {
    if (out.length && out.at(-1)[0] === p[0] && out.at(-1)[1] === p[1]) continue
    const [a, b] = out.slice(-2)
    if (b && ((a[0] === b[0] && b[0] === p[0] && (b[1] - a[1]) * (p[1] - b[1]) > 0) || (a[1] === b[1] && b[1] === p[1] && (b[0] - a[0]) * (p[0] - b[0]) > 0))) out.pop()
    out.push(p)
  }
  return out
}

export function layoutGraph(graph, { direction = 'down' } = {}) {
  const down = direction === 'down'
  if (!graph.nodes.length) return { width: 2 * MARGIN, height: 2 * MARGIN, nodes: [], edges: [] }
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const isEnd = (id) => byId.get(id).kind === 'endEvent'
  const { out, order, back } = classify(graph)
  const seen = new Set()
  const links = []
  for (const e of graph.edges) {
    const key = `${e.from}>${e.to}`
    if (!byId.has(e.from) || !byId.has(e.to) || seen.has(key)) continue
    seen.add(key)
    links.push({ from: e.from, to: e.to, label: e.label, back: back.has(key) })
  }

  // The spine: from the start, the forward successor that reaches an end by the longest way; ties to edge order.
  const ahead = (id) => out.get(id).filter((to) => !back.has(`${id}>${to}`))
  const better = (a, b) => a[0] - b[0] || a[1] - b[1]
  const score = new Map()
  for (const id of [...order].reverse()) {
    let s = isEnd(id) ? [1, 0] : [0, 0]
    for (const to of ahead(id)) if (better([score.get(to)[0], score.get(to)[1] + 1], s) > 0) s = [score.get(to)[0], score.get(to)[1] + 1]
    score.set(id, s)
  }
  const entered = new Set(links.filter((l) => !l.back).map((l) => l.to))
  const root = byId.has(graph.start) ? graph.start : (graph.nodes.find((n) => !entered.has(n.id)) ?? graph.nodes[0]).id
  const spine = []
  for (let id = root; id !== undefined;) {
    spine.push(id)
    id = ahead(id).reduce((best, to) => (best === undefined || better(score.get(to), score.get(best)) > 0 ? to : best), undefined)
  }
  const onSpine = new Set(spine)
  const col = new Map(spine.map((id, i) => [id, i]))

  // An end reached from a spine step (other than the spine's own end) is drawn as a copy beside that step.
  const copiesOf = new Map()
  for (const l of links) {
    if (l.back || !onSpine.has(l.from) || onSpine.has(l.to) || !isEnd(l.to)) continue
    l.copy = `${l.to}~${l.from}`
    if (!copiesOf.has(l.from)) copiesOf.set(l.from, [])
    copiesOf.get(l.from).push(l)
  }
  const off = order.filter((id) => !onSpine.has(id) && (!isEnd(id) || links.some((l) => l.to === id && !l.copy) || !links.some((l) => l.to === id)))
  for (const id of off) col.set(id, Math.max(0, ...links.filter((l) => !l.back && !l.copy && l.to === id && col.has(l.from)).map((l) => col.get(l.from) + 1)))

  const size = (n) => (n.kind.endsWith('Gateway') ? [GATE, GATE] : [NODE_W, NODE_H])
  const halves = ([w, h]) => (down ? [h / 2, w / 2] : [w / 2, h / 2])
  const [copyA, copyC] = halves([COPY_W, COPY_H])
  const pos = new Map() // id -> { a, c, ha, hc }: centre and half sizes along/cross
  const spineC = Math.max(...spine.map((id) => halves(size(byId.get(id)))[1]))
  for (const id of spine) {
    const [ha, hc] = halves(size(byId.get(id)))
    pos.set(id, { a: col.get(id) * STEP, c: 0, ha, hc })
  }
  const copyRow = spineC + CLEAR + copyC
  const copyPitch = 2 * copyA + PORT
  const copyShift = (l) => { const all = copiesOf.get(l.from); return (all.indexOf(l) - (all.length - 1) / 2) * copyPitch }
  for (const [from, ls] of copiesOf) for (const l of ls) pos.set(l.copy, { a: pos.get(from).a + copyShift(l), c: copyRow, ha: copyA, hc: copyC })

  // Lanes below: skips between spine steps, shortest nearest the spine, then every edge that touches an off-spine step.
  const kindOf = (l) => {
    if (l.copy) return 'copy'
    if (l.back && onSpine.has(l.to)) return onSpine.has(l.from) ? 'above' : 'around'
    if (!l.back && onSpine.has(l.from) && onSpine.has(l.to) && col.get(l.to) - col.get(l.from) === 1) return 'straight'
    return onSpine.has(l.from) && onSpine.has(l.to) ? 'skip' : 'other'
  }
  for (const l of links) l.kind = kindOf(l)
  const span = (l) => Math.abs(col.get(l.to) - col.get(l.from))
  const below = [...links.filter((l) => l.kind === 'skip').sort((x, y) => span(x) - span(y)), ...links.filter((l) => l.kind === 'other' || l.kind === 'around')]
  const belowTop = (copiesOf.size ? copyRow + copyC : spineC) + CLEAR
  below.forEach((l, i) => { l.lane = belowTop + i * LANE })
  const offTop = below.length ? below.at(-1).lane + CLEAR : belowTop
  const offC = Math.max(0, ...off.map((id) => halves(size(byId.get(id)))[1]))
  const taken = new Set()
  for (const id of off) {
    let row = 0
    while (taken.has(`${col.get(id)}:${row}`)) row++
    taken.add(`${col.get(id)}:${row}`)
    const [ha, hc] = halves(size(byId.get(id)))
    pos.set(id, { a: col.get(id) * STEP, c: offTop + offC + row * (2 * offC + SPREAD), ha, hc })
  }

  // Lanes above: one per loop target, the shortest nearest the spine. An off-spine source counts as column -1 (it comes round the left).
  const loops = new Map()
  for (const l of links) if (l.kind === 'above' || l.kind === 'around') { if (!loops.has(l.to)) loops.set(l.to, []); loops.get(l.to).push(l) }
  const reach = ([to, ls]) => { const cs = [col.get(to), ...ls.map((l) => (l.kind === 'around' ? -1 : col.get(l.from)))]; return Math.max(...cs) - Math.min(...cs) }
  const lanesAbove = [...loops].sort((x, y) => reach(x) - reach(y))
  lanesAbove.forEach(([, ls], j) => { for (const l of ls) l.top = -(spineC + CLEAR + j * LANE) })

  // Ports: on each side of a box, the deeper the lane the nearer the centre, so nested lanes never cross. Bottom ports keep
  // clear of the copies; a port that would leave the box falls back to the box's side through the gap between columns.
  const requests = new Map()
  const ask = (id, face, other, depth, key) => {
    const k = `${id}|${face}`
    if (!requests.has(k)) requests.set(k, [])
    requests.get(k).push({ side: other >= col.get(id) ? 1 : -1, depth, key })
  }
  for (const l of below) {
    if (onSpine.has(l.from)) ask(l.from, 'bottom', onSpine.has(l.to) ? col.get(l.to) : col.get(l.to) - 0.5, l.lane, `${l.from}>${l.to}|out`)
    if (onSpine.has(l.to) && l.kind !== 'around') ask(l.to, 'bottom', onSpine.has(l.from) ? col.get(l.from) : col.get(l.from) + 0.5, l.lane, `${l.from}>${l.to}|in`)
  }
  for (const [to, ls] of lanesAbove) {
    for (const l of ls) if (l.kind === 'above') ask(l.from, 'top', col.get(to), l.top, `${l.from}>${l.to}|out`)
    ask(to, 'top', ls.some((l) => l.kind === 'above') ? col.get(to) : -1, ls[0].top, `${to}|loop`)
  }
  const port = new Map()
  for (const [k, list] of requests) {
    const [id, face] = k.split('|')
    const p = pos.get(id)
    const copies = face === 'bottom' && copiesOf.has(id) ? copiesOf.get(id) : []
    const base = copies.length ? Math.max(...copies.map((l) => Math.abs(copyShift(l)))) + copyA + 6 : 6
    for (const side of [1, -1]) {
      list.filter((r) => r.side === side).sort((x, y) => Math.abs(y.depth) - Math.abs(x.depth)).forEach((r, i) => {
        const shift = side * (base + i * PORT)
        // shortcut: top ports past the box edge are kept, not rerouted; a spine step with more than a few loops would show it.
        port.set(r.key, face === 'top' || Math.abs(shift) <= p.ha - 2 ? p.a + shift : null)
      })
    }
  }

  const gapUse = new Map()
  const gap = (g) => { const k = gapUse.get(g) ?? 0; gapUse.set(g, k + 1); return g * STEP - STEP / 2 + SLOTS[k % SLOTS.length] }
  let detours = 0
  // An edge leaving and entering through the same gap uses one channel there, so it has no jog.
  const exitDown = (l, gx) => {
    const p = pos.get(l.from)
    const x = port.get(`${l.from}>${l.to}|out`)
    if (onSpine.has(l.from) && x != null) return [[x, p.c + p.hc], [x, l.lane]]
    // Leaving a spine step by its side shares the spine edge at first, so the label goes where the edge turns away.
    if (onSpine.has(l.from)) l.labelFrom = 1
    const g = gx(col.get(l.from) + 1)
    return [[p.a + p.ha, p.c], [g, p.c], [g, l.lane]]
  }
  const enterUp = (l, gx) => {
    const p = pos.get(l.to)
    const x = port.get(`${l.from}>${l.to}|in`)
    if (onSpine.has(l.to) && x != null) return [[x, l.lane], [x, p.c + p.hc]]
    const g = gx(col.get(l.to))
    return [[g, l.lane], [g, p.c], [p.a - p.ha, p.c]]
  }
  const route = (l) => {
    const mine = new Map()
    const gx = (g) => { if (!mine.has(g)) mine.set(g, gap(g)); return mine.get(g) }
    const a = pos.get(l.from)
    if (l.kind === 'copy') { const b = pos.get(l.copy); return [[b.a, a.c + a.hc], [b.a, b.c - b.hc]] }
    if (l.kind === 'straight') { const b = pos.get(l.to); return [[a.a + a.ha, a.c], [b.a - b.ha, b.c]] }
    if (l.kind === 'skip' || l.kind === 'other') return [...exitDown(l, gx), ...enterUp(l, gx)]
    const b = pos.get(l.to)
    const x = port.get(`${l.to}|loop`)
    const into = [[x, l.top], [x, b.c - b.hc]]
    if (l.kind === 'above') { const s = port.get(`${l.from}>${l.to}|out`); return [[s, a.c - a.hc], [s, l.top], ...into] }
    const dx = -STEP / 2 - 28 - PORT * detours++
    return [...exitDown(l, gx), [dx, l.lane], [dx, l.top], ...into]
  }

  const toXY = ([along, cross]) => (down ? [cross, along] : [along, cross])
  const labelled = new Set()
  const edges = links.map((l) => {
    const points = tidy(route(l).map(toXY))
    const edge = { from: l.from, to: l.copy ?? l.to, back: l.back, points }
    // A shared loop lane says its label once.
    const once = l.top !== undefined ? `${l.to}|${l.label}` : null
    if (l.label && !(once && labelled.has(once))) {
      if (once) labelled.add(once)
      const [[x0, y0], [x1, y1]] = points.slice(Math.min(l.labelFrom ?? 0, points.length - 2))
      edge.label = l.label
      edge.labelAt = y0 === y1 ? [x0 + 6 * Math.sign(x1 - x0), y0 - 6] : [x0 - 6, y0 + 14 * Math.sign(y1 - y0)]
    }
    return edge
  })
  const box = (n, id, extra) => { const p = pos.get(id); const [cx, cy] = toXY([p.a, p.c]); const [w, h] = extra ?? size(n); return { ...n, cx, cy, w, h } }
  const nodes = graph.nodes.flatMap((n) => [
    ...(pos.has(n.id) ? [box(n, n.id)] : []),
    ...links.filter((l) => l.copy && l.to === n.id).map((l) => ({ ...box(n, l.copy, [COPY_W, COPY_H]), id: l.copy, ref: n.id })),
  ])

  const xs = [...nodes.flatMap((n) => [n.cx - n.w / 2, n.cx + n.w / 2]), ...edges.flatMap((e) => [...e.points, ...(e.labelAt ? [e.labelAt] : [])].map((p) => p[0]))]
  const ys = [...nodes.flatMap((n) => [n.cy - n.h / 2, n.cy + n.h / 2]), ...edges.flatMap((e) => [...e.points, ...(e.labelAt ? [e.labelAt] : [])].map((p) => p[1]))]
  const dx = MARGIN - Math.min(...xs)
  const dy = MARGIN - Math.min(...ys)
  const move = ([x, y]) => [x + dx, y + dy]
  for (const n of nodes) { n.cx += dx; n.cy += dy }
  for (const e of edges) { e.points = e.points.map(move); if (e.labelAt) e.labelAt = move(e.labelAt) }
  return { width: Math.max(...xs) + dx + MARGIN, height: Math.max(...ys) + dy + MARGIN, nodes, edges }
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

// The text form of the diagram for a screen reader, in layout order: each named step and the named steps after it (with the
// label of the way there), walking through gateways, which carry no meaning alone. An end drawn as several copies is listed once.
export function stepList(graph, layout) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const isPass = (n) => n.kind.endsWith('Gateway')
  const after = (id, seen = new Set()) => graph.edges.filter((e) => e.from === id).flatMap((e) => {
    if (seen.has(e.to)) return []
    seen.add(e.to)
    return isPass(byId.get(e.to)) ? after(e.to, seen).map((n) => ({ ...n, label: e.label ?? n.label })) : [{ ...byId.get(e.to), label: e.label }]
  })
  const reading = [...layout.nodes].sort((a, b) => a.cy - b.cy || a.cx - b.cx).map((n) => byId.get(n.ref ?? n.id))
  return [...new Set(reading)].filter((n) => n && !isPass(n)).map((n) => ({ id: n.id, kind: n.kind, name: n.name, next: after(n.id) }))
}

// SPDX-License-Identifier: Apache-2.0
// Pure layout of a process graph ({ start, nodes, edges }, the wire shape of §7.2) for FlowDiagram.vue, worked out in
// along/cross coordinates and transposed for `down`. The longest way from the start to an end is the spine, one row, a column
// per step. Below it: one small copy of each end per spine step that reaches it, then one lane per skipping edge, then the
// steps off the spine. Above it: one lane per loop target. Every segment is horizontal or vertical. Deterministic.
import type { FlowGraph, FlowNode } from './flow-simplify.ts'

export type Point = [number, number]
export type Box = { x0: number; x1: number; y0: number; y1: number }
export type AskLabel = { lines: string[]; x: number; y: number; anchor: 'end' | 'middle' }
export type LayoutNode = FlowNode & { cx: number; cy: number; w: number; h: number; ref?: string; ask?: AskLabel }
export type LayoutEdge = { from: string; to: string; back: boolean; tag?: string; points: Point[] } & (
  | { label?: undefined; labelAt?: undefined; labelAnchor?: undefined }
  | { label: string; labelAt: Point; labelAnchor: 'start' | 'end' }
)
export type GraphLayout = { width: number; height: number; nodes: LayoutNode[]; edges: LayoutEdge[] }
export type StepListNext = FlowNode & { label?: string }
export type StepListEntry = { id: string; kind: string; name?: string; next: StepListNext[] }
export type FlowDirection = 'down' | 'right'

type LinkKind = 'copy' | 'straight' | 'skip' | 'above' | 'around' | 'side' | 'return' | 'other'
type Link = { from: string; to: string; label?: string; tag?: string; back: boolean }
type TypedLink = Link & { kind: LinkKind; copy?: string }
type ReadGraph = {
  byId: Map<string, FlowNode>
  order: string[]
  spine: string[]
  links: TypedLink[]
  off: string[]
  sides: Map<string, string>
}
type PosBox = { a: number; c: number; ha: number; hc: number }
type Placed = {
  step: number
  onSpine: Set<string>
  col: Map<string, number>
  pos: Map<string, PosBox>
  copyReach: Map<string, number>
  belowList: TypedLink[]
  lane: Map<TypedLink, number>
  loops: [string, TypedLink[]][]
  top: Map<TypedLink, number>
  sides: Map<string, string>
}
type Routed = { points: Point[]; labelFrom: number }
type LabelSpot = { i: number; at: Point; end?: boolean }

const NODE_W = 128
const NODE_H = 72
export const STEP = NODE_W + 48 // along the spine, left to right: a box and 48 for the arrow
const STEP_DOWN = NODE_H + 48 // top to bottom, only a label's height and the arrow lie between boxes
export const NAME_CHARS = 15 // what a box's name may take on a line: about 7 px each, 8 px of air either side
const SPREAD = 40
const MARGIN = 40
const GATE = 48
const COPY_W = 72
const COPY_H = 32
const CLEAR = 28
const LANE = 16
const PORT = 8
const SLOTS = [0, 8, -8, 16, -16]
const LETTER = 6.5 // a rough label width per character, to keep labels clear of boxes

function classify({ start, nodes, edges }: FlowGraph): { out: Map<string, string[]>; order: string[]; back: Set<string> } {
  const out = new Map<string, string[]>(nodes.map((n) => [n.id, []]))
  for (const e of edges) if (out.has(e.from) && out.has(e.to) && !out.get(e.from)!.includes(e.to)) out.get(e.from)!.push(e.to)
  const state = new Map<string, 'open' | 'done'>()
  const post: string[] = []
  const back = new Set<string>()
  const visit = (id: string) => {
    state.set(id, 'open')
    for (const to of out.get(id)!) {
      if (state.get(to) === 'open') back.add(`${id}>${to}`)
      else if (!state.has(to)) visit(to)
    }
    state.set(id, 'done')
    post.push(id)
  }
  if (out.has(start!)) visit(start!)
  for (const n of nodes) if (!state.has(n.id)) visit(n.id)
  return { out, order: post.reverse(), back }
}

// Drops repeated points and the middle of three in a straight run, so each corner is a real turn.
function tidy(points: Point[]): Point[] {
  const out: Point[] = []
  for (const p of points) {
    if (out.length && out.at(-1)![0] === p[0] && out.at(-1)![1] === p[1]) continue
    const [a, b] = out.slice(-2)
    if (b && ((a[0] === b[0] && b[0] === p[0] && (b[1] - a[1]) * (p[1] - b[1]) > 0) || (a[1] === b[1] && b[1] === p[1] && (b[0] - a[0]) * (p[0] - b[0]) > 0))) out.pop()
    out.push(p)
  }
  return out
}

const isEnd = (n: FlowNode): boolean => n.kind === 'endEvent'
const isGate = (n: FlowNode): boolean => n.kind.endsWith('Gateway')
// A gateway's question: at most two lines.
const askLines = (name: string | undefined): string[] => wrapLabel(name, 17, 2)
// How far a question reaches from its diamond's centre across the spine: left going down, up going right.
const askReach = (n: FlowNode, down: boolean): number => { const ls = askLines(n.name); return down ? 32 + LETTER * Math.max(...ls.map((t) => t.length)) : 44 + 14 * (ls.length - 1) }
const size = (n: FlowNode): [number, number] => (n.kind.endsWith('Gateway') ? [GATE, GATE] : [NODE_W, NODE_H])

// Step 1. Each edge once (the first label wins), whether it loops back, the spine, and the kind of route each edge takes:
// copy (to a copy of an end beside a spine step), straight (to the next spine step), skip (between spine steps further apart),
// above (a loop between spine steps), around (a loop from off the spine to the spine), side and return (out to and back from a
// side loop: a step entered only from one spine step and leading only back to it) or other (anything touching an off-spine step).
function readGraph(graph: FlowGraph): ReadGraph {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const { out, order, back } = classify(graph)
  const seen = new Set<string>()
  const links: Link[] = []
  for (const e of graph.edges) {
    const key = `${e.from}>${e.to}`
    if (!byId.has(e.from) || !byId.has(e.to) || seen.has(key)) continue
    seen.add(key)
    // A label that only repeats the name of the end it leads to adds nothing; `tag` keeps it for the tint.
    const same = isEnd(byId.get(e.to)!) && e.label === byId.get(e.to)!.name
    links.push({ from: e.from, to: e.to, label: same ? undefined : e.label, tag: e.label, back: back.has(key) })
  }

  // The spine: from the start, the forward successor that reaches an end by the longest way; ties to edge order.
  const ahead = (id: string) => out.get(id)!.filter((to) => !back.has(`${id}>${to}`))
  const better = (a: [number, number], b: [number, number]) => a[0] - b[0] || a[1] - b[1]
  const score = new Map<string, [number, number]>()
  for (const id of [...order].reverse()) {
    let s: [number, number] = isEnd(byId.get(id)!) ? [1, 0] : [0, 0]
    for (const to of ahead(id)) if (better([score.get(to)![0], score.get(to)![1] + 1], s) > 0) s = [score.get(to)![0], score.get(to)![1] + 1]
    score.set(id, s)
  }
  const entered = new Set(links.filter((l) => !l.back).map((l) => l.to))
  const root = byId.has(graph.start!) ? graph.start! : (graph.nodes.find((n) => !entered.has(n.id)) ?? graph.nodes[0]).id
  const spine: string[] = []
  for (let id: string | undefined = root; id !== undefined;) {
    spine.push(id)
    id = ahead(id).reduce<string | undefined>((best, to) => (best === undefined || better(score.get(to)!, score.get(best)!) > 0 ? to : best), undefined)
  }

  const onSpine = new Set(spine)
  const col = new Map(spine.map((id, i) => [id, i]))
  // An end with no way out, reached from a spine step other than at the spine's own end, is drawn as a copy beside that step.
  const leaves = new Set(links.map((l) => l.from))
  const kindOf = (l: Link): LinkKind => {
    if (!l.back && onSpine.has(l.from) && !onSpine.has(l.to) && isEnd(byId.get(l.to)!) && !leaves.has(l.to)) return 'copy'
    if (l.back && onSpine.has(l.to)) return onSpine.has(l.from) ? 'above' : 'around'
    if (!onSpine.has(l.from) || !onSpine.has(l.to)) return 'other'
    return !l.back && col.get(l.to)! - col.get(l.from)! === 1 ? 'straight' : 'skip'
  }
  const typed: TypedLink[] = links.map((l) => {
    const kind = kindOf(l)
    return { ...l, kind, ...(kind === 'copy' && { copy: `${l.to}~${l.from}` }) }
  })
  // Off the spine: every other node, except an end drawn only as copies.
  let off = order.filter((id) => !onSpine.has(id) && !(typed.some((l) => l.to === id) && typed.every((l) => l.to !== id || l.copy)))
  // A side loop (say, a supplement step) sits on the loop side of its spine step, one per step.
  const sides = new Map<string, string>() // spine id -> side loop id
  for (const id of off) {
    const ins = typed.filter((l) => l.to === id)
    const outs = typed.filter((l) => l.from === id)
    const s = ins[0]?.from
    if (ins.length !== 1 || !onSpine.has(s) || sides.has(s) || outs.length !== 1 || outs[0].to !== s || !outs[0].back) continue
    sides.set(s, id)
    ins[0].kind = 'side'
    outs[0].kind = 'return'
  }
  const sideIds = new Set(sides.values())
  off = off.filter((id) => !sideIds.has(id))
  return { byId, order, spine, links: typed, off, sides }
}

// Step 2. Where every box and lane sits, in along/cross: the spine on cross 0, copies below it, then the lanes below (skips
// nearest, shortest first, then the rest), then the off-spine rows; loop lanes above, one per target, shortest nearest.
function place({ byId, spine, links, off, sides }: ReadGraph, down: boolean): Placed {
  const halves = ([w, h]: [number, number]): [number, number] => (down ? [h / 2, w / 2] : [w / 2, h / 2])
  const onSpine = new Set(spine)
  const col = new Map(spine.map((id, i) => [id, i]))
  for (const id of off) col.set(id, Math.max(0, ...links.filter((l) => !l.back && !l.copy && l.to === id && col.has(l.from)).map((l) => col.get(l.from)! + 1)))

  // The step along the spine: a label above a straight edge has to fit the gap before the next box.
  const widest = Math.max(0, ...links.filter((l) => l.kind === 'straight' && l.label).map((l) => l.label!.length))
  const step = down ? STEP_DOWN : Math.max(STEP, NODE_W + 20 + Math.ceil(LETTER * widest))
  const pos = new Map<string, PosBox>() // drawn id -> { a, c, ha, hc }: centre and half sizes, along and cross
  const spineC = Math.max(...spine.map((id) => halves(size(byId.get(id)!))[1]))
  for (const id of spine) {
    const [ha, hc] = halves(size(byId.get(id)!))
    pos.set(id, { a: col.get(id)! * step, c: 0, ha, hc })
  }

  // Copies, spread along their source's column. When the spine runs down, labels under the source sit level with its copies,
  // so the copies keep the longest of those labels clear.
  const [copyA, copyC] = halves([COPY_W, COPY_H])
  const copiesOf = new Map<string, TypedLink[]>()
  for (const l of links.filter((x) => x.copy)) copiesOf.set(l.from, [...(copiesOf.get(l.from) ?? []), l])
  const longest = Math.max(0, ...links.filter((l) => copiesOf.has(l.from) && l.label && l.kind !== 'straight' && l.kind !== 'above').map((l) => l.label!.length))
  const copyRow = spineC + (down ? Math.max(CLEAR, Math.ceil(12 + LETTER * longest)) : CLEAR) + copyC
  const copyReach = new Map<string, number>()
  for (const [from, ls] of copiesOf) {
    ls.forEach((l, i) => pos.set(l.copy!, { a: pos.get(from)!.a + (i - (ls.length - 1) / 2) * (2 * copyA + PORT), c: copyRow, ha: copyA, hc: copyC }))
    copyReach.set(from, ((ls.length - 1) / 2) * (2 * copyA + PORT) + copyA)
  }

  const span = (l: TypedLink) => Math.abs(col.get(l.to)! - col.get(l.from)!)
  const belowList = [...links.filter((l) => l.kind === 'skip').sort((x, y) => span(x) - span(y)), ...links.filter((l) => l.kind === 'other' || l.kind === 'around')]
  const belowTop = (copiesOf.size ? copyRow + copyC : spineC) + CLEAR
  const lane = new Map(belowList.map((l, i) => [l, belowTop + i * LANE]))

  const offC = Math.max(0, ...off.map((id) => halves(size(byId.get(id)!))[1]))
  // An off-spine gateway's question reaches toward the lanes, so the rows start far enough below them.
  const asked = (ids: string[]) => ids.map((id) => byId.get(id)!).filter((n) => isGate(n) && n.name)
  const offReach = Math.max(0, ...asked(off).map((n) => askReach(n, down)))
  const lanesEnd = belowList.length ? belowTop + (belowList.length - 1) * LANE + CLEAR : belowTop
  const offTop = Math.max(lanesEnd, lanesEnd - CLEAR + 8 + offReach - offC)
  const taken = new Set<string>()
  for (const id of off) {
    let row = 0
    while (taken.has(`${col.get(id)}:${row}`)) row++
    taken.add(`${col.get(id)}:${row}`)
    const [ha, hc] = halves(size(byId.get(id)!))
    pos.set(id, { a: col.get(id)! * step, c: offTop + offC + row * (2 * offC + SPREAD), ha, hc })
  }

  // An off-spine source counts as column -1: it comes round the left.
  const byTarget = new Map<string, TypedLink[]>()
  for (const l of links.filter((x) => x.kind === 'above' || x.kind === 'around')) byTarget.set(l.to, [...(byTarget.get(l.to) ?? []), l])
  const reach = ([to, ls]: [string, TypedLink[]]) => { const cs = [col.get(to)!, ...ls.map((l) => (l.kind === 'around' ? -1 : col.get(l.from)!))]; return Math.max(...cs) - Math.min(...cs) }
  const loops = [...byTarget].sort((x, y) => reach(x) - reach(y))
  // Going down, a side loop's label lies across the loop lanes' side of its step, so the lanes start past it.
  const sideLabel = Math.max(0, ...links.filter((l) => l.kind === 'side' && l.label).map((l) => l.label!.length))
  // The lanes also start past every question of a spine gateway on their side.
  const upBase = Math.max(spineC + (down && sideLabel ? Math.max(CLEAR, Math.ceil(12 + LETTER * sideLabel)) : CLEAR), ...asked(spine).map((n) => askReach(n, down) + 12))
  const top = new Map<TypedLink, number>()
  loops.forEach(([, ls], j) => { for (const l of ls) top.set(l, -(upBase + j * LANE)) })
  // Side loops: beyond every loop lane, in their spine step's column, so no lane runs through them.
  const sideNear = loops.length ? upBase + (loops.length - 1) * LANE + CLEAR : upBase
  for (const [s, id] of sides) {
    const [ha, hc] = halves(size(byId.get(id)!))
    pos.set(id, { a: pos.get(s)!.a, c: -(sideNear + hc), ha, hc })
  }
  return { step, onSpine, col, pos, copyReach, belowList, lane, loops, top, sides }
}

// Step 3. Ports: on each side of a box, the deeper the lane the nearer the centre, so nested lanes never cross. Bottom ports
// keep clear of the copies; a bottom port that would leave the box is null, and the edge then uses the box's side.
function ports({ onSpine, col, pos, copyReach, belowList, lane, loops, top, sides }: Placed): Map<string, number | null> {
  const requests = new Map<string, { side: number; depth: number; key: string }[]>()
  const ask = (id: string, face: 'top' | 'bottom', other: number, depth: number, key: string) => {
    const k = `${id}|${face}`
    requests.set(k, [...(requests.get(k) ?? []), { side: other >= col.get(id)! ? 1 : -1, depth, key }])
  }
  for (const l of belowList) {
    if (onSpine.has(l.from)) ask(l.from, 'bottom', onSpine.has(l.to) ? col.get(l.to)! : col.get(l.to)! - 0.5, lane.get(l)!, `${l.from}>${l.to}|out`)
    if (onSpine.has(l.to) && l.kind !== 'around') ask(l.to, 'bottom', onSpine.has(l.from) ? col.get(l.from)! : col.get(l.from)! + 0.5, lane.get(l)!, `${l.from}>${l.to}|in`)
  }
  for (const [to, ls] of loops) {
    for (const l of ls) if (l.kind === 'above') ask(l.from, 'top', col.get(to)!, top.get(l)!, `${l.from}>${l.to}|out`)
    ask(to, 'top', ls.some((l) => l.kind === 'above') ? col.get(to)! : -1, top.get(ls[0])!, `${to}|loop`)
  }
  const port = new Map<string, number | null>()
  for (const [k, list] of requests) {
    const [id, face] = k.split('|')
    const p = pos.get(id)!
    const base = face === 'bottom' && copyReach.has(id) ? copyReach.get(id)! + 6 : 6
    for (const side of [1, -1]) {
      list.filter((r) => r.side === side).sort((x, y) => Math.abs(y.depth) - Math.abs(x.depth)).forEach((r, i) => {
        const shift = side * (base + i * PORT)
        // shortcut: top ports past the box edge are kept, not rerouted; a spine step with more than a few loops would show it.
        port.set(r.key, face === 'top' || Math.abs(shift) <= p.ha - 2 ? p.a + shift : null)
      })
    }
  }
  // A side loop's pair of strokes: before every other top port of its step, out first, so its label (drawn before the stroke)
  // meets no other stroke; two ports apart, so the arrows stay clear.
  for (const [s, id] of sides) {
    const p = pos.get(s)!
    const lowest = Math.min(p.a + 6 + 3 * PORT, ...[...requests].filter(([k]) => k === `${s}|top`).flatMap(([, list]) => list.map((r) => port.get(r.key)!)))
    const back = Math.min(p.a + PORT, lowest - 2 * PORT)
    port.set(`${id}|return`, back)
    port.set(`${id}|side`, back - 2 * PORT)
  }
  return port
}

// Step 4. Each edge as along/cross points, plus the index of the segment its label starts at.
function routes(links: TypedLink[], { step, onSpine, col, pos, lane, top }: Placed, port: Map<string, number | null>): Routed[] {
  const gapUse = new Map<number, number>()
  const gap = (g: number) => { const k = gapUse.get(g) ?? 0; gapUse.set(g, k + 1); return g * step - step / 2 + SLOTS[k % SLOTS.length] }
  let detours = 0
  return links.map((l) => {
    // An edge leaving and entering through the same gap uses one channel there, so it has no jog.
    const mine = new Map<number, number>()
    const gx = (g: number) => { if (!mine.has(g)) mine.set(g, gap(g)); return mine.get(g)! }
    let labelFrom = 0
    const exitDown = (): Point[] => {
      const p = pos.get(l.from)!
      const x = port.get(`${l.from}>${l.to}|out`)
      if (onSpine.has(l.from) && x != null) return [[x, p.c + p.hc], [x, lane.get(l)!]]
      // Leaving a spine step by its side shares the spine edge at first, so the label goes where the edge turns away.
      if (onSpine.has(l.from)) labelFrom = 1
      const g = gx(col.get(l.from)! + 1)
      return [[p.a + p.ha, p.c], [g, p.c], [g, lane.get(l)!]]
    }
    const enterUp = (): Point[] => {
      const p = pos.get(l.to)!
      const x = port.get(`${l.from}>${l.to}|in`)
      if (onSpine.has(l.to) && x != null) return [[x, lane.get(l)!], [x, p.c + p.hc]]
      const g = gx(col.get(l.to)!)
      return [[g, lane.get(l)!], [g, p.c], [p.a - p.ha, p.c]]
    }
    const a = pos.get(l.from)!
    const b = pos.get(l.copy ?? l.to)!
    let points: Point[]
    if (l.kind === 'copy') points = [[b.a, a.c + a.hc], [b.a, b.c - b.hc]]
    else if (l.kind === 'side') { const x = port.get(`${l.to}|side`)!; points = [[x, a.c - a.hc], [x, b.c + b.hc]] }
    else if (l.kind === 'return') { const x = port.get(`${l.from}|return`)!; points = [[x, a.c + a.hc], [x, b.c - b.hc]] }
    else if (l.kind === 'straight') points = [[a.a + a.ha, a.c], [b.a - b.ha, b.c]]
    else if (l.kind === 'skip' || l.kind === 'other') points = [...exitDown(), ...enterUp()]
    else {
      const x = port.get(`${l.to}|loop`)!
      const into: Point[] = [[x, top.get(l)!], [x, b.c - b.hc]]
      if (l.kind === 'above') { const s = port.get(`${l.from}>${l.to}|out`)!; points = [[s, a.c - a.hc], [s, top.get(l)!], ...into] }
      else { const dx = -step / 2 - 28 - PORT * detours++; points = [...exitDown(), [dx, lane.get(l)!], [dx, top.get(l)!], ...into] }
    }
    return { points, labelFrom }
  })
}

// Step 5. Labels, in edge order: the first spot clear of every box, every label and question placed so far, and every stroke but
// the one it names (loops into one target share their lane), trying the start of the edge's label segment first, then the
// rest of that segment, then the later and the earlier segments. None clear: the first spot. A shared loop lane says its label once.
function placeLabels(links: TypedLink[], routed: Routed[], edges: LayoutEdge[], nodes: LayoutNode[], top: Map<TypedLink, number>): void {
  const apart = (a: Box, b: Box) => a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0
  const taken: Box[] = [...nodes.map((n) => ({ x0: n.cx - n.w / 2, x1: n.cx + n.w / 2, y0: n.cy - n.h / 2, y1: n.cy + n.h / 2 })), ...nodes.filter((n) => n.ask).map((n) => askBox(n.ask!))]
  const strokes = edges.flatMap((e, j) => e.points.slice(1).map((q, i) => ({ j, i, x0: Math.min(e.points[i][0], q[0]), x1: Math.max(e.points[i][0], q[0]), y0: Math.min(e.points[i][1], q[1]), y1: Math.max(e.points[i][1], q[1]) })))
  const labelled = new Set<string>()
  links.forEach((l, j) => {
    const once = top.has(l) ? `${l.to}|${l.label}` : null
    if (!l.label || (once && labelled.has(once))) return
    if (once) labelled.add(once)
    const { points } = edges[j]
    const w = LETTER * l.label.length
    const first = Math.min(routed[j].labelFrom, points.length - 2)
    const order = [...points.keys()].slice(0, -1)
    const spots: LabelSpot[] = [...order.slice(first), ...order.slice(0, first)].flatMap((i): LabelSpot[] => {
      const [[x0, y0], [x1, y1]] = [points[i], points[i + 1]]
      const s = Math.sign(x1 - x0 + y1 - y0)
      // Drawn from labelAt rightwards, except left of a vertical segment's start, where it ends there (`end`, emitted as labelAnchor).
      if (y0 === y1) {
        const [a, b] = s > 0 ? [x0 + 6, x1 - 6 - w] : [x0 - 6 - w, x1 + 6]
        return ([[a, y0 - 6], [a, y0 + 16], [b, y0 - 6], [b, y0 + 16]] as Point[]).map((at) => ({ i, at }))
      }
      return [{ i, at: [x0 - 6, y0 + 14 * s], end: true }, { i, at: [x0 + 6, y0 + 14 * s] }, { i, at: [x0 + 6, s > 0 ? y1 - 6 : y1 + 18] }]
    })
    const boxOf = ({ at: [x, y], end }: LabelSpot): Box => ({ x0: end ? x - w : x, x1: end ? x : x + w, y0: y - 12, y1: y + 2 })
    const sibling = (k: number) => l.back && links[k].back && links[k].to === l.to
    // Siblings share only the lane, so only their strokes on the label's own segment's line are exempt.
    const shared = (t: Box, i: number) => { const [p, q] = [points[i], points[i + 1]]; return p[1] === q[1] ? t.y0 === t.y1 && t.y0 === p[1] : t.x0 === t.x1 && t.x0 === p[0] }
    const clear = (spot: LabelSpot) => {
      const b = boxOf(spot)
      return taken.every((t) => apart(b, t)) && strokes.every((t) => (t.j === j ? t.i === spot.i : sibling(t.j) && shared(t, spot.i)) || apart(b, t))
    }
    const spot = spots.find(clear) ?? spots[0]
    taken.push(boxOf(spot))
    Object.assign(edges[j], { label: l.label, labelAt: spot.at, labelAnchor: spot.end ? 'end' : 'start' })
  })
}

// The box a gateway question takes, by the same rough width as edge labels.
export function askBox({ lines, x, y, anchor }: AskLabel): Box {
  const w = LETTER * Math.max(...lines.map((t) => t.length))
  const x0 = anchor === 'end' ? x - w : x - w / 2
  return { x0, x1: x0 + w, y0: y - 12, y1: y + 2 + 14 * (lines.length - 1) }
}

export function layoutGraph(graph: FlowGraph, { direction = 'down' }: { direction?: FlowDirection } = {}): GraphLayout {
  const down = direction === 'down'
  if (!graph.nodes.length) return { width: 2 * MARGIN, height: 2 * MARGIN, nodes: [], edges: [] }
  const read = readGraph(graph)
  const at = place(read, down)
  const toXY = ([along, cross]: Point): Point => (down ? [cross, along] : [along, cross])

  const routed = routes(read.links, at, ports(at))
  const edges: LayoutEdge[] = routed.map(({ points }, i) => {
    const l = read.links[i]
    return { from: l.from, to: l.copy ?? l.to, back: l.back, tag: l.tag, points: tidy(points.map(toXY)) }
  })
  const box = (n: FlowNode, id: string, [w, h]: [number, number]): LayoutNode => { const p = at.pos.get(id)!; const [cx, cy] = toXY([p.a, p.c]); return { ...n, cx, cy, w, h } }
  const nodes: LayoutNode[] = graph.nodes.flatMap((n) => [
    ...(at.pos.has(n.id) ? [box(n, n.id, size(n))] : []),
    ...read.links.filter((l) => l.copy && l.to === n.id).map((l) => ({ ...box(n, l.copy!, [COPY_W, COPY_H]), id: l.copy!, ref: n.id })),
  ])

  // A gateway's question: on the far side from the way on, so beside the diamond on the loop side (left) going down, above it going right.
  for (const n of nodes.filter((x) => x.kind.endsWith('Gateway') && x.name)) {
    const lines = askLines(n.name)
    n.ask = down ? { lines, x: n.cx - 32, y: n.cy + 4 - 7 * (lines.length - 1), anchor: 'end' } : { lines, x: n.cx, y: n.cy - 32 - 14 * (lines.length - 1), anchor: 'middle' }
  }
  placeLabels(read.links, routed, edges, nodes, at.top)
  // Every text lies wholly inside the drawing: a label by its anchor and the same width placeLabels reckons with.
  const labelBox = (e: LayoutEdge): Box => { const w = LETTER * e.label!.length; const [x, y] = e.labelAt!; return { x0: e.labelAnchor === 'end' ? x - w : x, x1: e.labelAnchor === 'end' ? x : x + w, y0: y - 12, y1: y + 2 } }
  const texts = [...nodes.filter((n) => n.ask).map((n) => askBox(n.ask!)), ...edges.filter((e) => e.label).map(labelBox)]
  const spots: Point[] = [...texts.flatMap((b): Point[] => [[b.x0, b.y0], [b.x1, b.y1]]), ...edges.flatMap((e) => e.points)]
  const xs = [...nodes.flatMap((n) => [n.cx - n.w / 2, n.cx + n.w / 2]), ...spots.map((p) => p[0])]
  const ys = [...nodes.flatMap((n) => [n.cy - n.h / 2, n.cy + n.h / 2]), ...spots.map((p) => p[1])]
  const dx = MARGIN - Math.min(...xs)
  const dy = MARGIN - Math.min(...ys)
  const move = ([x, y]: Point): Point => [x + dx, y + dy]
  for (const n of nodes) { n.cx += dx; n.cy += dy; if (n.ask) { n.ask.x += dx; n.ask.y += dy } }
  for (const e of edges) { e.points = e.points.map(move); if (e.labelAt) e.labelAt = move(e.labelAt) }
  return { width: Math.max(...xs) + dx + MARGIN, height: Math.max(...ys) + dy + MARGIN, nodes, edges }
}

// The label of a box in at most three lines; the full name stays in the <title> and in the text list.
export function wrapLabel(name: string | null | undefined, perLine = 17, lines = 3): string[] {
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
export function scrollFor(layout: GraphLayout, id: string, frameWidth: number, frameHeight: number): { left: number; top: number } | null {
  const node = layout.nodes.find((n) => n.id === id)
  if (!node) return null
  return { left: Math.max(0, node.cx - frameWidth / 2), top: Math.max(0, node.cy - frameHeight / 2) }
}

// What a box says: no id ever shows. A gateway is drawn unlabelled and never asks.
const FIXED: Record<string, string> = { startEvent: 'Bắt đầu', endEvent: 'Kết thúc' }
export const nodeLabel = (node: { id?: string; kind: string; name?: string }): string => (node.kind === 'boundaryEvent' ? 'Hết giờ' : node.name || FIXED[node.kind] || 'Bước tự động')

// The text form of the diagram for a screen reader, in layout order: each named step and the named steps after it (with the
// label of the way there), walking through gateways, which carry no meaning alone. An end drawn as several copies is listed once.
export function stepList(graph: FlowGraph, layout: GraphLayout): StepListEntry[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const isPass = (n: FlowNode) => n.kind.endsWith('Gateway')
  const after = (id: string, seen = new Set<string>()): StepListNext[] => graph.edges.filter((e) => e.from === id).flatMap((e) => {
    if (seen.has(e.to)) return []
    seen.add(e.to)
    return isPass(byId.get(e.to)!) ? after(e.to, seen).map((n) => ({ ...n, label: e.label ?? n.label })) : [{ ...byId.get(e.to)!, label: e.label }]
  })
  const reading = [...layout.nodes].sort((a, b) => a.cy - b.cy || a.cx - b.cx).map((n) => byId.get(n.ref ?? n.id))
  return [...new Set(reading)].filter((n) => n && !isPass(n)).map((n) => ({ id: n!.id, kind: n!.kind, name: n!.name, next: after(n!.id) }))
}

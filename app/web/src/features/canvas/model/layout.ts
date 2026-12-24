// SPDX-License-Identifier: Apache-2.0
// Left-to-right automatic layout of a canvas graph: dagre ranks the blocks, then our own passes fix what dagre does not know.
// Split ends (outcomes reached by 2+ edges) and back edges stay out of dagre; ranks are left-aligned, a block's forward
// targets read top-down in port order, and the main path is snapped to one row. Returns { id: { x, y } } for blocks and notes.
import dagre from '@dagrejs/dagre'
import { portsOf } from './contract.ts'
import { PORT_LABEL, titleOf } from './blocks.ts'
import { bodySize, layoutBox, LABEL_H, CHAR_W, COPY_D, COPY_GAP, FRAME_HEAD, FRAME_PAD, FRAME_GAP } from './geometry.ts'
import { groupsOf, foldGroups } from './groups.ts'
import { labelOf, STALE, valueNamer } from './labels.ts'
import { words } from '../../../core/terms.ts'
import type { CanvasBranchRow, CanvasEdge, CanvasGraph, CanvasGroup, CanvasNode, CanvasNote, CanvasPoint, FoldedCanvasGraph, Rect } from './types.ts'

type ClusterLayout = {
  w: number
  h: number
  bh: number
  at: Record<string, CanvasPoint>
}

type LayoutInfo = {
  a: number
  bh: number
  h: number
  x: number
  top: number
  cx: number
  layer: number
}

export const NOTE_GAP = 16 // between a block and its attached note, and between stacked notes
const FREE_GAP = 40 // under the lowest block
const FREE_STEP = 24 // between free notes
const PUSH_GAP = 30 // between rank neighbours pushed apart by the main-path snap

// Out edges of a node in port order (an unknown port sorts last).
export function outEdges(graph: FoldedCanvasGraph): Record<string, CanvasEdge[]> {
  const by: Record<string, CanvasEdge[]> = {}
  for (const n of graph.nodes) {
    const ports = portsOf(n)
    const rank = (e: CanvasEdge): number => { const i = ports.indexOf(e.port); return i < 0 ? ports.length : i }
    by[n.id] = graph.edges.filter((e) => e.source === n.id).sort((a, b) => rank(a) - rank(b))
  }
  return by
}

// End nodes reached by two or more edges: each is drawn as a copy beside every source instead of one node.
export function splitEnds(graph: FoldedCanvasGraph): Set<string> {
  const count: Record<string, number> = {}
  for (const e of graph.edges) count[e.target] = (count[e.target] ?? 0) + 1
  return new Set(graph.nodes.filter((n) => n.kind === 'end' && count[n.id] >= 2).map((n) => n.id))
}

// Edge ids that close a loop: iterative DFS from start (then from unvisited nodes), edges in port order.
export function backEdges(graph: FoldedCanvasGraph): Set<string> {
  const out = outEdges(graph)
  const known = new Set(graph.nodes.map((n) => n.id))
  const state: Record<string, number> = {}
  const back = new Set<string>()
  const starts = [...graph.nodes.filter((n) => n.kind === 'start'), ...graph.nodes]
  for (const root of starts) {
    if (state[root.id]) continue
    state[root.id] = 1
    const stack = [{ id: root.id, i: 0 }]
    while (stack.length) {
      const top = stack[stack.length - 1]
      const e = out[top.id][top.i++]
      if (!e) { state[top.id] = 2; stack.pop(); continue }
      if (!known.has(e.target)) continue
      if (state[e.target] === 1) back.add(e.id)
      else if (!state[e.target]) { state[e.target] = 1; stack.push({ id: e.target, i: 0 }) }
    }
  }
  return back
}

// From start, the first forward out edge of each block until an end (or a block with none).
export function mainPath(graph: FoldedCanvasGraph, back = backEdges(graph), out = outEdges(graph)): string[] {
  const path: string[] = []
  const seen = new Set<string>()
  let id = graph.nodes.find((n) => n.kind === 'start')?.id
  while (id && !seen.has(id)) {
    seen.add(id)
    path.push(id)
    id = (out[id]?.find((e) => !back.has(e.id)))?.target
    if (id && !graph.nodes.some((n) => n.id === id)) break
  }
  return path
}

// Port labels without a catalog: a branch reads its edge's word when set, as flow-view.ts does. `edges` are the node's out edges.
// A case is written as its condition where the graph alone can name it: "Số ngày nghỉ > 3", or just the choice.
const SIGN: Record<string, string> = { '==': '=', '!=': '≠', '>': '>', '<': '<', '>=': '≥', '<=': '≤' }
const CASE_MAX = 24
function caseWord(row: CanvasBranchRow, graph: FoldedCanvasGraph): string | null {
  const c = row.when?.[0]
  if (!c || c.value === undefined || c.value === '' || graph.lookups.some((l) => c.var.startsWith(`${l.name}_`))) return null
  const label = labelOf(graph, { sources: {}, words }, c.var)
  if (label === STALE) return null
  const value = typeof c.value === 'string' ? valueNamer(graph, { roles: null })(c.var, c.value) : c.value
  const text = (typeof value === 'boolean' ? `${label}: ${(c.op === '==') === value ? 'đúng' : 'sai'}` : typeof value === 'string' && c.op === '==' ? value : `${label} ${SIGN[c.op]} ${value.toLocaleString('vi-VN')}`) + (row.when.length > 1 ? ' và…' : '')
  return text.length > CASE_MAX ? `${text.slice(0, CASE_MAX - 1)}…` : text
}
export function labelsOf(node: CanvasNode, edges: CanvasEdge[], graph: FoldedCanvasGraph): Record<string, string> {
  const labels = PORT_LABEL(node)
  if (node.kind === 'branch') for (const r of node.props.rows) labels[r.id] = caseWord(r, graph) ?? labels[r.id]!
  if (node.kind === 'branch') for (const e of edges) if (e.label && e.port in labels) labels[e.port] = e.label
  return labels
}

// Width each block reserves right of its port labels for the outcome copies it sources.
function copyRoom(graph: FoldedCanvasGraph, ends = splitEnds(graph)): Record<string, number> {
  const extraW: Record<string, number> = {}
  for (const e of graph.edges) {
    if (!ends.has(e.target)) continue
    const end = graph.nodes.find((n) => n.id === e.target)!
    extraW[e.source] = (extraW[e.source] ?? 0) + COPY_GAP + COPY_D + CHAR_W * (end.name?.trim() || titleOf('end')).length
  }
  return extraW
}

// The members of an expanded group in one row, body centres on one line, inside the frame's padding and header.
// `extraW` is the copy room of the group's last member. Returns the cluster's size, its body line and each member's offset.
function clusterOf(graph: CanvasGraph, group: CanvasGroup, extraW = 0): ClusterLayout {
  const out = outEdges(graph)
  const members = group.nodes.map((id) => graph.nodes.find((n) => n.id === id)!)
  const boxes = members.map((m, i) => layoutBox(m, labelsOf(m, out[m.id], graph), i === members.length - 1 ? extraW : 0))
  const bh = Math.max(...members.map((m) => bodySize(m).h))
  const at: Record<string, CanvasPoint> = {}
  let x = FRAME_PAD
  members.forEach((m, i) => { at[m.id] = { x, y: FRAME_HEAD + (bh - bodySize(m).h) / 2 }; x += boxes[i].w + FRAME_GAP })
  return { w: x - FRAME_GAP + FRAME_PAD, h: FRAME_HEAD + Math.max(...boxes.map((b) => b.h)) + FRAME_PAD, bh, at }
}

// The frame of an expanded group where its members stand now: their layout boxes plus the header and padding.
export function frameOf(graph: CanvasGraph, group: CanvasGroup): Rect {
  const out = outEdges(graph)
  const extraW = copyRoom(graph)
  const boxes = group.nodes.map((id) => graph.nodes.find((n) => n.id === id)).filter(Boolean as unknown as (x: CanvasNode | undefined) => x is CanvasNode)
    .map((m) => ({ ...m.position, ...layoutBox(m, labelsOf(m, out[m.id], graph), extraW[m.id] ?? 0) }))
  const x = Math.min(...boxes.map((b) => b.x)) - FRAME_PAD
  const y = Math.min(...boxes.map((b) => b.y)) - FRAME_HEAD
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) + FRAME_PAD - x, h: Math.max(...boxes.map((b) => b.y + b.h)) + FRAME_PAD - y }
}

// Every group is one dagre node: a collapsed one the size of a block (its last member's ports), an expanded one its
// cluster (members in a row inside the frame), so members stay together and the frame overlaps nothing. The result keys
// are real block and note ids only: a collapsed group's members all take the group's place.
export function autoLayout(source: CanvasGraph): Record<string, CanvasPoint> {
  const groups = groupsOf(source)
  const graph = foldGroups(source, groups)
  const ends = splitEnds(graph)
  const blockIds = new Set(graph.nodes.filter((n) => !ends.has(n.id)).map((n) => n.id))
  // A split end has no place of its own: the board draws its notes above its first copy (copies.ts), beside the source of
  // its first incoming edge, so that source reserves their height and width. They get no position here.
  const firstSource: Record<string, string> = {}
  for (const e of graph.edges) if (ends.has(e.target) && blockIds.has(e.source)) firstSource[e.target] ??= e.source
  const attached: Record<string, CanvasNote[]> = {}
  const riding: Record<string, CanvasNote[]> = {}
  const free: CanvasNote[] = []
  for (const note of graph.notes ?? []) {
    if (blockIds.has(note.attachedTo!)) (attached[note.attachedTo!] ??= []).push(note)
    else if (firstSource[note.attachedTo!]) (riding[firstSource[note.attachedTo!]] ??= []).push(note)
    else free.push(note)
  }
  const above = (n: CanvasNode): number => [...(attached[n.id] ?? []), ...(riding[n.id] ?? [])].reduce((sum, note) => sum + note.size.h + NOTE_GAP, 0)

  const out = outEdges(graph)
  const back = backEdges(graph)
  const main = mainPath(graph, back, out)
  const mainEdges = new Set<string>()
  main.forEach((id, i) => { const e = out[id].find((x) => !back.has(x.id) && x.target === main[i + 1]); if (e) mainEdges.add(e.id) })

  const extraW = copyRoom(graph, ends)
  for (const [id, notes] of Object.entries(riding)) extraW[id] = Math.max(extraW[id], COPY_GAP + Math.max(...notes.map((n) => n.size.w)))

  const g = new dagre.graphlib.Graph({ multigraph: true })
  g.setGraph({ rankdir: 'LR', nodesep: 84, ranksep: 90, ranker: 'network-simplex' })
  g.setDefaultEdgeLabel(() => ({}))
  const laid = graph.nodes.filter((n) => !ends.has(n.id))
  const info: Record<string, LayoutInfo> = {}
  const cluster: Record<string, ClusterLayout> = {}
  for (const n of laid) {
    const a = above(n)
    if (n.group && !n.group.collapsed) {
      const c = cluster[n.id] = clusterOf(source, n.group, extraW[n.id] ?? 0)
      // bh puts the cluster's body line where the main-path snap expects a block's centre
      info[n.id] = { a, bh: 2 * FRAME_HEAD + c.bh, h: c.h + a } as LayoutInfo
      g.setNode(n.id, { width: c.w, height: info[n.id].h })
      continue
    }
    const box = layoutBox(n, labelsOf(n, out[n.id], graph), extraW[n.id] ?? 0)
    info[n.id] = { a, bh: bodySize(n).h, h: box.h + a } as LayoutInfo
    g.setNode(n.id, { width: box.w, height: info[n.id].h })
  }
  // forward edges between laid-out blocks, in port order
  const forward = (id: string): CanvasEdge[] => out[id].filter((e) => !back.has(e.id) && info[e.target])
  for (const n of laid) for (const e of forward(n.id)) g.setEdge(e.source, e.target, { weight: mainEdges.has(e.id) ? 10 : 1, minlen: 1 }, e.id)
  dagre.layout(g)

  for (const n of laid) { const p = g.node(n.id); Object.assign(info[n.id], { x: p.x - p.width / 2, top: p.y - p.height / 2, cx: Math.round(p.x) }) }
  // rank = distinct centre x; left-align it so the bodies line up
  const ranks = [...new Set(laid.map((n) => info[n.id].cx))].sort((a, b) => a - b)
  const inRank = ranks.map((cx) => laid.filter((n) => info[n.id].cx === cx).map((n) => n.id))
  inRank.forEach((ids, k) => { const left = Math.min(...ids.map((id) => info[id].x)); for (const id of ids) Object.assign(info[id], { x: left, layer: k }) })

  const clash = (a: LayoutInfo, b: LayoutInfo, gap = 0): boolean => a.top < b.top + b.h + gap && b.top < a.top + a.h + gap
  const rankClash = (id: string): boolean => inRank[info[id].layer].some((o) => o !== id && clash(info[id], info[o]))

  // port order: forward targets in the next rank read top-down
  for (const n of laid) {
    const t = [...new Set(forward(n.id).map((e) => e.target))].filter((x) => info[x].layer === info[n.id].layer + 1)
    const old = t.map((x) => info[x].top)
    const sorted = [...old].sort((a, b) => a - b)
    if (t.length < 2 || old.every((y, i) => y === sorted[i])) continue
    t.forEach((x, i) => { info[x].top = sorted[i] })
    if (t.some(rankClash)) t.forEach((x, i) => { info[x].top = old[i] })
  }

  // snap the main path to its median centre y; neighbours keep their order and are pushed clear
  const spine = main.filter((id) => info[id])
  const cy = (id: string): number => info[id].top + info[id].a + info[id].bh / 2
  const med = spine.map(cy).sort((a, b) => a - b)[Math.floor(spine.length / 2)]
  for (const id of spine) {
    const me = info[id]
    const was = me.top + me.h / 2
    me.top = med - me.bh / 2 - me.a
    const others = inRank[me.layer].filter((o) => o !== id).map((o) => info[o]).sort((a, b) => a.top - b.top)
    let limit = me.top - PUSH_GAP
    for (const q of others.filter((q) => q.top + q.h / 2 < was).reverse()) { if (q.top + q.h > limit) q.top = limit - q.h; limit = q.top - PUSH_GAP }
    limit = me.top + me.h + PUSH_GAP
    for (const q of others.filter((q) => q.top + q.h / 2 >= was)) { if (q.top < limit) q.top = limit; limit = q.top + q.h + PUSH_GAP }
  }

  const res: Record<string, CanvasPoint> = {}
  const shiftY = laid.length ? Math.min(...laid.map((n) => info[n.id].top)) : 0
  const shiftX = laid.length ? Math.min(...laid.map((n) => info[n.id].x)) : 0
  let bottom = -Infinity
  for (const n of laid) {
    const q = info[n.id]
    const x = Math.round(q.x - shiftX)
    const y = Math.round(q.top - shiftY + q.a)
    res[n.id] = { x, y }
    bottom = Math.max(bottom, y + q.bh + LABEL_H)
    let top = y
    for (const note of attached[n.id] ?? []) {
      top -= NOTE_GAP + note.size.h
      res[note.id] = { x, y: top }
    }
  }
  for (const n of laid) {
    if (!n.group) continue
    const p = res[n.id]
    delete res[n.id]
    // Collapsed: the first member takes the group's place and the rest follow in a row, so a later ungroup or dissolve
    // finds them apart (they may overlap the blocks beyond until the next layout).
    const c = cluster[n.id] ?? clusterOf(source, n.group)
    const o = cluster[n.id] ? { x: 0, y: 0 } : c.at[n.group.nodes[0]]
    for (const id of n.group.nodes) res[id] = { x: Math.round(p.x + c.at[id].x - o.x), y: Math.round(p.y + c.at[id].y - o.y) }
  }
  let x = 0
  const y = Number.isFinite(bottom) ? bottom + FREE_GAP : 0
  for (const note of free) {
    res[note.id] = { x, y }
    x += note.size.w + FREE_STEP
  }
  return res
}

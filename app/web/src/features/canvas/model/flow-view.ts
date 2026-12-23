// SPDX-License-Identifier: Apache-2.0
// Maps a canvas graph and its findings to Vue Flow nodes and edges.
import { portsOf } from './contract.ts'
import { titleOf, KIND_ICON, PORT_LABEL } from './blocks.ts'
import { linesOf, summaryOf } from './summary.ts'
import { splitEnds, backEdges, frameOf } from './layout.ts'
import { groupsOf, viewGraph, originalsOf, memberGroups, frameNodeId } from './groups.ts'
import { copiesOf, copyId, notePlaces, reserveLabels } from './copies.ts'
import { bodySize, portOffset, CHAR_W, COPY_D } from './geometry.ts'
import { boxesOf, assignLanes, routeOf } from './edge-route.ts'
import type { BlockSummary, BoardOverlay, CanvasBox, CanvasCatalog, CanvasDataMap, CanvasEdge, CanvasFinding, CanvasGraph, CanvasNode, CanvasPoint, EdgeGeo, EdgeLane, EdgeRoute, FoldedCanvasNode, NodeKind, RuleNode } from './types.ts'

export type PortTone = 'ok' | 'bad' | 'warn' | 'neutral'

export type FlowPortRow = {
  port: string
  label: string
  short: string
  y: number
  tone: PortTone
  free: boolean
  error: boolean
}

type OverlayMark = {
  role: 'producer' | 'user' | 'path' | 'dim' | null
  tried: 'visited' | 'dim' | null
  chip: string | null
  current: boolean
  personal: boolean | null
}

export type BlockNodeData = {
  kind: NodeKind
  name: string
  title: string
  icon: string
  hasInput: boolean
  milestone: 'start' | 'end' | null
  outcome: 'approved' | 'rejected' | null
  unconnected: boolean
  summary: BlockSummary
  h: number
  rows: FlowPortRow[]
  errors: number
  warnings: number
  personal: boolean
  unresolvedIds: string[]
  role: OverlayMark['role']
  tried: OverlayMark['tried']
  chip: string | null
  current: boolean
  assistant: number
  group?: string
  copyOf?: string
  auto?: boolean
  badge?: string | null
  members?: string[]
  originals?: string[]
  uncovered?: number
}

export type GroupFrameNodeData = {
  group: string
  auto: boolean
  name: string
  header: string
  members: string[]
  originals: string[]
}

export type NoteNodeData = {
  text: string
  linked: boolean
}

export type FlowBlockNode = {
  id: string
  type: 'block' | 'group'
  position: CanvasPoint
  width: number
  height: number
  selected: boolean
  draggable?: boolean
  connectable?: boolean
  data: BlockNodeData
}

export type FlowGroupFrameNode = {
  id: string
  type: 'groupFrame'
  position: CanvasPoint
  width: number
  height: number
  zIndex: number
  style: { pointerEvents: string }
  draggable: boolean
  selectable: boolean
  connectable: boolean
  selected?: boolean
  data: GroupFrameNodeData
}

export type FlowNoteNode = {
  id: string
  type: 'note'
  position: CanvasPoint
  width: number
  height: number
  selected: boolean
  draggable?: boolean
  data: NoteNodeData
}

export type FlowViewNode = FlowBlockNode | FlowGroupFrameNode | FlowNoteNode

export type FlowEdgeData = {
  error: boolean
  label?: string
  tone?: PortTone
  insert?: boolean
  word?: string
  route?: EdgeRoute
  lane?: EdgeLane
  geo?: EdgeGeo
  boxes?: CanvasBox[]
  role?: 'path' | 'dim'
  tried?: 'visited' | 'dim' | null
  uncovered?: boolean
}

export type FlowViewEdge = {
  id: string
  source: string
  sourceHandle: string
  target: string
  targetHandle: string
  label?: string
  ariaLabel?: string
  type: 'flow' | 'default'
  markerEnd?: { type: string; color: string; width: number; height: number }
  selectable?: boolean
  deletable?: boolean
  focusable?: boolean
  style?: { strokeDasharray: string }
  data: FlowEdgeData
}

export type ToFlowNodesOptions = {
  findings?: CanvasFinding[] | null
  dataMap?: CanvasDataMap | null
  selection?: string | string[] | null
  overlay?: BoardOverlay | null
  assistantNotes?: Record<string, number> | null
  catalog?: CanvasCatalog | null
}

export type ToFlowEdgesOptions = {
  findings?: CanvasFinding[] | null
  overlay?: BoardOverlay | null
  catalog?: CanvasCatalog | null
}

const errors = (findings?: CanvasFinding[] | null): CanvasFinding[] => (findings ?? []).filter((f) => f.severity === 'error')

const TONE: Record<string, PortTone> = { duyet: 'ok', issued: 'ok', 'tu-choi': 'bad', failed: 'bad', 'bo-sung': 'warn', timer: 'warn' }
export const toneOf = (port: string): PortTone => TONE[port] ?? 'neutral'
const NO_SUMMARY: BlockSummary = { lines: [], more: 0 }

// Port labels; a branch row reads as its sentence, on the card and on its edge alike (from every row, not the capped summary).
export function portLabels(node: CanvasNode, graph: CanvasGraph, catalog?: CanvasCatalog | null): Record<string, string> {
  const labels = PORT_LABEL(node)
  if (node.kind === 'branch' && catalog) {
    const lines = linesOf(node, graph, catalog)
    node.props.rows.forEach((r, i) => { const l = lines[i]; if (l && !l.muted) labels[r.id] = l.text })
  }
  return labels
}

// True when the block writes or reads a variable holding personal data.
export const touchesPersonal = (dataMap: CanvasDataMap, id: string): boolean => Object.values(dataMap).some((v) => v.personal && (v.producers.includes(id) || v.users.includes(id)))

const set = (x?: Iterable<string> | null): Set<string> => new Set(x ?? [])

// Breadth-first from Start along edges in edge order, then the unreached nodes in node order.
export function revealOrder(graph: CanvasGraph): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  const visit = (id: string): void => { if (!seen.has(id)) { seen.add(id); out.push(id) } }
  const queue = graph.nodes.filter((n) => n.kind === 'start').map((n) => n.id)
  queue.forEach(visit)
  for (let i = 0; i < queue.length; i++) {
    for (const e of graph.edges) if (e.source === queue[i] && !seen.has(e.target)) { visit(e.target); queue.push(e.target) }
  }
  graph.nodes.forEach((n) => visit(n.id))
  return out
}

// What an overlay says about one block: { role, tried, chip, current } (a key is left null/false when it does not apply).
function overlayOf(overlay: BoardOverlay | null | undefined, id: string, dataMap: CanvasDataMap): OverlayMark {
  const out: OverlayMark = { role: null, tried: null, chip: null, current: false, personal: null }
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

// A collapsed group's overlay marks: the strongest of its members'.
function groupMark(overlay: BoardOverlay | null | undefined, ids: string[], dataMap: CanvasDataMap): OverlayMark {
  const ms = ids.map((id) => overlayOf(overlay, id, dataMap))
  const first = <K extends keyof OverlayMark>(key: K, values: OverlayMark[K][]): OverlayMark[K] => values.find((v) => ms.some((m) => m[key] === v)) ?? ms[0][key]
  return {
    role: first('role', ['path', 'producer', 'user']), tried: first('tried', ['visited']), chip: ms.findLast((m) => m.chip)?.chip ?? null,
    current: ms.some((m) => m.current), personal: ms.some((m) => m.personal === true) ? true : ms[0].personal,
  }
}

const FRAME_HEADER = 'Kiểm tra lại trước khi đi tiếp'

// Groups (spec 2026-11-11 nhom-khoi §1.3): a collapsed group is one `group` node `group:<id>` in place of its members, with
// the last member's ports; an expanded one draws its members plus a `groupFrame` node `group-frame:<id>` behind them.
// Members of an expanded group carry `data.group`.
export function toFlowNodes(source: CanvasGraph, { findings, dataMap, selection, overlay, assistantNotes, catalog }: ToFlowNodesOptions = {}): FlowViewNode[] {
  findings ??= []
  dataMap ??= {}
  const selected = new Set(Array.isArray(selection) ? selection : [selection]) // the store holds one id or null
  const shown = overlay?.mode === 'reveal' ? set(overlay.shown) : null
  const groups = groupsOf(source)
  const graph = viewGraph(source, groups)
  const memberOf = memberGroups(source, groups)
  const idsOf = (id: string): string[] => graph.nodes.find((n) => n.id === id)?.group?.nodes ?? [id]
  const isShown = (id: string): boolean => !shown || idsOf(id).some((x) => shown.has(x))
  const ends = splitEnds(graph)
  const view = (node: FoldedCanvasNode): FlowBlockNode => {
    const own = node.group ? node.group.nodes.at(-1)! : node.id // a group's ports are its last member's
    const mine = findings.filter((f) => f.node === own)
    const bad = errors(mine)
    const mark = node.group ? groupMark(overlay, node.group.nodes, dataMap) : overlayOf(overlay, node.id, dataMap)
    const personal = mark.personal ?? idsOf(node.id).some((id) => touchesPersonal(dataMap, id))
    const open = (graph.imports?.unresolved ?? []).filter((u) => u.mappedTo === null && u.uses.some((use) => idsOf(node.id).includes(use.node!)))
    const summary = catalog ? summaryOf(node, graph, catalog) : NO_SUMMARY
    const labels = portLabels(node, graph, catalog)
    const short = reserveLabels(graph)(node) // what the board writes beside the port; the sentence is the handle's title
    return {
      id: node.id, type: 'block', position: { x: node.position.x, y: node.position.y }, width: node.size.w, height: node.size.h,
      selected: selected.has(node.id),
      data: {
        kind: node.kind, name: node.name?.trim() ? node.name : titleOf(node.kind), title: titleOf(node.kind), icon: KIND_ICON[node.kind], hasInput: node.kind !== 'start',
        milestone: node.kind === 'start' || node.kind === 'end' ? node.kind : null, outcome: node.kind === 'end' ? node.props.outcome : null,
        unconnected: node.kind !== 'start' && !graph.edges.some((e) => e.target === node.id), summary,
        h: bodySize(node).h,
        rows: portsOf(node).map((port) => ({ port, label: labels[port], short: short[port], y: portOffset(node, port).y, tone: toneOf(port), free: !graph.edges.some((e) => e.source === node.id && e.port === port), error: bad.some((f) => f.port === port) })),
        errors: bad.length, warnings: mine.filter((f) => f.severity === 'warning').length,
        personal, unresolvedIds: open.map((u) => u.id),
        role: mark.role, tried: mark.tried, chip: mark.chip, current: mark.current, assistant: assistantNotes?.[node.id] ?? 0,
        ...(memberOf[node.id] && { group: memberOf[node.id] }),
      },
    }
  }
  const groupView = (node: FoldedCanvasNode): FlowBlockNode => {
    const b = view(node)
    const g = node.group!
    const members = g.nodes.map((id) => source.nodes.find((n) => n.id === id)!)
    const rules = members.filter((m): m is RuleNode => m.kind === 'rule')
    const tables = new Set(rules.map((m) => m.props.table))
    const mine = findings.filter((f) => g.nodes.includes(f.node!))
    return {
      ...b, type: 'group',
      data: {
        ...b.data, group: g.id, auto: g.auto, name: g.name, title: g.auto ? `Tra lại dữ liệu · ${rules.length} quy tắc` : `${members.length} khối`,
        icon: g.auto ? 'rotate-ccw' : 'package', badge: g.auto ? (tables.size > 1 ? `dùng lại ${tables.size} bảng quy tắc` : 'giống bước đầu') : null,
        members: g.nodes, originals: originalsOf(source, g), summary: NO_SUMMARY,
        errors: errors(mine).length, warnings: mine.filter((f) => f.severity === 'warning').length,
        assistant: g.nodes.reduce((sum, id) => sum + (assistantNotes?.[id] ?? 0), 0),
        // The coverage view marks edges no run walks; those inside a collapsed group show as a count on the group.
        ...(overlay?.mode === 'coverage' && { uncovered: source.edges.filter((e) => g.nodes.includes(e.source) && g.nodes.includes(e.target) && set(overlay.uncovered).has(e.id)).length }),
      },
    }
  }
  const frames: FlowGroupFrameNode[] = groups.filter((g) => !g.collapsed && g.nodes.some(isShown)).map((g) => {
    const f = frameOf(source, g)
    return {
      id: frameNodeId(g.id), type: 'groupFrame', position: { x: f.x, y: f.y }, width: f.w, height: f.h, zIndex: -1, style: { pointerEvents: 'none' },
      draggable: false, selectable: false, connectable: false,
      data: { group: g.id, auto: g.auto, name: g.name, header: g.auto ? FRAME_HEADER : g.name, members: g.nodes, originals: originalsOf(source, g) },
    }
  })
  const blocks = graph.nodes.filter((n) => isShown(n.id) && !ends.has(n.id)).map((n) => (n.group ? groupView(n) : view(n)))
  // A copy is its end's card at the copy's place; it marks the edge it stands for (try: visited only when its edge was taken).
  const copies = copiesOf(graph)
  const realOf = (e: CanvasEdge): CanvasEdge => source.edges.find((x) => x.id === e.id) ?? e // overlays name real blocks, not a folded group
  const copyNodes: FlowBlockNode[] = copies.flatMap((c) => {
    const edge = graph.edges.find((e) => e.id === c.edgeId)!
    if (shown && !(shown.has(c.endId) && isShown(edge.source))) return []
    const end = view(graph.nodes.find((n) => n.id === c.endId)!)
    const data: BlockNodeData = { ...end.data, copyOf: c.endId, unconnected: false, h: c.h }
    if (overlay?.mode === 'try') {
      const reached = data.tried === 'visited' && set(overlay.edges).has(c.edgeId)
      Object.assign(data, { tried: reached ? 'visited' : 'dim', chip: reached ? data.chip : null, current: reached && data.current })
    } else if (overlay?.mode === 'path') data.role = overlay.path.some((id, i) => id === realOf(edge).source && overlay.path[i + 1] === c.endId) ? 'path' : 'dim'
    return [{ ...end, id: c.id, position: { x: c.x, y: c.y }, width: c.w, height: c.h, draggable: false, connectable: false, data }]
  })
  // A note on a split end is drawn above its first copy, a place derived on every rebuild, so it does not drag.
  const placed = notePlaces(graph, copies)
  const notes: FlowNoteNode[] = graph.notes.filter((n) => !shown || shown.has(n.id)).map((n) => ({
    id: n.id, type: 'note', position: { ...(placed[n.id] ?? n.position) }, width: n.size.w, height: n.size.h,
    selected: selected.has(n.id), data: { text: n.text, linked: n.attachedTo !== null }, ...(placed[n.id] && { draggable: false }),
  }))
  return [...frames, ...blocks, ...copyNodes, ...notes]
}

export function toFlowEdges(source: CanvasGraph, { findings, overlay, catalog }: ToFlowEdgesOptions = {}): FlowViewEdge[] {
  const bad = new Set(errors(findings).map((f) => f.edge).filter(Boolean))
  const shown = overlay?.mode === 'reveal' ? set(overlay.shown) : null
  const groups = groupsOf(source)
  const graph = viewGraph(source, groups)
  const seen = (id: string): boolean => !shown || (graph.nodes.find((n) => n.id === id)?.group?.nodes ?? [id]).some((x) => shown.has(x))
  const path = overlay?.mode === 'path' ? overlay.path : []
  const taken = overlay?.mode === 'try' ? set(overlay.edges) : null
  const ends = splitEnds(graph)
  const labelsFn = reserveLabels(graph)
  const copies = copiesOf(graph, labelsFn)
  const copyOfEdge = Object.fromEntries(copies.map((c) => [c.edgeId, c]))
  // shortcut: name width is CHAR_W per character capped at 160px, not measured; measure the text if long names poke past it.
  // Copies are boxes too, the end name to their right included, so edges avoid both.
  const extra: CanvasBox[] = copies.map((c) => ({ id: c.id, x: c.x, y: c.y, w: c.w + 8 + Math.min(160, Math.round(CHAR_W * (graph.nodes.find((n) => n.id === c.endId)?.name ?? '').length)), h: c.h }))
  // An expanded group's frame is a box too; edges into, out of or inside it pass (edge-route.ts `others`).
  const frames: CanvasBox[] = groups.filter((g) => !g.collapsed).map((g) => ({ id: frameNodeId(g.id), ...frameOf(source, g), members: g.nodes }))
  const boxes = boxesOf(graph, labelsFn, [...extra, ...frames])
  const back = backEdges(graph)
  const geos = graph.edges.flatMap((e) => {
    const src = graph.nodes.find((n) => n.id === e.source)
    const dst = graph.nodes.find((n) => n.id === e.target)
    if (!src || !dst) return []
    const py = portsOf(src).includes(e.port) ? portOffset(src, e.port).y : bodySize(src).h / 2
    const c = copyOfEdge[e.id]
    const tx = c ? c.x : dst.position.x
    const ty = c ? c.y + COPY_D / 2 : dst.position.y + portOffset(dst, 'in').y
    return [{ id: e.id, sx: src.position.x + bodySize(src).w, sy: src.position.y + py, tx, ty, mid: src.position.y + bodySize(src).h / 2, sourceId: e.source, targetId: c ? c.id : e.target, back: back.has(e.id), drop: !!c }]
  })
  const lanes = assignLanes(geos, boxes)
  const endOf = Object.fromEntries(geos.map((x) => [x.id, x]))
  const flows: FlowViewEdge[] = graph.edges.filter((e) => seen(e.source) && seen(e.target)).map((e) => {
    const from = graph.nodes.find((n) => n.id === e.source)
    const geo = endOf[e.id]
    const data: FlowEdgeData = { error: bad.has(e.id), label: e.label || '', tone: toneOf(e.port), insert: !overlay, word: from ? labelsFn(from)[e.port] ?? '' : '' }
    if (geo) Object.assign(data, { route: routeOf(geo, boxes, lanes), lane: lanes[e.id], geo, boxes })
    const real = source.edges.find((x) => x.id === e.id) ?? e // overlays name real blocks, not a folded group
    if (overlay?.mode === 'path') data.role = path.some((id, i) => id === real.source && path[i + 1] === real.target) ? 'path' : 'dim'
    // Only the ways out of a visited block that were not taken dim; the rest of the board stays as drawn.
    if (taken) data.tried = taken.has(e.id) ? 'visited' : set((overlay as Extract<BoardOverlay, { mode: 'try' }>).visited).has(real.source) ? 'dim' : null
    if (overlay?.mode === 'coverage') data.uncovered = set(overlay.uncovered).has(e.id)
    const nameOf = (n: FoldedCanvasNode | undefined): string => (n?.group ? n.group.name : n?.name?.trim() ? n.name : n ? titleOf(n.kind) : '')
    const to = graph.nodes.find((n) => n.id === e.target)
    const portLabel = e.label || (from ? portLabels(from, graph, catalog)[e.port] : '') || ''
    const ariaLabel = `Dây${from && portsOf(from).length > 1 && portLabel ? ` ${portLabel}` : ''} từ ${nameOf(from)} tới ${nameOf(to)}`
    return { id: e.id, source: e.source, sourceHandle: e.port, target: ends.has(e.target) ? copyId(e.target, e.id) : e.target, targetHandle: 'in', label: e.label, ariaLabel, type: 'flow', markerEnd: { type: 'arrow', color: 'var(--color-steel)', width: 14, height: 14 }, data }
  })
  const first: Record<string, string> = {}
  for (const c of copiesOf(graph)) first[c.endId] ??= c.id // a note on a split end links to its first copy
  const links: FlowViewEdge[] = graph.notes.filter((n) => n.attachedTo !== null && seen(n.id) && seen(n.attachedTo) && graph.nodes.some((x) => x.id === n.attachedTo)).map((n) => ({
    id: `note-link-${n.id}`, source: n.id, sourceHandle: 'link', target: first[n.attachedTo!] ?? n.attachedTo!, targetHandle: 'note', type: 'default',
    selectable: false, deletable: false, focusable: false, style: { strokeDasharray: '2 4' }, data: { error: false },
  }))
  return [...flows, ...links]
}

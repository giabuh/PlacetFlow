// SPDX-License-Identifier: Apache-2.0
// Block groups (spec 2026-11-11 nhom-khoi §1), a view only: auto re-check groups are derived on every rebuild, manual
// ones are stored in graph.groups; graph.ungrouped holds the auto keys the admin dissolved. Deploy never reads them.
import { portsOf } from './contract.ts'
import type { CanvasEdge, CanvasGraph, CanvasGroup, FoldedCanvasGraph, FoldedCanvasNode, GraphOp, RuleNode } from './types.ts'

export type ChainResult = { order: string[]; reason?: undefined } | { reason: string; order?: undefined }
export type FoldedStep<T extends { node: string }> = T & { group?: string; name?: string; members?: T[] }

export const AUTO_NAME = 'Kiểm tra lại'
export const NOT_CHAIN = 'Chỉ gom được các khối nối liền thành một chuỗi'
export const NEED_TWO = 'Chọn ít nhất hai khối để gom nhóm'
export const NO_ENDS = 'Không gom được khối bắt đầu hoặc kết quả'
export const TAKEN = 'Có khối đã ở trong một nhóm khác'

export const autoKey = (firstId: string): string => `auto:${firstId}`
export const groupNodeId = (groupId: string): string => `group:${groupId}`
export const frameNodeId = (groupId: string): string => `group-frame:${groupId}`
export const isGroupNode = (id: unknown): id is string => typeof id === 'string' && id.startsWith('group:')

// Out edges of a node in port order (an unknown port sorts last), as layout.ts orders them.
function outEdges(graph: FoldedCanvasGraph): Record<string, CanvasEdge[]> {
  const by: Record<string, CanvasEdge[]> = {}
  for (const n of graph.nodes) {
    const ports = portsOf(n)
    const rank = (e: CanvasEdge): number => { const i = ports.indexOf(e.port); return i < 0 ? ports.length : i }
    by[n.id] = graph.edges.filter((e) => e.source === n.id).sort((a, b) => rank(a) - rank(b))
  }
  return by
}

// Breadth-first from start, out edges in port order: id -> rank.
function reachRank(graph: FoldedCanvasGraph, out = outEdges(graph)): Map<string, number> {
  const rank = new Map<string, number>()
  const queue = graph.nodes.filter((n) => n.kind === 'start').map((n) => n.id)
  queue.forEach((id) => rank.set(id, rank.size))
  for (let i = 0; i < queue.length; i++) {
    for (const e of out[queue[i]] ?? []) if (!rank.has(e.target) && out[e.target]) { rank.set(e.target, rank.size); queue.push(e.target) }
  }
  return rank
}

// The members of `ids` (notes and outcome copies left out) in chain order, or the reason they are not one chain.
// `open` also accepts a chain with no wire in or no wire out (a drag onto an edge may carry one that is not wired yet).
export function chainOf(graph: CanvasGraph, ids: string[], { open = false }: { open?: boolean } = {}): ChainResult {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const set = new Set(ids.filter((id) => byId.has(id)))
  if (set.size < 2) return { reason: NEED_TWO }
  if ([...set].some((id) => ['start', 'end'].includes(byId.get(id)!.kind))) return { reason: NO_ENDS }
  const inner = graph.edges.filter((e) => set.has(e.source) && set.has(e.target))
  const into = graph.edges.filter((e) => !set.has(e.source) && set.has(e.target))
  const outOf = graph.edges.filter((e) => set.has(e.source) && !set.has(e.target))
  // Inside: one simple chain. Outside: any number of wires (a loop back included) into the first member and out of the last.
  const entry = [...set].filter((id) => !inner.some((e) => e.target === id))
  if (entry.length !== 1 || inner.length !== set.size - 1 || (!open && (!into.length || !outOf.length))) return { reason: NOT_CHAIN }
  const order = [entry[0]]
  while (order.length < set.size) {
    const next = inner.filter((e) => e.source === order.at(-1))
    if (next.length !== 1 || order.includes(next[0].target)) return { reason: NOT_CHAIN }
    order.push(next[0].target)
  }
  return into.every((e) => e.target === order[0]) && outOf.every((e) => e.source === order.at(-1)) ? { order } : { reason: NOT_CHAIN }
}

// Pasted chains are initially detached. Keep their internal grouping while the user connects the two ends.
// Stored manual groups still in chain shape, in chain order; one that an edit broke is left out (dissolved silently).
function manualGroups(graph: CanvasGraph): CanvasGroup[] {
  const seen = new Set<string>()
  const out: CanvasGroup[] = []
  for (const g of graph.groups ?? []) {
    if (g.auto) continue
    const { order } = chainOf(graph, g.nodes, { open: true })
    if (!order || order.some((id) => seen.has(id))) continue
    order.forEach((id) => seen.add(id))
    out.push({ ...g, nodes: order })
  }
  return out
}

// §1.1: a lookup that is not the first one reached, then the single-entry, single-exit rule blocks after it whose table a
// rule reached earlier already uses.
export function autoGroups(graph: CanvasGraph, manual = manualGroups(graph)): CanvasGroup[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const out = outEdges(graph)
  const rank = reachRank(graph, out)
  const ins: Record<string, number> = {}
  for (const e of graph.edges) ins[e.target] = (ins[e.target] ?? 0) + 1
  const firstUse: Record<string, number> = {}
  for (const [id, r] of rank) { const n = byId.get(id)!; if (n.kind === 'rule' && typeof n.props.table === 'string') firstUse[n.props.table] = Math.min(firstUse[n.props.table] ?? Infinity, r) }
  const taken = new Set(manual.flatMap((g) => g.nodes))
  const skip = new Set(graph.ungrouped ?? [])
  const stored = new Map((graph.groups ?? []).filter((g) => g.auto).map((g) => [g.id, g]))
  const groups: CanvasGroup[] = []
  let firstLookup: string | null = null
  for (const [id] of rank) {
    if (byId.get(id)!.kind !== 'lookup') continue
    if (firstLookup === null) { firstLookup = id; continue }
    const nodes = [id]
    let at = id
    while (out[at].length === 1) {
      const n = byId.get(out[at][0].target)
      if (n?.kind !== 'rule' || typeof n.props.table !== 'string' || ins[n.id] !== 1 || out[n.id].length !== 1 || !(firstUse[n.props.table] < rank.get(n.id)!) || nodes.includes(n.id)) break
      nodes.push(n.id)
      at = n.id
    }
    const key = autoKey(id)
    if (nodes.length < 2 || skip.has(key) || nodes.some((x) => taken.has(x))) continue
    groups.push({ id: key, name: AUTO_NAME, nodes, collapsed: stored.get(key)?.collapsed ?? true, auto: true })
  }
  return groups
}

// Every group the board shows: manual ones first, then the auto ones that overlap none of them.
export function groupsOf(graph: CanvasGraph): CanvasGroup[] {
  const manual = manualGroups(graph)
  return [...manual, ...autoGroups(graph, manual)]
}

// member id -> group id
export const memberGroups = (graph: CanvasGraph, groups = groupsOf(graph)): Record<string, string> => Object.fromEntries(groups.flatMap((g) => g.nodes.map((id) => [id, g.id])))

export function canGroup(graph: CanvasGraph, ids: string[]): { ok: true; reason?: undefined } | { ok: false; reason: string } {
  const { order, reason } = chainOf(graph, ids)
  if (!order) return { ok: false, reason }
  const manual = new Set(manualGroups(graph).flatMap((g) => g.nodes))
  return order.some((id) => manual.has(id)) ? { ok: false, reason: TAKEN } : { ok: true }
}

const setGroups = (value: CanvasGroup[]): GraphOp => ({ op: 'setProcess', path: 'groups', value })

// A new manual group, collapsed; [] when canGroup refuses.
export function groupOps(graph: CanvasGraph, ids: string[], name?: string): GraphOp[] {
  if (!canGroup(graph, ids).ok) return []
  const groups = graph.groups ?? []
  const taken = new Set(groups.map((g) => g.id))
  let n = 1
  while (taken.has(`nhom${n}`)) n++
  const label = name?.trim() || `Nhóm ${n}`
  return [setGroups([...groups, { id: `nhom${n}`, name: label, nodes: chainOf(graph, ids).order!, collapsed: true, auto: false }])]
}

// Manual: removed. Auto: its key goes to graph.ungrouped, so the rebuild does not derive it again.
export function ungroupOps(graph: CanvasGraph, groupId: string): GraphOp[] {
  const group = groupsOf(graph).find((g) => g.id === groupId)
  if (!group) return []
  const rest = (graph.groups ?? []).filter((g) => g.id !== groupId)
  return group.auto ? [setGroups(rest), { op: 'setProcess', path: 'ungrouped', value: [...(graph.ungrouped ?? []), groupId] }] : [setGroups(rest)]
}

// Collapses or expands. Positions are not touched: the caller lays out the toggled graph (see layout.ts autoLayout).
export function toggleGroupOps(graph: CanvasGraph, groupId: string): GraphOp[] {
  const group = groupsOf(graph).find((g) => g.id === groupId)
  if (!group) return []
  const stored = graph.groups ?? []
  const next = { ...group, collapsed: !group.collapsed }
  return [setGroups(stored.some((g) => g.id === groupId) ? stored.map((g) => (g.id === groupId ? next : g)) : [...stored, next])]
}

// The blocks an auto group repeats: the first lookup reached, and the rule blocks reached before the group that use the
// tables its rules use. A manual group repeats nothing.
export function originalsOf(graph: CanvasGraph, group: CanvasGroup | null | undefined): string[] {
  if (!group?.auto) return []
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const rank = reachRank(graph)
  const first = rank.get(group.nodes[0])!
  const tables = new Set(group.nodes.map((id) => byId.get(id)).filter((n): n is RuleNode => n?.kind === 'rule' && typeof n.props.table === 'string').map((n) => n.props.table))
  const lookup = [...rank.keys()].find((id) => byId.get(id)!.kind === 'lookup')
  const rules = [...rank.keys()].filter((id) => byId.get(id)!.kind === 'rule' && tables.has((byId.get(id) as RuleNode).props.table) && rank.get(id)! < first)
  return [...(lookup && lookup !== group.nodes[0] ? [lookup] : []), ...rules]
}

// The graph with each group's members folded into one node `group:<id>`: a copy of the last member (its ports and labels)
// at the first member's place. Edges into or out of a member move to it, edges inside are dropped (ids kept), notes on a
// member attach to it. `group` on the node names the group.
export function foldGroups(graph: CanvasGraph, groups: CanvasGroup[]): FoldedCanvasGraph {
  if (!groups.length) return graph
  const of = memberGroups(graph, groups)
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const to = (id: string): string => (of[id] ? groupNodeId(of[id]) : id)
  const folded: FoldedCanvasNode[] = groups.map((g) => {
    const last = byId.get(g.nodes.at(-1)!)!
    return { ...last, id: groupNodeId(g.id), position: { ...byId.get(g.nodes[0])!.position }, group: g }
  })
  return {
    ...graph,
    nodes: [...graph.nodes.filter((n) => !of[n.id]), ...folded],
    edges: graph.edges.filter((e) => !(of[e.source] && of[e.source] === of[e.target])).map((e) => (of[e.source] || of[e.target] ? { ...e, source: to(e.source), target: to(e.target) } : e)),
    notes: (graph.notes ?? []).map((n) => (of[n.attachedTo!] ? { ...n, attachedTo: to(n.attachedTo!) } : n)),
  }
}

// What the board draws: collapsed groups folded.
export const viewGraph = (graph: CanvasGraph, groups = groupsOf(graph)): FoldedCanvasGraph => foldGroups(graph, groups.filter((g) => g.collapsed))

// Board ids to graph ids: a collapsed group `group:<id>` becomes its members. Every op builder sees block ids only.
export function expandGroups(graph: CanvasGraph, ids: string[]): string[] {
  if (!ids.some(isGroupNode)) return ids
  const groups = groupsOf(graph)
  return [...new Set(ids.flatMap((id) => (isGroupNode(id) ? groups.find((g) => groupNodeId(g.id) === id)?.nodes ?? [] : [id])))]
}

// A manual group's new name (an auto group keeps "Kiểm tra lại"); [] when there is nothing to change.
export function renameGroupOps(graph: CanvasGraph, groupId: string, name?: string): GraphOp[] {
  const label = name?.trim()
  const stored = graph.groups ?? []
  if (!label || !stored.some((g) => g.id === groupId && !g.auto && g.name !== label)) return []
  return [setGroups(stored.map((g) => (g.id === groupId ? { ...g, name: label } : g)))]
}

// A run's steps with the consecutive ones inside one collapsed group folded into a single step: the last member's node, port
// and edge, `group` and `members` (the original steps). The dot and the log then see the group as one block.
export function foldSteps<T extends { node: string }>(graph: CanvasGraph, steps: T[]): FoldedStep<T>[] {
  const groups = groupsOf(graph).filter((g) => g.collapsed)
  if (!groups.length) return steps
  const of = memberGroups(graph, groups)
  const out: FoldedStep<T>[] = []
  for (const s of steps) {
    const gid = of[s.node]
    const prev = out.at(-1)
    // a step back to the group's first member (a loop) starts a new pass, so it only continues a pass moving forward
    const order = groups.find((g) => g.id === gid)?.nodes
    if (gid && prev?.group === gid && order!.indexOf(s.node) > order!.indexOf(prev.node)) out[out.length - 1] = { ...s, group: gid, name: prev.name, members: [...prev.members!, s] }
    else out.push(gid ? { ...s, group: gid, name: groups.find((g) => g.id === gid)!.name, members: [s] } : s)
  }
  return out
}

// SPDX-License-Identifier: Apache-2.0
// Pure reduction of a process graph ({ start, nodes, edges }, the wire shape of §7.2) before layout: timers, silent gateways,
// and (compact mode) auto chains and the supplement step fold away. Never mutates its input; deterministic.
export type FlowNode = {
  id: string
  kind: string
  name?: string
  attachedTo?: string
  duration?: string
  timer?: string
  issue?: boolean
  review?: boolean
  staff?: boolean
  supplement?: boolean
  members?: string[]
  memberNames?: (string | undefined)[]
}

export type FlowEdge = {
  from: string
  to: string
  label?: string
}

export type FlowGraph = {
  start?: string | null
  nodes: FlowNode[]
  edges: FlowEdge[]
}

const UNITS: [string, string][] = [['H', 'giờ'], ['M', 'phút'], ['S', 'giây']]

export function timerText(duration: string | null | undefined): string {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(duration ?? ''))
  const parts = m ? UNITS.flatMap(([, word], i) => (m[i + 1] ? [`${Number(m[i + 1])} ${word}`] : [])) : []
  return parts.length ? `tối đa ${parts.join(' ')}` : 'có hẹn giờ'
}

const isGateway = (n: FlowNode): boolean => n.kind.endsWith('Gateway')

export function simplifyGraph(graph: FlowGraph, { detail = false }: { detail?: boolean } = {}): { graph: FlowGraph; resolve: (id: string | null) => string | null } {
  const known = new Set(graph.nodes.map((n) => n.id))
  const alias = new Map<string, string | null>() // removed id -> id drawn instead, or null
  let nodes: FlowNode[] = graph.nodes.map((n) => ({ ...n }))
  let edges: FlowEdge[] = graph.edges.map((e) => ({ ...e }))
  const into = (id: string) => edges.filter((e) => e.to === id)
  const outOf = (id: string) => edges.filter((e) => e.from === id)
  // The diagram keys edges by from>to: keep the first, take a label from a later twin if it has none.
  const dedupe = () => {
    const seen = new Map<string, FlowEdge>()
    for (const e of edges) {
      const k = `${e.from}>${e.to}`
      if (!seen.has(k)) seen.set(k, e)
      else if (!seen.get(k)!.label && e.label) seen.get(k)!.label = e.label
    }
    edges = [...seen.values()]
  }
  const drop = (id: string, to: string | null) => { alias.set(id, to); nodes = nodes.filter((n) => n.id !== id) }

  // 1. Timers: a boundary's host is its attachedTo, else the source of its single incoming edge.
  for (const b of nodes.filter((n) => n.kind === 'boundaryEvent')) {
    const hostId = b.attachedTo ?? (into(b.id).length === 1 ? into(b.id)[0].from : null)
    const host = nodes.find((n) => n.id === hostId)
    if (!host) continue
    if (b.duration) host.timer = timerText(b.duration)
    const hostTargets = new Set(outOf(hostId!).filter((e) => e.to !== b.id).map((e) => e.to))
    edges = edges.flatMap((e) => {
      if (e.to === b.id) return []
      if (e.from !== b.id) return [e]
      return hostTargets.has(e.to) ? [] : [{ from: hostId!, to: e.to, label: 'Hết giờ' }]
    })
    dedupe()
    drop(b.id, hostId)
  }

  // 2. Gateways with no name and one way in say nothing: the predecessor's edge is replaced by the gateway's own.
  for (let again = true; again;) {
    again = false
    for (const g of nodes) {
      const ins = into(g.id)
      const outs = outOf(g.id)
      if (!isGateway(g) || g.name || ins.length !== 1 || !outs.length || ins[0].from === g.id || outs.some((e) => e.to === g.id)) continue
      const [inEdge] = ins
      edges = edges.flatMap((e) => (e === inEdge ? outs.map((o) => ({ ...o, from: inEdge.from, label: o.label ?? inEdge.label })) : e.from === g.id ? [] : [e]))
      dedupe()
      drop(g.id, inEdge.from)
      again = true
      break
    }
  }

  if (!detail) {
    // 3a. Auto chains: a link a->b joins two plain service tasks that are each other's only neighbour on that side.
    const plain = (n: FlowNode | undefined) => n?.kind === 'serviceTask' && !n.issue
    const byId = new Map(nodes.map((n) => [n.id, n]))
    const link = new Map<string, string>()
    for (const e of edges) {
      if (plain(byId.get(e.from)) && plain(byId.get(e.to)) && e.from !== e.to && outOf(e.from).length === 1 && into(e.to).length === 1) link.set(e.from, e.to)
    }
    const linked = new Set(link.values())
    for (const head of [...link.keys()].filter((id) => !linked.has(id))) {
      const members = [head]
      while (link.has(members.at(-1)!)) members.push(link.get(members.at(-1)!)!)
      const ms = members.map((id) => byId.get(id)!)
      const timer = ms.map((m) => m.timer).find(Boolean)
      const last = members.at(-1)!
      edges = edges.filter((e) => !(link.get(e.from) === e.to)).map((e) => (e.from === last ? { ...e, from: head } : e))
      nodes = nodes.flatMap((n) => (n.id === head ? [{ id: head, kind: 'group', name: 'Hệ thống kiểm tra', members, memberNames: ms.map((m) => m.name), ...(timer && { timer }) }] : members.includes(n.id) ? [] : [n]))
      for (const id of members.slice(1)) alias.set(id, head)
    }

    // 3b. The supplement step: every edge into it goes straight to where it leads.
    for (const s of nodes.filter((n) => n.supplement)) {
      const outs = outOf(s.id)
      if (outs.length !== 1) continue
      edges = edges.flatMap((e) => (e.to === s.id ? [{ from: e.from, to: outs[0].to, label: 'Bổ sung → người gửi sửa lại' }] : e.from === s.id ? [] : [e]))
      dedupe()
      drop(s.id, null)
    }
  }

  const resolve = (id: string | null): string | null => {
    if (!known.has(id as string)) return null
    while (id !== null && alias.has(id)) id = alias.get(id)!
    return id
  }
  return { graph: { ...graph, nodes, edges }, resolve }
}

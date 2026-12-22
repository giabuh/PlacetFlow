// SPDX-License-Identifier: Apache-2.0
import { resolveOperation } from '../plugins/operations.ts'
// canonGraph (spec §5.10): the graph the reader returns for what the writer writes, computed from the graph alone, so the
// round-trip tests can hold the reader, the writer and the meaning function to one answer.
import { prepareGraph, renameNodes, sortCanonical, withoutGuards, hiddenRows, DECISION_ORDER } from './model.ts'
import type { PluginManifest } from '../plugins/types.ts'
import type { ApprovalNode, BranchNode, CanvasCondition, CanvasEdge, CanvasGraph, CanvasNode, CanvasPoint, CanvasSize, CanvasSources } from './types.ts'

export { packageToGraph } from './read.ts'
export { graphToPackage } from './write.ts'
export { meaningOf } from './meaning.ts'
export { specToGraph } from './spec.ts'

const sameCond = (c: CanvasCondition[], v: string, value: string | number | boolean): boolean => c.length === 1 && c[0].var === v && c[0].op === '==' && c[0].value === value && !('ref' in c[0])

// Removes node `gone` and the edge `inner` between it and `keep`; its edges, notes and imports pass to `keep`.
function absorb(g: CanvasGraph, gone: string, keep: string, inner: string): CanvasGraph {
  return renameNodes({ ...g, nodes: g.nodes.filter((n) => n.id !== gone), edges: g.edges.filter((e) => e.id !== inner) }, new Map([[gone, keep]]))
}

// One fold applied, or null. Each pattern is what the writer writes and the reader folds back (spec §5.6).
function foldOnce(g: CanvasGraph): CanvasGraph | null {
  const byId = new Map(g.nodes.map((n) => [n.id, n]))
  const inEdges = (id: string): CanvasEdge[] => g.edges.filter((e) => e.target === id)
  const edgeOn = (id: string, port: string): CanvasEdge | undefined => g.edges.find((e) => e.source === id && e.port === port)
  // The single `out` edge into a branch fed by nothing else, whose every port carries an edge (the writer skips an empty
  // port, and the reader then counts too few flows to fold).
  const branchAfter = (n: CanvasNode): { e: CanvasEdge; b: BranchNode } | null => {
    const e = edgeOn(n.id, 'out')
    const b = e && byId.get(e.target)
    if (b?.kind !== 'branch' || b.parts.dmn || inEdges(b.id).length !== 1 || b.id === n.id) return null
    if (b.props.rows.some((r) => !edgeOn(b.id, r.id)) || (b.props.otherwise && !edgeOn(b.id, 'otherwise'))) return null
    return { e, b } as { e: CanvasEdge; b: BranchNode }
  }
  const edgesOf = (b: BranchNode): CanvasEdge[] => g.edges.filter((x) => x.source === b.id)

  for (const a of g.nodes) {
    if (a.kind === 'approvalTask') {
      const hit = branchAfter(a)
      if (!hit) continue
      const { e, b } = hit
      const values = b.props.rows.map((r) => r.when[0]?.value)
      const ok = !b.props.otherwise && b.props.rows.length === a.props.decisions.length && new Set(values).size === values.length
        && b.props.rows.every((r) => r.reason === '' && a.props.decisions.some((d) => sameCond(r.when, 'decision', d)))
      if (!ok) continue
      const port = new Map(b.props.rows.map((r) => [r.id, r.when[0].value as string]))
      const ids = new Set(edgesOf(b).map((x) => x.id))
      const out = absorb(g, b.id, a.id, e.id)
      for (const x of out.edges) if (ids.has(x.id)) x.port = port.get(x.port)!
      const n = out.nodes.find((x) => x.id === a.id) as ApprovalNode
      Object.assign(n, { kind: 'approval', parts: { gateway: b.id, doneFlow: e.id } })
      // The reader lists an approval's decisions in DECISION_ORDER, whatever order the task stored them in.
      n.props.decisions = DECISION_ORDER.filter((d) => n.props.decisions.includes(d))
      return out
    }
    if (a.kind === 'issueTask') {
      const hit = branchAfter(a)
      if (!hit) continue
      const { e, b } = hit
      const [row, more] = b.props.rows
      if (!row || more || row.reason !== '' || !sameCond(row.when, 'issued', true) || !b.props.otherwise) continue
      const ids = new Set(edgesOf(b).map((x) => x.id))
      const out = absorb(g, b.id, a.id, e.id)
      for (const x of out.edges) if (ids.has(x.id)) x.port = x.port === 'otherwise' ? 'failed' : 'issued'
      Object.assign(out.nodes.find((x) => x.id === a.id)!, { kind: 'issue', parts: { gateway: b.id, toFlow: e.id } })
      return out
    }
    if (a.kind === 'rule') {
      const t = g.tables.find((x) => x.key === a.props.table)
      const users = g.nodes.filter((n) => (n.props as { table?: string }).table === t?.key || n.parts.dmn?.table === t?.key)
      const rows = t?.role === 'value' && users.length === 1 ? hiddenRows(t, g.lookups) : null
      const hit = rows && branchAfter(a)
      if (!hit) continue
      const { e, b } = hit
      const ids = rows.map((r) => r.id)
      const ok = b.props.otherwise && b.props.rows.length === ids.length
        && b.props.rows.every((r) => r.reason === '' && ids.some((id) => sameCond(r.when, t!.outputs[0].name, id)))
        && new Set(b.props.rows.map((r) => r.when[0].value)).size === ids.length
      if (!ok) continue
      const port = new Map(b.props.rows.map((r) => [r.id, r.when[0].value as string]))
      const own = new Set(edgesOf(b).map((x) => x.id))
      // The rule's incoming edges, notes and imports pass to the branch, whose entry is now the rule's dmn task.
      const out = absorb(g, a.id, b.id, e.id)
      for (const x of out.edges) if (own.has(x.id) && x.port !== 'otherwise') x.port = port.get(x.port)!
      const n = out.nodes.find((x): x is BranchNode => x.id === b.id)!
      n.props.rows = rows
      n.parts = { dmn: { task: a.id, table: t!.key, flow: e.id } }
      if (!n.name) n.name = a.name
      out.tables.find((x) => x.key === t!.key)!.role = 'branch'
      return out
    }
  }
  return null
}

export function canonGraph(graph: CanvasGraph, { sources, plugins }: { sources: CanvasSources; plugins?: Map<string, PluginManifest> }): CanvasGraph {
  let g = prepareGraph(graph, { sources })
  for (let next = foldOnce(g); next; next = foldOnce(g)) g = next
  for (const n of g.nodes) if (n.kind === 'branch' && n.parts.dmn) n.props.rows = withoutGuards(g.lookups, n.props.rows)
  g = prepareGraph(g, { sources })
  // The reader numbers plain-branch rows r1..rn in flow order, which the writer writes in row order.
  for (const n of g.nodes) {
    if (n.kind !== 'branch' || n.parts.dmn) continue
    const ids = new Map(n.props.rows.map((r, i) => [r.id, `r${i + 1}`]))
    for (const e of g.edges) if (e.source === n.id && ids.has(e.port)) e.port = ids.get(e.port)!
    for (const r of n.props.rows) r.id = ids.get(r.id)!
  }
  for (const n of g.nodes) {
    if (n.kind !== 'branch' || !n.parts.dmn) continue
    const cols = g.tables.find((t) => t.key === n.parts.dmn!.table)!.inputs.map((i) => i.var)
    for (const r of n.props.rows) r.when = [...r.when].sort((x, y) => cols.indexOf(x.var) - cols.indexOf(y.var))
  }
  // The reader names a plugin block's ports: the installed manifest's, then the gateway's flows (the connected ports).
  for (const n of g.nodes) {
    if (n.kind !== 'plugin') continue
    const m = resolveOperation(plugins?.get(`plugin.${n.props.plugin}.v${n.props.major}`), n.props)
    const connected = n.parts.ports!.filter((p) => g.edges.some((e) => e.source === n.id && e.port === p))
    n.parts.ports = m ? [...new Set([...m.ports.map((x) => x.id), ...connected])] : connected
  }
  const round = (o: { position: CanvasPoint; size: CanvasSize }): { position: CanvasPoint; size: CanvasSize } => ({ position: { x: Math.round(o.position.x), y: Math.round(o.position.y) }, size: { w: Math.round(o.size.w), h: Math.round(o.size.h) } })
  for (const o of [...g.nodes, ...g.notes]) Object.assign(o, round(o))
  g.layout = 'di'
  g.viewOnly = null
  g.imports = null
  g.dropped = []
  g.process.keySource = 'imported'
  if (g.process.licence === null) g.process.licence = { id: 'Apache-2.0', copyright: [] }
  return sortCanonical(g)
}

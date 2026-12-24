// SPDX-License-Identifier: Apache-2.0
// Edits that keep a process joined, for the list of steps and the drawing alike: a new step carries on to where its way went, a refusal
// ends refused, a request for more goes to the sender and comes back, and taking a step out joins what stood around it.
import { END_TOKEN, newBlockOps, newGraph } from './blocks.ts'
import { NODE_SIZE, portsOf } from './contract.ts'
import { withLayout } from './group-actions.ts'
import { insertExistingOnEdgeOps, insertOnEdgeOps, insertOnPortOps, type FreePort } from './insert.ts'
import { autoLayout } from './layout.ts'
import { applyOps, connectOps, moveOps, removeOps } from './ops.ts'
import { flatSteps, mainPort, stepList, type StepItem } from './step-list.ts'
import type { CanvasGraph, CanvasNode, GraphOp, StartNode } from './types.ts'

// What a person starts from: the sender, one approval and both ends, already joined. A leave request then needs its fields, its approver
// and a name.
export function starterGraph(from: { managers: string[] }): CanvasGraph {
  const g = newGraph(from)
  const { ops } = newBlockOps(g, 'approval', { x: 280, y: 0 })
  g.nodes.splice(1, 0, (ops[0] as Extract<GraphOp, { op: 'addNode' }>).node)
  g.edges = [['start', 'out', 'approval1'], ['approval1', 'duyet', 'end-approved'], ['approval1', 'tu-choi', 'end-rejected']]
    .map(([source, port, target], i) => ({ id: `f${i + 1}`, source: source!, port: port!, target: target!, label: '' }))
  return applyOps(g, moveOps(autoLayout(g)))
}

type Outcome = 'approved' | 'rejected'
const nodeOf = (g: CanvasGraph, id: string | null | undefined): CanvasNode | undefined => g.nodes.find((n) => n.id === id)
export const targetOf = (g: CanvasGraph, { source, port }: FreePort): string | null => g.edges.find((e) => e.source === source && e.port === port)?.target ?? null
const isEnd = (g: CanvasGraph, id: string | null, outcome: Outcome): boolean => { const n = nodeOf(g, id); return n?.kind === 'end' && n.props.outcome === outcome }

// Ops collected step by step, each built on the graph the ones before it left.
function plan(graph: CanvasGraph) {
  const ops: GraphOp[] = []
  const at = { graph, ops, do(more: GraphOp[]): void { if (more.length) { at.graph = applyOps(at.graph, more); ops.push(...more) } } }
  return at
}
type Plan = ReturnType<typeof plan>

function joinToEnd(p: Plan, way: FreePort, outcome: Outcome): void {
  const end = p.graph.nodes.find((n) => n.kind === 'end' && n.props.outcome === outcome)
  if (end) return p.do(connectOps(p.graph, { ...way, target: end.id }))
  const from = nodeOf(p.graph, way.source)!
  const made = newBlockOps(p.graph, END_TOKEN + outcome, { x: from.position.x + 3 * NODE_SIZE.w, y: from.position.y + (outcome === 'approved' ? 0 : 140) })
  p.do(made.ops)
  p.do(connectOps(p.graph, { ...way, target: made.id }))
}

// The sender may correct everything they entered; whoever builds the process can take fields out.
function joinToSender(p: Plan, way: FreePort): void {
  const { ops, id } = newBlockOps(p.graph, 'revise', { ...nodeOf(p.graph, way.source)!.position, y: nodeOf(p.graph, way.source)!.position.y + 200 })
  p.do(ops)
  p.do([{ op: 'setProps', id, path: 'props.fields', value: senderFields(p.graph) }])
  p.do(connectOps(p.graph, { ...way, target: id }))
  p.do(connectOps(p.graph, { source: id, port: 'out', target: backTo(p.graph, way.source) }))
}
// What was looked up or checked from the form is out of date once the sender changed it, so the case runs through those steps again.
function backTo(g: CanvasGraph, asked: string): string {
  const start = g.nodes.find((n) => n.kind === 'start')
  return (g.nodes.some((n) => ['lookup', 'rule', 'screening'].includes(n.kind)) && start && targetOf(g, { source: start.id, port: 'out' })) || asked
}
const senderFields = (g: CanvasGraph) => ((g.nodes.find((n) => n.kind === 'start') as StartNode | undefined)?.props.fields ?? []).map(({ meaning: _, ...f }) => structuredClone(f))

// The open ways out of one step whose place is beyond doubt. What is left open is asked on its card.
function joinPorts(p: Plan, id: string, ports: string[]): void {
  for (const port of ports) {
    const node = nodeOf(p.graph, id)!
    const way = { source: id, port }
    if (targetOf(p.graph, way)) continue
    if (port === 'tu-choi' || (node.kind === 'issue' && port === 'failed')) joinToEnd(p, way, 'rejected')
    else if (node.kind === 'approval' && port === 'bo-sung') joinToSender(p, way)
    // A new case, and a check that ran out of time, go on like the rest until something else is chosen.
    else if (port !== mainPort(node) && (node.kind === 'branch' || (node.kind === 'screening' && port === 'timer'))) {
      const onward = targetOf(p.graph, { source: id, port: mainPort(node) ?? '' })
      if (onward) p.do(connectOps(p.graph, { ...way, target: onward }))
    }
  }
}

function settle(p: Plan, id: string, way: FreePort | null): void {
  const node = nodeOf(p.graph, id)
  if (!node || node.kind === 'end') return
  const main = mainPort(node)
  if (main) {
    const own = { source: id, port: main }
    // An approval put where a refusal ended may still approve.
    if (node.kind === 'approval' && isEnd(p.graph, targetOf(p.graph, own), 'rejected')) joinToEnd(p, own, 'approved')
    if (node.kind === 'revise' && way?.port === 'bo-sung') p.do(connectOps(p.graph, { ...own, target: backTo(p.graph, way.source) }))
  }
  joinPorts(p, id, portsOf(node))
}

// A new step at the end of a way: it takes the place of what the way led to and goes on there.
export function addStepOps(graph: CanvasGraph, way: FreePort, kind: string): { id: string; ops: GraphOp[] } {
  const p = plan(graph)
  const edge = graph.edges.find((e) => e.source === way.source && e.port === way.port)
  // Nothing follows an end: the way is moved to it instead.
  if (kind.startsWith(END_TOKEN)) {
    joinToEnd(p, way, kind.slice(END_TOKEN.length) as Outcome)
    return { id: targetOf(p.graph, way)!, ops: p.ops }
  }
  const { id, ops } = edge ? insertOnEdgeOps(graph, edge.id, kind) : insertOnPortOps(graph, way, kind)
  p.do(ops)
  if (kind === 'revise') p.do([{ op: 'setProps', id, path: 'props.fields', value: senderFields(p.graph) }])
  settle(p, id, way)
  return { id, ops: p.ops }
}

// A new step where one or several ways meet: it takes the place of what they led to, for all of them.
export function addBetweenOps(graph: CanvasGraph, [first, ...rest]: FreePort[], kind: string): { id: string; ops: GraphOp[] } {
  const { id, ops } = addStepOps(graph, first!, kind)
  const p = plan(graph)
  p.do(ops)
  for (const way of rest) p.do(connectOps(p.graph, { ...way, target: id }))
  return { id, ops: p.ops }
}

// Sends a way to a step, or to an end by its outcome (`end:approved`) when the process has none yet. One way leads to one place.
export function setWayOps(graph: CanvasGraph, way: FreePort, target: string): GraphOp[] {
  const p = plan(graph)
  p.do(graph.edges.filter((e) => e.source === way.source && e.port === way.port).slice(1).map((e) => ({ op: 'removeEdge', id: e.id })))
  if (target.startsWith(END_TOKEN)) joinToEnd(p, way, target.slice(END_TOKEN.length) as Outcome)
  else p.do(connectOps(p.graph, { ...way, target }))
  return p.ops
}

// A block already on the board, dropped on a line.
export function joinExistingOps(graph: CanvasGraph, id: string, edgeId: string): GraphOp[] {
  const p = plan(graph)
  const way = graph.edges.find((e) => e.id === edgeId)!
  p.do(insertExistingOnEdgeOps(graph, id, edgeId))
  settle(p, id, way)
  return p.ops
}

// Where a step picked from the list of blocks goes: after the selected step, else before the end the case comes to.
export function placeFor(graph: CanvasGraph, selected: string | null): FreePort | null {
  const from = nodeOf(graph, selected)
  if (from && from.kind !== 'end') { const port = mainPort(from) ?? portsOf(from)[0]; if (port) return { source: from.id, port } }
  let at: CanvasNode | undefined = graph.nodes.find((n) => n.kind === 'start')
  for (const seen = new Set<string>(); at && !seen.has(at.id);) {
    seen.add(at.id)
    const port = mainPort(at) ?? portsOf(at)[0]
    if (!port) return null
    const next = nodeOf(graph, targetOf(graph, { source: at.id, port }))
    if (!next || next.kind === 'end' || seen.has(next.id)) return { source: at.id, port }
    at = next
  }
  return null
}

// Edits of a step that open a new way (a case, "yêu cầu bổ sung"): the way is joined in the same undo step.
export function withJoins(graph: CanvasGraph, ops: GraphOp[]): GraphOp[] {
  const p = plan(graph)
  p.do(ops)
  for (const before of graph.nodes) {
    const now = nodeOf(p.graph, before.id)
    if (now?.kind !== 'approval' && now?.kind !== 'branch') continue
    const old = new Set(portsOf(before))
    // A way for a person whose time ran out has no obvious place.
    const fresh = portsOf(now).filter((x) => !old.has(x) && x !== 'timer')
    if (fresh.length) joinPorts(p, now.id, fresh)
  }
  return p.ops.length === ops.length ? ops : p.ops
}

// The steps that only exist because of this one: what stands inside its answers and cases, except on the way that goes on.
export function insideOf(graph: CanvasGraph, id: string): string[] {
  const { steps, loose } = stepList(graph)
  const item: StepItem | undefined = [...flatSteps(steps), ...loose.flatMap(flatSteps)].find((s) => s.id === id)
  const main = nodeOf(graph, id) && mainPort(nodeOf(graph, id)!)
  return (item?.ways ?? []).filter((w) => w.port !== main).flatMap((w) => flatSteps(w.steps).map((s) => s.id))
}

// Takes a step out; what led to it now leads to where it went on. `also`: steps to take out with it.
export function removeStepOps(graph: CanvasGraph, id: string, also: string[] = []): GraphOp[] {
  const node = nodeOf(graph, id)
  if (!node || node.kind === 'start' || node.kind === 'end') return removeOps(graph, [id, ...also])
  const gone = new Set([id, ...also])
  const main = mainPort(node)
  const onward = main ? targetOf(graph, { source: id, port: main }) : null
  const into = graph.edges.filter((e) => e.target === id && !gone.has(e.source))
  const p = plan(graph)
  p.do(removeOps(graph, [...gone]))
  if (!onward || gone.has(onward)) return p.ops
  for (const e of into) {
    if (e.source === onward) continue
    // Without the approval between them, a refusal still ends refused.
    if (e.port === 'tu-choi' && isEnd(p.graph, onward, 'approved')) joinToEnd(p, e, 'rejected')
    else p.do(connectOps(p.graph, { source: e.source, port: e.port, target: onward }))
  }
  return p.ops
}

// Several steps, one after another, so what stood around all of them is joined.
export function removeStepsOps(graph: CanvasGraph, ids: string[]): GraphOp[] {
  const p = plan(graph)
  for (const id of ids) p.do(removeStepOps(p.graph, id))
  return p.ops
}

// The drawing stays tidy while nobody arranged it by hand; an arrangement somebody made is kept. A changed condition counts too: its words
// stand on the line and take room.
export function tidy(graph: CanvasGraph, ops: GraphOp[]): GraphOp[] {
  return ops.length && !ops.every((o) => o.op === 'setProps' && o.path === 'position') && laidOut(graph) ? withLayout(graph, ops) : ops
}
// items: what must stand where the layout puts it.
export function laidOut(graph: CanvasGraph, items: { id: string; position: { x: number; y: number } }[] = graph.nodes): boolean {
  const at = autoLayout(graph)
  return items.every((n) => !at[n.id] || (at[n.id]!.x === n.position.x && at[n.id]!.y === n.position.y))
}

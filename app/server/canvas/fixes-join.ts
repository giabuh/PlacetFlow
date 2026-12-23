// SPDX-License-Identifier: Apache-2.0
// Where an open way out leads: the quick fixes that join it, and those that put right an answer that ends against itself
// (approved-way.ts answersAgainst). Every way out goes where the answers that reach it say; where they disagree, nothing is offered.
import { ISSUE, portsOf, sortCanonical } from './model.ts'
import { againstIn, waysOf } from './structure.ts'
import { EDITED, answersAt, openWays } from '../workflow/approved-way.ts'
import type { CanvasEdge, CanvasFixOp, CanvasGraph, CanvasNode, EndNode, NodeKind, ReviseNode } from './types.ts'

type Outcome = EndNode['props']['outcome']
type Make = {
  newBlock: (graph: CanvasGraph, used: Set<string>, kind: 'end' | 'revise', position: { x: number; y: number }, props?: object) => CanvasNode
  freshEdge: (used: Set<string>) => string
}
export type Join = { id: string; name: string; ops: CanvasFixOp[]; made: boolean }

const APPROVALS = new Set<NodeKind>(['approval', 'approvalTask'])
const END_NAME: Record<Outcome, string> = { approved: 'Được duyệt', rejected: 'Bị từ chối' }

// Whether the way can go there without a new answer ending against itself, whatever is drawn behind the target already.
function safe(g: CanvasGraph, n: CanvasNode, port: string, target: string): boolean {
  const known = new Set(againstIn(g).map((a) => a.step + a.answer))
  return againstIn({ ...g, edges: [...g.edges, { id: '', source: n.id, port, target, label: '' }] }).every((a) => known.has(a.step + a.answer))
}

// The answers a case may carry out of this way; empty when no case comes here yet.
function carriedBy(g: CanvasGraph, n: CanvasNode, port: string): (string | null | undefined)[] {
  const start = g.nodes.find((x) => x.kind === 'start')
  const held = start ? [...answersAt(start.id, waysOf(g)).get(n.id) ?? []] : []
  return n.kind === 'branch' ? held.filter((a) => typeof a !== 'string' || openWays(n.props.rows, a).has(port)) : held
}

// 'sender': back to the sender; 'approver': to whoever asked the sender; null: no single end is right.
type Goal = Outcome | 'sender' | 'approver' | null
function goalOf(g: CanvasGraph, n: CanvasNode, port: string): Goal {
  // A screening whose time ran out goes on as if it had answered.
  if (port === 'failed' || (port === 'timer' && n.kind !== 'screening')) return 'rejected'
  if (n.kind === 'approval') return port === 'duyet' ? 'approved' : port === 'tu-choi' ? 'rejected' : 'sender'
  if (n.kind === 'revise') return 'approver'
  const held = n.kind === 'approvalTask' ? n.props.decisions : carriedBy(g, n, port)
  const only = (...answers: (string | null | undefined)[]): boolean => held.length > 0 && held.every((a) => answers.includes(a))
  if (only('tu-choi') || only(null)) return 'rejected'
  if (only('bo-sung', EDITED)) return 'approver'
  if (!held.every((a) => a === undefined || a === 'duyet')) return null
  // One of several ways taken by data, with nobody's approval before it: never approved by a guess.
  if ((n.kind === 'branch' || (n.kind === 'plugin' && portsOf(n).length > 1)) && !only('duyet')) return 'rejected'
  return 'approved'
}

const reachOf = (g: CanvasGraph, from: string): Set<string> => {
  const seen = new Set([from])
  for (const id of seen) for (const e of g.edges) if (e.source === id) seen.add(e.target)
  return seen
}

// A step the person put down and joined to nothing yet: a way that goes on comes to it before it comes to an end.
function waitingStep(g: CanvasGraph, n: CanvasNode, port: string): CanvasNode | null {
  const goal = goalOf(g, n, port)
  const guessed = n.kind === 'branch' || n.kind === 'plugin'
  if (['timer', 'failed', 'tu-choi', 'bo-sung'].includes(port) || !(goal === 'approved' || (goal === 'rejected' && guessed && !carriedBy(g, n, port).includes('tu-choi')))) return null
  const approved = port === 'duyet' || (carriedBy(g, n, port).length > 0 && carriedBy(g, n, port).every((a) => a === 'duyet'))
  return g.nodes.filter((x) => !['start', 'end', 'revise'].includes(x.kind) && !g.edges.some((e) => e.target === x.id) && !reachOf(g, x.id).has(n.id)
    && (approved || !(ISSUE.has(x.kind) || x.kind === 'write')) && safe(g, n, port, x.id))
    .sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y)[0] ?? null
}

// The end with this outcome: one nothing leads to yet, else the first, else a new one near `near`.
function endWith(g: CanvasGraph, used: Set<string>, outcome: Outcome, near: CanvasNode, make: Make): Join {
  const ends = g.nodes.filter((x): x is EndNode => x.kind === 'end' && x.props.outcome === outcome)
  const found = ends.find((x) => !g.edges.some((e) => e.target === x.id)) ?? ends[0]
  if (found) return { id: found.id, name: found.name.trim() || END_NAME[outcome], ops: [], made: false }
  const node = make.newBlock(g, used, 'end', { x: near.position.x + 320, y: near.position.y + (outcome === 'approved' ? 0 : 140) }, { outcome })
  node.name = END_NAME[outcome]
  return { id: node.id, name: node.name, ops: [{ op: 'addNode', node }], made: true }
}

// The nearest approval on the way back from here, else the first of the process.
function askerOf(g: CanvasGraph, id: string): CanvasNode | null {
  const byId = new Map(g.nodes.map((n) => [n.id, n]))
  const seen = new Set([id])
  for (const at of seen) for (const e of g.edges) if (e.target === at && byId.has(e.source)) {
    if (APPROVALS.has(byId.get(e.source)!.kind)) return byId.get(e.source)!
    seen.add(e.source)
  }
  return g.nodes.find((n) => APPROVALS.has(n.kind)) ?? null
}

// The step that gives the case back to the sender and then to this approval: the drawn one, else a new one that comes back here.
function senderStep(g: CanvasGraph, used: Set<string>, n: CanvasNode, make: Make): Join {
  const drawn = g.nodes.filter((x): x is ReviseNode => x.kind === 'revise')
  const found = drawn.find((x) => g.edges.some((e) => e.source === x.id && e.target === n.id)) ?? drawn.find((x) => reachOf(g, x.id).has(n.id)) ?? drawn.find((x) => !g.edges.some((e) => e.source === x.id))
  if (found) return { id: found.id, name: found.name, ops: [], made: false }
  const node = make.newBlock(g, used, 'revise', { x: n.position.x, y: n.position.y + 200 })
  return { id: node.id, name: node.name, made: true, ops: [{ op: 'addNode', node }, { op: 'addEdge', edge: { id: make.freshEdge(used), source: node.id, port: 'out', target: n.id, label: '' } }] }
}

// Where this open way out goes; the ops only make what is missing there, the caller adds the edge.
export function joinOf(graph: CanvasGraph, used: Set<string>, n: CanvasNode, port: string, make: Make): Join | null {
  const g = sortCanonical(graph)
  // Out of time, the screening goes where its answer goes.
  const onward = port === 'timer' && n.kind === 'screening' ? g.nodes.find((x) => x.id === g.edges.find((e) => e.source === n.id && e.port === 'out')?.target) : null
  const step = onward ?? waitingStep(g, n, port)
  const goal = goalOf(g, n, port)
  const asker = !step && goal === 'approver' ? askerOf(g, n.id) : null
  const drawn = step ?? asker
  const to = drawn ? { id: drawn.id, name: drawn.name, ops: [], made: false } : goal === 'sender' ? senderStep(g, used, n, make) : goal === 'approved' || goal === 'rejected' ? endWith(g, used, goal, n, make) : null
  return to && (to.made || safe(g, n, port, to.id)) ? to : null
}

// The open way out that suits an end nothing leads to, a way some case can take first.
export function openWayTo(graph: CanvasGraph, end: EndNode): { node: CanvasNode; port: string } | null {
  const g = sortCanonical(graph)
  const start = g.nodes.find((x) => x.kind === 'start')
  const reached = start ? reachOf(g, start.id) : new Set<string>()
  const open = g.nodes.flatMap((node) => portsOf(node).filter((port) => !g.edges.some((e) => e.source === node.id && e.port === port)).map((port) => ({ node, port })))
  const fits = open.filter(({ node, port }) => goalOf(g, node, port) === end.props.outcome && !waitingStep(g, node, port) && safe(g, node, port, end.id))
  return fits.find((x) => reached.has(x.node.id)) ?? fits[0] ?? null
}

// The edges that take an answer to the wrong end, when each of them can only be meant for the other one.
export function wrongEdges(graph: CanvasGraph, step: string, port: string): CanvasEdge[] {
  const wanted: Outcome = port === 'duyet' ? 'approved' : 'rejected'
  const g = sortCanonical(graph)
  const byId = new Map(g.nodes.map((n) => [n.id, n]))
  const first = g.edges.filter((e) => e.source === step && e.port === port)
  const seen = new Set<string>()
  const wrong: CanvasEdge[] = []
  for (const queue = [...first]; queue.length;) {
    const e = queue.shift()!
    const to = byId.get(e.target)
    if (!to) continue
    if (to.kind === 'end') { if (to.props.outcome !== wanted) wrong.push(e) }
    else if (!seen.has(to.id)) { seen.add(to.id); queue.push(...g.edges.filter((x) => x.source === to.id)) }
  }
  const sure = wrong.every((e) => { const from = byId.get(e.source)!; return goalOf(g, from, e.port) === wanted && !(wanted === 'approved' && from.kind === 'branch') })
  return sure ? wrong : []
}
export const endFor = (graph: CanvasGraph, used: Set<string>, outcome: Outcome, near: CanvasNode, make: Make): Join => endWith(sortCanonical(graph), used, outcome, near, make)

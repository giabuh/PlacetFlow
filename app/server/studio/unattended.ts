// SPDX-License-Identifier: Apache-2.0
// Where a case goes on without a person deciding: past an approval, round it, or to a refusal. Every way out of every step
// is followed, so what cannot be ruled out is named. Pure, like effects.ts, which puts the answer in front of a person.
import type { CanvasCondition, CanvasDecision, CanvasEdge, CanvasGraph, CanvasNode } from '../canvas/types.ts'
import { EDITED, openWays } from '../workflow/approved-way.ts'

type Approval = Extract<CanvasNode, { kind: 'approval' | 'approvalTask' }>
type Ends = Extract<CanvasNode, { kind: 'end' }>
const isApproval = (n: CanvasNode): n is Approval => n.kind === 'approval' || n.kind === 'approvalTask'
const HANDLED = ['approval', 'approvalTask', 'staff', 'revise']

export type Way = { port: string; when?: CanvasCondition[] } // when: absent for the way of every other case
export type Unattended =
  | { what: 'timer'; node: CanvasNode; duration: string; target?: CanvasNode; skips?: Ends; refuses?: Ends }
  | { what: 'round'; node: CanvasNode; ways: Way[] } // to an approved end that nobody approved
  | { what: 'refused'; node: CanvasNode; ways: Way[] }
  | { what: 'answer'; node: Approval; answers: CanvasDecision[] } // not an approval, and still approved

export function unattended(graph: CanvasGraph): Unattended[] {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]))
  const edges = new Map<string, CanvasEdge[]>(graph.nodes.map((n) => [n.id, []]))
  for (const e of graph.edges) if (nodes.has(e.target)) edges.get(e.source)?.push(e)
  const from = (id: string, port: string) => edges.get(id)!.filter((e) => e.port === port)

  // A case at a step. decision: what the last approval answered, absent when nothing is known.
  type At = { n: CanvasNode; decision?: string }
  const states = () => {
    const seen = new Map<string, At>()
    return { seen, add: (e: CanvasEdge, decision?: string) => { const n = nodes.get(e.target)!; seen.set(JSON.stringify([n.id, decision]), { n, decision }) } }
  }
  // Every way out of a step that is no approval, with what is known behind it.
  const ways = ({ n, decision }: At): CanvasEdge[] => {
    const open = n.kind === 'branch' && decision !== undefined ? openWays(n.props.rows, decision) : undefined
    return edges.get(n.id)!.filter((e) => !open || open.has(e.port))
  }
  const after = ({ n, decision }: At) => (n.kind === 'revise' ? EDITED : decision)

  // The first end of this outcome a case can come to when nobody approves on the way. timers: also by a step whose time runs out.
  function end(starts: CanvasEdge[], { outcome, decision, timers, through = () => true }: { outcome: Ends['props']['outcome']; decision?: string; timers?: true; through?: (at: At) => boolean }): Ends | undefined {
    const { seen, add } = states()
    for (const e of starts) add(e, decision)
    for (const at of seen.values()) {
      const { n } = at
      if (n.kind === 'end') { if (n.props.outcome === outcome) return n; continue }
      if (!through(at)) continue
      if (isApproval(n)) { if (timers) for (const e of from(n.id, 'timer')) add(e) }
      else for (const e of ways(at)) if (timers || e.port !== 'timer') add(e, after(at))
    }
  }

  // A step that sends cases different ways by itself.
  const ports = (n: CanvasNode): Way[] => (n.kind === 'branch' ? [...n.props.rows.map((r) => ({ port: r.id, when: r.when })), { port: 'otherwise' }]
    : n.kind === 'plugin' || n.kind === 'issue' ? [...new Set(edges.get(n.id)!.map((e) => e.port))].filter((p) => p !== 'timer').map((port) => ({ port })) : []).filter((w) => from(n.id, w.port).length)
  const decides = new Map(graph.nodes.map((n) => [n.id, ports(n)]).filter((x): x is [string, Way[]] => x[1].length > 1))
  // Not where it only carries out what a person answered.
  const reads = (n: CanvasNode) => n.kind === 'branch' && n.props.rows.some((r) => r.when.some((c) => c.var === 'decision'))
  const chooses = ({ n, decision }: At) => decides.has(n.id) && !(decision && reads(n))

  // Where a case can be while nobody approved it: from the start, and from every other answer. What goes round the approval is
  // named at the last step that had a choice, so nothing behind that way is looked at again.
  const unapproved = new Set<string>(), round = new Map<string, Way[]>()
  if (graph.nodes.some(isApproval)) {
    const { seen, add } = states()
    for (const n of graph.nodes) {
      if (n.kind === 'start') for (const e of edges.get(n.id)!) add(e)
      if (isApproval(n)) for (const d of n.props.decisions) if (d !== 'duyet') for (const e of from(n.id, n.kind === 'approval' ? d : 'out')) add(e, d)
    }
    for (const at of seen.values()) {
      const { n, decision } = at
      if (isApproval(n)) continue
      unapproved.add(n.id)
      const open = ways(at)
      const past = chooses(at) ? decides.get(n.id)!.filter(({ port }) => end(open.filter((e) => e.port === port), { outcome: 'approved', decision, through: (x) => !chooses(x) })) : []
      if (past.length) round.set(n.id, decides.get(n.id)!.filter((w) => past.includes(w) || round.get(n.id)?.includes(w)))
      for (const e of open) if (!past.some((w) => w.port === e.port)) add(e, after(at))
    }
  }
  const elsewhere = ({ n }: At) => !round.has(n.id)
  // Behind an approval, whatever it answered.
  const behind = new Set(graph.nodes.filter(isApproval).flatMap((n) => edges.get(n.id)!.filter((e) => e.port !== 'timer').map((e) => e.target)))
  for (const id of behind) for (const e of edges.get(id)!) behind.add(e.target)
  const alone = (at: At) => !decides.has(at.n.id) && !HANDLED.includes(at.n.kind)

  const out: Unattended[] = []
  for (const n of graph.nodes) {
    if (n.timer) {
      const starts = from(n.id, 'timer'), target = starts.length ? nodes.get(starts[0].target)! : undefined
      const skips = isApproval(n) ? end(starts, { outcome: 'approved', timers: true })
        : unapproved.has(n.id) ? end(starts, { outcome: 'approved', timers: true, through: elsewhere }) : undefined
      const refuses = target?.kind === 'end' ? undefined : end(starts, { outcome: 'rejected', through: alone })
      out.push({ what: 'timer', node: n, duration: n.timer.duration, ...(target && { target }), ...(skips && { skips }), ...(refuses && { refuses }) })
    }
    if (isApproval(n)) {
      const answers = n.props.decisions.filter((d) => d !== 'duyet' && end(from(n.id, n.kind === 'approval' ? d : 'out'), { outcome: 'approved', decision: d, through: elsewhere }))
      if (answers.length) out.push({ what: 'answer', node: n, answers })
    }
    const all = decides.get(n.id)
    if (!all) continue
    if (round.has(n.id)) out.push({ what: 'round', node: n, ways: round.get(n.id)! })
    // A way that is closed once the approval said yes is the person's own refusal.
    const told = ({ port }: Way) => n.kind === 'branch' && behind.has(n.id) && !openWays(n.props.rows, 'duyet').has(port)
    const refused = all.filter((w) => !told(w) && end(from(n.id, w.port), { outcome: 'rejected', through: alone }))
    if (refused.length) out.push({ what: 'refused', node: n, ways: refused })
  }
  return out
}

// SPDX-License-Identifier: Apache-2.0
// Plans the steps of a request from the flow graph of its BPMN and its approval trail (pure: no I/O).
// The graph is walked without entering the requester's supplement task and without going past the issuing task,
// so the loops back (supplement, failed issuing) neither repeat steps already done nor make the walk run forever.
import { NS, byTag, formRights, isReview } from './bpmn.ts'
import type { ApprovalTrailRow, FlowGraph, FlowGraphJson, FlowNode, PlannedStep, ProcessOutcome, StepProgress, StepState } from './types.ts'

const FLOW_NODE = /(?:Event|Task|Gateway)$|^(?:task|subProcess|callActivity|transaction)$/
const TRAIL_FIELDS = ['by', 'byName', 'at', 'decision', 'comment'] as const

export const REJECTED_END_ID = 'end-rejected'
export const APPROVED_END_ID = 'end-approved'
const APPROVED_END = /^end-approved(-[a-z0-9]+)?$/
const REJECTED_END = /^end-rejected(-[a-z0-9]+)?$/
// How a finished request ended, by its end event: a process may have several of each (end-approved-2, ...). Any other end, or
// none (expired, removed while it ran), is cancelled: nobody decided it. A case its sender took back (requests/withdraw.ts) has no end
// event either, and the engine keeps the reason. The only place that reads these ids and that reason; everything else asks this.
export const WITHDRAWN = 'rut-lai'
export const outcomeOf = (endId: string | null | undefined, deleteReason?: string | null): ProcessOutcome =>
  (APPROVED_END.test(endId ?? '') ? 'approved' : REJECTED_END.test(endId ?? '') ? 'rejected' : deleteReason === WITHDRAWN ? 'withdrawn' : 'cancelled')
// What a figure of finished cases counts, on every page: a case that came to a result. One that was taken back or cancelled did not.
export const cameToResult = (endId: string | null | undefined, deleteReason?: string | null): boolean => ['approved', 'rejected'].includes(outcomeOf(endId, deleteReason))
const END_WORD: Record<ProcessOutcome, string> = { approved: 'Đã duyệt', rejected: 'Từ chối', cancelled: 'Đã hủy', withdrawn: 'Đã rút lại' }
export const parseTrail = (value: unknown): ApprovalTrailRow[] => { try { const t = JSON.parse(value as string || '[]'); return Array.isArray(t) ? t as ApprovalTrailRow[] : [] } catch { return [] } }
// Whether a review step decided on the case. A request for more information is not a decision.
export const reviewed = (vars: Record<string, unknown>): boolean => parseTrail(vars.approvalTrail).some((r) => r.decision && !['bo-sung', 'tra-lai'].includes(r.decision))
// The one word for how a case ended, on every screen. A case nobody had to approve is finished, not approved.
export const endWord = (endId: string | null | undefined, vars: Record<string, unknown>, deleteReason?: string | null): string =>
  outcomeOf(endId) === 'approved' && !reviewed(vars) ? 'Hoàn thành' : END_WORD[outcomeOf(endId, deleteReason)]
// For whoever uploads a process: an end of theirs that nothing can read as a decision. It still runs.
export const endWarnings = ({ nodes }: Pick<FlowGraph, 'nodes'>): string[] => [...nodes.values()].filter((n) => n.kind === 'endEvent' && outcomeOf(n.id) === 'cancelled')
  .map((n) => `Hồ sơ dừng ở “${n.name || n.id}” sẽ ghi “${END_WORD.cancelled}”, vì điểm kết thúc này không cho biết đã duyệt hay từ chối. Muốn ghi khác, đổi mã của nó thành ${APPROVED_END_ID} hoặc ${REJECTED_END_ID}.`)

// Direct BPMN children only: the elements of a nested sub-process are not part of this process's own flow.
const children = (node: Document | Element): Element[] => byTag(node, NS.bpmn, '*').filter((c) => c.parentNode === node)

// Label of a branch with no name: the form's own decisions and the issued check.
const DECISIONS: Record<string, string> = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Bổ sung' }
function branchLabel(cond: string): string {
  const d = /^\$\{\s*decision\s*==\s*'(duyet|tu-choi|bo-sung)'\s*\}$/.exec(cond.trim())
  if (d) return DECISIONS[d[1]]
  return /^\$\{\s*issued\s*==\s*true\s*\}$/.test(cond.trim()) ? 'Đã cấp' : ''
}

export function flowGraph(doc: Document | Element): FlowGraph {
  const nodes = new Map<string, FlowNode>()
  const next = new Map<string, string[]>()
  const process = byTag(doc, NS.bpmn, 'process')[0]
  let start: string | null = null
  const flows: Array<[string | null, string | null]> = []
  const labels = new Map<string, string>()
  for (const el of process ? children(process) : []) {
    const kind = el.localName
    if (kind === 'sequenceFlow') {
      const [from, to] = [el.getAttribute('sourceRef'), el.getAttribute('targetRef')]
      flows.push([from, to])
      const label = el.getAttribute('name') || branchLabel(byTag(el, NS.bpmn, 'conditionExpression')[0]?.textContent ?? '')
      if (label && !labels.has(`${from}>${to}`)) labels.set(`${from}>${to}`, label)
      continue
    }
    const id = el.getAttribute('id')
    if (!id || !FLOW_NODE.test(kind)) continue
    const review = kind === 'userTask' && isReview(formRights(el))
    const supplement = kind === 'userTask' && el.getAttributeNS(NS.flowable, 'assignee') === '${initiator}'
    nodes.set(id, {
      id,
      kind,
      name: el.getAttribute('name') ?? '',
      review,
      supplement,
      // A person fills in values and decides nothing (spec §7 #3): shown to the requester like a review step.
      staff: kind === 'userTask' && !review && !supplement,
      issue: kind === 'serviceTask' && el.getAttributeNS(NS.flowable, 'topic') === 'issue-document',
      ...(kind === 'boundaryEvent' && { attachedTo: el.getAttribute('attachedToRef') ?? '', duration: byTag(el, NS.bpmn, 'timeDuration')[0]?.textContent!.trim() }),
    })
    next.set(id, [])
    // Flowable starts a process at its none start event: the one without an *EventDefinition child.
    if (kind === 'startEvent' && start === null && !children(el).some((c) => c.localName.endsWith('EventDefinition'))) start = id
    if (kind === 'boundaryEvent' && el.getAttribute('attachedToRef')) flows.push([el.getAttribute('attachedToRef'), id])
  }
  for (const [from, to] of flows) {
    if (nodes.has(from!) && nodes.has(to!) && !next.get(from!)!.includes(to!)) next.get(from!)!.push(to!)
  }
  return { start, nodes, next, labels }
}

// flowGraph holds Maps, which JSON encodes as {}. This is the shape the designer and the tracking page draw from.
export function graphJson({ start, nodes, next, labels }: FlowGraph): FlowGraphJson {
  return {
    start,
    nodes: [...nodes.values()].map(({ id, kind, name, review, supplement, staff, issue, attachedTo, duration }) => ({
      id, kind, name, review, supplement, issue, ...(staff && { staff }), ...(kind === 'boundaryEvent' && { attachedTo, ...(duration && { duration }) }),
    })),
    edges: [...next].flatMap(([from, targets]) => targets.map((to) => {
      const label = labels?.get(`${from}>${to}`)
      return { from, to, ...(label && { label }) }
    })),
  }
}

// What a requester sees of a graphJson: the start, the people, the paper, the ends and the supplement step, with edges
// contracted through everything else, so automated steps stay out of the picture (spec §9.4).
// A contracted edge takes the first label met on its path; two paths with different labels leave it unlabelled.
export function requesterGraph({ start, nodes, edges }: FlowGraphJson): FlowGraphJson {
  const kept = new Set(nodes.filter((n) => n.review || n.staff || n.issue || n.supplement || n.kind === 'startEvent' || n.kind === 'endEvent').map((n) => n.id))
  const after = new Map<string, FlowGraphJson['edges']>()
  for (const e of edges) after.set(e.from, [...(after.get(e.from) ?? []), e])
  const out = new Map<string, { from: string; to: string; label: string; clash?: boolean }>()
  for (const from of kept) {
    const seen = new Set<string>()
    const stack = (after.get(from) ?? []).map((e) => ({ to: e.to, label: e.label ?? '' })).reverse() // popped in edge order
    while (stack.length) {
      const { to: id, label } = stack.pop()!
      if (seen.has(`${id}|${label}`)) continue
      seen.add(`${id}|${label}`)
      if (!kept.has(id)) stack.push(...(after.get(id) ?? []).map((e) => ({ to: e.to, label: label || e.label || '' })).reverse())
      else if (id !== from) {
        const key = `${from}>${id}`
        const prev = out.get(key)
        if (!prev) out.set(key, { from, to: id, label })
        else if (prev.label && label && prev.label !== label) Object.assign(prev, { label: '', clash: true })
        else if (!prev.clash) prev.label ||= label
      }
    }
  }
  const contracted = [...out.values()].map(({ label, clash, ...e }) => (label ? { ...e, label } : e))
  return { start, nodes: nodes.filter((n) => kept.has(n.id)), edges: contracted }
}

// A planned step; the issuing and supplement steps say so, since the requester gets no flow graph to look it up in.
const stepOf = (n: FlowNode, state: StepState): PlannedStep => ({ id: n.id, name: n.name, state, ...(n.issue && { issue: true }), ...(n.supplement && { supplement: true }) })

export function planSteps(graph: Pick<FlowGraph, 'start' | 'nodes' | 'next'>, { trail = [], current = null, ended = false, approved = false }: {
  trail?: readonly ApprovalTrailRow[]
  current?: string | null
  ended?: boolean
  approved?: boolean
} = {}): PlannedStep[] {
  const { nodes, next, start } = graph
  const firstReview = new Map<string, string>()
  for (const n of nodes.values()) if (n.review && !firstReview.has(n.name)) firstReview.set(n.name, n.id)
  const done = trail.map((row, i) => {
    const step: PlannedStep = { id: firstReview.get(row.step) ?? `trail-${i}`, name: row.step, state: 'done' }
    for (const f of TRAIL_FIELDS) if (row[f] !== undefined) step[f] = row[f]
    return step
  })
  const issue = [...nodes.values()].find((n) => n.issue)
  if (ended) return approved && issue ? [...done, stepOf(issue, 'done')] : done

  const cur = current !== null && nodes.has(current) ? nodes.get(current)! : null
  const last = done.at(-1)
  const from = cur?.id ?? (last && nodes.has(last.id) ? last.id : null) ?? start
  const steps = [...done]
  if (cur) steps.push(stepOf(cur, 'current'))
  // A question with no open step has been answered: whoever asked reads it again.
  else if (last?.decision === 'bo-sung' && nodes.get(last.id)?.review) steps.push(stepOf(nodes.get(last.id)!, 'next'))
  if (from === null) return steps

  // Breadth first from `from`: never into a supplement task, never past the issuing task, never through an end event.
  const reach = (skip: string | null = null): FlowNode[] => {
    const seen = new Set<string | null>([from, skip])
    const order: FlowNode[] = []
    const queue = [...next.get(from)!]
    while (queue.length) {
      const id = queue.shift()!
      if (seen.has(id)) continue
      seen.add(id)
      const n = nodes.get(id)!
      if (n.supplement) continue
      order.push(n)
      if (!n.issue && n.kind !== 'endEvent') queue.push(...next.get(id)!)
    }
    return order
  }
  const ahead = reach()
  const targets = new Set(issue ? [issue.id] : [...nodes.values()].filter((n) => n.kind === 'endEvent' && outcomeOf(n.id) === 'approved').map((n) => n.id))
  // A step is certain (next) when no target can be reached without it; with no known target nothing is certain.
  const certain = ahead.some((n) => targets.has(n.id))
  // Issuing goes last whatever the walk met first: an escalating step's gateway goes straight to it, ahead of the steps after.
  for (const n of [...ahead.filter((m) => !m.issue), ...ahead.filter((m) => m.issue)]) {
    if (!n.review && !n.staff && !n.issue) continue
    const must = n.issue ? certain : certain && !reach(n.id).some((m) => targets.has(m.id))
    steps.push(stepOf(n, must ? 'next' : 'maybe'))
  }
  return steps
}

// What the sender answered, each beside the question it answers. sender: the reader is the one who answered.
export function answerSteps({ nodes }: Pick<FlowGraph, 'nodes'>, answers: readonly { at: string }[], sender: boolean): PlannedStep[] {
  const node = [...nodes.values()].find((n) => n.supplement)
  return node ? answers.map(({ at }) => ({ ...stepOf(node, 'done'), at, ...(sender && { byName: 'Bạn' }) })) : []
}
export function withAnswers(steps: readonly PlannedStep[], answers: readonly PlannedStep[]): PlannedStep[] {
  const all = [...steps]
  for (const a of answers) all.splice(all.findLastIndex((s) => s.state === 'done' && !s.issue && Date.parse(s.at ?? '') <= Date.parse(a.at!)) + 1, 0, a)
  return all
}

// The reviews a case went past on its way to the open step, or to the last one that decided: they stand before it, and nobody was asked.
export function passedOver(graph: Pick<FlowGraph, 'start' | 'nodes' | 'next'>, steps: readonly PlannedStep[]): string[] {
  const at = steps.find((s) => s.state === 'current')?.id ?? steps.findLast((s) => s.state === 'done' && !s.issue)?.id
  if (!graph.start || !at || !graph.nodes.get(at)?.review) return []
  // Everything after `from`, short of the open step, a return to the sender and the paper.
  const after = (from: string): Set<string> => {
    const seen = new Set([from])
    for (const id of seen) if (id === from || (id !== at && !graph.nodes.get(id)?.supplement && !graph.nodes.get(id)?.issue)) for (const to of graph.next.get(id) ?? []) seen.add(to)
    return seen
  }
  const known = new Set(steps.map((s) => s.name))
  return [...new Set([...after(graph.start)].filter((id) => { const n = graph.nodes.get(id); return n?.review && !known.has(n.name) && after(id).has(at) }).map((id) => graph.nodes.get(id)!.name))]
}

// "bước at/of": the requester's supplement task is never a counted step, and a step sent back counts as finished
// only once it is done for good (not current or next again). Without the graph nothing is excluded by node kind.
export function progressOf(steps: readonly PlannedStep[], graph: FlowGraph | null = null): StepProgress | null {
  if (!steps.some((s) => s.state === 'current')) return null
  const node = (id: string) => graph?.nodes.get(id)
  const ids = (state: StepState) => new Set(steps.filter((s) => s.state === state && !node(s.id)?.supplement && !node(s.id)?.staff).map((s) => s.id))
  const done = ids('done')
  const ahead = new Set([...ids('current'), ...ids('next')])
  const finished = [...done].filter((id) => !ahead.has(id) && !node(id)?.issue)
  const of = new Set([...[...done].filter((id) => !node(id)?.issue), ...ahead]).size
  return { at: Math.min(finished.length + 1, of), of }
}

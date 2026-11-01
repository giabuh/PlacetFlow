// SPDX-License-Identifier: Apache-2.0
// Plans the steps of a request from the flow graph of its BPMN and its approval trail (pure: no I/O).
// The graph is walked without entering the requester's supplement task and without going past the issuing task,
// so the loops back (supplement, failed issuing) neither repeat steps already done nor make the walk run forever.
import { NS, byTag } from './definition.js'

const FLOW_NODE = /(?:Event|Task|Gateway)$|^(?:task|subProcess|callActivity|transaction)$/
const TRAIL_FIELDS = ['by', 'byName', 'at', 'decision', 'comment']

// Direct BPMN children only: the elements of a nested sub-process are not part of this process's own flow.
const children = (node) => byTag(node, NS.bpmn, '*').filter((c) => c.parentNode === node)

export function flowGraph(doc) {
  const nodes = new Map()
  const next = new Map()
  const process = byTag(doc, NS.bpmn, 'process')[0]
  let start = null
  const flows = []
  for (const el of process ? children(process) : []) {
    const kind = el.localName
    if (kind === 'sequenceFlow') {
      flows.push([el.getAttribute('sourceRef'), el.getAttribute('targetRef')])
      continue
    }
    const id = el.getAttribute('id')
    if (!id || !FLOW_NODE.test(kind)) continue
    nodes.set(id, {
      id,
      kind,
      name: el.getAttribute('name') ?? '',
      review: kind === 'userTask' && byTag(el, NS.flowable, 'formProperty').some((p) => p.getAttribute('id') === 'decision'),
      supplement: kind === 'userTask' && el.getAttributeNS(NS.flowable, 'assignee') === '${initiator}',
      issue: kind === 'serviceTask' && el.getAttributeNS(NS.flowable, 'topic') === 'issue-document',
    })
    next.set(id, [])
    // Flowable starts a process at its none start event: the one without an *EventDefinition child.
    if (kind === 'startEvent' && start === null && !children(el).some((c) => c.localName.endsWith('EventDefinition'))) start = id
    if (kind === 'boundaryEvent' && el.getAttribute('attachedToRef')) flows.push([el.getAttribute('attachedToRef'), id])
  }
  for (const [from, to] of flows) {
    if (nodes.has(from) && nodes.has(to) && !next.get(from).includes(to)) next.get(from).push(to)
  }
  return { start, nodes, next }
}

// flowGraph holds Maps, which JSON encodes as {}. This is the shape the designer and the tracking page draw from.
// Edges carry no condition text: conditions are for the form, not for a picture a requester can open.
export function graphJson({ start, nodes, next }) {
  return {
    start,
    nodes: [...nodes.values()].map(({ id, kind, name, review, supplement, issue }) => ({ id, kind, name, review, supplement, issue })),
    edges: [...next].flatMap(([from, targets]) => targets.map((to) => ({ from, to }))),
  }
}

// What a requester sees of a graphJson: the start, the people, the paper and the ends, with edges contracted through
// everything else, so automated steps stay out of the picture (spec §9.4).
export function requesterGraph({ start, nodes, edges }) {
  const kept = new Set(nodes.filter((n) => n.review || n.issue || n.kind === 'startEvent' || n.kind === 'endEvent').map((n) => n.id))
  const after = new Map()
  for (const { from, to } of edges) after.set(from, [...(after.get(from) ?? []), to])
  const contracted = []
  for (const from of kept) {
    const seen = new Set()
    const stack = [...(after.get(from) ?? [])]
    while (stack.length) {
      const id = stack.pop()
      if (seen.has(id)) continue
      seen.add(id)
      if (!kept.has(id)) stack.push(...(after.get(id) ?? []))
      else if (id !== from) contracted.push({ from, to: id })
    }
  }
  return { start, nodes: nodes.filter((n) => kept.has(n.id)), edges: contracted }
}

export function planSteps(graph, { trail = [], current = null, ended = false, approved = false } = {}) {
  const { nodes, next, start } = graph
  const firstReview = new Map()
  for (const n of nodes.values()) if (n.review && !firstReview.has(n.name)) firstReview.set(n.name, n.id)
  const done = trail.map((row, i) => {
    const step = { id: firstReview.get(row.step) ?? `trail-${i}`, name: row.step, state: 'done' }
    for (const f of TRAIL_FIELDS) if (row[f] !== undefined) step[f] = row[f]
    return step
  })
  const issue = [...nodes.values()].find((n) => n.issue)
  if (ended) return approved && issue ? [...done, { id: issue.id, name: issue.name, state: 'done' }] : done

  const cur = current !== null && nodes.has(current) ? nodes.get(current) : null
  const last = done.at(-1)
  const from = cur?.id ?? (last && nodes.has(last.id) ? last.id : null) ?? start
  const steps = [...done]
  if (cur) steps.push({ id: cur.id, name: cur.name, state: 'current' })
  if (from === null) return steps

  // Breadth first from `from`: never into a supplement task, never past the issuing task, never through an end event.
  const reach = (skip = null) => {
    const seen = new Set([from, skip])
    const order = []
    const queue = [...next.get(from)]
    while (queue.length) {
      const id = queue.shift()
      if (seen.has(id)) continue
      seen.add(id)
      const n = nodes.get(id)
      if (n.supplement) continue
      order.push(n)
      if (!n.issue && n.kind !== 'endEvent') queue.push(...next.get(id))
    }
    return order
  }
  const ahead = reach()
  const target = issue?.id ?? (nodes.get('end-approved')?.kind === 'endEvent' ? 'end-approved' : null)
  // A step is certain (next) when the target cannot be reached without it; with no known target nothing is certain.
  const certain = target !== null && ahead.some((n) => n.id === target)
  // Issuing goes last whatever the walk met first: an escalating step's gateway goes straight to it, ahead of the steps after.
  for (const n of [...ahead.filter((m) => !m.issue), ...ahead.filter((m) => m.issue)]) {
    if (!n.review && !n.issue) continue
    const must = n.issue ? certain : certain && !reach(n.id).some((m) => m.id === target)
    steps.push({ id: n.id, name: n.name, state: must ? 'next' : 'maybe' })
  }
  return steps
}

// "bước at/of": the requester's supplement task is never a counted step, and a step sent back counts as finished
// only once it is done for good (not current or next again). Without the graph nothing is excluded by node kind.
export function progressOf(steps, graph = null) {
  if (!steps.some((s) => s.state === 'current')) return null
  const node = (id) => graph?.nodes.get(id)
  const ids = (state) => new Set(steps.filter((s) => s.state === state && !node(s.id)?.supplement).map((s) => s.id))
  const done = ids('done')
  const ahead = new Set([...ids('current'), ...ids('next')])
  const finished = [...done].filter((id) => !ahead.has(id) && !node(id)?.issue)
  const of = new Set([...[...done].filter((id) => !node(id)?.issue), ...ahead]).size
  return { at: Math.min(finished.length + 1, of), of }
}

// SPDX-License-Identifier: Apache-2.0
// A process read as a list of steps. A step with one way on is followed by the next card; the steps only one answer or case leads to
// stand inside that way; where ways meet again the list goes on below. Every block and every edge of the graph is in the list
// (step-list.test.ts puts the graph together again from it), so whatever is drawn can be read here.
import { portsOf } from './contract.ts'
import type { CanvasEdge, CanvasGraph, CanvasNode } from './types.ts'

// next: the card below. inside: the first card of `steps`. step: another card, named by its number. open: nothing chosen yet.
export type StepWay = { port: string; to: 'next' | 'inside' | 'step' | 'end' | 'open'; target: string | null; steps: StepItem[] }
export type StepItem = { id: string; ways: StepWay[] }
// loose: rows of steps nothing from the start leads to. ends: every end, in the order of the graph.
export type StepList = { steps: StepItem[]; loose: StepItem[][]; ends: string[] }

// The way that goes on when all is well: the next card follows it, and a new step carries on through it.
export function mainPort(node: CanvasNode): string | undefined {
  if (node.kind === 'approval') return 'duyet'
  if (node.kind === 'issue') return 'issued'
  if (node.kind === 'branch') return node.props.otherwise ? 'otherwise' : undefined
  if (node.kind === 'plugin') return node.parts.ports?.[0]
  return node.kind === 'end' ? undefined : 'out'
}

export function stepList(graph: CanvasGraph): StepList {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  // Out edges in port order; an edge of a port the block no longer has comes last, never left out.
  const out = new Map<string, CanvasEdge[]>(graph.nodes.map((n) => [n.id, []]))
  for (const e of graph.edges) if (byId.has(e.target)) out.get(e.source)?.push(e)
  for (const n of graph.nodes) {
    const ports = portsOf(n)
    const rank = (e: CanvasEdge): number => { const i = ports.indexOf(e.port); return i < 0 ? ports.length : i }
    out.get(n.id)!.sort((a, b) => rank(a) - rank(b))
  }
  const isStep = (id: string): boolean => byId.get(id)!.kind !== 'end'
  const placed = new Set<string>()

  // The steps from `root`, as one row.
  function rowFrom(root: string): StepItem[] {
    // Each step after every step that leads to it, ways back aside.
    const order: string[] = []
    const seen = new Set([root])
    const stack = [{ id: root, next: [...out.get(root)!].reverse() }]
    while (stack.length) {
      const top = stack.at(-1)!
      const e = top.next.shift()
      if (!e) { order.unshift(stack.pop()!.id); continue }
      if (isStep(e.target) && !seen.has(e.target) && !placed.has(e.target)) { seen.add(e.target); stack.push({ id: e.target, next: [...out.get(e.target)!].reverse() }) }
    }
    order.forEach((id) => placed.add(id))
    const at = new Map(order.map((id, i) => [id, i]))
    const into = new Map<string, CanvasEdge[]>(order.map((id) => [id, []]))
    for (const id of order) for (const e of out.get(id)!) if (at.has(e.target)) into.get(e.target)!.push(e)

    // The step every way to a step passes last (its immediate dominator): a step belongs to the part of the list that step opens.
    const over = new Map([[root, root]])
    const common = (a: string, b: string): string => {
      while (a !== b) { while (at.get(a)! > at.get(b)!) a = over.get(a)!; while (at.get(b)! > at.get(a)!) b = over.get(b)! }
      return a
    }
    for (let changed = true; changed;) {
      changed = false
      for (const id of order.slice(1)) {
        const found = into.get(id)!.map((e) => e.source).filter((s) => over.has(s)).reduce(common)
        if (over.get(id) !== found) { over.set(id, found); changed = true }
      }
    }
    const under = new Map<string, string[]>(order.map((id) => [id, []]))
    for (const id of order.slice(1)) under.get(over.get(id)!)!.push(id)
    const within = (id: string, top: string): boolean => { while (id !== top && id !== root) id = over.get(id)!; return id === top }

    function row(id: string): StepItem[] {
      const node = byId.get(id)!
      const edges = out.get(id)!
      // A step only one way leads to is that way's own; the others are where ways meet.
      const own = new Map<CanvasEdge, string>()
      const meets: string[] = []
      for (const t of under.get(id)!) {
        const first = into.get(t)!.filter((e) => !within(e.source, t))
        if (first.length === 1 && first[0]!.source === id) own.set(first[0]!, t)
        else meets.push(t)
      }
      const main = edges.find((e) => own.has(e) && e.port === mainPort(node))
      const cases = node.kind === 'branch' || node.kind === 'plugin'
      const flat = main && !(cases && meets.length) ? main : null
      const ways = edges.map((e): StepWay => ({ port: e.port, target: e.target, to: isStep(e.target) ? 'step' : 'end', steps: own.has(e) && e !== flat ? row(own.get(e)!) : [] }))
      for (const port of portsOf(node)) if (!edges.some((e) => e.port === port)) ways.push({ port, to: 'open', target: null, steps: [] })
      const ports = portsOf(node)
      const rank = (w: StepWay): number => { const i = ports.indexOf(w.port); return i < 0 ? ports.length : i }
      ways.sort((a, b) => rank(a) - rank(b))
      return [{ id, ways }, ...(flat ? row(own.get(flat)!) : []), ...meets.flatMap(row)]
    }
    return row(root)
  }

  // What comes after a row is what comes after the step it stands in.
  function follow(row: StepItem[], after: string | null): void {
    row.forEach((item, i) => {
      const next = row[i + 1]?.id ?? after
      for (const w of item.ways) {
        if (w.steps.length) { w.to = 'inside'; follow(w.steps, next) }
        else if (w.to === 'step' && w.target === next) w.to = 'next'
      }
    })
  }

  const start = graph.nodes.find((n) => n.kind === 'start')
  const steps = start ? rowFrom(start.id) : []
  follow(steps, null)
  const reached = new Set(graph.edges.map((e) => e.target))
  const rest = graph.nodes.filter((n) => n.kind !== 'end')
  const loose: StepItem[][] = []
  for (const n of [...rest.filter((x) => !reached.has(x.id)), ...rest]) {
    if (placed.has(n.id)) continue
    const row = rowFrom(n.id)
    follow(row, null)
    loose.push(row)
  }
  return { steps, loose, ends: graph.nodes.filter((n) => n.kind === 'end').map((n) => n.id) }
}

// The ways out of a step that splits the cases, taken together: where all that goes on comes to, past the steps inside the cases. A new
// step there is for every case. all: no case ends or turns off before it.
export function joinOf(graph: CanvasGraph, item: StepItem): { ways: { source: string; port: string }[]; all: boolean } | null {
  const steps = flatSteps([item]), inside = new Set(steps.map((s) => s.id)), at = new Map<string, { source: string; port: string }[]>()
  const refused = new Set(graph.nodes.filter((n) => n.kind === 'end' && n.props.outcome !== 'approved').map((n) => n.id))
  for (const s of steps) for (const w of s.ways) {
    if (!w.target || inside.has(w.target) || refused.has(w.target) || !['next', 'end'].includes(w.to) || ['tu-choi', 'bo-sung', 'failed'].includes(w.port)) continue
    at.set(w.target, [...(at.get(w.target) ?? []), { source: s.id, port: w.port }])
  }
  const ways = [...at.values()].sort((a, b) => b.length - a.length)[0]
  if (!ways || ways.length < 2) return null
  const from = (w: StepWay): boolean => ways.some((x) => (x.source === item.id ? x.port === w.port : flatSteps(w.steps).some((s) => s.id === x.source)))
  return { ways, all: item.ways.every((w) => w.port === 'timer' || from(w)) }
}

// Every step in reading order, those inside a way after the step they belong to.
export const flatSteps = (row: StepItem[]): StepItem[] => row.flatMap((s) => [s, ...s.ways.flatMap((w) => flatSteps(w.steps))])
// The number a person sees on each card.
export const stepNumbers = ({ steps, loose }: StepList): Map<string, number> => new Map([...flatSteps(steps), ...loose.flatMap(flatSteps)].map((s, i) => [s.id, i + 1]))

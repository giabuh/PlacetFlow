// SPDX-License-Identifier: Apache-2.0
// Reads the workflow of an application from its deployed BPMN: the same AppFlow the Canvas derives from the graph, plus what
// access needs (managers, groups, read rules, personal fields). Throws when the declaration cannot be read (access fails closed).
import { orderSteps, type AppFlow, type FlowField, type FlowStep } from '../studio/app.ts'
import { workspaceOf, type Workspace } from '../studio/workspace.ts'
import { byTag, dataObjects, fieldKindsOf, NS, processMeta, toldGroupsOf } from '../workflow/bpmn.ts'
import { isPersonalMap } from '../workflow/cong-khai.ts'
import { parseMeanings } from '../workflow/meanings.ts'
import { flowGraph } from '../workflow/progress.ts'
import { RESERVED } from '../workflow/reserved.ts'
import { taskFieldsOf, type TaskFields } from '../workflow/task-fields.ts'
import type { FlowGraph, FormEnumValue } from '../workflow/types.ts'

// The form of every review step. They steer the workflow and are not data of the case.
const REVIEW_FIELDS = new Set(['decision', 'comment', 'exceptionNote'])

export type Definition = {
  flow: AppFlow
  graph: FlowGraph
  workspace: Workspace | undefined
  managers: string[]
  policy: TaskFields | undefined
  personal: Set<string>
  choices: Map<string, FormEnumValue[]>
  offered: Map<string, string> // candidate groups by step as the process writes them, a value of the case included (requests/holders.ts)
  groups: Map<string, string[]> // fixed candidate groups by step; a group taken from data is only known on an open task
  told: Map<string, string[]> // the groups that learn of each result, by the id of the end (D62)
  public: boolean // cases start with a ticket number (dich-vu), never through the create form
  internal: (id: string) => boolean // a variable the platform writes, whatever a form calls it
}

// Human steps in the order a case reaches them. The gateway behind an approval, issuing or plugin block and a timer are one
// block on the Canvas, so they take no turn of their own here.
function humanSteps({ start, nodes, next }: FlowGraph): Pick<FlowStep, 'id' | 'kind' | 'before'>[] {
  const into = new Map<string, number>()
  for (const targets of next.values()) for (const id of targets) into.set(id, (into.get(id) ?? 0) + 1)
  const inner = (from: string, id: string) => {
    const [a, b] = [nodes.get(from)!, nodes.get(id)!]
    return b.kind === 'boundaryEvent' || (b.kind === 'exclusiveGateway' && into.get(id) === 1 && (a.review || a.kind === 'serviceTask'))
  }
  const after = (id: string): string[] => {
    const targets = next.get(id) ?? []
    // The timer is the last port of a block.
    const timer = (x: string) => Number(nodes.get(x)!.kind === 'boundaryEvent')
    return [...targets].sort((a, b) => timer(a) - timer(b)).flatMap((t) => inner(id, t) ? after(t) : [t])
  }
  return orderSteps(start ?? undefined, after, (id) => {
    const n = nodes.get(id)!
    return n.kind !== 'userTask' ? undefined : n.review ? 'review' : n.supplement ? 'revise' : 'staff'
  })
}

export function readDefinition(doc: Document): Definition {
  const process = byTag(doc, NS.bpmn, 'process')[0]
  if (!process) throw new Error('process')
  const objects = dataObjects(doc)
  const kinds = fieldKindsOf(doc)
  const policy = taskFieldsOf(doc)
  const graph = flowGraph(doc)
  const personal: unknown = objects.caNhan === undefined ? {} : JSON.parse(objects.caNhan)
  if (!isPersonalMap(personal)) throw new Error('caNhan')
  const elements = new Map([...byTag(process, NS.bpmn, 'startEvent'), ...byTag(process, NS.bpmn, 'userTask')].map((e) => [e.getAttribute('id')!, e]))
  const choices = new Map<string, FormEnumValue[]>()
  const meanings = parseMeanings(objects.fieldMeanings), vendor = Object.keys(meanings).find((id) => meanings[id] === 'vendor')
  const fieldsOf = (id: string | null): FlowField[] => {
    const node = id === null ? undefined : elements.get(id)
    return (node ? byTag(node, NS.flowable, 'formProperty') : []).filter((p) => p.getAttribute('readable') !== 'false').map((p) => {
      const field = p.getAttribute('id')!
      const type = p.getAttribute('type') || 'string'
      const values = byTag(p, NS.flowable, 'value').map((v) => ({ id: v.getAttribute('id')!, name: v.getAttribute('name') || undefined }))
      if (type === 'enum' && !choices.has(field)) choices.set(field, values)
      return { id: field, name: p.getAttribute('name') || field, required: p.getAttribute('required') === 'true', ...(p.getAttribute('writable') === 'false' && { readOnly: true as const }),
        ...(vendor && id === graph.start && meanings[field] === 'vendorName' && { insteadOf: vendor }),
        type: type !== 'string' ? type : field === 'attachment' ? 'file' : Object.hasOwn(kinds, field) ? kinds[field] : type }
    })
  }
  const groups = new Map<string, string[]>(), offered = new Map<string, string>()
  const steps = humanSteps(graph).map(({ id, kind, before }): FlowStep => {
    const n = graph.nodes.get(id)!
    offered.set(id, elements.get(id)!.getAttributeNS(NS.flowable, 'candidateGroups') || '')
    groups.set(id, offered.get(id)!.split(',').map((g) => g.trim()).filter((g) => /^[a-z0-9-]+$/.test(g)))
    const fields = fieldsOf(id)
    return { id, name: n.name, kind,
      fields: n.review ? fields.filter((f) => !REVIEW_FIELDS.has(f.id)) : fields,
      reads: policy && Object.hasOwn(policy.rules, id) ? policy.rules[id].read : null, before }
  })
  const written = new Set(steps.map((s) => s.id + '_by'))
  return {
    graph,
    flow: { key: process.getAttribute('id') ?? '', name: process.getAttribute('name') ?? '',
      start: { name: graph.start === null ? '' : graph.nodes.get(graph.start)!.name, fields: fieldsOf(graph.start) }, steps },
    workspace: workspaceOf(objects), managers: processMeta(objects).managers, policy, personal: new Set(Object.keys(personal)), choices, offered, groups,
    told: new Map(Object.entries(toldGroupsOf(objects))),
    public: objects.congKhai !== undefined,
    internal: (id) => RESERVED.test(id) || REVIEW_FIELDS.has(id) || written.has(id) || Object.hasOwn(objects, id),
  }
}

export const flowFromDefinition = (doc: Document): AppFlow => readDefinition(doc).flow

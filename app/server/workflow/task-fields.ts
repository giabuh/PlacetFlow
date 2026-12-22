// SPDX-License-Identifier: Apache-2.0
import { NS, byTag, dataObjects } from './bpmn.ts'
import type { FormProperty } from './types.ts'

type StepFields = { read: string[]; write: string[] }
export type TaskFields = {
  rules: Record<string, StepFields>
  hidden: Map<string, string[]>
}

// Resolve from the deployed definition, never from process variables supplied by a client.
export function taskFieldsOf(doc: Document): TaskFields | undefined {
  const declarations = byTag(doc, NS.bpmn, 'dataObject').filter((node) => node.getAttribute('id') === 'taskFields')
  if (declarations.length > 1) throw new Error('taskFields')
  const raw = dataObjects(doc).taskFields
  const hidden = new Map<string, string[]>()
  const tasks = byTag(doc, NS.bpmn, 'userTask')
  for (const node of [...byTag(doc, NS.bpmn, 'startEvent'), ...tasks]) {
    const ids = byTag(node, NS.flowable, 'formProperty').filter((p) => p.getAttribute('readable') === 'false')
      .map((p) => p.getAttribute('id')!)
    if (ids.length) hidden.set(node.localName === 'startEvent' ? '' : node.getAttribute('id')!, ids)
  }
  if (raw === undefined && !hidden.size) return
  const rules: unknown = raw === undefined ? {} : JSON.parse(raw)
  const list = (v: unknown): v is string[] => Array.isArray(v) && v.every((id) => typeof id === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(id))
  if (!rules || typeof rules !== 'object' || Array.isArray(rules)) throw new Error('taskFields')
  for (const [step, rule] of Object.entries(rules)) {
    const task = tasks.find((t) => t.getAttribute('id') === step)
    if (!task || !rule || !list(rule.read) || !list(rule.write) || Object.keys(rule).length !== 2) throw new Error('taskFields')
    const fields = byTag(task, NS.flowable, 'formProperty').filter((p) => p.getAttribute('writable') !== 'false')
    if (rule.write.some((id: string) => hidden.get('')?.includes(id) || hidden.get(step)?.includes(id) || !fields.some((p) => p.getAttribute('id') === id))
      || fields.some((p) => (p.getAttribute('required') === 'true' || p.getAttribute('id') === 'decision') && !rule.write.includes(p.getAttribute('id')))) {
      throw new Error('taskFields')
    }
  }
  return { rules: rules as TaskFields['rules'], hidden }
}

// Every approval step writes these same three variables, so what they hold on arrival is an earlier step's decision. A step
// reads that only through `approvalTrail` in its read list ("Ý kiến các bước duyệt trước" on the Canvas).
const SHARED = new Set(['decision', 'comment', 'exceptionNote'])

// A step may narrow existing form rights. Fields edited here must also be visible.
export function fieldAccess(policy: TaskFields | undefined, step: string, ...forms: FormProperty[][]) {
  const rules = policy?.rules
  const rule = rules && Object.hasOwn(rules, step) ? rules[step] : undefined
  const hidden = new Set(forms.flat().filter((p) => p.readable === false).map((p) => p.id))
  for (const key of ['', step]) for (const id of policy?.hidden.get(key) ?? []) hidden.add(id)
  const canRead = (id: string) => !hidden.has(id) && (!rule || rule.read.includes(id) || (rule.write.includes(id) && !SHARED.has(id)))
  const editable = (form: FormProperty[]) => form.filter((p) => canRead(p.id) || (!hidden.has(p.id) && rule?.write.includes(p.id)))
    .map((p) => p.writable && rule && !rule.write.includes(p.id) ? { ...p, writable: false } : p)
  const project = (vars: Record<string, unknown>) => Object.fromEntries(Object.entries(vars).filter(([id]) => canRead(id)))
  return { canRead, editable, project, restricted: !!rule || hidden.size > 0 }
}

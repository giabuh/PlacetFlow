// SPDX-License-Identifier: Apache-2.0
// Variables a table column or a branch condition can name, with their kind, and the small pure edits the two forms share.
import type { CanvasCatalog, CanvasFieldType, CanvasGraph, CanvasTableType, ReviseNode, StaffNode, StartNode, WordsLike } from '../model/types.ts'
import { KIND_WORDS, OUTPUT_WORDS, labelOf } from '../model/labels.ts'
import { labelCtx } from '../model/label-ctx.ts'

export type TableVar = {
  id: string
  label: string
  kind: CanvasTableType
}

export const NAME = /^[a-zA-Z_][a-zA-Z0-9_]*$/
export const KIND_LABEL = KIND_WORDS
// The words for a rule with no condition (lives here: the model files may not say the plain word for a case).
export const ALWAYS = 'Mọi trường hợp'
export const TYPES = Object.keys(KIND_LABEL)
export { OUTPUT_WORDS }
const FIELD_KIND: Partial<Record<CanvasFieldType, CanvasTableType>> = { long: 'number' }
const APPROVALS = new Set<string>(['approval', 'approvalTask'])
// What an approval step writes that a later condition can read.
const APPROVAL_VARS = ['decision', 'lastApprover', 'lastApproverGroup']

// Form fields (start, staff, revise), lookup results, approval results and the outputs of value tables other than `skipTable`,
// labelled by model/labels.ts. Kinds follow the graph contract. `words` defaults to the current org's words.
export function variablesOf(graph: CanvasGraph, catalog: CanvasCatalog, skipTable = '', words: WordsLike | undefined = undefined): TableVar[] {
  const ctx = labelCtx(catalog, words)
  const seen = new Set<string>()
  const out: TableVar[] = []
  const add = (id: string, kind: CanvasTableType) => { if (!seen.has(id)) { seen.add(id); out.push({ id, label: labelOf(graph, ctx, id), kind }) } }
  add('initiator', 'string')
  const start = graph.nodes.find((n): n is StartNode => n.kind === 'start')
  const fields = (n: StartNode | StaffNode | ReviseNode | undefined) => { for (const f of n?.props.fields ?? []) if (f.type !== 'file') add(f.id, FIELD_KIND[f.type] ?? 'string') }
  fields(start)
  for (const l of graph.lookups) {
    add(`${l.name}_found`, 'boolean')
    for (const [c, def] of Object.entries(ctx.sources[l.view]?.cot ?? {})) add(`${l.name}_${c}`, def.kieu === 'number' ? 'number' : 'string')
  }
  for (const t of graph.tables) {
    if (t.key === skipTable || t.role !== 'value') continue
    for (const o of t.outputs) if (o.name) add(o.name, o.type)
  }
  for (const n of graph.nodes) if (n.kind === 'staff' || n.kind === 'revise') fields(n)
  if (graph.nodes.some((n) => APPROVALS.has(n.kind))) for (const v of APPROVAL_VARS) add(v, 'string')
  return out
}

// Table rows are r1..rn by position (graph contract), so every add or remove renumbers.
export const renumber = <T extends { id: string }>(rows: T[]): T[] => rows.map((r, i) => ({ ...r, id: `r${i + 1}` }))

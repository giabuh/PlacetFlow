// SPDX-License-Identifier: Apache-2.0
// Fits the page the administrator arranged onto the existing forms: the same form components, with the labels and the order
// of the page's blocks. Pure.
import type { ResolvedBlock, ResolvedPage } from '../../../../server/studio/app.ts'
import type { RecordValue, WorkspaceView } from '../../../../server/workspaces/types.ts'
import type { FormFieldView } from '../requests/Fields.vue'
import { showValue } from './view.ts'
import { readAmount } from '../requests/amount.ts'
import { photoKeys } from '../requests/device/capture.ts'

type Item = { id: string | null; name?: string | null; required?: boolean }
type Named = { id: string; name: string }
// Inputs the platform adds to a step. No page lists them, and a step cannot be finished without them.
const PLATFORM = new Set(['decision', 'comment', 'exceptionNote', 'ungVien', 'giaTriDung'])

// strict: the page describes this very version, so a field it leaves out was hidden on purpose. A case of another version
// keeps its unknown fields, after the known ones: dropping them would lose what the person must see.
export function arrange<T extends Item>(items: T[], fields: Named[], strict: boolean): T[] {
  const known = new Set(fields.map((f) => f.id))
  return [...fields.flatMap((f) => items.filter((i) => i.id === f.id).map((i) => ({ ...i, name: f.name }))),
    ...items.filter((i) => i.id === null || (!known.has(i.id) && (!strict || i.required || PLATFORM.has(i.id))))]
}

// A day is stored as yyyy-mm-dd and read as dd/mm/yyyy, as the lists show it.
const readable = <F extends Item>(f: F): F => { const { value } = f as { value?: unknown }; return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? { ...f, value: showValue('string', value) } : f }
export function findBlock(blocks: ResolvedBlock[], type: ResolvedBlock['type']): ResolvedBlock | undefined {
  for (const b of blocks) {
    const found = b.type === type ? b : findBlock(b.children ?? [], type)
    if (found) return found
  }
}
// A list of every case: its reader narrows it, to one state or to one step.
export const takesPlace = (b: ResolvedBlock): boolean => b.type === 'records' && (b.scope ?? 'all') === 'all' && !b.stages?.length
export const without = (blocks: ResolvedBlock[], type: ResolvedBlock['type']): ResolvedBlock[] =>
  blocks.filter((b) => b.type !== type).map((b) => b.children ? { ...b, children: without(b.children, type) } : b)

// home and create are found by kind too: an administrator's own copy of them has another id.
export const findPage = (app: Pick<WorkspaceView, 'pages'>, id: string | undefined): ResolvedPage | undefined =>
  id === undefined || id === 'home' ? app.pages.find((p) => p.kind === 'home') ?? app.pages.find((p) => p.nav)
    : app.pages.find((p) => p.id === id) ?? app.pages.find((p) => p.kind === 'create' && p.kind === id)

type TaskLike = { processDefinitionId?: string; mode?: string; form: Item[]; details?: Item[]; staffData?: { fields: Item[] }[]; page?: { order?: string[]; mobileOrder?: string[] } }
// The page and the task for one step. The form component already shows what was entered before, with photos, signatures and
// downloads, so it takes over the summary block: the same facts never stand on the page twice. The sender's own supplement
// step has no such part and keeps the block.
export function shapeStep<T extends TaskLike>(app: Pick<WorkspaceView, 'pages' | 'definition'>, step: { id: string; name: string }, task: T): { page: ResolvedPage; task: T; factsLast?: boolean } {
  const plain: ResolvedPage = { id: 'step', kind: 'step', step: step.id, title: step.name, audience: [], nav: false, generated: true, blocks: [{ id: 'form', type: 'form' }] }
  const found = app.pages.find((p) => p.kind === 'step' && p.step === step.id)
  const form = found && findBlock(found.blocks, 'form')
  // No page for this step, or one without a form: the work must still be possible.
  if (!found || !form) return { page: plain, task }
  const strict = !!task.processDefinitionId && task.processDefinitionId === app.definition
  // The sender's supplement holds the start fields and a review the platform's own, neither of which the page lists.
  const shaped = { ...task, form: arrange(task.form, form.fields ?? [], strict && task.mode === 'staff') }
  if (task.page) shaped.page = { ...task.page, order: undefined, mobileOrder: undefined }
  if (task.mode === 'supplement') return { page: found, task: shaped }
  const summary = findBlock(found.blocks, 'summary')
  const facts = <F extends Item>(list: F[]) => summary ? arrange(list, summary.fields ?? [], strict) : strict ? [] : list
  if (task.details) shaped.details = facts(task.details).map(readable)
  if (task.staffData) shaped.staffData = task.staffData.map((s) => ({ ...s, fields: facts(s.fields).map(readable) })).filter((s) => s.fields.length)
  return { page: { ...found, blocks: without(found.blocks, 'summary') }, task: shaped, factsLast: factsLast(found.blocks) }
}

// What a form holds, written as app/server/workspaces/access.ts writes a record: the name of a choice, a number, a count of
// photos, null for nothing. A condition then gives one answer while typing and after sending.
export function typedValues(fields: FormFieldView[], raw: Record<string, unknown>): Record<string, RecordValue> {
  return Object.fromEntries(fields.filter((f) => f.writable).map((f) => {
    const text = String(raw[f.id] ?? '').trim()
    if (!text) return [f.id, null]
    if (f.type === 'enum') return [f.id, f.enumValues?.find((v) => v.id === text)?.name ?? text]
    if (f.type === 'long') return [f.id, readAmount(text) ?? text]
    if (f.device === 'photo') return [f.id, photoKeys(text).length || null]
    if (f.device === 'signature') return [f.id, 1]
    if (f.id === 'attachment' || f.type === 'file') return [f.id, text.split('/').pop()!]
    return [f.id, text]
  }))
}
// Whether the page puts the facts of the case after its form.
export function factsLast(blocks: ResolvedBlock[]): boolean {
  const order: string[] = []
  const walk = (list: ResolvedBlock[]) => { for (const b of list) { order.push(b.type); walk(b.children ?? []) } }
  walk(blocks)
  return order.includes('summary') && order.indexOf('summary') > order.indexOf('form')
}

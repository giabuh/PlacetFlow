// SPDX-License-Identifier: Apache-2.0
// The unfinished start forms of this browser tab, one per process, in memory only: what was typed, the id that makes sending
// it again safe, and the record it was started from. Both places that show a start form (#/quy-trinh/:key and the create page
// of an application) read the same one, so leaving and coming back loses nothing and never sends a second id.
import { reactive } from 'vue'
import type { ParsedRoute } from '../../core/router.ts'
import { keepValues, type FieldShape } from './assistance.ts'
import { parseLocation } from './device/capture.ts'
import type { FormFieldView } from './Fields.vue'

type Process = { id: string; key: string; fields: FormFieldView[] }
// record: the open case the form was started from. filled: the start fields that came from it.
export type Origin = { record: string; title: string; back: ParsedRoute; filled: string[] }
export type StartDraft = {
  definition: string
  fields: FieldShape[]
  values: Record<string, string>
  requestId: string
  prompt: string
  notice: string
  ai: boolean
  aiExternal: boolean
  from?: Origin
}
const drafts = reactive(new Map<string, StartDraft>())
export const draftOf = (key: string): StartDraft | undefined => drafts.get(key)

// Not crypto.randomUUID, which a page served over plain HTTP does not have.
const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
const shapes = (p: Process): FieldShape[] => p.fields.map(({ id, type, name }) => ({ id, type, name }))

export function newDraft(p: Process, over: Partial<StartDraft> = {}): void {
  drafts.set(p.key, { definition: p.id, fields: shapes(p), values: {}, requestId: newId(), prompt: '', notice: '', ai: false, aiExternal: false, ...over })
}
// The form of this process opens: with what was left in it, moved to the newest version when there is one.
export function openDraft(p: Process): void {
  const draft = drafts.get(p.key)
  if (!draft) return newDraft(p)
  if (draft.definition !== p.id) {
    const { values, dropped } = keepValues(draft.values, draft.fields, p.fields)
    Object.assign(draft, { definition: p.id, values, ai: false, aiExternal: false,
      notice: dropped.length ? `Biểu mẫu vừa được cập nhật, các mục sau đã thay đổi nên cần điền lại: ${dropped.join(', ')}` : 'Biểu mẫu vừa được cập nhật. Những gì bạn đã điền vẫn còn.' })
  }
  draft.fields = shapes(p)
}

const FILES = new Set(['file', 'photo', 'signature'])
// A value read elsewhere (a record, a register row) as this form holds it; undefined when it does not fit. A choice is shown by
// its name and held by its id. A file never moves: what a record shows of it is a count or a name.
export function fitValue(field: FormFieldView, value: unknown, source = ''): string | undefined {
  if (FILES.has(field.type) || FILES.has(field.device ?? '') || field.id === 'attachment' || FILES.has(source)) return undefined
  if (typeof value !== 'string' && typeof value !== 'number') return undefined
  const text = String(value).trim()
  if (!text) return undefined
  if (field.type === 'enum') return (field.enumValues?.find((v) => v.id === text) ?? field.enumValues?.find((v) => v.name === text))?.id
  if (field.type === 'long') return Number.isSafeInteger(Number(text)) ? String(Number(text)) : undefined
  if (field.device === 'location') return parseLocation(text) ? text : undefined
  return source === 'location' ? undefined : text
}

// Opens the form of p for an open record. sources: the record's own field types, by field id. The same record again
// finds the form as it was left; another start replaces it, since one form about two cases would mix them.
export function startFrom(p: Process, record: { id: string; title: string; values: Record<string, unknown> }, map: Record<string, string>, sources: Record<string, string>, back: ParsedRoute): void {
  if (drafts.get(p.key)?.from?.record === record.id) { drafts.get(p.key)!.from!.back = back; return }
  const values = Object.fromEntries(Object.entries(map).flatMap(([to, from]) => {
    const field = p.fields.find((f) => f.id === to && f.writable)
    const value = field && Object.hasOwn(record.values, from) ? fitValue(field, record.values[from], sources[from]) : undefined
    return value === undefined ? [] : [[to, value] as const]
  }))
  newDraft(p, { values, from: { record: record.id, title: record.title, back, filled: Object.keys(values) } })
}

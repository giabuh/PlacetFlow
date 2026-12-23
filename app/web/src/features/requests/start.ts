// SPDX-License-Identifier: Apache-2.0
// The unfinished start forms of this browser tab, one per process: what was typed, the id that makes sending it again safe, and the
// record it was started from. keep-forms.ts carries them over a reload. Both places that show a start form (#/quy-trinh/:key and the create page
// of an application) read the same one, so leaving and coming back loses nothing and never sends a second id.
import { reactive } from 'vue'
import type { ResendForm } from '../../../../server/requests/types.ts'
import { newId } from '../../core/id.ts'
import type { ParsedRoute } from '../../core/router.ts'
import { readAmount } from './amount.ts'
import { keepValues, type FieldShape } from './assistance.ts'
import { parseLocation } from './device/capture.ts'
import { readDay, showDay } from '../../../../server/workflow/day.ts'
import type { FormFieldView } from './Fields.vue'

type Process = { id: string; key: string; fields: FormFieldView[] }
// record: the open case the form was started from. filled: the start fields that came from it.
export type Origin = { record: string; title: string; back: ParsedRoute; filled: string[] }
// Values from elsewhere (a record, the assistant) for a form that already holds typed work: the person chooses (NewRequest.vue).
type Offer = Partial<StartDraft>
export type StartDraft = {
  definition: string
  fields: Shape[]
  values: Record<string, string>
  given: { values: Record<string, string>; prompt: string } // what it was opened with: anything else was typed
  offer?: Offer
  again?: string[] // files and captures a reload could not keep
  requestId: string
  tried?: number // when this id was first sent
  prompt: string
  notice: string
  ai: boolean
  aiExternal: boolean
  byAi?: Record<string, string> // what the assistant wrote, by field
  from?: Origin
}
export const drafts = reactive(new Map<string, StartDraft>())
export const draftOf = (key: string): StartDraft | undefined => drafts.get(key)

type Shape = FieldShape & { device?: string }
const shapes = (p: Process): Shape[] => p.fields.map(({ id, type, name, device }) => ({ id, type, name, device }))

export function newDraft(p: Process, over: Partial<StartDraft> = {}): void {
  drafts.set(p.key, { definition: p.id, fields: shapes(p), values: {}, given: { values: {}, prompt: '' }, requestId: newId(), prompt: '', notice: '', ai: false, aiExternal: false, ...over })
}
function typed(d: StartDraft): boolean {
  const text = (v: unknown) => String(v ?? '').trim()
  return text(d.prompt) !== text(d.given.prompt) || !!d.again?.length || [...new Set([...Object.keys(d.values), ...Object.keys(d.given.values)])].some((id) => text(d.values[id]) !== text(d.given.values[id]))
}
// The forms holding something typed, by process, for the places that lead back to them.
export const unfinished = (): string[] => [...drafts].filter(([, d]) => typed(d)).map(([key]) => key)
// For values that came from elsewhere. A form nobody changed since it was opened is simply replaced.
export function offerDraft(p: Process, values: Offer): void {
  const over = { ...values, given: { values: { ...values.values }, prompt: values.prompt ?? '' } }
  const draft = drafts.get(p.key)
  if (draft && typed(draft)) draft.offer = over
  else newDraft(p, over)
}
export function answerOffer(p: Process, take: boolean): void {
  const draft = drafts.get(p.key)
  if (take) newDraft(p, draft?.offer)
  else if (draft) draft.offer = undefined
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
export const isCapture = (f: { id: string; type: string; device?: string | null }): boolean => FILES.has(f.type) || FILES.has(f.device ?? '') || f.device === 'location' || f.id === 'attachment'
// A value read elsewhere (a record, a register row) as this form holds it; undefined when it does not fit. A choice is shown by
// its name and held by its id. A file never moves: what a record shows of it is a count or a name.
export function fitValue(field: FormFieldView, value: unknown, source = ''): string | undefined {
  if (FILES.has(field.type) || FILES.has(field.device ?? '') || field.id === 'attachment' || FILES.has(source)) return undefined
  if (typeof value !== 'string' && typeof value !== 'number') return undefined
  const text = String(value).trim()
  if (!text) return undefined
  if (field.type === 'enum') return (field.enumValues?.find((v) => v.id === text) ?? field.enumValues?.find((v) => v.name === text))?.id
  if (field.type === 'long') return readAmount(text)?.toString()
  if (field.type === 'date') return /^[\d/.-]+$/.test(text) ? readDay(text) ?? undefined : undefined
  if (source === 'date') return String(showDay(text))
  if (field.device === 'location') return parseLocation(text) ? text : undefined
  return source === 'location' ? undefined : text
}

// Opens the form of p for an open record. sources: the record's own field types, by field id. The same record again
// finds the form as it was left; another start replaces an untouched form and asks about a typed one, since one form about two
// cases would mix them.
export function startFrom(p: Process, record: { id: string; title: string; values: Record<string, unknown> }, map: Record<string, string>, sources: Record<string, string>, back: ParsedRoute): void {
  const same = drafts.get(p.key)
  if (same?.from?.record === record.id) { same.from.back = back; same.offer = undefined; return }
  const values = Object.fromEntries(Object.entries(map).flatMap(([to, from]) => {
    const field = p.fields.find((f) => f.id === to && f.writable)
    const value = field && Object.hasOwn(record.values, from) ? fitValue(field, record.values[from], sources[from]) : undefined
    return value === undefined ? [] : [[to, value] as const]
  }))
  offerDraft(p, { values, from: { record: record.id, title: record.title, back, filled: Object.keys(values) } })
}

// Opens the form of p with what a refused or withdrawn request held, to correct and send as a new one. A field that the newest version changed, or
// that cannot be sent twice (ResendForm.again), is left empty and named.
export function sendAgain(p: Process, request: { id: string; title: string; form: ResendForm }, back: ParsedRoute): void {
  const same = drafts.get(p.key)
  if (same?.from?.record === request.id) { same.from.back = back; same.offer = undefined; return }
  const { fields, values, again } = request.form
  const fits = (f: ResendForm['fields'][number]) => p.fields.some((now) => now.id === f.id && now.writable && now.type === f.type && (now.device ?? '') === (f.device ?? '')
    && (now.type !== 'enum' || !!now.enumValues?.some((v) => v.id === values[f.id])))
  const kept = fields.filter((f) => Object.hasOwn(values, f.id) && fits(f)).map((f) => f.id)
  const lost = [...new Set([...again, ...fields.filter((f) => Object.hasOwn(values, f.id) && !kept.includes(f.id)).map((f) => f.name)])]
  offerDraft(p, { values: Object.fromEntries(kept.map((id) => [id, values[id]!])), from: { record: request.id, title: request.title, back, filled: kept },
    notice: lost.length ? `Các mục cần điền lại nếu còn dùng: ${lost.join(', ')}.` : '' })
}

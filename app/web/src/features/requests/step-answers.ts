// SPDX-License-Identifier: Apache-2.0
// What was typed on open steps and not sent yet, by task id: leaving a step and coming back loses nothing. Only what differs from
// the values the step opened with is kept. Files and device captures are not: their fields are named, to be added again.
import { reactive, ref } from 'vue'
import type { RecordDetail } from '../../../../server/workspaces/types.ts'
import { capitalize, t, T } from '../../core/terms.ts'
import { workspacePath, type CallApi } from '../workspace/live.ts'
import { showValue } from '../workspace/view.ts'
import { readAmount } from './amount.ts'
import { isCapture } from './start.ts'
import type { ActionCardLike } from '../tro-ly/lam-giup.ts'
import type { FormFieldView } from './Fields.vue'

export type StepAnswers = {
  step: string
  title: string
  record?: string // the case, when the step was opened inside its application
  from?: CaseOf
  values: Record<string, string>
  shown: { id: string; name: string; value: string }[] // the same values as people read them (a number as typed, to be copied into a form), for a step that can no longer be opened
  again: string[]
  lost: boolean // the step no longer waits for this person
  reply?: string // what the sender answers the reviewer beside a supplement
  assistant?: { decision: string; troLy?: ActionCardLike['troLy'] }
  texts?: Record<string, Record<string, string>> // of a review: what was written for each decision
}
// Where a step belongs: enough to read its case (GET /api/workspaces/:key/records/:id) once the step itself is gone.
export type CaseOf = { key: string; id: string }
type TaskLike = { id: string; name: string; title?: string; form: FormFieldView[]; processKey?: string | null; processInstanceId?: string }
export const caseOf = (t: Pick<TaskLike, 'processKey' | 'processInstanceId'>): CaseOf | undefined => t.processKey && t.processInstanceId ? { key: t.processKey, id: t.processInstanceId } : undefined
export const answers = reactive(new Map<string, StepAnswers>())

export const answersOf = (task: string): StepAnswers | undefined => answers.get(task)
export const dropAnswers = (task: string): void => { answers.delete(task) }
export const givenValues = (task: TaskLike): Record<string, string> => Object.fromEntries(task.form.filter((f) => f.writable).map((f) => [f.id, f.value as string ?? '']))

export function keepAnswers(task: TaskLike, values: Record<string, unknown>, more: { record?: string; title?: string; assistant?: StepAnswers['assistant']; texts?: StepAnswers['texts']; reply?: string } = {}): void {
  const before = givenValues(task), text = (v: unknown) => String(v ?? '')
  const changed = task.form.filter((f) => f.writable && text(values[f.id]) !== text(before[f.id]))
  const captured = (f: FormFieldView) => isCapture(f) && !!text(values[f.id])
  const typed = changed.filter((f) => !captured(f))
  const again = [...changed.filter(captured).map((f) => f.id), ...(answers.get(task.id)?.again ?? []).filter((id) => !changed.some((f) => f.id === id))]
  const reply = more.reply?.trim() ? more.reply : undefined
  if (!typed.length && !again.length && !reply && !more.texts) return dropAnswers(task.id)
  answers.set(task.id, {
    step: task.name, title: more.title || task.title || '', record: more.record, from: caseOf(task), again, lost: false, assistant: more.assistant, ...(reply && { reply }), ...(more.texts && { texts: more.texts }),
    values: Object.fromEntries(typed.map((f) => [f.id, text(values[f.id])])),
    shown: [...reply ? [{ id: '', name: `Trả lời ${t('nguoiDuyet')}`, value: reply }] : [], ...typed.filter((f) => text(values[f.id]).trim()).map((f) => ({ id: f.id, name: f.name, value: f.enumValues?.find((v) => v.id === values[f.id])?.name ?? (f.type === 'long' ? text(values[f.id]) : showValue(f.type, text(values[f.id]))) }))],
  })
}

export const loseAnswers = (task: string): void => { const kept = answers.get(task); if (kept) kept.lost = true }
// The case was read again: every step of it but the open one is gone.
export function loseOthers(record: string, open: string | undefined): void {
  for (const [id, kept] of answers) if (kept.record === record) kept.lost = id !== open
}
export const lostAnswers = (record?: string): [string, StepAnswers][] => [...answers].filter(([, a]) => a.lost && (record === undefined || a.record === record))

// The steps this person finished since the page was loaded: whoever comes back to one is not told that somebody else may have done it.
export const finishedHere = new Set<string>()

// What a person is told where they land after their step closed: which step, how, and where the case stands now. Empty: nothing to tell.
export const closedStep = ref('')
export const readCase = (callApi: CallApi, from: CaseOf | undefined): Promise<RecordDetail | null> =>
  from ? callApi<RecordDetail>(`${workspacePath(from.key)}/records/${encodeURIComponent(from.id)}`).catch(() => null) : Promise.resolve(null)
const holds = (kept: StepAnswers, { row }: RecordDetail): boolean => Object.entries(kept.values).every(([id, typed]) => {
  const held = String(row.values[id] ?? '').trim()
  // A choice is held by its name. A field that is absent may not be read by this person: nothing is known about it.
  return Object.hasOwn(row.values, id) && (held === typed.trim() || (!!held && held === String(readAmount(typed))) || (!!held && kept.shown.some((s) => s.id === id && s.value === held)))
})
// The step is closed. What was typed on it is let go when this person's own send closed it, or when the case holds the same.
export function settle(task: string, found: RecordDetail | null): 'received' | 'same' | 'other' | 'left' | 'unknown' | 'withdrawn' {
  const kept = answers.get(task)
  loseAnswers(task)
  if (!found) return 'unknown'
  if (found.row.outcome === 'withdrawn') return 'withdrawn'
  const typed = !!kept && Object.keys(kept.values).length > 0, same = !!kept && holds(kept, found)
  const received = found.done?.includes(task)
  if (received || same) dropAnswers(task)
  return received ? 'received' : !found.done ? 'unknown' : !typed ? 'left' : same ? 'same' : 'other'
}
// open: the step that opened in its place. noun: what the case is called.
export function closedText(step: string, how: ReturnType<typeof settle>, found: RecordDetail | null, noun: string, open?: string): string {
  if (how === 'withdrawn') return `${T('nguoiGui')} đã rút lại ${noun} này nên bước “${step}” không cần xử lý nữa.`
  const said = {
    received: `Bước “${step}” đã hoàn thành: lần gửi trước của bạn đã được nhận.`,
    same: `Bước “${step}” không còn chờ bạn xử lý. Có thể người khác trong nhóm vừa hoàn thành; nội dung bạn điền đã có trong ${noun}.`,
    other: `Bước “${step}” không còn chờ bạn xử lý. Có thể người khác trong nhóm vừa hoàn thành, nên nội dung bạn điền không được nhận.`,
    left: `Bước “${step}” không còn chờ bạn xử lý. Có thể người khác trong nhóm vừa hoàn thành.`,
    unknown: `Bước “${step}” không còn chờ bạn xử lý. Có thể người khác trong nhóm vừa hoàn thành, hoặc lần gửi trước của bạn đã được nhận.`,
  }[how]
  const now = open ? `Bước đang mở bây giờ là “${open}”.` : !found ? '' : found.row.step ? `${capitalize(noun)} đang ở bước “${found.row.step.name}”.` : `${capitalize(noun)} đã kết thúc${found.row.ending ? `: ${found.row.ending}` : ''}.`
  return [said, now].filter(Boolean).join(' ')
}

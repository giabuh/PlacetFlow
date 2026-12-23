// SPDX-License-Identifier: Apache-2.0
// What was typed on open steps and not sent yet, by task id: leaving a step and coming back loses nothing. Only what differs from
// the values the step opened with is kept. Files and device captures are not: their fields are named, to be added again.
import { reactive } from 'vue'
import { showValue } from '../workspace/view.ts'
import { isCapture } from './start.ts'
import type { ActionCardLike } from '../tro-ly/lam-giup.ts'
import type { FormFieldView } from './Fields.vue'

export type StepAnswers = {
  step: string
  title: string
  record?: string // the case, when the step was opened inside its application
  values: Record<string, string>
  shown: { name: string; value: string }[] // the same values as people read them (a number as typed, to be copied into a form), for a step that can no longer be opened
  again: string[]
  lost: boolean // the step no longer waits for this person
  assistant?: { decision: string; troLy?: ActionCardLike['troLy'] }
}
type TaskLike = { id: string; name: string; title?: string; form: FormFieldView[] }
export const answers = reactive(new Map<string, StepAnswers>())

export const answersOf = (task: string): StepAnswers | undefined => answers.get(task)
export const dropAnswers = (task: string): void => { answers.delete(task) }
export const givenValues = (task: TaskLike): Record<string, string> => Object.fromEntries(task.form.filter((f) => f.writable).map((f) => [f.id, f.value as string ?? '']))

export function keepAnswers(task: TaskLike, values: Record<string, unknown>, more: { record?: string; title?: string; assistant?: StepAnswers['assistant'] } = {}): void {
  const before = givenValues(task), text = (v: unknown) => String(v ?? '')
  const changed = task.form.filter((f) => f.writable && text(values[f.id]) !== text(before[f.id]))
  const captured = (f: FormFieldView) => isCapture(f) && !!text(values[f.id])
  const typed = changed.filter((f) => !captured(f))
  const again = [...changed.filter(captured).map((f) => f.id), ...(answers.get(task.id)?.again ?? []).filter((id) => !changed.some((f) => f.id === id))]
  if (!typed.length && !again.length) return dropAnswers(task.id)
  answers.set(task.id, {
    step: task.name, title: more.title || task.title || '', record: more.record, again, lost: false, assistant: more.assistant,
    values: Object.fromEntries(typed.map((f) => [f.id, text(values[f.id])])),
    shown: typed.filter((f) => text(values[f.id]).trim()).map((f) => ({ name: f.name, value: f.enumValues?.find((v) => v.id === values[f.id])?.name ?? (f.type === 'long' ? text(values[f.id]) : showValue(f.type, text(values[f.id]))) })),
  })
}

export const loseAnswers = (task: string): void => { const kept = answers.get(task); if (kept) kept.lost = true }
// The case was read again: every step of it but the open one is gone.
export function loseOthers(record: string, open: string | undefined): void {
  for (const [id, kept] of answers) if (kept.record === record) kept.lost = id !== open
}
export const lostAnswers = (record?: string): [string, StepAnswers][] => [...answers].filter(([, a]) => a.lost && (record === undefined || a.record === record))

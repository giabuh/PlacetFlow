// SPDX-License-Identifier: Apache-2.0
// Carries unsent forms over a reload of the page, which signing in again and registering a passkey need. sessionStorage: it belongs to
// this tab and ends with it. What was typed can be personal, so it is stamped with the person and removed at sign-out and once sent.
// Files and device captures stay out of it.
import { watch } from 'vue'
import { drafts, isCapture, type StartDraft } from './start.ts'
import { answers, type StepAnswers } from './step-answers.ts'
import type { StepUpStore } from './step-up.ts'

const KEY = 'placetflow-forms'
type Kept = { v: 1; sub: string | undefined; starts: [string, StartDraft][]; steps: [string, StepAnswers][] }
let forget = () => {}

function withoutFiles(d: StartDraft): StartDraft {
  const files = d.fields.filter((f) => isCapture(f) && d.values[f.id]).map((f) => f.id)
  const known = new Set(d.fields.filter((f) => !isCapture(f)).map((f) => f.id))
  return { ...d, values: Object.fromEntries(Object.entries(d.values).filter(([id]) => known.has(id))), again: [...new Set([...files, ...d.again ?? []])] }
}

// Returns a stop. A storage that is blocked or full leaves the forms in memory, as before.
export function keepForms(store: StepUpStore | null, sub: string | undefined): () => void {
  if (!store) return () => {}
  const clear = () => { try { store.removeItem(KEY) } catch { /* nothing was kept */ } }
  try {
    const kept = JSON.parse(store.getItem(KEY) ?? 'null') as Kept | null
    if (kept?.v === 1 && kept.sub === sub) {
      for (const [key, d] of kept.starts) drafts.set(key, d)
      for (const [id, a] of kept.steps) answers.set(id, a)
    } else clear()
  } catch { clear() }
  const stop = watch([drafts, answers], () => {
    if (!drafts.size && !answers.size) return clear()
    const kept: Kept = { v: 1, sub, starts: [...drafts].map(([key, d]) => [key, withoutFiles(d)]), steps: [...answers] }
    try { store.setItem(KEY, JSON.stringify(kept)) } catch { clear() }
  }, { deep: true })
  forget = () => { stop(); clear() }
  return stop
}
// Sign-out: nothing typed stays in this browser.
export function forgetForms(): void {
  forget()
  drafts.clear()
  answers.clear()
}

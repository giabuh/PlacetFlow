// SPDX-License-Identifier: Apache-2.0
// Carries unsent forms over a reload of the page, which signing in again and registering a passkey need. sessionStorage: it belongs to
// this tab and ends with it. What was typed can be personal, so it is stamped with the person and removed at sign-out and once sent.
// Files and device captures stay out of it.
import { watch } from 'vue'
import { drafts, isCapture, type StartDraft } from './start.ts'
import { answers, type StepAnswers } from './step-answers.ts'
import { PENDING_KEY, type StepUpStore } from './step-up.ts'
import { kept as registerWork, type Kept as RegisterWork } from '../registers/kept.ts'
import { NHAP_KEY } from '../tro-ly/nhap.ts'
import { forgetTalk } from '../tro-ly/hoi-thoai.ts'

const KEY = 'placetflow-forms'
type Kept = { v: 1; sub: string | undefined; starts: [string, StartDraft][]; steps: [string, StepAnswers][]; registers?: [string, RegisterWork][] }
let forget = () => {}

function withoutFiles(d: StartDraft): StartDraft {
  const files = d.fields.filter((f) => isCapture(f) && d.values[f.id]).map((f) => f.id)
  const known = new Set(d.fields.filter((f) => !isCapture(f)).map((f) => f.id))
  return { ...d, values: Object.fromEntries(Object.entries(d.values).filter(([id]) => known.has(id))), again: [...new Set([...files, ...d.again ?? []])] }
}

// Returns a stop. A storage that is blocked or full leaves the forms in memory, as before.
export function keepForms(store: StepUpStore | null, sub: string | undefined): () => void {
  if (!store) return () => {}
  const remove = (...keys: string[]) => { try { for (const key of keys) store.removeItem(key) } catch { /* nothing was kept */ } }
  const clear = () => remove(KEY)
  try {
    const kept = JSON.parse(store.getItem(KEY) ?? 'null') as Kept | null
    if (kept?.v === 1 && kept.sub === sub) {
      for (const [key, d] of kept.starts) drafts.set(key, d)
      for (const [id, a] of kept.steps) answers.set(id, a)
      for (const [place, w] of kept.registers ?? []) registerWork.set(place, w)
    } else clear()
  } catch { clear() }
  const stop = watch([drafts, answers, registerWork], () => {
    if (!drafts.size && !answers.size && !registerWork.size) return clear()
    const kept: Kept = { v: 1, sub, starts: [...drafts].map(([key, d]) => [key, withoutFiles(d)]), steps: [...answers], registers: [...registerWork] }
    try { store.setItem(KEY, JSON.stringify(kept)) } catch { clear() }
  }, { deep: true })
  forget = () => { stop(); remove(KEY, NHAP_KEY, PENDING_KEY) }
  return stop
}
// Sign-out: nothing typed stays in this browser, nor what the assistant drafted or said, or a decision that waits for a passkey.
export function forgetForms(): void {
  forget()
  forgetTalk()
  drafts.clear()
  answers.clear()
  registerWork.clear()
}

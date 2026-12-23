// SPDX-License-Identifier: Apache-2.0
// What the person fills in on one step: the fields of the page, and for a review the text of each decision by itself, so a word written for
// one is never sent with another. Kept while they are away (step-answers.ts).
import { computed, ref, watch } from 'vue'
import type { ActionCardLike } from '../tro-ly/lam-giup.ts'
import type { FormFieldView } from './Fields.vue'
import { answersOf, givenValues, keepAnswers } from './step-answers.ts'

type TaskLike = Parameters<typeof keepAnswers>[0]
export type Assistant = { decision: string; troLy?: ActionCardLike['troLy'] }

export function useStepAnswers({ task, record, over, changed }: { task: () => TaskLike; record: () => { id: string; title: string } | undefined; over: () => boolean; changed: (values: Record<string, string>) => void }) {
  const values = ref<Record<string, string>>({})
  const texts = ref<Record<string, Record<string, string>>>({})
  const chosen = ref('') // the decision whose sheet is, or was last, open
  const assistant = ref<Assistant | null>(null)
  const reply = ref('') // the sender's word to the reviewer, beside the fields of a supplement
  const resumed = ref(false)
  const again = ref<string[]>([])

  const wrote = (id: string) => Object.values(texts.value[id] ?? {}).some((text) => text.trim())
  // The form as it would be sent with the chosen decision.
  const all = computed<Record<string, string>>(() => ({ ...values.value, ...(chosen.value && { ...texts.value[chosen.value], decision: chosen.value }) }))

  // Another task opens its own answers, as they were left. A refresh of the same one changes no value.
  watch(() => task().id, (id) => {
    const kept = answersOf(id), given = givenValues(task())
    const fits = ([key, value]: [string, string]) => { const f = task().form.find((x) => x.id === key && x.writable); return !!f && (f.type !== 'enum' || !value || !!f.enumValues?.some((v) => v.id === value)) }
    const { decision = '', ...rest } = { ...given, ...Object.fromEntries(Object.entries(kept?.values ?? {}).filter(fits)) }
    resumed.value = !!kept
    again.value = [...kept?.again ?? []]
    assistant.value = kept?.assistant ?? null
    reply.value = kept?.reply ?? ''
    texts.value = Object.fromEntries(Object.entries(kept?.texts ?? {}).map(([d, t]) => [d, { ...t }]))
    chosen.value = task().form.some((f: FormFieldView) => f.id === 'decision' && f.writable) ? decision : ''
    values.value = rest
  }, { immediate: true })
  // At once, so leaving in the same moment loses nothing.
  watch([values, texts, chosen, reply], () => {
    if (over()) return
    const left = Object.fromEntries(Object.entries(texts.value).filter(([id]) => wrote(id)))
    keepAnswers(task(), { ...all.value, decision: wrote(chosen.value) ? chosen.value : '' }, { record: record()?.id, title: record()?.title, assistant: assistant.value ?? undefined, reply: reply.value, ...(Object.keys(left).length && { texts: left }) })
  }, { deep: true, immediate: true, flush: 'sync' })
  watch(all, (now) => changed({ ...now }), { deep: true, immediate: true })

  const addAgain = computed(() => { const given = givenValues(task()); return task().form.filter((f) => again.value.includes(f.id) && f.writable && (values.value[f.id] ?? '') === given[f.id]).map((f) => f.name).join(', ') })
  return { values, texts, chosen, assistant, reply, resumed, addAgain, all, wrote }
}

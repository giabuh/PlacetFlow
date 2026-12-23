// SPDX-License-Identifier: Apache-2.0
import { ref, shallowRef, watch } from 'vue'
import type { MeasurePage, RecordPage } from '../../../../server/workspaces/types.ts'
import type { BlockData, MeasureQuery, RecordQuery } from './data.ts'
import { usePage } from './context.ts'

// The answer to a block's question. It is asked again when the question or the page's data changes, and the last answer
// stays on screen meanwhile. Only the newest one counts.
function useAnswer<Q, A>(question: () => Q, ask: (data: BlockData, q: Q) => Promise<A>) {
  const page = usePage()
  const found = shallowRef<A | null>(null)
  const error = ref('')
  const loading = ref(false)
  let turn = 0
  async function load() {
    const mine = ++turn
    loading.value = true
    error.value = ''
    try {
      const answer = await ask(page.value.data, question())
      if (mine === turn) found.value = answer
    } catch (e) {
      if (mine === turn) error.value = (e as Error)?.message || 'Lỗi không rõ'
    } finally {
      if (mine === turn) loading.value = false
    }
  }
  watch([() => page.value.data, () => JSON.stringify(question())], load, { immediate: true })
  return { found, error, loading, load }
}
export const useRecords = (query: () => RecordQuery) => useAnswer<RecordQuery, RecordPage>(query, (data, q) => data.records(q))
export const useMeasure = (query: () => MeasureQuery) => useAnswer<MeasureQuery, MeasurePage>(query, (data, q) => data.measure(q))
export const useFile = (query: () => { id: string; field: string; at: number } | null) => useAnswer(query, async (data, q) => q && data.file ? data.file(q.id, q.field, q.at) : null)
// A block with a measure asks for it, any other one for the counts of the list, and for what waits when it needs that apart.
export const useFigures = (query: () => MeasureQuery | null, counts: () => RecordQuery, waiting: () => RecordQuery | null) =>
  useAnswer(() => ({ measure: query(), counts: counts(), waiting: waiting() }), async (data, q): Promise<{ measured?: MeasurePage; page?: RecordPage; waiting?: RecordPage }> => {
    if (q.measure) return { measured: await data.measure(q.measure) }
    const [page, waits] = await Promise.all([data.records(q.counts), q.waiting ? data.records(q.waiting) : undefined])
    return { page, waiting: waits }
  })

// SPDX-License-Identifier: Apache-2.0
import { ref, shallowRef, watch } from 'vue'
import type { RecordPage } from '../../../../server/workspaces/types.ts'
import type { RecordQuery } from './data.ts'
import { usePage } from './context.ts'

// The rows of one block. They are read again when the question or the page's data changes, and the last rows stay on
// screen meanwhile. Only the newest answer counts.
export function useRecords(query: () => RecordQuery) {
  const page = usePage()
  const found = shallowRef<RecordPage | null>(null)
  const error = ref('')
  const loading = ref(false)
  let turn = 0
  async function load() {
    const mine = ++turn
    loading.value = true
    error.value = ''
    try {
      const answer = await page.value.data.records(query())
      if (mine === turn) found.value = answer
    } catch (e) {
      if (mine === turn) error.value = (e as Error)?.message || 'Lỗi không rõ'
    } finally {
      if (mine === turn) loading.value = false
    }
  }
  watch([() => page.value.data, () => JSON.stringify(query())], load, { immediate: true })
  return { found, error, loading, load }
}

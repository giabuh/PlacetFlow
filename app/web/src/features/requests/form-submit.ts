// SPDX-License-Identifier: Apache-2.0
import { ref } from 'vue'

// Two submits can arrive before Vue renders the shared busy state.
export function useFormSubmit(blocked: () => boolean, send: () => unknown) {
  const fields = ref<{ validate(): boolean; refuse(id: string, why: string): void; left: number } | null>(null)
  let pending = false
  async function submit() {
    if (pending || blocked() || !fields.value?.validate()) return
    pending = true
    try { await send() } finally { pending = false }
  }
  return { fields, submit }
}

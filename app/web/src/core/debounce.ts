// SPDX-License-Identifier: Apache-2.0
// The error counts follow the form this long after the last edit.
export const CHECK_AFTER_MS = 800

export type Debounced = {
  cancel: () => void
  schedule: () => void
}

export function debounce(fn: () => void, ms: number): Debounced {
  let timer: ReturnType<typeof setTimeout> | null = null
  const cancel = () => { clearTimeout(timer as ReturnType<typeof setTimeout>); timer = null }
  return { cancel, schedule() { cancel(); timer = setTimeout(() => { timer = null; fn() }, ms) } }
}

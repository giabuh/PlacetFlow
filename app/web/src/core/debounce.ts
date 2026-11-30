// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The error counts follow the form this long after the last edit.
export const CHECK_AFTER_MS = 800

export function debounce(fn, ms) {
  let timer = null
  const cancel = () => { clearTimeout(timer); timer = null }
  return { cancel, schedule() { cancel(); timer = setTimeout(() => { timer = null; fn() }, ms) } }
}

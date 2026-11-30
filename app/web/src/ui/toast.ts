// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Short confirmations after an action; errors stay inline (UiAlert) so they are not missed.
import { reactive } from 'vue'

export const toasts = reactive([])
let next = 0

export function dismiss(id) {
  const at = toasts.findIndex((t) => t.id === id)
  if (at >= 0) toasts.splice(at, 1)
}

export function toast({ title, message = '', tone = 'good' }) {
  const id = ++next
  toasts.push({ id, title, message, tone })
  setTimeout(() => dismiss(id), 4200)
}

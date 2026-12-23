// SPDX-License-Identifier: Apache-2.0
// Short confirmations after an action; errors stay inline (UiAlert) so they are not missed.
import { reactive } from 'vue'

export type ToastTone = 'good' | 'bad'
export type ToastItem = { id: number; title: string; message: string; tone: ToastTone }

export const toasts = reactive<ToastItem[]>([])
export const news = (): ToastItem[] => toasts.filter((t) => t.tone === 'good')
let next = 0

export function dismiss(id: number): void {
  const at = toasts.findIndex((t) => t.id === id)
  if (at >= 0) toasts.splice(at, 1)
}

export function toast({ title, message = '', tone = 'good' }: { title: string; message?: string; tone?: ToastTone }): void {
  const id = ++next
  toasts.push({ id, title, message, tone })
  setTimeout(() => dismiss(id), 4200)
}

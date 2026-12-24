// SPDX-License-Identifier: Apache-2.0
// What UiDate holds, for the forms around it. A box with text that is not a date hands that text out as it is: no older date nobody sees,
// and never an empty box. So a form learns it from the value (isDay, or the sentence here), and the server refuses it as well.
import type { InjectionKey, Ref } from 'vue'
import { isDay, showDay, typedDay } from '../../../server/workflow/day.ts'

export const readDate = (text: string): string => typedDay(text.replace(/\s/g, '')) ?? text.trim()

export function dateError(value: string, { min, max }: { min?: string; max?: string } = {}): string {
  if (!value) return ''
  if (!isDay(value)) return 'Ngày chưa đúng. Gõ đủ ngày/tháng/năm, ví dụ 05/01/2027.'
  if (min && value < min) return `Chọn từ ngày ${showDay(min)} trở đi.`
  if (max && value > max) return `Chọn đến ngày ${showDay(max)} trở về trước.`
  return ''
}

// UiField gives this to the control inside it: the control's own mistake, shown where the form shows its errors.
export const FIELD_ERROR: InjectionKey<Ref<string>> = Symbol('field error')

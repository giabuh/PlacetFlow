// SPDX-License-Identifier: Apache-2.0
// The lines the lessons page and the request form show. Pure; the organization's words come from core/terms.ts, called at use.
import type { Lesson, LessonFields, LessonProposal, LessonWarning } from '../../../../server/ekg/types.ts'
import { T, t } from '../../core/terms.ts'

export const SHOWN = 3

export type TopItem = { label?: string; code?: string; id?: string; count: number }

export function countLine({ count, tuChoi, boSung }: Pick<Lesson, 'count' | 'tuChoi' | 'boSung'>): string {
  const split = [tuChoi && `${tuChoi} từ chối`, boSung && `${boSung} bổ sung`].filter(Boolean).join(', ')
  return `${count} lần${split ? ` (${split})` : ''}`
}

export const topLine = (list: TopItem[] | null | undefined): string => (list?.length ? list.map((x) => `${x.label ?? x.code ?? x.id} (${x.count})`).join(', ') : '—')

export const evidenceLine = ({ hits, matched }: Pick<LessonProposal, 'hits' | 'matched'>): string => `${hits} trong ${matched} ${t('deNghi')} như vậy trong 12 tháng đã bị trả về vì lý do này`

export function ruleState({ rule, hidden }: { rule: { version?: number | null; text?: string } | null; hidden: boolean }): { tone: string; text: string } {
  if (rule) return { tone: 'good', text: `Đã thành luật (phiên bản ${rule.version})` }
  return hidden ? { tone: 'neutral', text: 'Đã ẩn' } : { tone: 'wait', text: `${T('nguoiGui')} thấy` }
}

// The warnings for the category now chosen on the form, or those that name no category; at most SHOWN.
export function matchingWarnings(items: LessonWarning[] | null | undefined, values: Record<string, unknown> | null | undefined, fields: LessonFields | null | undefined): LessonWarning[] {
  const chosen = fields?.category ? values?.[fields.category] : undefined
  return (items ?? []).filter((i) => !i.categories?.length || (chosen && i.categories.includes(chosen as string))).slice(0, SHOWN)
}

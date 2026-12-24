// SPDX-License-Identifier: Apache-2.0
// The lines the lessons page and the request form show. Pure; the organization's words come from core/terms.ts, called at use.
import type { Lesson, LessonFields, LessonProposal, LessonWarning } from '../../../../server/ekg/types.ts'
import { t } from '../../core/terms.ts'

export const SHOWN = 3

// How often and where most, in one sentence. The first unit is the one with the most.
export function countLine({ count, requests, tuChoi, boSung, units }: Pick<Lesson, 'count' | 'requests' | 'tuChoi' | 'boSung' | 'units'>): string {
  const split = [tuChoi && `${tuChoi} lần từ chối`, boSung && `${boSung} lần yêu cầu bổ sung`].filter(Boolean).join(', ')
  const [most] = units
  return `${count} lần trong 12 tháng${tuChoi && boSung ? ` (${split})` : tuChoi ? ', đều là từ chối' : ', đều là yêu cầu bổ sung'}${most ? `${most.count < requests ? ', nhiều nhất ở' : ', đều ở'} ${most.label}` : ''}.`
}

export const evidenceLine = ({ hits, matched }: Pick<LessonProposal, 'hits' | 'matched'>): string => `${hits} trong ${matched} ${t('deNghi')} như vậy trong 12 tháng đã bị trả về vì lý do này`

// What is already done about it; nothing to say about a reason nobody has touched.
export function ruleState({ rule, hidden }: { rule: { version?: number | null; text?: string } | null; hidden: boolean }): { tone: string; text: string } | null {
  if (rule) return { tone: 'good', text: `Đã có quy tắc từ bản ${rule.version}` }
  return hidden ? { tone: 'neutral', text: `Không nhắc ${t('nguoiGui')}` } : null
}

// The warnings for the category now chosen on the form, or those that name no category; at most SHOWN. What concerns this category alone
// comes first: the general reasons are more frequent and would push it off the list.
export function matchingWarnings(items: LessonWarning[] | null | undefined, values: Record<string, unknown> | null | undefined, fields: LessonFields | null | undefined): LessonWarning[] {
  const chosen = fields?.category ? values?.[fields.category] : undefined
  const own = (i: LessonWarning) => i.categories?.length === 1
  return (items ?? []).filter((i) => !i.categories?.length || (chosen && i.categories.includes(chosen as string))).sort((a, b) => Number(own(b)) - Number(own(a))).slice(0, SHOWN)
}

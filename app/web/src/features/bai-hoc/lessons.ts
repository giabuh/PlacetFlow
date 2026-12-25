// SPDX-License-Identifier: Apache-2.0
// The lines the lessons page and the request form show. Pure; the organization's words come from core/terms.ts, called at use.
import type { Lesson, LessonFields, LessonProposal, LessonWarning } from '../../../../server/ekg/types.ts'
import { t, T } from '../../core/terms.ts'
import { plain } from '../../../../server/org/model.ts'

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

// What reviewers often asked about, beside the field each reason speaks of: only for the category now chosen on the form, or for any; gone
// once the field is filled; a reason that names no field of this form is left out. Of several about one field the one of this category
// alone counts: the general reasons are more frequent and would hide it.
type AskedField = { id: string; name: string; writable?: boolean; required?: boolean }
const words = (text: string) => ` ${plain(text).replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()} `
export function askedBefore(items: LessonWarning[] | null | undefined, form: AskedField[], values: Record<string, unknown>, fields: LessonFields | null | undefined): Record<string, string> {
  const chosen = fields?.category ? values[fields.category] : undefined
  const own = (i: LessonWarning) => i.categories?.length === 1
  const fitting = (items ?? []).filter((i) => !i.categories?.length || (chosen && i.categories.includes(chosen as string))).sort((a, b) => Number(own(b)) - Number(own(a)))
  const named = form.map((f) => ({ f, name: words(f.name) })).filter((x) => x.name.trim())
  const out: Record<string, string> = {}
  for (const { text } of fitting) {
    const said = words(text)
    // The field it names first; of two that begin there, the longer name.
    const about = named.filter((x) => said.includes(x.name)).sort((a, b) => said.indexOf(a.name) - said.indexOf(b.name) || b.name.length - a.name.length)[0]?.f
    if (about?.writable && !out[about.id] && !String(values[about.id] ?? '').trim()) out[about.id] = `${about.required ? '' : 'Không bắt buộc, nhưng '}${about.required ? T('nguoiDuyet') : t('nguoiDuyet')} hay hỏi mục này: “${text}”.`
  }
  return out
}

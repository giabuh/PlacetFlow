// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The lines the lessons page and the request form show. Pure; the organization's words come from core/terms.ts, called at use.
import { T, t } from '../../core/terms.ts'

export const SHOWN = 3

export function countLine({ count, tuChoi, boSung }) {
  const split = [tuChoi && `${tuChoi} từ chối`, boSung && `${boSung} bổ sung`].filter(Boolean).join(', ')
  return `${count} lần${split ? ` (${split})` : ''}`
}

export const topLine = (list) => (list?.length ? list.map((x) => `${x.label ?? x.code ?? x.id} (${x.count})`).join(', ') : '—')

export const evidenceLine = ({ hits, matched }) => `${hits} trong ${matched} ${t('deNghi')} như vậy trong 12 tháng đã bị trả về vì lý do này`

export function ruleState({ rule, hidden }) {
  if (rule) return { tone: 'good', text: `Đã thành luật (phiên bản ${rule.version})` }
  return hidden ? { tone: 'neutral', text: 'Đã ẩn' } : { tone: 'wait', text: `${T('nguoiGui')} thấy` }
}

// The warnings for the category now chosen on the form, or those that name no category; at most SHOWN.
export function matchingWarnings(items, values, fields) {
  const chosen = fields?.category ? values?.[fields.category] : undefined
  return (items ?? []).filter((i) => !i.categories?.length || (chosen && i.categories.includes(chosen))).slice(0, SHOWN)
}

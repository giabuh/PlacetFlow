// SPDX-License-Identifier: Apache-2.0
// What the check of a request is called, and who found it: the process's own rules, or a model that really read the content.
// Every screen, answer and tool takes both from here, so a result of rules is never told as the opinion of an AI.
import type { RuleResult } from '../sources/types.ts'
import type { ScreeningAiResult, ScreeningVerdict, ScreeningVerdictResult, VerdictBy } from './types.ts'

const LABEL: Record<string, string> = { 'hop-le': 'Không thấy vấn đề', 'can-luu-y': 'Cần xem kỹ', 'khong-du-dieu-kien': 'Không đủ điều kiện', 'khong-kha-dung': 'Chưa có nhận xét' }

export const verdictLabel = (verdict: unknown, by?: unknown): string =>
  (verdict === 'hop-le' && by !== 'ai' ? 'Đạt quy tắc' : LABEL[verdict as string] ?? (verdict ? String(verdict) : 'chưa kiểm tra'))

// Requests screened before aiBoi was kept: the sentence the worker wrote tells. Only a model's opinion was worded these ways, apart
// from the warnings the code gives without asking one.
const BY_CODE = /câu nhắm vào hệ thống\/AI|yêu cầu AI đọc tệp nhưng|Không đọc được tệp đính kèm/
export function verdictBy(v: Record<string, unknown>): VerdictBy {
  if (v.aiBoi === 'ai' || v.aiBoi === 'luat') return v.aiBoi
  const review = String(v.aiReview ?? '')
  if (v.aiVerdict === 'hop-le') return review.includes('AI không thấy') ? 'ai' : 'luat'
  return v.aiVerdict === 'can-luu-y' && !BY_CODE.test(review) ? 'ai' : 'luat'
}

const UNREAD = 'Nội dung chưa được đọc trước, người duyệt tự đọc.'
// ai: undefined = the process has no AI step, null = nobody read the content (no model, or it failed), else {flag, reason}.
// The sentence says the result of the rules first; rulesRan false: the process has none. `by` is who the verdict comes from.
export function verdictFrom(rule: RuleResult, ai: ScreeningAiResult | null | undefined, rulesRan = true): ScreeningVerdictResult {
  const notes: string[] = []
  const read = Boolean(ai && ai.boi !== 'luat')
  if (!rule.ok) notes.push(`Không đủ điều kiện: ${rule.reasons.join('; ')}.`)
  else if (rulesRan) notes.push('Đủ điều kiện theo quy tắc của quy trình.')
  if (ai === null) notes.push(UNREAD)
  else if (ai?.flag) notes.push(`${read ? 'Trợ lý AI thấy cần xem kỹ' : 'Cần xem kỹ'}: ${ai.reason}`)
  else if (read) notes.push('Trợ lý AI đã đọc nội dung và không thấy vấn đề.')
  const verdict: ScreeningVerdict = !rule.ok ? 'khong-du-dieu-kien' : ai === null ? 'khong-kha-dung' : ai?.flag ? 'can-luu-y' : 'hop-le'
  return { verdict, review: notes.join(' ') || 'Không có gì cần kiểm tra.', by: rule.ok && read ? 'ai' : 'luat' }
}

// SPDX-License-Identifier: Apache-2.0
// What the check of a request is called, and who found it: the process's own rules, or a model that really read the content.
// Every screen, answer and tool takes both from here, so a result of rules is never told as the opinion of an AI.
import type { VerdictBy } from './types.ts'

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

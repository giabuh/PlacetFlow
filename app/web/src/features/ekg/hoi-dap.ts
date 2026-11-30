// SPDX-License-Identifier: Apache-2.0
// Words of the Hỏi đáp page (spec 9, D5): pure, so the render tests and the page share them.
import type { HoiDapStepSummary } from '../../../../server/ekg/types.ts'

export const MAX = 500
export const MIN = 3
export const EXAMPLES = [
  'Năm nay đơn vị mình đã chi bao nhiêu, cho nhà cung cấp nào nhiều nhất?',
  'Ngân sách năm nay của đơn vị mình còn bao nhiêu?',
  'Quý này so với quý trước, đơn vị mình chi thế nào?',
  'Vì sao đề nghị của đơn vị mình hay bị từ chối?',
  'Có đề nghị nào giống in ấn tài liệu sự kiện không?',
]
export const BADGE: Record<string, string> = { ai: 'AI trả lời, đã đối chiếu số liệu', mau: 'Câu trả lời mẫu', 'tra-thang': 'Trả lời thẳng từ dữ liệu, không qua AI' }
export const SEARCH_NOTE: Record<string, string> = { semantic: 'Tìm theo nghĩa', keyword: 'Tìm theo chữ' }
export const TOO_FAST = 'Bạn hỏi hơi nhanh, hãy đợi một phút rồi hỏi tiếp.'

export const canAsk = (question: string, busy: boolean): boolean => !busy && question.trim().length >= MIN

// What the alert says for a failed call: the server's own sentence, else a generic one; a 429 has its fixed wording.
export const errorText = (e: unknown): string => ((e as { status?: number } | null)?.status === 429 ? TOO_FAST : (e as { body?: { message?: string } } | null)?.body?.message || 'Chưa trả lời được, hãy thử lại sau.')

// "(n kết quả)" after the label of a step.
export const stepText = (s: Pick<HoiDapStepSummary, 'label' | 'count'>): string => `${s.label} (${s.count} kết quả)`

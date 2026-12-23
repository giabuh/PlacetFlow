// SPDX-License-Identifier: Apache-2.0
// Where a request stands, told to its sender: one sentence, what it means for them, and the words of whoever decided. Pure, so the
// wording is tested without a page.
import { ref } from 'vue'
import type { RequestGuidance } from '../../../../server/requests/types.ts'
import type { PlannedStep } from '../../../../server/workflow/types.ts'
import { t, T } from '../../core/terms.ts'
import { date } from '../../core/format.ts'
import { holderOf, standsAt, toneOf, type Tone } from '../../ui/status.ts'

export type RequestState = { tone: Tone; title: string; text?: string; quote?: string }
export type TimelineLike = { status: string; done: boolean; running: boolean; taskId: string | null; waitingSince: string | null; overdue: boolean; documentId: string | null
  steps: Pick<PlannedStep, 'name' | 'state' | 'byName' | 'at' | 'decision' | 'comment' | 'issue'>[]; guidance?: RequestGuidance }

const DAY = 864e5
const CALM = 'Bạn chưa cần làm gì.'

export function stateOf(tl: TimelineLike, noun: string, now = Date.now()): RequestState {
  const last = tl.steps.findLast((s) => s.state === 'done' && !s.issue)
  const who = last?.byName || holderOf(last?.name ?? '') || T('nguoiDuyet')
  const on = date(last?.at) && ` ngày ${date(last?.at)}`
  const holder = tl.guidance?.holder
  const problem = (tl.guidance?.problem || holder) && tl.guidance!.summary
  const tone = toneOf('request', tl), quote = last?.comment || undefined
  if (tl.done) {
    if (tl.status === 'Đã rút lại') return { tone, title: `Bạn đã rút lại ${noun} này`, text: 'Không ai phải xử lý nữa.' }
    if (tl.status === 'Đã thu hồi') return { tone, title: `${T('vanBan')} đã bị thu hồi`, text: problem || undefined }
    if (tone === 'bad') return { tone, title: `${who} đã từ chối${on}`, quote, ...(!quote && { text: 'Không có lý do kèm theo.' }) }
    if (tone !== 'good') return { tone, title: `${tl.status}, không có quyết định nào` }
    return { tone, title: `${tl.status}${on}`, quote, text: problem || (tl.documentId ? `${T('vanBan')} đã được cấp.` : undefined) }
  }
  if (tl.taskId) return { tone, title: last?.decision === 'bo-sung' ? `${who} cần bạn bổ sung` : 'Cần bạn bổ sung', quote: last?.decision === 'bo-sung' ? quote : undefined }
  if (tl.running) return { tone, title: last?.decision === 'duyet' ? 'Đã duyệt, hệ thống đang hoàn tất' : 'Hệ thống đang kiểm tra', text: `Thường xong trong ít phút. ${CALM}` }
  const since = Date.parse(tl.waitingSince ?? '')
  const title = `${standsAt(tl.status, holder)}${Number.isFinite(since) ? ` từ ${date(since)}` : ''}`
  if (problem) return { tone, title, text: problem }
  if (tl.overdue) return { tone: 'wait', title, text: `Đã chờ ${Math.floor((now - since) / DAY)} ngày, chậm hơn thường lệ. Bạn có thể hỏi ${holderOf(tl.status) || `${t('donVi')} xử lý`}.` }
  return { tone, title, text: CALM }
}

// The request this person sent a moment ago: its page says so once, until they leave it.
export const justSent = ref('')

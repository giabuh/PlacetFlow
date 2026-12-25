// SPDX-License-Identifier: Apache-2.0
// Where a request stands, told to its sender: one sentence, what it means for them, and the words of whoever decided. Pure, so the
// wording is tested without a page.
import { ref } from 'vue'
import type { RequestGuidance, RequestTimelineResponse } from '../../../../server/requests/types.ts'
import type { PlannedStep } from '../../../../server/workflow/types.ts'
import { t, T } from '../../core/terms.ts'
import type { RecordRow } from '../../../../server/workspaces/types.ts'
import { date, dateTime } from '../../core/format.ts'
import { standsAt, toneOf, waitsForSender, type Tone } from '../../ui/status.ts'

export type RequestState = { tone: Tone; title: string; text?: string; quote?: string; icon?: string }
export type TimelineLike = { status: string; done: boolean; running: boolean; taskId: string | null; waitingSince: string | null; overdue: boolean; documentId: string | null
  steps: Pick<PlannedStep, 'name' | 'state' | 'byName' | 'at' | 'decision' | 'comment' | 'issue' | 'supplement'>[]; guidance?: RequestGuidance; passedOver?: RequestTimelineResponse['passedOver'] }

const DAY = 864e5
const CALM = 'Bạn chưa cần làm gì.'

// The decisions so far, without what the sender answered and the paper.
export const decided = <S extends Pick<PlannedStep, 'state' | 'issue' | 'supplement'>>(steps: S[]): S[] => steps.filter((s) => s.state === 'done' && !s.issue && !s.supplement)
// Why nobody of a level below was asked. The reason says that a budget is exceeded, never by how much (D72).
export function passedText({ passedOver: p, guidance }: Pick<TimelineLike, 'passedOver' | 'guidance'>): string {
  if (!p) return ''
  const reason = p.reason.charAt(0).toLocaleLowerCase('vi') + p.reason.slice(1)
  return `${guidance?.holder ? `Do ${guidance.holder.name} duyệt, không` : 'Không'} cần qua ${p.steps.map((s) => `bước “${s}”`).join(', ')}, vì: ${reason}.`
}
// How something is still changed or added after sending. again: the sender may send it again after taking it back.
export function howToChange(tl: Pick<RequestTimelineResponse, 'done' | 'running' | 'taskId' | 'canWithdraw' | 'asksMore' | 'steps' | 'guidance'>, again: boolean): string {
  if (tl.done || tl.taskId) return ''
  if (tl.canWithdraw && again) return 'Muốn sửa hoặc thêm gì? Rút lại rồi gửi lại, nội dung được điền sẵn.'
  if (tl.running) return ''
  const who = tl.guidance.holder?.name ?? t('nguoiDuyet'), way = tl.asksMore ? `nhờ ${who} yêu cầu bổ sung` : `báo cho ${who}`
  return `${!tl.canWithdraw && decided(tl.steps).length ? 'Đã có người xử lý nên không rút lại được nữa. ' : ''}Muốn sửa hoặc thêm gì, hãy ${way}.`
}

export function stateOf(tl: TimelineLike, noun: string, now = Date.now()): RequestState {
  const last = decided(tl.steps).at(-1)
  const who = last?.byName || T('nguoiDuyet')
  const on = date(last?.at) && ` ngày ${date(last?.at)}`
  const holder = tl.guidance?.holder
  const problem = (tl.guidance?.problem || holder?.instead) && tl.guidance!.summary
  const tone = toneOf('request', tl), quote = last?.comment || undefined
  if (tl.done) {
    if (tl.status === 'Đã rút lại') return { tone, title: `Bạn đã rút lại ${noun} này`, text: 'Không ai phải xử lý nữa.' }
    if (tl.status === 'Đã thu hồi') return { tone, title: `${T('vanBan')} đã bị thu hồi`, text: problem || undefined }
    if (tone === 'bad') return { tone, title: `${who} đã từ chối${on}`, quote, ...(!quote && { text: 'Không có lý do kèm theo.' }) }
    if (tone !== 'good') return { tone, title: `${tl.status}, không có quyết định nào` }
    return { tone, title: `${tl.status}${on}`, quote, text: problem || (tl.documentId ? `${T('vanBan')} đã được cấp.` : undefined) }
  }
  if (tl.taskId) return { tone, title: last?.decision === 'bo-sung' ? `${who} cần bạn bổ sung` : 'Cần bạn bổ sung', quote: last?.decision === 'bo-sung' ? quote : undefined }
  if (tl.running && last?.decision === 'bo-sung') return { tone, title: 'Đã nhận phần bổ sung, hệ thống đang kiểm tra', text: `Sau đó ${last.byName || t('nguoiDuyet')} xem lại. ${CALM}` }
  if (tl.running) return { tone, title: last?.decision === 'duyet' ? 'Đã duyệt, hệ thống đang hoàn tất' : 'Hệ thống đang kiểm tra', text: `Thường xong trong ít phút. ${CALM}` }
  const since = Date.parse(tl.waitingSince ?? '')
  const title = standsAt(tl.status, holder, Number.isFinite(since) ? ` từ ${date(since)}` : '')
  if (problem) return { tone, title, text: problem }
  const passed = passedText(tl) && `${passedText(tl)} `
  if (tl.overdue) return { tone: 'wait', title, text: `${passed}Đã chờ ${Math.floor((now - since) / DAY)} ngày, chậm hơn thường lệ. Bạn có thể hỏi ${holder?.name ?? `${t('donVi')} xử lý`}.` }
  return { tone, title, text: passed + CALM }
}

// The same for whoever handles or manages the case, and for a step that waits for the reader (its sender or not). automatic: no step is open,
// the system works. steps: who ended it, when that was the reader, and whether it waits for the sender.
type StepLike = { state: string; byName?: string; decision?: string | null; comment?: string; issue?: boolean; supplement?: boolean }
export function caseState(row: Pick<RecordRow, 'outcome' | 'step' | 'holder' | 'since' | 'endedAt' | 'ending' | 'taskId'>, automatic: boolean, steps: StepLike[] = []): RequestState {
  const from = row.since ? ` từ ${dateTime(row.since)}` : '', on = date(row.endedAt) && ` ngày ${date(row.endedAt)}`
  const last = steps.findLast((s) => s.state === 'done' && !s.issue), mine = last?.byName === 'Bạn' ? last : undefined
  if (row.outcome === 'rejected' && mine?.decision === 'tu-choi') return { tone: 'bad', title: `Bạn đã từ chối${on}`, quote: mine.comment || undefined }
  if (row.outcome === 'approved' && mine?.decision === 'duyet') return { tone: 'good', title: `Bạn đã duyệt${on}`, quote: mine.comment || undefined }
  if (row.outcome !== 'open') return { tone: ({ approved: 'good', rejected: 'bad', cancelled: 'neutral', withdrawn: 'neutral' } as const)[row.outcome], title: row.outcome === 'withdrawn' ? `${T('nguoiGui')} đã rút lại${on}` : `${row.ending}${on}` }
  if (!row.step || automatic) return { tone: 'system', title: 'Hệ thống đang xử lý', text: 'Thường xong trong ít phút.' }
  if (row.taskId) return { tone: 'wait', icon: 'bell', title: `Đang chờ bạn: ${row.step.name}`, text: from && `Chờ${from}.` }
  if (steps.some((s) => s.state === 'current' && s.supplement)) return { tone: 'wait', title: waitsForSender(from) }
  return { tone: 'current', title: standsAt(row.step.name, row.holder, from) }
}

// The lists read a request at another moment than its page does. Another holder is news too: a review nobody else could decide goes to the
// next level while its status stays the same.
type Standing = Pick<RequestTimelineResponse, 'status' | 'done' | 'running' | 'taskId'> & { guidance?: RequestGuidance }
const standing = (r: Standing) => JSON.stringify([r.status, r.done, r.running, r.taskId ?? null, r.guidance?.holder ?? null])
export const keepsUp = (list: () => (Standing & { process_instance_id: string })[], refresh: () => unknown) => (found: Standing & { processInstanceId: string }): void => {
  const row = list().find((r) => r.process_instance_id === found.processInstanceId)
  if (row && standing(row) !== standing(found)) refresh()
}

// The request this person sent a moment ago: its page says so once, until they leave it.
export const justSent = ref('')

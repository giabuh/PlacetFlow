// SPDX-License-Identifier: Apache-2.0
// One mapping from process states to badge tones, so every screen colours the same state the same way.

import { holderText, type Holder } from '../../../server/requests/holder.ts'
import { t } from '../core/terms.ts'
export { verdictLabel } from '../../../server/requests/verdict.ts'
export const DOCUMENT_LABEL: Record<string, string> = { 'hop-le': 'Còn hiệu lực', 'het-han': 'Hết hạn', 'da-thu-hoi': 'Đã thu hồi' }

// How much approving would cost the organization (the knowledge graph's impact level, advisory).
export const IMPACT_LABEL: Record<string, string> = { thap: 'Thấp', 'trung-binh': 'Trung bình', cao: 'Cao', 'nghiem-trong': 'Nghiêm trọng' }

export type Tone = 'current' | 'system' | 'good' | 'wait' | 'bad' | 'neutral'
export type ToneKind = 'request' | 'handled' | 'preflight' | 'lookup' | 'deploy' | 'service' | 'account' | 'impact' | 'verdict' | 'document'
export type RequestStatusLike = { done?: boolean; running?: boolean; status: string; taskId?: string | null; guidance?: { holder?: Holder } }
export type HandledLike = { waitingFor?: string | null; ending?: string | null; holder?: Holder | null; withSender?: boolean }
export type PreflightLike = { missing?: unknown[]; verdict?: string | null }
export type DeployLike = { replaces?: unknown }
export type TimelineStepLike = { state: string; decision?: string | null; issue?: boolean }
export type RuleCheckLike = { ok?: boolean; reasons?: (string | null | undefined)[] | null }
export type RuleVerdict = { tone: Tone; label: string; reasons: string[] }

const VERDICT_TONE: Record<string, Tone> = { 'hop-le': 'good', 'can-luu-y': 'wait', 'khong-du-dieu-kien': 'bad' }
const DOCUMENT_TONE: Record<string, Tone> = { 'hop-le': 'good', 'het-han': 'wait', 'da-thu-hoi': 'bad', 'khong-xac-minh': 'bad', 'khong-ton-tai': 'bad' }
const IMPACT_TONE: Record<string, Tone> = { thap: 'good', 'trung-binh': 'wait', cao: 'bad', 'nghiem-trong': 'bad' }

// The tones of Giao diện V2 (docs/design/DESIGN_SYSTEM.md): blue a step waiting on a person, grey dashed a step the
// system runs by itself, green done or approved, amber a condition or a supplement, red only a refusal, a revocation or an
// error, light grey not reached yet.
export const TONES: readonly Tone[] = ['current', 'system', 'good', 'wait', 'bad', 'neutral']

// kind 'request' takes a request row ({ done, running, status, taskId? }): while it runs, an automated step is grey, the
// requester's own supplement task (taskId) amber, a person's review blue. 'handled' takes an inbox handled row ({ waitingFor, ending });
// 'preflight' a draft check ({ missing, verdict }); 'lookup' whether a linked record was found; 'deploy' an upload preview
// ({ replaces }); 'service' and 'account' a boolean health/enabled flag. The others take the state id.
export function toneOf(kind: ToneKind, value: unknown): Tone {
  if (kind === 'request') {
    if ((value as RequestStatusLike).done) return ({ 'Đã duyệt': 'good', 'Hoàn thành': 'good', 'Từ chối': 'bad', 'Đã thu hồi': 'bad' } as Record<string, Tone>)[(value as RequestStatusLike).status] ?? 'neutral'
    return (value as RequestStatusLike).running ? 'system' : (value as RequestStatusLike).taskId ? 'wait' : 'current'
  }
  if (kind === 'handled') {
    const { waitingFor, ending, withSender } = value as HandledLike ?? {}
    return ending ? toneOf('request', { done: true, status: ending }) : withSender ? 'wait' : waitingFor === 'Đang xử lý tự động' ? 'system' : 'current'
  }
  if (kind === 'preflight') return (value as PreflightLike | null | undefined)?.missing?.length ? 'wait' : toneOf('verdict', (value as PreflightLike | null | undefined)?.verdict)
  if (kind === 'lookup') return value ? 'good' : 'wait'
  if (kind === 'deploy') return (value as DeployLike | null | undefined)?.replaces ? 'wait' : 'good'
  if (kind === 'service' || kind === 'account') return value ? 'good' : 'bad'
  if (kind === 'impact') return IMPACT_TONE[value as string] ?? 'neutral'
  return (kind === 'verdict' ? VERDICT_TONE : DOCUMENT_TONE)[value as string] ?? 'neutral'
}

// Where a handled case is now: its ending, or the step it waits for.
export const handledNow = ({ waitingFor, ending, holder, withSender }: HandledLike): string => ending ?? (withSender ? waitsForSender() : !waitingFor || waitingFor === 'Đang xử lý tự động' ? 'Đang xử lý tự động' : standsAt(waitingFor, holder))

// The tone of one timeline step ({ state, decision? }, see UiStepper) and, when the timeline's graph is known, its node:
// the issuing step is the system's, a step that may not happen ('maybe') is a condition.
export function stepTone(step: TimelineStepLike, node: { issue?: boolean } | null = null): Tone {
  if (step.state === 'done') return step.decision === 'tu-choi' ? 'bad' : step.decision === 'bo-sung' ? 'wait' : 'good'
  if (step.issue || node?.issue) return 'system'
  return ({ current: 'current', maybe: 'wait' } as Record<string, Tone>)[step.state] ?? 'neutral'
}

// Where an open step is: with whom, as the server says it, else its name. from: " từ <a time>".
export const standsAt = (step: string, holder?: Holder | null, from = ''): string => holder ? holderText(holder, from) : `Đang ở bước “${step}”${from}`

// The same step for everybody but its sender, who reads "Cần bạn bổ sung".
export const waitsForSender = (from = ''): string => `Chờ ${t('nguoiGui')} bổ sung${from}`

// The state of a request row or timeline ({ done, running, status, taskId? }) for its sender: the outcome, or who has it now. taskId is
// the sender's own task.
export function requestStatus(r: RequestStatusLike): string {
  if (r.done) return r.status
  return r.running ? 'Đang xử lý tự động' : r.taskId ? 'Cần bạn bổ sung' : standsAt(r.status, r.guidance?.holder)
}

// The screening rule's result as a badge: null (no rule ran) shows no card; a failed check needs at least one reason,
// otherwise the screening has not produced a result yet and is never shown as "Không đạt".
export function ruleVerdict(rule: RuleCheckLike | null | undefined): RuleVerdict | null {
  if (!rule) return null
  const reasons = rule.ok ? [] : (rule.reasons ?? []).filter(Boolean) as string[]
  if (rule.ok) return { tone: 'good', label: 'Đạt', reasons }
  return reasons.length ? { tone: 'bad', label: 'Không đạt', reasons } : { tone: 'neutral', label: 'Chưa có kết quả', reasons }
}

// SPDX-License-Identifier: Apache-2.0
// "Cần xem trước khi quyết định": what the rules, the organization's data, the assistant and an earlier supplement found, as one list with
// the worst first, and one sentence above it. A failed rule leads whatever the others say.
import type { ImpactPathNode } from '../../../../server/tro-ly/types.ts'
import type { TaskImpactResponse } from '../../../../server/ekg/types.ts'
import type { VerdictBy } from '../../../../server/requests/types.ts'
import { t, T } from '../../core/terms.ts'
import { dateTime } from '../../core/format.ts'
import { verdictLabel, type RuleVerdict, type Tone } from '../../ui/status.ts'
import { pathText, stale } from '../ekg/impact.ts'
import { gon } from '../tro-ly/gon.ts'

export type Point = { id: string; tone: 'bad' | 'wait' | 'neutral'; text: string; source: string; proof?: string; aiNgoai?: boolean }
export type Review = { points: Point[]; conclusion: { tone: Tone; text: string } | null; checked: { id: string; text: string; aiNgoai?: boolean }[]; rest: TaskImpactResponse['factors'] }
export type ReviewInput = {
  rule: RuleVerdict | null
  impact: TaskImpactResponse | null
  ai: { verdict: string; review: string; by: VerdictBy; aiNgoai?: boolean } | null
  changes?: { name?: string }[]
  reply?: string // what the sender said with the last supplement
  escalation?: string | null
  issueError?: unknown
}

const DATA = 'Dữ liệu tổ chức'
const WEIGHT = { bad: 0, wait: 1, neutral: 2 }
const LEVEL: Record<string, Point['tone']> = { 'nghiem-trong': 'bad', cao: 'wait', 'trung-binh': 'wait' }

export function reviewOf({ rule, impact, ai, changes = [], reply, escalation, issueError }: ReviewInput): Review {
  const points: Point[] = [], rest: Review['rest'] = []
  if (issueError) points.push({ id: 'chua-cap', tone: 'bad', text: `Chưa cấp được ${t('vanBan')}: ${String(issueError)}`, source: 'Hệ thống' })
  const failed = rule?.tone === 'bad'
  if (failed) rule!.reasons.forEach((text, i) => points.push({ id: i ? `kiem-tra-luat-${i}` : 'kiem-tra-luat', tone: 'bad', text, source: 'Quy tắc' }))
  for (const f of impact?.factors ?? []) {
    if (f.code === 'budget.usage') continue // the line of the budget says it with its figures
    const tone = f.level && LEVEL[f.level]
    if (tone) points.push({ id: `chuoi-${f.code}`, tone, text: f.text, source: DATA, proof: pathText(f.path ?? []) })
    else rest.push(f)
  }
  for (const chip of impact?.goiY?.chips ?? []) {
    if (chip.muc !== 'chan' && chip.muc !== 'luu-y') continue
    const gia = impact!.goiY.gia
    if (chip.ma === 'gia' && gia) {
      points.push({ id: 'gia', tone: chip.muc === 'chan' ? 'bad' : 'wait', source: DATA, proof: pathText(chip.canCu as ImpactPathNode[]),
        text: gia.chenh >= 1 ? `Số tiền gấp ${String(Math.round((1 + gia.chenh) * 10) / 10).replace('.', ',')} lần mức thường gặp của khoản cùng loại (${gon(gia.trungVi)}).`
          : `Số tiền cao hơn mức thường gặp của khoản cùng loại ${Math.round(gia.chenh * 100)}% (${gon(gia.trungVi)}).` })
    }
    if (chip.ma === 'nguon.cu') points.push({ id: 'nguon-cu', tone: 'wait', source: DATA, text: `${chip.nhan}: số liệu bên dưới có thể chưa mới.`, proof: (chip.canCu as ImpactPathNode[][]).map(pathText).join(' · ') })
  }
  const who = ai?.by === 'ai' ? 'Trợ lý AI' : 'Kiểm tra tự động'
  // A failed rule is told by itself; the check only repeats it.
  const says = ai && !(failed && ai.by !== 'ai') && ai.verdict !== 'hop-le' ? ai : null
  if (says) points.push({ id: 'ai-tham-dinh', tone: says.verdict === 'khong-du-dieu-kien' ? 'bad' : says.verdict === 'can-luu-y' ? 'wait' : 'neutral', text: says.review, source: who, aiNgoai: says.aiNgoai })
  if (changes.length) points.push({ id: 'da-bo-sung', tone: 'neutral', text: `${T('nguoiGui')} vừa sửa: ${changes.map((c) => c.name).filter(Boolean).join(', ')}.`, source: 'Bổ sung' })
  if (reply) points.push({ id: 'tra-loi', tone: 'neutral', text: `${T('nguoiGui')} nhắn: “${reply}”`, source: 'Bổ sung' })
  if (escalation) points.push({ id: 'chuyen-cap', tone: 'neutral', text: `Chuyển lên bước này vì: ${escalation}`, source: T('quyTrinh') })
  // The budget is told whatever it says: it is what an expense is weighed against.
  const b = impact?.budget, usage = impact?.factors.find((f) => f.code === 'budget.usage')
  if (b) {
    const used = Math.floor(((b.approved + b.amount) / b.limit) * 100 + 1e-9), name = usage?.path?.flatMap((s) => ('node' in s && s.node?.startsWith('Budget:') ? [s.label] : []))[0] ?? 'Ngân sách'
    points.push({ id: 'chuoi-budget.usage', tone: used > 100 ? 'bad' : (usage?.level && LEVEL[usage.level]) || 'neutral', source: DATA, proof: pathText(usage?.path ?? []),
      text: `Nếu duyệt, ${name} dùng từ ${gon(b.approved)} lên ${gon(b.approved + b.amount)} trên ${gon(b.limit)} (${used}%).` })
  }
  points.sort((a, b) => WEIGHT[a.tone] - WEIGHT[b.tone])

  const goiY = impact?.goiY
  const open = points.filter((p) => p.tone !== 'neutral').length
  const passed = rule?.tone === 'good' || ai?.verdict === 'hop-le' || goiY?.muc === 'ok'
  const conclusion: Review['conclusion'] = failed ? { tone: 'bad', text: `Không đạt quy tắc của ${t('quyTrinh')}` }
    : goiY?.muc === 'chan' ? { tone: 'bad', text: goiY.ketLuan }
      : goiY?.muc === 'luu-y' ? { tone: 'wait', text: goiY.ketLuan }
        : open ? { tone: points[0]?.tone === 'bad' ? 'bad' : 'wait', text: `Có ${open} điểm cần xem` }
          : passed ? { tone: 'good', text: 'Đủ điều kiện, không có điểm cần lưu ý' }
            : rule || ai || impact ? { tone: 'neutral', text: `Chưa kiểm tra được trước, bạn đọc kỹ ${t('hoSo')}` } : null
  const checked = [
    ...(rule && !failed ? [{ id: 'kiem-tra-luat', text: `Quy tắc: ${rule.label}` }] : []),
    ...(ai && !says && !(failed && ai.by !== 'ai') && !(rule && ai.by !== 'ai') ? [{ id: 'ai-tham-dinh', text: `${who}: ${verdictLabel(ai.verdict, ai.by)}`, aiNgoai: ai.aiNgoai }] : []),
    ...(impact ? [{ id: 'du-lieu-luc', text: `${DATA}: ${impact.syncedAt ? `đọc lúc ${dateTime(impact.syncedAt)}${stale(impact.syncedAt) || impact.syncError ? ', có thể chưa mới' : ''}` : 'chưa đồng bộ lần nào'}` }] : []),
  ]
  return { points, conclusion, checked, rest }
}
// Whether the case had better go back to its sender than be approved.
export const sendBack = (rule: RuleVerdict | null, impact: TaskImpactResponse | null): boolean => rule?.tone === 'bad' || impact?.goiY?.nut === 'tra-lai'

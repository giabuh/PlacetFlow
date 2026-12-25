// SPDX-License-Identifier: Apache-2.0
// "Cần xem trước khi quyết định": what the rules, the organization's data, the assistant and an earlier supplement found, as one list with
// the gravest first, and one sentence above it. A failed rule leads whatever the others say, what is missing follows it, and a grave point is
// never told beside the advice to approve. Only what is grave stands before the content of the request (isFirst).
import type { ImpactPathNode } from '../../../../server/tro-ly/types.ts'
import type { TaskImpactResponse } from '../../../../server/ekg/types.ts'
import type { VerdictBy } from '../../../../server/requests/types.ts'
import type { EmptyField } from '../../../../server/workflow/types.ts'
import { T as LIMITS } from '../../../../server/ekg/thresholds.ts'
import { t, T } from '../../core/terms.ts'
import { dateTime } from '../../core/format.ts'
import { verdictLabel, type RuleVerdict, type Tone } from '../../ui/status.ts'
import { pathText, stale } from '../ekg/impact.ts'
import { gon } from '../tro-ly/gon.ts'

// source: named beside a point without a proof. That the organization's data say so is told once, in the last line.
export type Point = { id: string; tone: 'bad' | 'wait' | 'neutral'; grave?: boolean; text: string; source: string; proof?: string; aiNgoai?: boolean }
// Which button leads: approving, asking the sender, or none while there is something to read closely.
export type Lead = 'approve' | 'ask' | 'none'
export type Review = { points: Point[]; lead: Lead; conclusion: { tone: Tone; text: string } | null; checked: { id: string; text: string; aiNgoai?: boolean }[]; rest: TaskImpactResponse['factors']; gravest?: Gravest }
// The gravest point in its first sentence, said again where the case is approved.
export type Gravest = { tone: 'bad' | 'wait'; text: string }
const firstSentence = (text: string): string => /^.+?(?:[\p{Ll}\d)”"%]|\p{L}{4})\.(?=\s)/u.exec(text)?.[0] ?? text
export type ReviewInput = {
  rule: RuleVerdict | null
  impact: TaskImpactResponse | null
  ai: { verdict: string; review: string; by: VerdictBy; aiNgoai?: boolean } | null
  changes?: { name?: string }[]
  reply?: string // what the sender said with the last supplement
  escalation?: string | null
  empty?: EmptyField[] // what the sender left empty
  issueError?: unknown
  model?: boolean // one is connected. Without it nobody was going to read the text, so nothing is said of that (D57).
  approvedAt?: string | null // when this person approved it before, if that was their last word on it
  revisedAt?: string // the last supplement
}

export const DATA = 'Dữ liệu tổ chức'
// That the person decided on it before comes first, then the failed rules and what is missing, then the rest by how grave it is.
// That more is waiting than is left of the budget weighs on the decision, though it is no consequence of this one.
const PLACE: Record<string, number> = { 'da-duyet': 0, 'chua-cap': 0, 'con-thieu': 2, 'chua-giai-thich': 5, 'chuoi-budget.crowded': 5 }
const weightOf = (p: Point): number => PLACE[p.id] ?? (p.id.startsWith('kiem-tra-luat') ? 1 : p.tone === 'bad' ? 3 : p.grave ? 4 : p.tone === 'wait' ? 6 : 7)
export const isFirst = (p: Point): boolean => weightOf(p) < 6
// An empty field that was to say why is worth a question; any other optional field may stay empty.
const EXPLAINS = /thuyết minh|giải trình|diễn giải|lý do/i
const LEVEL: Record<string, Point['tone']> = { 'nghiem-trong': 'bad', cao: 'wait', 'trung-binh': 'wait' }
const GRAVE = new Set<string | null | undefined>(['nghiem-trong', 'cao'])

// The way to a point begins at the case that is open, which needs no naming.
const why = (path: ImpactPathNode[] | undefined): string => pathText((path ?? []).filter((s, i) => i || !('node' in s && s.node?.startsWith('Request:'))))

// Names in one line; "(nếu có)" is said to the sender, not to whoever misses it.
export const namesOf = (fields: EmptyField[]): string => fields.map((f) => (f.name || f.id).replace(/\s*\(nếu có\)$/i, '')).join(', ')

export function reviewOf({ rule, impact, ai, changes = [], reply, escalation, issueError, approvedAt, revisedAt, empty = [], model }: ReviewInput): Review {
  const points: Point[] = [], rest: Review['rest'] = []
  const again = approvedAt ? `Bạn đã duyệt lúc ${dateTime(approvedAt)}; ` : ''
  if (issueError) points.push({ id: 'chua-cap', tone: 'bad', text: `${again ? `${again}quay lại vì chưa` : 'Chưa'} cấp được ${t('vanBan')}: ${String(issueError)}`, source: 'Hệ thống' })
  else if (again && revisedAt && revisedAt > approvedAt!) points.push({ id: 'da-duyet', tone: 'neutral', text: `${again}quay lại vì ${t('nguoiGui')} phải bổ sung.`, source: '' })
  else if (again && escalation) points.push({ id: 'da-duyet', tone: 'neutral', text: `${again}lên bước này vì: ${escalation}`, source: '' })
  const failed = rule?.tone === 'bad'
  if (failed) rule!.reasons.forEach((text, i) => points.push({ id: i ? `kiem-tra-luat-${i}` : 'kiem-tra-luat', tone: 'bad', text, source: 'Quy tắc' }))
  for (const f of impact?.factors ?? []) {
    if (f.code === 'budget.usage') continue // the line of the budget says it with its figures
    const tone = f.level && LEVEL[f.level]
    if (tone) points.push({ id: `chuoi-${f.code}`, tone, grave: GRAVE.has(f.level), text: f.text, source: DATA, proof: why(f.path) })
    else rest.push(f)
  }
  for (const chip of impact?.goiY?.chips ?? []) {
    const gia = impact!.goiY.gia
    if (chip.ma === 'gia' && gia && chip.muc !== 'ok') {
      points.push({ id: 'gia', tone: chip.muc === 'chan' ? 'bad' : 'wait', source: DATA, proof: why(chip.canCu as ImpactPathNode[]),
        text: gia.chenh >= 1 ? `Số tiền gấp ${String(Math.round((1 + gia.chenh) * 10) / 10).replace('.', ',')} lần mức thường gặp của khoản cùng loại (${gon(gia.trungVi)}).`
          : `Số tiền cao hơn mức thường gặp của khoản cùng loại ${Math.round(gia.chenh * 100)}% (${gon(gia.trungVi)}).` })
    }
    if (chip.ma === 'nguon.cu') points.push({ id: 'nguon-cu', tone: 'wait', source: DATA, text: `${chip.nhan}: số liệu bên dưới có thể chưa mới.`, proof: (chip.canCu as ImpactPathNode[][]).map(pathText).join(' · ') })
  }
  // Approving without what the process asks for is the approver's to know before, not after.
  const explains = (f: EmptyField) => !f.asked && EXPLAINS.test(f.name ?? '')
  const lacking = namesOf(empty.filter((f) => f.asked)), unsaid = namesOf(empty.filter(explains)), blank = namesOf(empty.filter((f) => !f.asked && !explains(f)))
  if (lacking) points.push({ id: 'con-thieu', tone: 'wait', grave: true, text: `${T('nguoiGui')} chưa gửi kèm: ${lacking}.`, source: '' })
  if (unsaid) points.push({ id: 'chua-giai-thich', tone: 'wait', text: `${T('nguoiGui')} để trống: ${unsaid}.`, source: '' })
  const who = ai?.by === 'ai' ? 'Trợ lý AI' : 'Kiểm tra tự động'
  // A failed rule is told by itself; the check only repeats it.
  const unread = ai?.verdict === 'khong-kha-dung'
  const says = ai && !(failed && ai.by !== 'ai') && ai.verdict !== 'hop-le' && !unread ? ai : null
  if (says) points.push({ id: 'ai-tham-dinh', tone: says.verdict === 'khong-du-dieu-kien' ? 'bad' : 'wait', text: says.review, source: who, aiNgoai: says.aiNgoai })
  if (changes.length) points.push({ id: 'da-bo-sung', tone: 'neutral', text: `${T('nguoiGui')} vừa sửa: ${changes.map((c) => c.name).filter(Boolean).join(', ')}.`, source: 'Bổ sung' })
  if (reply) points.push({ id: 'tra-loi', tone: 'neutral', text: `${T('nguoiGui')} trả lời: “${reply}”`, source: 'Bổ sung' })
  if (escalation && !points.some((p) => p.id === 'da-duyet' && p.text.includes(escalation))) points.push({ id: 'chuyen-cap', tone: 'neutral', text: `Chuyển lên bước này vì: ${escalation}`, source: T('quyTrinh') })
  // The budget is told whatever it says: it is what an expense is weighed against.
  const b = impact?.budget, usage = impact?.factors.find((f) => f.code === 'budget.usage')
  if (b) {
    const share = (n: number) => Math.floor((n / b.limit) * 100 + 1e-9), used = share(b.approved + b.amount), just = b.justApproved, all = share(b.approved + b.amount + (just?.amount ?? 0)), name = usage?.path?.flatMap((s) => ('node' in s && s.node?.startsWith('Budget:') ? [s.label] : []))[0] ?? 'Ngân sách'
    points.push({ id: 'chuoi-budget.usage', tone: all > 100 ? 'bad' : all >= LIMITS.usage.high * 100 ? 'wait' : 'neutral', grave: GRAVE.has(usage?.level), source: DATA, proof: why(usage?.path),
      text: `${name} sẽ dùng ${used}% nếu duyệt: từ ${gon(b.approved)} lên ${gon(b.approved + b.amount)} trên ${gon(b.limit)}.${just ? ` Chưa tính ${gon(just.amount)} bạn vừa duyệt${all === used ? '' : `, cộng vào là ${all}%`}.` : ''}` })
  }
  points.sort((a, b) => weightOf(a) - weightOf(b))

  const grave = points.find((p) => p.tone === 'bad' || p.grave)
  const goiY = impact?.goiY, serious = !!grave
  const open = points.filter((p) => p.tone !== 'neutral').length
  const passed = rule?.tone === 'good' || ai?.verdict === 'hop-le' || goiY?.muc === 'ok'
  const lead: Lead = failed || goiY?.nut === 'tra-lai' ? 'ask' : serious || goiY?.nut === 'xem' ? 'none' : 'approve'
  const conclusion: Review['conclusion'] = failed ? { tone: 'bad', text: `Không đạt quy tắc của ${t('quyTrinh')}` }
    : goiY?.muc === 'chan' ? { tone: 'bad', text: goiY.ketLuan }
      : goiY?.muc === 'xem-ky' ? { tone: 'wait', text: goiY.ketLuan }
        : serious ? { tone: points.some((p) => p.tone === 'bad') ? 'bad' : 'wait', text: grave.id === 'con-thieu' ? `Cần xem kỹ: chưa có ${lacking}` : 'Cần xem kỹ trước khi quyết định' }
          : unsaid ? { tone: 'wait', text: `Cần xem: chưa có ${unsaid}` }
          : goiY?.muc === 'luu-y' ? { tone: 'wait', text: goiY.ketLuan }
            : open ? { tone: 'wait', text: `Có ${open} điểm cần xem` }
              : passed ? { tone: 'good', text: 'Đủ điều kiện, không có điểm cần lưu ý' }
                : rule || impact || ai && (model || !unread) ? { tone: 'neutral', text: `Chưa kiểm tra được trước, bạn đọc kỹ ${t('hoSo')}` } : null
  const checked = [
    ...(blank ? [{ id: 'de-trong', text: `${T('nguoiGui')} để trống: ${blank}` }] : []),
    ...(rule && !failed ? [{ id: 'kiem-tra-luat', text: rule.tone === 'good' ? `Đúng quy tắc của ${t('quyTrinh')}` : `Quy tắc: ${rule.label}` }] : []),
    ...(unread && model && !failed ? [{ id: 'ai-tham-dinh', text: 'Nội dung chưa được kiểm tra trước, bạn tự đọc' }] : []),
    ...(ai && !says && !unread && !(failed && ai.by !== 'ai') && !(rule && ai.by !== 'ai') ? [{ id: 'ai-tham-dinh', text: `${who}: ${verdictLabel(ai.verdict, ai.by)}`, aiNgoai: ai.aiNgoai }] : []),
    ...(impact ? [{ id: 'du-lieu-luc', text: `${DATA}: ${impact.syncedAt ? `đọc lúc ${dateTime(impact.syncedAt)}${stale(impact.syncedAt) || impact.syncError ? ', có thể chưa mới' : ''}` : 'chưa đồng bộ lần nào'}` }] : []),
  ]
  // What is missing stands first to be asked for; the sheet of an approval repeats what is worse.
  const worst = points.find((p) => p.tone === 'bad') ?? grave
  return { points, lead, conclusion, checked, rest, ...(worst && { gravest: { tone: worst.tone === 'bad' ? 'bad' : 'wait', text: firstSentence(worst.text) } }) }
}

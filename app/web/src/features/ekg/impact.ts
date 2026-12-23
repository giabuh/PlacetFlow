// SPDX-License-Identifier: Apache-2.0
// What the impact panel shows, as plain functions of GET /api/tasks/:id/impact: the budget bar, a factor's evidence in
// words, the factors by dimension, whether the graph is stale, where the small graph's nodes sit, and when to load it,
// and the chain of what approving pulls along.
import type { HoiDapSimilarResponse, ImpactBudget, ImpactDimension, ImpactSummaryResponse, NarrateResult, TaskImpactResponse } from '../../../../server/ekg/types.ts'
import { gon } from '../tro-ly/gon.ts'
import { date } from '../../core/format.ts'

export type BudgetBarInput = Pick<ImpactBudget, 'limit' | 'approved' | 'pending' | 'amount'>
export type BudgetBar = { approved: number; pending: number; amount: number; limitAt: number; over: boolean }
export type PathStepLike = { node?: string; label?: string; edge?: string; fact?: string }
export type ChuoiMat = {
  ma: string
  muc: string
  icon: string
  nhan: string
  phu?: string
  truoc?: string
  sau: string
  day: string
  canCu: PathStepLike[]
  related?: string[]
}
export type ChuoiHeQuaInput = {
  budget?: Pick<ImpactBudget, 'limit' | 'approved' | 'pending' | 'amount'> | null
  factors?: Array<{
    code: string
    level: string | null
    text: string
    facts?: Record<string, unknown>
    path?: PathStepLike[]
    related?: string[]
  }>
}

export const DIMENSIONS: Array<[ImpactDimension, string]> = [['budget', 'Ngân sách'], ['precedent', 'Tiền lệ'], ['anomaly', 'Dấu hiệu cần kiểm tra'], ['knockon', 'Ảnh hưởng về sau']]
const EDGE_LABEL: Record<string, string> = { sharesContact: 'trùng thông tin liên hệ với', sameAs: 'cùng là' }
const STALE_MS = 15 * 60_000
const tenth = (x: number): number => Math.round(x * 10) / 10

// Shares of the limit, or of all of it together when that passes the limit: the mark (limitAt < 100) then stands inside the bar.
// `over` is this request's own doing; what still waits is drawn after it and turns nothing red.
export function budgetBar(b: BudgetBarInput): BudgetBar
export function budgetBar(b: BudgetBarInput | null | undefined): BudgetBar | null
export function budgetBar(b: BudgetBarInput | null | undefined): BudgetBar | null {
  if (!b) return null
  const total = b.approved + b.pending + b.amount
  const scale = Math.max(b.limit, total) || 1
  const w = (x: number) => tenth((Math.max(x, 0) / scale) * 100)
  return { approved: w(b.approved), pending: w(b.pending), amount: w(b.amount), limitAt: w(b.limit), over: b.approved + b.amount > b.limit }
}

// Nodes by name, facts as written; of the links only those a reader needs in words.
export const pathText = (path: PathStepLike[]): string => path.map((s) => s.label ?? (s.edge ? EDGE_LABEL[s.edge] : s.fact)).filter(Boolean).join(' › ')

export const groupFactors = <F extends { dimension: string }>(factors: F[]): Array<{ dimension: ImpactDimension; title: string; factors: F[] }> => DIMENSIONS.map(([dimension, title]) => ({ dimension, title, factors: factors.filter((f) => f.dimension === dimension) }))
  .filter((g) => g.factors.length)

export const stale = (syncedAt: string | null | undefined, now = Date.now()): boolean => !syncedAt || now - Date.parse(syncedAt) > STALE_MS

// The nodes a factor's path and related requests point at, lit in the small graph.
export const lit = (factor: { path?: PathStepLike[]; related?: string[] } | null | undefined): Set<string> => new Set([...(factor?.path ?? []).filter((s) => s.node).map((s) => s.node!), ...(factor?.related ?? [])])

// Ring 0 in the middle, rings 1 and 2 on circles around it from the top; ring 2 is turned half a step so its labels miss ring 1's.
export function ringLayout<N extends { id: string; ring: number }, E extends { source: string; target: string }>(graph: { nodes: N[]; edges: E[] }, { width = 320, height = 240 }: { width?: number; height?: number } = {}): { nodes: Array<N & { x: number; y: number }>; edges: Array<E & { x1: number; y1: number; x2: number; y2: number }> } {
  const cx = width / 2
  const cy = height / 2
  // Ellipses, not circles: labels are wide and short, so a wide box spreads them sideways where they would collide.
  const rx = [0, (cx - 24) / 2, cx - 24]
  const ry = [0, (cy - 24) / 2, cy - 24]
  const at = new Map<string, { x: number; y: number }>()
  for (const ring of [0, 1, 2]) {
    const ns = graph.nodes.filter((n) => n.ring === ring)
    ns.forEach((n, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * (i + (ring === 2 ? 0.5 : 0))) / ns.length
      at.set(n.id, { x: tenth(cx + rx[ring] * Math.cos(a)), y: tenth(cy + ry[ring] * Math.sin(a)) })
    })
  }
  return {
    nodes: graph.nodes.filter((n) => at.has(n.id)).map((n) => ({ ...n, ...at.get(n.id)! })),
    edges: graph.edges.filter((e) => at.has(e.source) && at.has(e.target))
      .map((e) => ({ ...e, x1: at.get(e.source)!.x, y1: at.get(e.source)!.y, x2: at.get(e.target)!.x, y2: at.get(e.target)!.y })),
  }
}

// Requests close in content to this one (spec 9): nothing at all (null) when the search is off, empty or failing.
export async function fetchSimilar(get: <T = unknown>(path: string) => Promise<T>, id: string): Promise<HoiDapSimilarResponse | null> {
  try {
    const found = await get<HoiDapSimilarResponse>(`/tasks/${encodeURIComponent(id)}/tuong-tu`)
    return found.search === 'semantic' && found.items?.length ? found : null
  } catch {
    return null
  }
}

// A review or staff step asks; a 404 (no amount and charged unit in this process) shows nothing, another failure says so.
export async function fetchImpact<T = TaskImpactResponse>(get: (path: string) => Promise<T>, task: { id: string; mode: string; expense?: boolean }): Promise<{ impact: T | null; error: string }> {
  if (task.expense === false) return { impact: null, error: '' }
  if (task.mode !== 'review' && task.mode !== 'staff') return { impact: null, error: '' }
  try {
    return { impact: await get(`/tasks/${encodeURIComponent(task.id)}/impact`), error: '' }
  } catch (e) {
    return { impact: null, error: (e as { status?: number }).status === 404 ? '' : (e as Error).message || 'Chưa tính được tác động' }
  }
}

// The model's sentence for the figures `dau` names; null keeps the fixed one (no answer, or the figures moved meanwhile).
export async function fetchSummary(get: <T = unknown>(path: string) => Promise<T>, id: string, dau: string): Promise<NarrateResult | null> {
  const found = await get<ImpactSummaryResponse>(`/tasks/${encodeURIComponent(id)}/impact/tom-tat`).catch(() => null)
  return found?.dau === dau ? found.summary : null
}

// Factor level → the suggestion's colour scale (same table as server/tro-ly/goi-y.ts MUC).
const MUC: Record<string, string> = { thap: 'ok', 'trung-binh': 'luu-y', cao: 'luu-y', 'nghiem-trong': 'chan' }
const mucOf = (level: string | null | undefined): string => MUC[level as string] ?? 'chua-kiem-tra'
const con = (n: number): string => (n < 0 ? `âm ${gon(-n)}` : `còn ${gon(n)}`)
const monthOf = (iso: string): string => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`

// What approving pulls along, top to bottom (spec giao diện gọn): the case, its budget before ➜ after, then what that
// leaves for others. Words are short; `day` keeps the server's full sentence for the tooltip and screen readers.
export function chuoiHeQua(impact: ChuoiHeQuaInput | null | undefined, nhanHoSo: string): ChuoiMat[] {
  const by = (code: string) => impact?.factors?.find((f) => f.code === code)
  const link = <R extends Record<string, unknown>>(f: NonNullable<ChuoiHeQuaInput['factors']>[number], rest: R) => ({ ma: f.code, muc: mucOf(f.level), day: f.text, canCu: f.path ?? [], related: f.related ?? [], ...rest })
  const mat: ChuoiMat[] = []
  const b = impact?.budget
  const usage = by('budget.usage')
  if (b) {
    const before = b.approved
    const name = usage?.path?.find((s) => s.node?.startsWith('Budget:'))?.label ?? 'Ngân sách'
    mat.push({ ...(usage ? link(usage, {}) : { ma: 'budget.usage', muc: 'chua-kiem-tra', day: '', canCu: [] }),
      icon: 'tien', nhan: name, phu: `/ ${gon(b.limit)}`, truoc: gon(before), sau: `${gon(before + b.amount)}${usage ? ` · ${usage.facts!.used}%` : ''}` })
  }
  const runOut = by('budget.runOut')
  if (runOut) mat.push(link(runOut, { icon: 'lich', nhan: 'Hết ngân sách vào khoảng', sau: date(runOut.facts!.runOut as string) }))
  const short = by('knockon.pendingShortfall')
  if (short) {
    const { left, pending, count } = short.facts as { left: number; pending: number; count: number }
    mat.push(link(short, { icon: 'cho', nhan: `${count} đề nghị đang chờ cần ${gon(pending)}`, truoc: con(left + (b?.amount ?? 0)), sau: con(left) }))
  }
  const crowded = by('budget.crowded')
  if (crowded) {
    const { room, pending, count } = crowded.facts as { room: number; pending: number; count: number }
    mat.push(link(crowded, { icon: 'cho', nhan: `${count} đề nghị khác đang chờ cần ${gon(pending)}`, sau: `ngân sách còn ${gon(room)}` }))
  }
  const next = by('knockon.recurring')
  if (next) mat.push(link(next, { icon: 'lap', nhan: 'Khoản tiếp theo dự kiến', sau: `${gon(next.facts!.expected as number)} · ${monthOf(next.facts!.when as string)}` }))
  if (!mat.length) return []
  return [{ ma: 'ho-so', icon: 'ho-so', nhan: nhanHoSo, sau: b ? `+${gon(b.amount)}` : '', muc: 'trung-tinh', day: '', canCu: [] }, ...mat]
}

// The suggestion without the chips the chain already shows.
export const chipNgoaiChuoi = <G extends { chips?: Array<{ ma: string }> }>(goiY: G | null | undefined, mat: Array<{ ma: string }>): G | null => (goiY ? { ...goiY, chips: (goiY.chips ?? []).filter((c) => !mat.some((m) => m.ma === c.ma)) } : null)

// The factors the card shows neither as a chain row nor as a chip: one press away under "Yếu tố khác".
export const yeuToKhac = <F extends { code: string }>(impact: { factors?: F[] } | null | undefined, mat: Array<{ ma: string }>, chips: Array<{ ma: string }>): F[] => (impact?.factors ?? []).filter((f) => !mat.some((m) => m.ma === f.code) && !chips.some((c) => c.ma === f.code))

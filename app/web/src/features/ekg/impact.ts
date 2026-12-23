// SPDX-License-Identifier: Apache-2.0
// GET /api/tasks/:id/impact on the screens: the budget bar, a factor's evidence in words, the factors by dimension, whether the graph
// is stale, where the small graph's nodes sit, and when to load it.
import type { HoiDapSimilarResponse, ImpactBudget, ImpactDimension, ImpactSummaryResponse, NarrateResult, TaskImpactResponse } from '../../../../server/ekg/types.ts'

export type BudgetBarInput = Pick<ImpactBudget, 'limit' | 'approved' | 'pending' | 'amount'>
export type BudgetBar = { approved: number; pending: number; amount: number; limitAt: number; over: boolean }
export type PathStepLike = { node?: string; label?: string; edge?: string; fact?: string }
const DIMENSIONS: Array<[ImpactDimension, string]> = [['budget', 'Ngân sách'], ['precedent', 'Tiền lệ'], ['anomaly', 'Dấu hiệu cần kiểm tra'], ['knockon', 'Ảnh hưởng về sau']]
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

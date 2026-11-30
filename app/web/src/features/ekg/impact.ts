// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// What the impact panel shows, as plain functions of GET /api/tasks/:id/impact: the budget bar, a factor's evidence in
// words, the factors by dimension, whether the graph is stale, where the small graph's nodes sit, and when to load it,
// and the chain of what approving pulls along.
import { gon } from '../tro-ly/gon.ts'
import { date } from '../../core/format.ts'

export const DIMENSIONS = [['budget', 'Ngân sách'], ['precedent', 'Tiền lệ'], ['anomaly', 'Dấu hiệu cần kiểm tra'], ['knockon', 'Ảnh hưởng về sau']]
const EDGE_LABEL = { sharesContact: 'trùng thông tin liên hệ với', sameAs: 'cùng là' }
const STALE_MS = 15 * 60_000
const tenth = (x) => Math.round(x * 10) / 10

// Shares of the limit, or of the total when approving would pass it, so an overrun shows beyond the limit mark.
export function budgetBar(b) {
  if (!b) return null
  const total = b.approved + b.pending + b.amount
  const scale = Math.max(b.limit, total) || 1
  const w = (x) => tenth((Math.max(x, 0) / scale) * 100)
  return { approved: w(b.approved), pending: w(b.pending), amount: w(b.amount), limitAt: w(b.limit), over: total > b.limit }
}

// Nodes by name, facts as written; of the links only those a reader needs in words.
export const pathText = (path) => path.map((s) => s.label ?? (s.edge ? EDGE_LABEL[s.edge] : s.fact)).filter(Boolean).join(' › ')

export const groupFactors = (factors) => DIMENSIONS.map(([dimension, title]) => ({ dimension, title, factors: factors.filter((f) => f.dimension === dimension) }))
  .filter((g) => g.factors.length)

export const stale = (syncedAt, now = Date.now()) => !syncedAt || now - Date.parse(syncedAt) > STALE_MS

// The nodes a factor's path and related requests point at, lit in the small graph.
export const lit = (factor) => new Set([...(factor?.path ?? []).filter((s) => s.node).map((s) => s.node), ...(factor?.related ?? [])])

// Ring 0 in the middle, rings 1 and 2 on circles around it from the top; ring 2 is turned half a step so its labels miss ring 1's.
export function ringLayout(graph, { width = 320, height = 240 } = {}) {
  const cx = width / 2
  const cy = height / 2
  // Ellipses, not circles: labels are wide and short, so a wide box spreads them sideways where they would collide.
  const rx = [0, (cx - 24) / 2, cx - 24]
  const ry = [0, (cy - 24) / 2, cy - 24]
  const at = new Map()
  for (const ring of [0, 1, 2]) {
    const ns = graph.nodes.filter((n) => n.ring === ring)
    ns.forEach((n, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * (i + (ring === 2 ? 0.5 : 0))) / ns.length
      at.set(n.id, { x: tenth(cx + rx[ring] * Math.cos(a)), y: tenth(cy + ry[ring] * Math.sin(a)) })
    })
  }
  return {
    nodes: graph.nodes.filter((n) => at.has(n.id)).map((n) => ({ ...n, ...at.get(n.id) })),
    edges: graph.edges.filter((e) => at.has(e.source) && at.has(e.target))
      .map((e) => ({ ...e, x1: at.get(e.source).x, y1: at.get(e.source).y, x2: at.get(e.target).x, y2: at.get(e.target).y })),
  }
}

// Requests close in content to this one (spec 9): nothing at all (null) when the search is off, empty or failing.
export async function fetchSimilar(get, id) {
  try {
    const found = await get(`/tasks/${encodeURIComponent(id)}/tuong-tu`)
    return found.search === 'semantic' && found.items?.length ? found : null
  } catch {
    return null
  }
}

// A review or staff step asks; a 404 (no amount and charged unit in this process) shows nothing, another failure says so.
export async function fetchImpact(get, task) {
  if (task.mode !== 'review' && task.mode !== 'staff') return { impact: null, error: '' }
  try {
    return { impact: await get(`/tasks/${encodeURIComponent(task.id)}/impact`), error: '' }
  } catch (e) {
    return { impact: null, error: e.status === 404 ? '' : e.message || 'Chưa tính được tác động' }
  }
}

// Factor level → the suggestion's colour scale (same table as server/tro-ly/goi-y.ts MUC).
const MUC = { thap: 'ok', 'trung-binh': 'luu-y', cao: 'luu-y', 'nghiem-trong': 'chan' }
const mucOf = (level) => MUC[level] ?? 'chua-kiem-tra'
const con = (n) => (n < 0 ? `âm ${gon(-n)}` : `còn ${gon(n)}`)
const monthOf = (iso) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`

// What approving pulls along, top to bottom (spec giao diện gọn): the case, its budget before ➜ after, then what that
// leaves for others. Words are short; `day` keeps the server's full sentence for the tooltip and screen readers.
export function chuoiHeQua(impact, nhanHoSo) {
  const by = (code) => impact?.factors?.find((f) => f.code === code)
  const link = (f, rest) => ({ ma: f.code, muc: mucOf(f.level), day: f.text, canCu: f.path ?? [], related: f.related ?? [], ...rest })
  const mat = []
  const b = impact?.budget
  const usage = by('budget.usage')
  if (b) {
    const before = b.approved + b.pending
    const name = usage?.path?.find((s) => s.node?.startsWith('Budget:'))?.label ?? 'Ngân sách'
    mat.push({ ...(usage ? link(usage, {}) : { ma: 'budget.usage', muc: 'chua-kiem-tra', day: '', canCu: [] }),
      icon: 'tien', nhan: name, phu: `/ ${gon(b.limit)}`, truoc: gon(before), sau: `${gon(before + b.amount)}${usage ? ` · ${usage.facts.used}%` : ''}` })
  }
  const runOut = by('budget.runOut')
  if (runOut) mat.push(link(runOut, { icon: 'lich', nhan: 'Hết ngân sách vào khoảng', sau: date(runOut.facts.runOut) }))
  const short = by('knockon.pendingShortfall')
  if (short) {
    const { left, pending, count } = short.facts
    mat.push(link(short, { icon: 'cho', nhan: `${count} đề nghị đang chờ cần ${gon(pending)}`, truoc: con(left + (b?.amount ?? 0)), sau: con(left) }))
  }
  const next = by('knockon.recurring')
  if (next) mat.push(link(next, { icon: 'lap', nhan: 'Khoản tiếp theo dự kiến', sau: `${gon(next.facts.expected)} · ${monthOf(next.facts.when)}` }))
  if (!mat.length) return []
  return [{ ma: 'ho-so', icon: 'ho-so', nhan: nhanHoSo, sau: b ? `+${gon(b.amount)}` : '', muc: 'trung-tinh', day: '', canCu: [] }, ...mat]
}

// The suggestion without the chips the chain already shows.
export const chipNgoaiChuoi = (goiY, mat) => (goiY ? { ...goiY, chips: (goiY.chips ?? []).filter((c) => !mat.some((m) => m.ma === c.ma)) } : null)

// The factors the card shows neither as a chain row nor as a chip: one press away under "Yếu tố khác".
export const yeuToKhac = (impact, mat, chips) => (impact?.factors ?? []).filter((f) => !mat.some((m) => m.ma === f.code) && !chips.some((c) => c.ma === f.code))

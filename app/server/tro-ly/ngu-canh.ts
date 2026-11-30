// SPDX-License-Identifier: Apache-2.0
// The page the assistant is asked from (spec .ke-hoach/2026-11-10-tro-ly-theo-trang-thiet-ke.md): a review task or Tổng quan.
// The browser sends only which page; the facts are read again through the app's own routes as the asker, so they are the
// screen's figures under the asker's rights. Each fact carries `cho`, the id of its element on that page (the chat's ↗).
import { vnd, day, budgetRunOutLines, compareRunOut } from '../ekg/format.ts'
import { vnToday } from '../ekg/dates.ts'
import { docViecCho } from './viec-cho.ts'
import type { ActiveDraftInput, AppReader, BulletinResponseLike, HoiLaiCan, ImpactData, ImpactFactor, NganSachRow, OverviewData, PageContext, PageFact, PageRef, PreviousTurn, SimilarRequests, TaskDetail } from './types.ts'

const TASK_ID = /^[0-9a-f-]{36}$/
const KY = [7, 30, 90]
const LEVEL: Record<string, string> = { cao: 'Cao', 'trung-binh': 'Trung bình', thap: 'Thấp' }
const VERDICT: Record<string, string> = { 'hop-le': 'Hợp lệ', 'can-luu-y': 'Cần lưu ý', 'khong-du-dieu-kien': 'Không đủ điều kiện', 'khong-kha-dung': 'AI không khả dụng' }

export const CHO = {
  hoSo: 'case-details', goiY: 'goi-y-tro-ly', tacDong: 'tac-dong', nganSach: 'tac-dong-ngan-sach', tienLe: (key: string) => `tien-le-${key}`,
  chuoiNganSach: 'chuoi-budget.usage', chuoi: (code: string) => `chuoi-${code}`, moGanGiong: 'mo-gan-giong', moYeuToKhac: 'mo-yeu-to-khac',
  luat: 'kiem-tra-luat', doiChieu: (name: string) => `doi-chieu-${name}`, ai: 'ai-tham-dinh',
  soLieu: (id: string) => `so-lieu-${id}`, dinhMuc: (code: string) => `dinh-muc-${code}`, luuLuong: 'luu-luong', quyTrinh: (key: string) => `quy-trinh-${key}`, the: (key: string) => `the-${key}`,
}

// A repeated parameter arrives as an array: only plain strings pass.
export function trangOf(q: Record<string, unknown> | null | undefined): PageRef | null {
  if (q?.trang === 'hop-viec') return { loai: 'hop-viec' }
  if (q?.trang === 'ho-so' && typeof q.id === 'string' && TASK_ID.test(q.id)) return { loai: 'ho-so', id: q.id }
  if (q?.trang === 'tong-quan' && typeof q.ky === 'string' && KY.includes(Number(q.ky))) return { loai: 'tong-quan', ky: Number(q.ky) }
  return null
}

// The factors the review card draws as rows of its chain (web/src/features/ekg/impact.ts chuoiHeQua; server code may not import web/).
const CHUOI = new Set(['budget.usage', 'budget.runOut', 'knockon.pendingShortfall', 'knockon.recurring'])

const fact = (id: string, loai: string, ten: unknown, chiTiet: Array<string | false | null | undefined>, cho: string, { key = id, kind = 'Trang' } = {}): PageFact =>
  ({ key, id, kind, loai, ten: String(ten ?? ''), chiTiet: chiTiet.filter(Boolean) as string[], cho })
const titleOf = (task: TaskDetail): unknown => task.details?.find((d) => d.id === 'title')?.value ?? task.name

export function factsHoSo({ task, impact, similar }: { task: TaskDetail; impact?: ImpactData | null; similar?: SimilarRequests | null }): PageFact[] {
  const facts = [fact('trang:ho-so', 'Hồ sơ đang xem', titleOf(task), [`Quy trình: ${task.process}`, `Bước: ${task.name}`, `Người gửi: ${task.initiator}`,
    ...(task.details ?? []).filter((d) => d.id !== 'attachment' && !d.device).map((d) => `${d.name}: ${d.value}`)], CHO.hoSo)]
  const g = impact?.goiY
  // With a suggestion the review page folds the impact into its card (TaskDetail.vue): the facts point there instead.
  const cho = g ? { nganSach: CHO.chuoiNganSach, tienLe: () => CHO.moGanGiong,
    tacDong: (f: ImpactFactor) => (CHUOI.has(f.code) ? CHO.chuoi(f.code) : g.chips?.some((c) => c.ma === f.code) ? CHO.goiY : CHO.moYeuToKhac) } : { ...CHO, tacDong: () => CHO.tacDong }
  if (g?.ketLuan) facts.push(fact('trang:goi-y', 'Gợi ý của trợ lý', g.ketLuan, (g.chips ?? []).map((c) => c.nhan), CHO.goiY))
  const b = impact?.budget
  if (b && Number.isFinite(b.limit)) {
    facts.push(fact('trang:ngan-sach', 'Ngân sách nếu duyệt', 'Ngân sách của đơn vị chịu chi', [`Hạn mức năm: ${vnd(b.limit)}`, `Đã duyệt: ${vnd(b.approved)}`,
      `Đang chờ duyệt: ${vnd(b.pending)}`, `Hồ sơ này: ${vnd(b.amount)}`, b.remaining < 0 ? `Vượt: ${vnd(-b.remaining)}` : `Còn lại: ${vnd(b.remaining)}`,
      b.runOut && b.remaining > 0 && `Hết vào khoảng: ${day(b.runOut)}`,
      'Cách tính: số đã duyệt trong năm, cộng các khoản đang chờ duyệt và hồ sơ này, so với hạn mức năm của đơn vị chịu chi.'], cho.nganSach))
  }
  for (const f of impact?.factors ?? []) {
    if (f.code === 'budget.usage') continue // the budget fact above says it with every figure
    facts.push(fact(`trang:yeu-to:${f.code}`, 'Tác động nếu duyệt', f.text, [f.level && `Mức: ${LEVEL[f.level] ?? f.level}`], cho.tacDong(f)))
  }
  // The screen lists similar requests only from a search by meaning; a keyword list is not on the page.
  if (similar?.search === 'semantic') {
    for (const s of similar.items ?? []) {
      facts.push(fact(s.key, 'Hồ sơ gần giống', s.label, [`Trạng thái: ${s.statusLabel}`, Number.isFinite(s.amount) && `Số tiền: ${vnd(s.amount!)}`,
        s.submittedAt && `Ngày gửi: ${day(s.submittedAt)}`, `Giống: ${Math.round(s.similarity * 100)}%`,
        'Cách tính: tìm theo nghĩa của nội dung trong các hồ sơ bạn được xem.'], cho.tienLe(s.key), { key: s.key, kind: 'Request' }))
    }
  }
  if (task.rule) {
    const reasons = task.rule.ok ? [] : (task.rule.reasons ?? []).filter(Boolean) as string[]
    facts.push(fact('trang:luat', 'Kiểm tra theo luật', task.rule.ok ? 'Đạt' : reasons.length ? 'Không đạt' : 'Chưa có kết quả',
      [...reasons, 'Cách tính: bảng quyết định (DMN) của quy trình chạy trên các trường của hồ sơ.'], CHO.luat))
  }
  for (const c of task.linked ?? []) {
    facts.push(fact(`trang:doi-chieu:${c.name}`, `${c.department} · ${c.source}`, c.found ? 'Đã đối chiếu' : 'Không tìm thấy',
      (c.fields ?? []).map((x) => `${x.label}: ${x.value}`), CHO.doiChieu(c.name)))
  }
  if (task.ai?.verdict) {
    facts.push(fact('trang:ai', 'Trợ lý AI thẩm định', VERDICT[task.ai.verdict] ?? task.ai.verdict, [task.ai.review, 'AI chỉ góp ý; quyết định thuộc người duyệt.'], CHO.ai))
  }
  return facts
}

const sum = (values: Array<number | string>): number => values.reduce<number>((a, b) => a + (Number(b) || 0), 0)
// Same rounding as the overview's "Tỷ lệ duyệt" column.
const rate = (r: { approved: number; rejected: number }): number | null => (r.approved + r.rejected > 0 ? Math.round((100 * r.approved) / (r.approved + r.rejected)) : null)

export function factsTongQuan({ overview, banTin, nganSach, ky, today = vnToday() }: {
  overview: OverviewData
  banTin?: BulletinResponseLike | null
  nganSach?: NganSachRow[] | null
  ky: number
  today?: string
}): PageFact[] {
  const how = (id: string): string | undefined => overview.explain?.[id] && `Cách tính: ${overview.explain[id]}`
  const byUnit = new Map((nganSach ?? []).map((b) => [b.don_vi ?? b.unit, b]))
  const quotas = [...(overview.quotas ?? [])].sort((a, b) => compareRunOut(byUnit.get(a.code), byUnit.get(b.code)))
  const facts = (overview.cards ?? []).map((c) => fact(`trang:so-lieu:${c.id}`, 'Thẻ số liệu', c.label,
    [`Giá trị: ${c.value}`, Number.isFinite(c.trend?.prev) && `Kỳ trước: ${c.trend!.prev}`, `Kỳ: ${ky} ngày`, how(c.id)], CHO.soLieu(c.id)))
  for (const q of quotas) {
    const ns = byUnit.get(q.code)
    facts.push(fact(`trang:dinh-muc:${q.code}`, 'Định mức theo đơn vị', q.unit, [`Đã dùng: ${vnd(q.used)}`, `Hạn mức năm: ${vnd(q.limit)}`,
      q.left < 0 ? `Vượt: ${vnd(-q.left)}` : `Còn lại: ${vnd(q.left)}`,
      ...(ns ? budgetRunOutLines({ ...ns, limit: q.limit, approved: q.used }, today) : []), how('quota.used')], CHO.dinhMuc(q.code)))
  }
  for (const r of overview.table ?? []) {
    facts.push(fact(`trang:quy-trinh:${r.key}`, 'Theo quy trình', r.name, [`Đang chạy: ${r.running}`, `Đã duyệt trong kỳ: ${r.approved}`,
      `Từ chối trong kỳ: ${r.rejected}`, rate(r) !== null && `Tỷ lệ duyệt: ${rate(r)}%`, Number.isFinite(r.avgHours) && `Xử lý trung bình: ${r.avgHours} giờ`,
      Number.isFinite(r.aiWarnRate) && `AI cảnh báo: ${r.aiWarnRate}%`, how('process.avgHours')], CHO.quyTrinh(r.key)))
  }
  if (overview.chart?.kind === 'lines') {
    facts.push(fact('trang:luu-luong', 'Biểu đồ', `Lưu lượng hồ sơ (${ky} ngày)`, overview.chart.series.map((s) => `${s.label}: ${sum(s.values)}`), CHO.luuLuong))
  }
  for (const c of banTin?.the ?? []) {
    facts.push(fact(`trang:the:${c.key}`, 'Hôm nay cần biết', c.ketLuan, [c.so != null ? `${c.so} ${c.nhanSo ?? ''}`.trim() : c.nhanSo, c.chiTiet], CHO.the(c.key)))
  }
  return facts
}

// get(path) → the parsed JSON of a 200 answer, else null.
export async function docTrang(t: PageRef, get: AppReader, { docNganSach, today }: { docNganSach?: (() => Promise<NganSachRow[]>) | null; today?: string } = {}): Promise<PageContext | null> {
  if (t.loai === 'hop-viec') {
    const r = await docViecCho(get, { cho: true })
    return r && { moTa: `Hộp việc: ${r.viec.length} việc đang chờ`, facts: r.facts }
  }
  if (t.loai === 'ho-so') {
    const enc = encodeURIComponent(t.id)
    const task = await get(`/api/tasks/${enc}`) as TaskDetail | null
    if (!task) return null
    // gon=1: factsHoSo reads budget, factors and goiY only, never impact.summary — skip auxiliary narrateImpact LLM calls.
    const [impact, similar] = await Promise.all([get(`/api/tasks/${enc}/impact?gon=1`), get(`/api/tasks/${enc}/tuong-tu`)]) as [ImpactData | null, SimilarRequests | null]
    return { moTa: `Hồ sơ "${titleOf(task)}" (${task.process}, bước ${task.name})`, facts: factsHoSo({ task, impact, similar }) }
  }
  // gon=1: factsTongQuan reads banTin.the only, never banTin.summary — skip auxiliary narrateBulletin LLM calls.
  const [overview, banTin] = await Promise.all([get(`/api/overview?days=${t.ky}`), get('/api/ban-tin?gon=1')]) as [OverviewData | null, BulletinResponseLike | null]
  if (!overview) return null
  const nganSach = overview.quotas?.length && docNganSach ? await docNganSach().catch(() => [] as NganSachRow[]) : []
  return { moTa: `Trang Tổng quan, kỳ ${t.ky} ngày`, facts: factsTongQuan({ overview, banTin, nganSach, ky: t.ky, today }) }
}

const CAN: readonly HoiLaiCan[] = ['don_vi', 'nam', 'quy_trinh', 'viec', 'truong_nhap']
const str = (s: unknown, max: number): s is string => typeof s === 'string' && s.length <= max
// The previous turn of the asker's own talk: data for the plan, so only well-formed short strings pass.
export function truocOf(q: Record<string, unknown> | null | undefined): PreviousTurn | null {
  if (typeof q?.truoc !== 'string' || q.truoc.length > 1500) return null
  let t: { cau?: unknown; traLoi?: unknown; hoiLai?: { cau?: unknown; can?: unknown } } | null
  try { t = JSON.parse(q.truoc) } catch { return null }
  if (!str(t?.cau, 300) || !str(t!.traLoi, 700)) return null
  if (t!.hoiLai === undefined) return { cau: t!.cau, traLoi: t!.traLoi }
  if (!str(t!.hoiLai?.cau, 200) || !CAN.includes(t!.hoiLai!.can as HoiLaiCan)) return null
  return { cau: t!.cau, traLoi: t!.traLoi, hoiLai: { cau: t!.hoiLai!.cau, can: t!.hoiLai!.can as HoiLaiCan } }
}

const DRAFT_KEY = /^[a-z0-9_-]{1,64}$/
const FIELD_ID = /^[a-zA-Z0-9_-]{1,64}$/
// The active draft of the asker's talk (Chặng 2): validated as plain primitives; permissions and form schema are always checked again on the server.
export function nhapOf(q: Record<string, unknown> | null | undefined): ActiveDraftInput | null {
  if (typeof q?.nhap !== 'string' || q.nhap.length > 3500) return null
  let d: { key?: unknown; values?: unknown; cau?: unknown } | null
  try { d = JSON.parse(q.nhap) } catch { return null }
  if (!d || typeof d !== 'object' || Array.isArray(d) || !DRAFT_KEY.test(String(d.key ?? ''))) return null
  const rawValues = d.values && typeof d.values === 'object' && !Array.isArray(d.values) ? d.values : {}
  const values: Record<string, string | number> = {}
  let count = 0
  for (const [k, v] of Object.entries(rawValues)) {
    if (count >= 25 || !FIELD_ID.test(k)) continue
    if (typeof v === 'string' && v.length <= 2000) { values[k] = v; count++ }
    else if (typeof v === 'number' && Number.isSafeInteger(v)) { values[k] = v; count++ }
  }
  return { key: d.key as string, values, ...(str(d.cau, 500) && { cau: d.cau }) }
}

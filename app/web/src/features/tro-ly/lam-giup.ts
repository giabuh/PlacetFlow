// SPDX-License-Identifier: Apache-2.0
// The assistant's prepared actions on the web (the card TheLamGiup.vue): which rows are ticked, what the confirm button says,
// the call it makes, and the two hand-offs to pages (fill an open task's decision; sort the inbox). The server prepared the card
// (hanhDong) and checks everything again when the person confirms; nothing here runs without that press.
import { ref } from 'vue'
import type { TaskBatchResponse } from '../../../../server/requests/types.ts'
import type { ChuanBiBoQua, HanhDongMuc, HanhDongViec, HanhDongXacNhan, QuyetDinhSoan } from '../../../../server/tro-ly/types.ts'
import { money } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'

export type ActionRowLike = Pick<HanhDongMuc, 'id'> & Partial<Omit<HanhDongMuc, 'id'>>
export type ActionConfirmLike = {
  nhan?: string
  cach?: HanhDongXacNhan['cach']
  url?: string
  truongId?: string
  body?: Record<string, unknown>
  canLyDo?: boolean
  dien?: { decision: QuyetDinhSoan; comment: string }
  sapXep?: string[]
}
export type ActionCardLike = {
  viec: HanhDongViec | string
  tieuDe?: string
  muc?: ActionRowLike[]
  boQua?: ChuanBiBoQua[]
  boQuaTong?: number
  tong?: number
  xacNhan?: ActionConfirmLike
  mau?: boolean
  phu?: { nhan: string; cau: string }
  troLy?: { viec: HanhDongViec | string; cau: string }
}
export type DienPayload = { taskId: string; decision: QuyetDinhSoan; comment: string; troLy?: ActionCardLike['troLy']; at: number }
export type SapXepPayload = { ids: string[]; at: number }
export type NhacFeedbackItem = { trangThai: string; tone: 'ok' | 'wait' | 'neutral'; text: string; detail: string }
export type DuyetNhanhBoQuaItem = { id: string; ten: string; lyDo: string; daXuLy: boolean; canLamMoi?: boolean; href: string | null }
export type DuyetNhanhChuaRoItem = { id: string; ten: string; lyDo: string }
export type DuyetNhanhOutcome = {
  loai: 'duyet-nhanh'
  trangThai: 'het' | 'mot-phan' | 'khong' | 'chua-ro'
  daDuyet: number
  daChon: number
  doneIds: string[]
  chuaRoIds: string[]
  chuaRoChiTiet: DuyetNhanhChuaRoItem[]
  boQuaChiTiet: DuyetNhanhBoQuaItem[]
  canLamMoi: boolean
  text: string
}
export type ActionOutcome = Partial<Omit<DuyetNhanhOutcome, 'trangThai'>> & {
  trangThai?: string
  text?: string
  boQua?: boolean
  gui?: Record<string, string | NhacFeedbackItem>
}
export type ActionRequestResult =
  | { loi: string; path?: undefined; body?: undefined }
  | { loi?: undefined; path: string; body: Record<string, unknown> }

// An open task's decision filled by the card: { taskId, decision, comment, troLy, at }. TaskDetail takes it when it shows that task.
export const dien = ref<DienPayload | null>(null)
// The inbox order the card suggested: { ids, at }, or null for the usual order. Only the view changes.
export const sapXep = ref<SapXepPayload | null>(null)

// chon: { [id]: false } for the rows the person unticked; every other row stays ticked.
export const daChon = (h: ActionCardLike | null | undefined, chon: Record<string, boolean> = {}): ActionRowLike[] => (h?.muc ?? []).filter((m) => chon[m.id] !== false)

// The confirm button's words, recounted when rows are unticked.
export function nhanXacNhan(h: ActionCardLike, chon: Record<string, boolean> = {}): string {
  const rows = daChon(h, chon)
  if (h.viec === 'duyet-nhanh') {
    const tong = rows.reduce((s, m) => s + (Number.isFinite(m.soTien) ? m.soTien! : 0), 0)
    return `Duyệt ${rows.length} ${t('hoSo')}${tong ? ` (tổng ${money(tong)})` : ''}`
  }
  if (h.viec === 'giao-tam') return `Giao tạm ${rows.length} ${t('hoSo')}`
  return h.xacNhan?.nhan ?? 'Xác nhận'
}

const LY_DO_MIN = 3
const LY_DO_MAX = 500
// A one-press confirmation: the path for api() (without /api), its body, or { loi } when it cannot be sent yet.
export function yeuCau(h: ActionCardLike, chon: Record<string, boolean> = {}, lyDo = ''): ActionRequestResult {
  const x = h.xacNhan!
  const ids = daChon(h, chon).map((m) => m.id)
  if (!ids.length) return { loi: `Hãy chọn ít nhất một ${t('hoSo')}.` }
  const reason = String(lyDo ?? '').trim()
  if (x.canLyDo && (reason.length < LY_DO_MIN || reason.length > LY_DO_MAX)) return { loi: `Hãy nêu lý do (${LY_DO_MIN}–${LY_DO_MAX} ký tự).` }
  const body: Record<string, unknown> = { ...x.body, ...(x.truongId && { [x.truongId]: ids }), ...(x.canLyDo && { lyDo: reason }) }
  // The black box records that the assistant prepared a decision; other routes take no such mark.
  if (x.url!.startsWith('/api/tasks')) body.troLy = h.troLy
  return { path: x.url!.replace(/^\/api/, ''), body }
}

export const KET_QUA_CHUA_RO = 'Chưa xác nhận được kết quả. Hãy làm mới Việc cần làm để kiểm tra.'

// Structured outcome for quick-approval cards (persisted in talk history so reopening chat restores exact state).
// `selectedRows`: the exact rows ticked by the user at confirmation time (denominator).
export function ketQuaDuyetNhanh(h: ActionCardLike | null | undefined, selectedRows: ActionRowLike[] | null | undefined, r: Partial<TaskBatchResponse> | null | undefined): DuyetNhanhOutcome {
  const rows = Array.isArray(selectedRows) ? selectedRows : []
  const total = rows.length
  if (!r || !Array.isArray(r.done) || !Array.isArray(r.skipped)) {
    return { loai: 'duyet-nhanh', trangThai: 'chua-ro', daDuyet: 0, daChon: total, doneIds: [], chuaRoIds: rows.map((x) => x.id), chuaRoChiTiet: [], boQuaChiTiet: [], canLamMoi: true, text: KET_QUA_CHUA_RO }
  }
  const byId = new Map((h?.muc ?? []).map((m) => [m.id, m]))
  const doneIds = r.done.filter((id) => typeof id === 'string')
  const doneCount = doneIds.length
  const unconfirmedList = Array.isArray(r.unconfirmed) ? r.unconfirmed : []
  const chuaRoChiTiet = unconfirmedList.map((u) => {
    const row = byId.get(u.id)
    return {
      id: u.id,
      ten: row?.dong ?? u.id,
      lyDo: u?.message || KET_QUA_CHUA_RO,
    }
  })
  const chuaRoIds = chuaRoChiTiet.map((u) => u.id)
  const boQuaChiTiet = r.skipped.map((s) => {
    const row = byId.get(s.id)
    const daXuLy = s?.closed === true
    return {
      id: s.id,
      ten: row?.dong ?? s.id,
      lyDo: s?.message || 'Không duyệt được, hãy mở hồ sơ để kiểm tra',
      daXuLy,
      ...(s?.refresh === true && { canLamMoi: true }),
      href: daXuLy ? null : (row?.href ?? null),
    }
  })
  const hasUnconfirmed = chuaRoChiTiet.length > 0
  const canLamMoi = hasUnconfirmed || boQuaChiTiet.some((b) => b.daXuLy || b.canLamMoi)
  if (hasUnconfirmed) {
    const countLabel = chuaRoChiTiet.length === 1 ? `Một ${t('hoSo')}` : `${chuaRoChiTiet.length} ${t('hoSo')}`
    const text = doneCount > 0
      ? `Đã xác nhận duyệt ${doneCount}/${total} ${t('hoSo')}. ${countLabel} cần làm mới ${T('hopViec')} để kiểm tra.`
      : boQuaChiTiet.length > 0
        ? `Chưa xác nhận được kết quả. ${countLabel} cần làm mới ${T('hopViec')} để kiểm tra.`
        : KET_QUA_CHUA_RO
    return { loai: 'duyet-nhanh', trangThai: 'chua-ro', daDuyet: doneCount, daChon: total, doneIds, chuaRoIds, chuaRoChiTiet, boQuaChiTiet, canLamMoi: true, text }
  }
  const trangThai = doneCount === total && total > 0 && boQuaChiTiet.length === 0
    ? 'het'
    : doneCount > 0 ? 'mot-phan' : 'khong'
  const text = trangThai === 'khong'
    ? `Chưa duyệt được ${t('hoSo')} nào.`
    : `Đã duyệt ${doneCount}/${total} ${t('hoSo')}.`
  return { loai: 'duyet-nhanh', trangThai, daDuyet: doneCount, daChon: total, doneIds, chuaRoIds: [], chuaRoChiTiet: [], boQuaChiTiet, canLamMoi, text }
}

// What the person sees once the server answered a one-press confirmation.
export function ketQuaText(h: ActionCardLike, r: Partial<TaskBatchResponse> | null | undefined, selectedRows?: ActionRowLike[]): string {
  if (h.viec === 'duyet-nhanh') {
    const kq = ketQuaDuyetNhanh(h, selectedRows ?? h.muc ?? [], r)
    if (!kq.boQuaChiTiet.length) return kq.text
    const reasons = kq.boQuaChiTiet.map((b) => `${b.ten}: ${b.lyDo}`).join('; ')
    return `${kq.text} ${reasons}.`
  }
  if (h.viec === 'giao-tam') return `Đã giao tạm. ${T('nguoiNhan')} thấy ${t('hoSo')} trong ${T('hopViec')} của họ.`
  return 'Đã xong.'
}

// The inbox in the suggested order: the suggested ids first, in that order, then any other task as it was.
export function theoThuTu<T extends { id: string }>(tasks: T[], ids: string[] | null | undefined): T[] {
  if (!ids?.length) return tasks
  const at = new Map(ids.map((id, i) => [id, i]))
  return [...tasks].sort((a, b) => (at.get(a.id) ?? Infinity) - (at.get(b.id) ?? Infinity))
}

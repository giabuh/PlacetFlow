// SPDX-License-Identifier: Apache-2.0
// Data change tickets (Liên thông, luồng ghi) on the page: the words and badge tone of each state, each change as one line,
// and the connection levels in words. A late ticket is one the BFF marks quaHan (open past T.phieuQuaHanDays).
import { KEY, type KeyField } from './ban-do.ts'
import { dateTime } from '../../core/format.ts'

export type PhieuBadge = { label: string; tone: 'wait' | 'current' | 'good' | 'neutral' | 'bad' }

export const STATE: Record<string, PhieuBadge> = {
  'cho-xac-nhan': { label: 'Chờ xác nhận', tone: 'wait' }, 'dang-ap-dung': { label: 'Đang áp dụng', tone: 'current' },
  'da-gui': { label: 'Đã gửi', tone: 'current' }, 'da-khop': { label: 'Đã khớp', tone: 'good' }, 'tu-choi': { label: 'Bị từ chối', tone: 'neutral' },
  'gui-loi': { label: 'Gửi lỗi', tone: 'bad' },
}
const LATE: PhieuBadge = { label: 'Quá hạn', tone: 'bad' }
export const stateOf = (p: { quaHan?: boolean; trangThai: string }): PhieuBadge => (p.quaHan ? LATE : STATE[p.trangThai] ?? { label: p.trangThai, tone: 'neutral' })
export const changeLines = (p: { thaoTac?: string; truong: Array<{ nhan: string; cu?: string | null; moi: string }> }): string[] => p.truong.map((f) => (p.thaoTac === 'sua' && f.cu != null ? `${f.nhan}: ${f.cu} → ${f.moi}` : `${f.nhan}: ${f.moi}`))
// The row a ticket finds, "label = value" (or column name when no label); KEY spells the API's key field apart (ban-do.ts).
export const rowOf = (p: Record<KeyField, { cot: string; nhan?: string | null; giaTri: string }>): string => `${p[KEY].nhan || p[KEY].cot} = ${p[KEY].giaTri}`
const SYSTEM_ACTORS = new Set(['he-thong', 'system', 'placetflow-bff', 'service-account-placetflow-bff'])
export const actorOf = (boi: string | null | undefined): string => (!boi || SYSTEM_ACTORS.has(boi) ? 'Hệ thống' : boi)
export const levelCount = (sources: Array<{ muc?: string | null }>, muc: string): number => sources.filter((s) => s.muc === muc).length
// Mức 2's count: each read source once, without those that also take writes, since a source sits at its highest level.
export const readCount = (views: string[], sources: Array<{ muc?: string | null; view: string }>): number => {
  const ghi = new Set(sources.filter((s) => s.muc === 'ghi').map((s) => s.view))
  return new Set(views.filter((v) => !ghi.has(v))).size
}
export const LEVEL: Record<string, string> = { tep: 'Mức 1 · Tải tệp', 'tu-doc': 'Mức 2 · Tự đọc', ghi: 'Mức 3 · Tự đọc và ghi' }

// The four steps of a ticket, as the mini indicator draws them (spec §5, C5). 'stopped' = refused here; 'bad' = sending failed here.
export const STEP_LABELS = ['Có phiếu', 'Trưởng phòng xác nhận', 'Phòng sửa dữ liệu', 'Tự đóng phiếu'] as const
export type StepState = 'done' | 'current' | 'todo' | 'bad' | 'stopped'
export type TicketStep = { n: 1 | 2 | 3 | 4; label: string; state: StepState; title: string }
type Journal = Array<{ trangThai: string; boi?: string | null; ghiChu?: string | null }>
type TicketLike = { trangThai: string; nhatKy: Journal; muc?: string | null; phongBan?: string; loiNhan?: string | null; guiLoi?: string | null; khopLuc?: string | null }
// Áp ngay: the system itself moved the ticket to "đang áp dụng", so nobody confirmed it by hand.
const appliedAtOnce = (nhatKy: Journal): boolean => nhatKy.some((h) => h.trangThai === 'dang-ap-dung' && h.boi === 'he-thong')
// Where a refused ticket stopped: 3 when it was already being applied just before the refusal (the department software said no), else 2.
const refusedAt = (nhatKy: Journal): 2 | 3 => {
  const i = nhatKy.map((h) => h.trangThai).lastIndexOf('tu-choi')
  return i > 0 && nhatKy[i - 1].trangThai === 'dang-ap-dung' ? 3 : 2
}
export function ticketSteps(p: Pick<TicketLike, 'trangThai' | 'nhatKy'>): TicketStep[] {
  const at = ((): { current: number; state: StepState } => {
    switch (p.trangThai) {
      case 'cho-xac-nhan': return { current: 2, state: 'current' }
      case 'dang-ap-dung': case 'da-gui': return { current: 3, state: 'current' }
      case 'gui-loi': return { current: 3, state: 'bad' }
      case 'da-khop': return { current: 5, state: 'done' }
      case 'tu-choi': return { current: refusedAt(p.nhatKy), state: 'stopped' }
      default: return { current: 2, state: 'current' }
    }
  })()
  const auto = appliedAtOnce(p.nhatKy)
  return STEP_LABELS.map((label, i) => {
    const n = (i + 1) as 1 | 2 | 3 | 4
    const state: StepState = n < at.current ? 'done' : n === at.current ? at.state : 'todo'
    const note = n === 2 && state === 'done' && auto ? 'Tự xác nhận' : ''
    const word = { done: 'xong', current: 'đang ở bước này', todo: 'chưa tới', bad: 'gửi lỗi', stopped: 'dừng ở bước này' }[state]
    return { n, label, state, title: note ? `${label} (${note}): ${word}` : `${label}: ${word}` }
  })
}
// The one line that says who acts next (or what happened), from state + level + the journal.
export function nextActor(p: TicketLike): string {
  const phong = p.phongBan ?? ''
  switch (p.trangThai) {
    case 'cho-xac-nhan': return `Chờ trưởng ${phong}`
    case 'dang-ap-dung':
      if (p.muc === 'tep') return 'Sửa trong tệp rồi tải bản mới'
      return p.muc === 'ghi' ? 'Đang gửi tới phần mềm của phòng' : `${phong} sửa trong phần mềm của phòng`
    // Only a mức 3 source reaches da-gui: its software took the change, PlacetFlow reads the source again to close the ticket.
    case 'da-gui': return 'Phần mềm của phòng đã nhận, chờ đọc lại'
    case 'gui-loi': return p.guiLoi ? `Gửi lỗi: ${p.guiLoi}` : 'Gửi lỗi'
    case 'da-khop': return p.khopLuc ? `Đã thấy giá trị mới lúc ${dateTime(p.khopLuc)}` : 'Đã thấy giá trị mới'
    case 'tu-choi': {
      const refusal = [...p.nhatKy].reverse().find((h) => h.trangThai === 'tu-choi')
      const why = refusal?.ghiChu || p.loiNhan
      return why ? `${actorOf(refusal?.boi)}: “${why}”` : `Bị từ chối bởi ${actorOf(refusal?.boi)}`
    }
    default: return ''
  }
}
export const OPEN_STATES = ['cho-xac-nhan', 'dang-ap-dung', 'da-gui', 'gui-loi']
export const isOpen = (p: { trangThai: string }): boolean => OPEN_STATES.includes(p.trangThai)

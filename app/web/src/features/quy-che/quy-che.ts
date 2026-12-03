// SPDX-License-Identifier: Apache-2.0
// What the internal-regulations screen shows, as plain functions of the BFF answers (GET /api/quy-che, /api/quy-che/:ma,
// /api/quy-che/:ma/so-sanh, POST /api/quy-che, GET/POST /api/quy-che/:ma/mo-phong).
import type { MoPhongFormResponse, MoPhongSummary, QuyCheLinkView } from '../../../../server/ekg/types.ts'
import { t } from '../../core/terms.ts'
import { money } from '../../core/format.ts'

export type LinkChip = { text: string; tone: string }
export type CompareLineInput = {
  ref: string
  status: string
  anhHuong?: Array<{ name: string; dangChay: number }>
}
export type RegisterBodyInput = {
  ten?: string | null
  ma?: string | null
  text?: string
  fileKey?: string
}
export type RegisterBody = {
  ten: string
  ma?: string
  fileKey?: string
  text?: string
}
export type SimRow = {
  donVi: string
  ten: string
  nguong: number
  hanMuc: number
  nguongTrieu: number | string | null | undefined
  hanMucTrieu: number | string | null | undefined
  goiY: boolean
}
export type SimChange = {
  donVi: string
  nguong?: number
  hanMuc?: number
}

// A link's chip: the person's confirmation, or what the clause or the rule did since.
export function linkChip(link: Pick<QuyCheLinkView, 'trangThai' | 'tinhTrang'>): LinkChip {
  if (link.trangThai === 'tu-choi') return { text: 'Đã từ chối', tone: 'neutral' }
  if (link.trangThai !== 'dong-y') return { text: 'Đề xuất', tone: 'info' }
  if (link.tinhTrang === 'mat') return { text: 'Dòng luật không còn', tone: 'bad' }
  if (link.tinhTrang === 'xem-lai') return { text: 'Cần xem lại', tone: 'wait' }
  return { text: 'Đã xác nhận', tone: 'good' }
}

export const STATUS_LABEL: Record<string, string> = { them: 'Thêm mới', bo: 'Đã bỏ', doi: 'Đã đổi', giu: 'Giữ nguyên' }
const STATUS_TONE: Record<string, string> = { them: 'good', bo: 'bad', doi: 'wait', giu: 'neutral' }
const STATUS_VERB: Record<string, string> = { them: 'thêm mới', bo: 'đã bỏ', doi: 'đã đổi', giu: 'giữ nguyên' }
export const statusLabel = (s: string | null | undefined): string => STATUS_LABEL[s as string] ?? String(s ?? '')
export const statusTone = (s: string | null | undefined): string => STATUS_TONE[s as string] ?? 'neutral'

// "Điều 4 đã đổi → Đề nghị mua sắm (3 đang chạy), Tạm ứng (1 đang chạy)"; `anhHuong` is [{ name, dangChay }].
export function compareLine(d: CompareLineInput): string {
  const verb = `${d.ref} ${STATUS_VERB[d.status] ?? d.status}`
  const hit = (d.anhHuong ?? []).map((p) => `${p.name} (${p.dangChay} đang chạy)`)
  return hit.length ? `${verb} → ${hit.join(', ')}` : verb
}

// The clauses a new version touched, in order, and how many it left alone.
export const changedOf = <T extends { status: string }>(dieu: T[]): T[] => dieu.filter((d) => d.status !== 'giu')
export const keptCount = (dieu: Array<{ status: string }>): number => dieu.length - changedOf(dieu).length

export function unenforcedText(soDieu: number, chua: number): string {
  const all = `${soDieu} điều`
  return chua > 0 ? `${all}, ${chua} điều chưa có luật thực thi` : `${all}, đều đã có luật thực thi`
}

// Links worth a row on a clause: a refused proposal is history, not state.
export const shownLinks = <T extends { trangThai: string }>(links: T[]): T[] => links.filter((l) => l.trangThai !== 'tu-choi')
// A confirmed link whose clause or rule moved since needs a person again.
export const needsConfirm = (link: { trangThai: string; tinhTrang?: string | null }): boolean => link.trangThai === 'de-xuat' || (link.trangThai === 'dong-y' && link.tinhTrang === 'xem-lai')

// The body of POST /api/quy-che: a chosen file wins over pasted text; ma is only sent when the form has one.
export function registerBody({ ten, ma, text, fileKey }: RegisterBodyInput): RegisterBody {
  const body: RegisterBody = { ten: String(ten ?? '').trim() }
  if (String(ma ?? '').trim()) body.ma = ma!.trim()
  if (fileKey) body.fileKey = fileKey
  else body.text = text
  return body
}
export const registerGap = ({ ten, text, hasFile }: { ten?: string | null; text?: string | null; hasFile?: boolean }): string => (!String(ten ?? '').trim() ? 'Hãy nhập tên quy chế' : !hasFile && !String(text ?? '').trim() ? 'Hãy dán nội dung hoặc chọn tệp PDF' : '')

// --- policy simulation (GET/POST /api/quy-che/:ma/mo-phong) ---
// The form holds millions (what people say); the suggested value, when the server found one, replaces today's.
export function simForm(info: Pick<MoPhongFormResponse, 'donVi'>): SimRow[] {
  return info.donVi.map((d) => ({
    donVi: d.donVi, ten: d.ten, nguong: d.nguong, hanMuc: d.hanMuc,
    nguongTrieu: (d.goiY.nguong ?? d.nguong) / 1e6, hanMucTrieu: (d.goiY.hanMuc ?? d.hanMuc) / 1e6,
    goiY: d.goiY.nguong !== undefined || d.goiY.hanMuc !== undefined,
  }))
}
// What to send: the units whose value differs from today's, in VND; an empty box is no change; null when a box is not a
// number of zero or more (the run stays locked).
export function simChanges(rows: SimRow[]): SimChange[] | null {
  const out: SimChange[] = []
  for (const r of rows) {
    const c: SimChange = { donVi: r.donVi }
    for (const [box, field] of [['nguongTrieu', 'nguong'] as const, ['hanMucTrieu', 'hanMuc'] as const]) {
      if (r[box] === '' || r[box] === null || r[box] === undefined) continue
      const vnd = Math.round(Number(r[box]) * 1e6)
      if (!Number.isFinite(vnd) || vnd < 0 || vnd > 1e13) return null
      if (vnd !== r[field]) c[field] = vnd
    }
    if (Object.keys(c).length > 1) out.push(c)
  }
  return out
}
export const LEVEL_LABEL: Record<string, string> = { 'ban-giam-doc': 'Ban Giám đốc', 'truong-phong': 'Trưởng phòng' }
export const levelLabel = (x: string | null | undefined): string => (x ? LEVEL_LABEL[x] ?? x : 'Không dòng luật nào khớp')
export const monthLabel = (m: string): string => `Tháng ${Number(m.slice(5, 7))}/${m.slice(0, 4)}`
export function simHeadline(s: Pick<MoPhongSummary, 'doiCap' | 'soDeNghi' | 'len' | 've' | 'tien'>): string {
  const word = t('deNghi')
  if (!s.doiCap) return `Không ${word} nào trong ${s.soDeNghi} ${word} đổi cấp duyệt.`
  return `${s.doiCap}/${s.soDeNghi} ${word} đổi cấp duyệt: Ban Giám đốc thêm ${s.len}, bớt ${s.ve}; tổng ${money(s.tien)}.`
}
export const SIM_NOTE = 'Mô phỏng chỉ cho biết ai sẽ duyệt theo luật mới, không đoán người đó có duyệt hay không. Không có gì được ghi lại hay thay đổi.'
